import {address, chainId, positiveAmount, rawAmount, requireRecord} from './values.ts';
import {parseJson, canonicalJson} from './json-codec.ts';
import {parseApiJson} from './outcome-api-json.ts';
import {dataHex, parseExecutionTransaction, type QuoteEvidence, type ExecutionTransaction, type PreparedExecution} from './outcome-contracts.ts';
import {GATEWAY_QUOTE_SCHEMA} from './gateway-preparation.ts';

export interface QuoteView {
  supported: boolean; reason: string | null; chainId: number | null; account: string | null;
  recipient: string | null; tokenIn: string | null; tokenOut: string | null; amountInRaw: string | null;
  amountOutRaw: string | null; pool: string | null; fee: number | null; transaction: ExecutionTransaction | null;
  approvalPrerequisite: boolean; source: QuoteEvidence['source'];
}
const empty = (source: QuoteEvidence['source'], reason: string): QuoteView => ({supported:false,reason,chainId:null,account:null,recipient:null,tokenIn:null,tokenOut:null,amountInRaw:null,amountOutRaw:null,pool:null,fee:null,transaction:null,approvalPrerequisite:false,source});

/** Refuse reusable spending signatures and secrets, including unknown nested fields. */
export function rejectSensitiveEvidence(value: unknown): void {
  if (Array.isArray(value)) { value.forEach(rejectSensitiveEvidence); return; }
  if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (/^(?:signature|signatures|privateKey|private_key|secret|apiKey|api_key|x-api-key|authorization|access_token|rpcUrl|rpc_url)$/i.test(key) && child !== null && child !== '') throw new TypeError('OUTCOME_SENSITIVE_EVIDENCE');
    rejectSensitiveEvidence(child);
  }
}
function normalizedTx(value: unknown): ExecutionTransaction | null {
  if (value == null) return null;
  const tx = requireRecord(value, 'quote transaction');
  // Gas estimates are retained in the raw response but never become spend limits.
  const raw = tx.value;
  // The actual API uses byte-form 0x00 here, not canonical JSON-RPC quantity
  // encoding. Preserve the raw response and normalize this exact integer only.
  const nativeValue = typeof raw === 'string' && /^0x[0-9a-fA-F]+$/.test(raw) ? BigInt(raw).toString() : rawAmount(raw).toString();
  return parseExecutionTransaction({chainId:tx.chainId,from:tx.from,to:tx.to,value:nativeValue,data:tx.data});
}
function feeTier(value: unknown): number {
  const fee = rawAmount(value);
  if (![100n,500n,3000n,10000n].includes(fee)) throw new TypeError('OUTCOME_UNSUPPORTED_FEE');
  return Number(fee);
}
function absentOrZero(value: unknown): boolean { return value == null || value === 0 || value === '0'; }

/** Recompute the checked projection from retained exact request/response text. */
export function inspectQuote(quote: QuoteEvidence): QuoteView {
  try {
    const request = requireRecord(parseApiJson(quote.requestText), 'quote request');
    const response = requireRecord(parseApiJson(quote.responseText), 'quote response');
    rejectSensitiveEvidence(request); rejectSensitiveEvidence(response);
    if (quote.source !== 'UNISWAP_TRADING_API') {
      if (response.schemaVersion !== 'aftercheck.local-quote.v1' && response.schemaVersion !== GATEWAY_QUOTE_SCHEMA) return empty(quote.source, 'OUTCOME_UNSUPPORTED_LOCAL_QUOTE');
      const local = {
        chainId:chainId(response.chainId), account:address(response.swapper), recipient:address(response.recipient), tokenIn:address(response.tokenIn), tokenOut:address(response.tokenOut),
        amountInRaw:positiveAmount(response.amountInRaw).toString(), amountOutRaw:positiveAmount(response.amountOutRaw).toString(), pool:address(response.pool), fee:feeTier(String(response.fee)), transaction:normalizedTx(response.transaction)
      };
      const expected = {chainId:local.chainId,swapper:local.account,recipient:local.recipient,tokenIn:local.tokenIn,tokenOut:local.tokenOut,amountInRaw:local.amountInRaw};
      const supplied = {chainId:chainId(request.chainId),swapper:address(request.swapper),recipient:address(request.recipient),tokenIn:address(request.tokenIn),tokenOut:address(request.tokenOut),amountInRaw:positiveAmount(request.amountInRaw).toString()};
      if (canonicalJson(expected) !== canonicalJson(supplied)) return empty(quote.source, 'OUTCOME_QUOTE_REQUEST_MISMATCH');
      if (quote.source === 'LOCAL_EVM_SIMULATION') {
        if (local.chainId !== 31337) return empty(quote.source, 'OUTCOME_LOCAL_CHAIN_MISMATCH');
        const simulation = requireRecord(response.simulation, 'local simulation');
        if (simulation.method !== 'eth_call') return empty(quote.source, 'OUTCOME_LOCAL_QUOTE_EVIDENCE_MISSING');
        address(simulation.to); dataHex(simulation.data);
        const result = dataHex(simulation.result);
        if (result.length !== 258 || BigInt('0x' + result.slice(2,66)).toString() !== local.amountOutRaw) return empty(quote.source, 'OUTCOME_LOCAL_QUOTE_RESULT_CONFLICT');
        // QuoterV2 quoteExactInputSingle tuple: tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96.
        const call = dataHex(simulation.data);
        if (call.length !== 330 || call.slice(0,10) !== '0xc6a5026a' ||
            call.slice(34,74) !== local.tokenIn.slice(2) || call.slice(98,138) !== local.tokenOut.slice(2) ||
            BigInt('0x'+call.slice(138,202)).toString() !== local.amountInRaw || BigInt('0x'+call.slice(202,266)) !== BigInt(local.fee) || BigInt('0x'+call.slice(266,330)) !== 0n) return empty(quote.source, 'OUTCOME_LOCAL_QUOTER_CALL_CONFLICT');
      }
      return {...local,supported:true,reason:null,approvalPrerequisite:false,source:quote.source};
    }
    if (response.routing !== 'CLASSIC') return empty(quote.source, 'OUTCOME_UNSUPPORTED_ROUTING');
    const q = requireRecord(response.quote, 'classic quote');
    if (q.tradeType !== 'EXACT_INPUT' || request.type !== 'EXACT_INPUT' || !Array.isArray(request.protocols) || request.protocols.length !== 1 || request.protocols[0] !== 'V3') return empty(quote.source, 'OUTCOME_UNSUPPORTED_TRADE_TYPE');
    if (!Array.isArray(q.route) || q.route.length !== 1 || !Array.isArray(q.route[0]) || q.route[0].length !== 1) return empty(quote.source, 'OUTCOME_SPLIT_OR_MULTIHOP_ROUTE');
    const hop = requireRecord(q.route[0][0], 'v3 hop');
    if (hop.type !== 'v3-pool') return empty(quote.source, 'OUTCOME_UNSUPPORTED_POOL_TYPE');
    if (q.txFailureReasons !== undefined && (!Array.isArray(q.txFailureReasons) || q.txFailureReasons.length !== 0)) return empty(quote.source, 'OUTCOME_QUOTE_SIMULATION_FAILED');
    if (!absentOrZero(q.portionAmount) || !absentOrZero(q.portionBips) || !absentOrZero(response.portionAmount) || !absentOrZero(response.portionBips)) return empty(quote.source, 'OUTCOME_FEE_BEARING_QUOTE');
    const qi = requireRecord(q.input, 'quote input'), qo = requireRecord(q.output, 'quote output');
    const ti = requireRecord(hop.tokenIn, 'hop input token'), to = requireRecord(hop.tokenOut, 'hop output token');
    if(!absentOrZero(ti.buyFeeBps)||!absentOrZero(ti.sellFeeBps)||!absentOrZero(to.buyFeeBps)||!absentOrZero(to.sellFeeBps))return empty(quote.source,'OUTCOME_TOKEN_TRANSFER_FEES');
    const view = {chainId:chainId(q.chainId),account:address(q.swapper),recipient:address(qo.recipient),tokenIn:address(qi.token),tokenOut:address(qo.token),
      amountInRaw:positiveAmount(qi.amount).toString(),amountOutRaw:positiveAmount(qo.amount).toString(),pool:address(hop.address),fee:feeTier(hop.fee),transaction:normalizedTx(response.swapTransaction)};
    if (chainId(request.tokenInChainId) !== view.chainId || chainId(request.tokenOutChainId) !== view.chainId || address(request.swapper) !== view.account || address(request.recipient) !== view.recipient ||
        address(request.tokenIn) !== view.tokenIn || address(request.tokenOut) !== view.tokenOut || positiveAmount(request.amount).toString() !== view.amountInRaw ||
        address(ti.address) !== view.tokenIn || address(to.address) !== view.tokenOut || chainId(ti.chainId) !== view.chainId || chainId(to.chainId) !== view.chainId ||
        positiveAmount(hop.amountIn).toString() !== view.amountInRaw || positiveAmount(hop.amountOut).toString() !== view.amountOutRaw) return empty(quote.source, 'OUTCOME_QUOTE_REQUEST_MISMATCH');
    if (q.aggregatedOutputs !== undefined) {
      if (!Array.isArray(q.aggregatedOutputs) || q.aggregatedOutputs.length !== 1) return empty(quote.source, 'OUTCOME_MULTIPLE_OUTPUTS');
      const output = requireRecord(q.aggregatedOutputs[0], 'aggregated output');
      if (address(output.recipient) !== view.recipient || address(output.token) !== view.tokenOut || rawAmount(output.amount).toString() !== view.amountOutRaw || output.fee!==undefined || (output.bps!==undefined&&output.bps!==10000)) return empty(quote.source, 'OUTCOME_OUTPUT_FEE_OR_IDENTITY');
      if(output.minAmount!==undefined&&rawAmount(output.minAmount)>BigInt(view.amountOutRaw))return empty(quote.source,'OUTCOME_OUTPUT_MINIMUM_CONFLICT');
    }
    return {...view,supported:true,reason:null,approvalPrerequisite:response.permitData != null || response.permitTransaction != null,source:quote.source};
  } catch (error) {
    if (error instanceof Error && error.message === 'OUTCOME_SENSITIVE_EVIDENCE') throw error;
    return empty(quote.source, 'OUTCOME_MALFORMED_QUOTE');
  }
}

/** The whole evidence can be retained; arbitrary body URLs are never fetched. */
export function validateQuotePrivacy(quote: QuoteEvidence): void {
  rejectSensitiveEvidence(parseApiJson(quote.requestText)); rejectSensitiveEvidence(parseApiJson(quote.responseText));
  if(quote.approval){rejectSensitiveEvidence(parseApiJson(quote.approval.requestText));rejectSensitiveEvidence(parseApiJson(quote.approval.responseText));}
}

/** Official /swap acquisition must use the exact retained quote and return these exact financial fields. */
export function validatePreparedAcquisition(prepared:PreparedExecution,quote:QuoteEvidence):boolean{
  if(!prepared.acquisition)return false;
  const request=requireRecord(parseApiJson(prepared.acquisition.requestText),'swap request'),response=requireRecord(parseApiJson(prepared.acquisition.responseText),'swap response');
  rejectSensitiveEvidence(request);rejectSensitiveEvidence(response);
  const original=requireRecord(parseApiJson(quote.responseText),'quote response');
  const ordered=(v:unknown):unknown=>Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered((v as Record<string,unknown>)[k])])):v;
  if(quote.source!=='UNISWAP_TRADING_API'||JSON.stringify(ordered(request.quote))!==JSON.stringify(ordered(original.quote))||typeof request.simulateTransaction!=='boolean'||request.swapSource!=='WALLET')throw new TypeError('OUTCOME_SWAP_ACQUISITION_CONFLICT');
  const tx=normalizedTx(response.swap);if(tx===null||canonicalJson(tx)!==canonicalJson(prepared.transaction))throw new TypeError('OUTCOME_SWAP_TRANSACTION_CONFLICT');
  return true;
}

/** No simulation claim follows merely from successful unsigned calldata construction. */
export function preparationSimulationRequested(prepared:PreparedExecution):boolean|null{
  if(!prepared.acquisition)return null;
  return requireRecord(parseApiJson(prepared.acquisition.requestText),'swap request').simulateTransaction===true;
}
