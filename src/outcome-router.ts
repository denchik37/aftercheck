import {address, positiveAmount, rawAmount} from './values.ts';

/**
 * Narrow, original ABI implementation reviewed against Uniswap Universal Router
 * tag 2.1.2, commit 802fe4c18f47300e0f183e2a42e9146ec2ea9fc3:
 * contracts/UniversalRouter.sol, base/Dispatcher.sol, modules/uniswap/v3/
 * V3SwapRouter.sol and modules/Permit2Payments.sol. No Solidity source is copied.
 * This validates calldata semantics only; it does not authenticate deployed code,
 * factory/pool identities, token behavior, a quote, allowances or execution.
 */
export const OUTCOME_ROUTER_VERSION = '2.1.2';
export const OUTCOME_PROFILE = 'uniswap-universal-router-2.1.2-v3-single-exact-in';
export const OUTCOME_ROUTER_PROFILE = OUTCOME_PROFILE;
export const SEPOLIA_OUTCOME_ROUTER = '0x7e4f6c5e954da5c61b3423d81e2277431ac043f3';
export const OUTCOME_EXECUTE_SELECTOR = '0x3593564c';
export const OUTCOME_MAX_INPUT = (1n << 160n) - 1n;
export const OUTCOME_PRICE_PRECISION = 10n ** 36n;
const SENDER_RECIPIENT = '0x0000000000000000000000000000000000000001';
const FACTORY = '0x0227628f3f023bb0b980b67d528571c95c6dac1c';
const PERMIT2 = '0x000000000022d473030f116ddee9f6b43ac78ba3';
const FIXED_CONTRACTS = [SEPOLIA_OUTCOME_ROUTER, FACTORY, PERMIT2];
const FEE_TIERS = new Set([100, 500, 3000, 10000]);
// A single command, a six-field V3 input, one 43-byte path and <=1 hop price.
const EMPTY_HOP_BYTES = 580;
const ONE_HOP_BYTES = 612;
const API_METADATA_BYTES = 22;
const API_METADATA_TAG = '756e69780000';

export interface OutcomeRouterAction {
  tokenIn: string;
  tokenOut: string;
  recipient: string;
  recipientEncoded: string;
  payer: string;
  amountInRaw: string;
  amountOutMinimumRaw: string;
  fee: number;
  /** Unix seconds, as an exact uint256 decimal string. Equality is not expired. */
  deadline: string;
  /** null means the array is empty; '0' means an explicitly present zero floor. */
  minHopPriceX36: string | null;
}

/** Additive interpretation; existing decoder and v1 report fields are unchanged. */
export interface OutcomeOutputProtection {
  version: 'aftercheck.ur-output-protection.v1';
  status: 'ESTABLISHED' | 'UNSUPPORTED';
  amountOutMinimumRaw: string;
  minHopPriceX36: string | null;
  /** Mathematical diagnostic; may exceed uint256 when status is UNSUPPORTED. */
  hopMinimumRaw: string | null;
  effectiveMinimumRaw: string | null;
  /** Checked hop-multiplication ceiling; null means that check is absent.
   * Other EVM/pool bounds and actual liquidity still apply. */
  maximumOutputRaw: string | null;
  reasonCode: 'OUTPUT_MINIMUM_EXCEEDS_SIGNED_DELTA' | 'HOP_PROTECTION_ARITHMETIC_INFEASIBLE' | null;
}

/**
 * Exact raw-unit lower bound for a successfully executed, decoded one-hop action.
 * This helper does not qualify a deployment, token behavior, state or execution.
 * Callers must retain those independent qualifications and the existing advisory.
 *
 * At pinned router commit 802fe4c18f47300e0f183e2a42e9146ec2ea9fc3,
 * V3SwapRouter.v3SwapExactInput compares floor(output * 1e36 / originalInput)
 * with the hop floor and independently checks amountOutMinimum. Thus the hop
 * lower bound is ceil(price * originalInput / 1e36); use bigint before dividing.
 * A nonempty array also runs Solidity's checked output multiplication, even for
 * an explicit zero price. Empty and [0] therefore have different upper bounds.
 * The router's checked negation of the signed pool delta excludes 2^255 output.
 * These arithmetic bounds do not assert that a pool can supply any given output.
 * Malformed quantities are rejected using the same validators as the decoder.
 */
export function effectiveOutcomeOutputProtection(action: OutcomeRouterAction): OutcomeOutputProtection {
  const amountIn = positiveAmount(action.amountInRaw, 'amountInRaw');
  if (amountIn > OUTCOME_MAX_INPUT) throw new RangeError('Exact input exceeds the Permit2 uint160 payment bound');
  const minimum = rawAmount(action.amountOutMinimumRaw, 'amountOutMinimumRaw');
  const hopPrice = action.minHopPriceX36 === null ? null : rawAmount(action.minHopPriceX36, 'minHopPriceX36');
  const hopMinimum = hopPrice === null ? null
    : (hopPrice * amountIn + OUTCOME_PRICE_PRECISION - 1n) / OUTCOME_PRICE_PRECISION;
  const effective = hopMinimum !== null && hopMinimum > minimum ? hopMinimum : minimum;
  const maximum = hopPrice === null ? null : ((1n << 256n) - 1n) / OUTCOME_PRICE_PRECISION;
  const reasonCode: OutcomeOutputProtection['reasonCode'] = maximum !== null && effective > maximum
    ? 'HOP_PROTECTION_ARITHMETIC_INFEASIBLE'
    : effective > (1n << 255n) - 1n ? 'OUTPUT_MINIMUM_EXCEEDS_SIGNED_DELTA' : null;
  return Object.freeze({version: 'aftercheck.ur-output-protection.v1',
    status: reasonCode === null ? 'ESTABLISHED' : 'UNSUPPORTED',
    amountOutMinimumRaw: minimum.toString(), minHopPriceX36: hopPrice?.toString() ?? null,
    hopMinimumRaw: hopMinimum?.toString() ?? null,
    effectiveMinimumRaw: reasonCode === null ? effective.toString() : null,
    maximumOutputRaw: maximum?.toString() ?? null, reasonCode});
}

export interface OutcomeRouterDecode {
  supported: boolean;
  reason: string | null;
  action: OutcomeRouterAction | null;
  /** Present only for the explicitly admitted outer Trading API trailer. It is
   * not executable command data. The original complete calldata remains bound. */
  apiMetadata?: OutcomeRouterApiMetadata;
}

export interface OutcomeRouterApiMetadata {
  format: 'UNISWAP_QUOTE_ID_V1';
  quoteId: string;
  suffix: string;
}

export interface OutcomeRouterDecodeOptions {
  /** Only a separately qualified public profile may opt in. Legacy/local
   * profiles retain the exact original canonical-calldata requirement. */
  allowApiMetadata?: boolean;
}

export interface OutcomeRouterEncoding {
  tokenIn: string;
  tokenOut: string;
  /** Literal recipient or the official address(1) msgSender sentinel. */
  recipient: string;
  fee: number;
  amountInRaw: string;
  amountOutMinimumRaw: string;
  deadline: string;
  minHopPriceX36?: string | null;
}

function fail(message: string): never { throw new TypeError(message); }
function word(value: bigint): string { return value.toString(16).padStart(64, '0'); }
function addressWord(value: string): string { return value.slice(2).padStart(64, '0'); }
function isReserved(value: string): boolean { return BigInt(value) <= 2n || FIXED_CONTRACTS.includes(value); }

function normalizedEncoding(input: OutcomeRouterEncoding): Required<OutcomeRouterEncoding> {
  const tokenIn = address(input.tokenIn, 'tokenIn');
  const tokenOut = address(input.tokenOut, 'tokenOut');
  const recipient = address(input.recipient, 'recipient');
  if (tokenIn === tokenOut || [tokenIn, tokenOut].some(isReserved)) fail('Unsupported token pair or token address alias');
  if (recipient !== SENDER_RECIPIENT && isReserved(recipient)) fail('Zero, router and reserved recipient aliases are unsupported');
  if ([tokenIn, tokenOut].includes(recipient)) fail('Token contracts cannot be the output recipient');
  if (!Number.isInteger(input.fee) || !FEE_TIERS.has(input.fee)) fail('Unsupported V3 fee tier');
  const amountIn = positiveAmount(input.amountInRaw, 'amountInRaw');
  // EOA payment goes through Permit2's checked uint160 cast. This also excludes
  // the CONTRACT_BALANCE (2^255) sentinel and the router-balance payment mode.
  if (amountIn > OUTCOME_MAX_INPUT) fail('Exact input exceeds the Permit2 uint160 payment bound');
  const minimum = rawAmount(input.amountOutMinimumRaw, 'amountOutMinimumRaw');
  const deadline = positiveAmount(input.deadline, 'deadline');
  const minHopPriceX36 = input.minHopPriceX36 === undefined || input.minHopPriceX36 === null
    ? null : rawAmount(input.minHopPriceX36, 'minHopPriceX36').toString();
  return {tokenIn, tokenOut, recipient, fee: input.fee, amountInRaw: amountIn.toString(),
    amountOutMinimumRaw: minimum.toString(), deadline: deadline.toString(), minHopPriceX36};
}

/**
 * Canonical encoding utility for external preparation and test harnesses. It has
 * no wallet, signing or broadcasting capability. It emits only this profile's
 * single V3 exact-input command, with the original sender as Permit2 payer.
 */
export function encodeOutcomeRouter(input: OutcomeRouterEncoding): string {
  const p = normalizedEncoding(input);
  const path = p.tokenIn.slice(2) + p.fee.toString(16).padStart(6, '0') + p.tokenOut.slice(2);
  const commandInput = addressWord(p.recipient) + word(BigInt(p.amountInRaw)) + word(BigInt(p.amountOutMinimumRaw))
    + word(192n) + word(1n) + word(288n)
    + word(43n) + path.padEnd(128, '0')
    + word(p.minHopPriceX36 === null ? 0n : 1n) + (p.minHopPriceX36 === null ? '' : word(BigInt(p.minHopPriceX36)));
  return OUTCOME_EXECUTE_SELECTOR
    + word(96n) + word(160n) + word(BigInt(p.deadline))
    + word(1n) + word(0n) // commands: exactly one byte 0x00, zero padding
    + word(1n) + word(32n) // bytes[]: one input, offset relative to its tuple head
    + word(BigInt(commandInput.length / 2)) + commandInput;
}

/**
 * Decode only the canonical deadline-bearing execute(bytes,bytes[],uint256)
 * form with exactly one byte 0x00. Reserved command bits, allow-revert, permit
 * commands, no-deadline calls, split/multihop routes and router payment are not
 * admitted. Fixed offsets bound work and eliminate dynamic-offset aliasing.
 * An explicit public-profile opt-in additionally admits the observed exact
 * 22-byte outer API tag/quote-ID trailer. The canonical prefix is still checked
 * independently; no returned transaction bytes or preparation digest is edited.
 */
export function decodeOutcomeRouter(data: string, sender: string, options: OutcomeRouterDecodeOptions = {}): OutcomeRouterDecode {
  try {
    const sizes = options.allowApiMetadata === true
      ? [EMPTY_HOP_BYTES, ONE_HOP_BYTES, EMPTY_HOP_BYTES + API_METADATA_BYTES, ONE_HOP_BYTES + API_METADATA_BYTES]
      : [EMPTY_HOP_BYTES, ONE_HOP_BYTES];
    if (typeof data !== 'string' || !sizes.some(size => data.length === 2 + size * 2)
      || !/^0x[0-9a-fA-F]+$/.test(data)) fail('Malformed, oversized or noncanonical Universal Router calldata');
    let hex = data.toLowerCase();
    let apiMetadata: OutcomeRouterApiMetadata | undefined;
    if (hex.length === 2 + (EMPTY_HOP_BYTES + API_METADATA_BYTES) * 2 || hex.length === 2 + (ONE_HOP_BYTES + API_METADATA_BYTES) * 2) {
      const suffix = hex.slice(-API_METADATA_BYTES * 2);
      if (!suffix.startsWith(API_METADATA_TAG)) fail('Unsupported Universal Router outer API metadata tag');
      const id = suffix.slice(API_METADATA_TAG.length);
      apiMetadata = {format: 'UNISWAP_QUOTE_ID_V1',
        quoteId: `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`,
        suffix: '0x' + suffix};
      hex = hex.slice(0, -API_METADATA_BYTES * 2);
    }
    if (hex.slice(0, 10) !== OUTCOME_EXECUTE_SELECTOR) fail('Only deadline-bearing Universal Router execute is supported');
    const body = hex.slice(10);
    const w = (index: number): string => body.slice(index * 64, (index + 1) * 64);
    const n = (index: number): bigint => BigInt('0x' + w(index));
    const abiAddress = (index: number, label: string): string => {
      if (!/^0{24}[0-9a-f]{40}$/.test(w(index))) fail(`Noncanonical ${label} ABI padding`);
      return address('0x' + w(index).slice(24), label);
    };
    if (n(0) !== 96n || n(1) !== 160n || n(6) !== 32n) fail('Noncanonical outer ABI offsets');
    if (n(3) !== 1n || n(5) !== 1n) fail('Exactly one command and one corresponding input are required');
    if (w(4) !== '0'.repeat(64)) fail('Only V3 exact-input command 0x00 without flags or extra command data is supported');
    if (n(7) !== 320n && n(7) !== 352n) fail('V3 2.1.2 requires the six-field command input');
    if (n(11) !== 192n || n(13) !== 288n) fail('Noncanonical V3 path or minHopPriceX36 ABI offset');
    if (n(12) !== 1n) fail('Only payerIsUser=true with the original sender as payer is supported');
    if (n(14) !== 43n) fail('Only one exact V3 pool path is supported');
    const path = (w(15) + w(16)).slice(0, 86);
    if ((w(15) + w(16)).slice(86) !== '0'.repeat(42)) fail('Noncanonical V3 path padding');
    if (n(17) !== 0n && n(17) !== 1n) fail('The per-hop price array must be empty or contain exactly one entry');
    if ((n(17) === 0n && (n(7) !== 320n || body.length !== 18 * 64))
      || (n(17) === 1n && (n(7) !== 352n || body.length !== 19 * 64))) fail('Noncanonical per-hop price array length or trailing calldata');
    const encoded = normalizedEncoding({
      tokenIn: '0x' + path.slice(0, 40), tokenOut: '0x' + path.slice(46), fee: Number(BigInt('0x' + path.slice(40, 46))),
      recipient: abiAddress(8, 'recipient'), amountInRaw: n(9).toString(), amountOutMinimumRaw: n(10).toString(),
      deadline: n(2).toString(), minHopPriceX36: n(17) === 0n ? null : n(18).toString()
    });
    const payer = address(sender, 'sender');
    if (isReserved(payer) || [encoded.tokenIn, encoded.tokenOut].includes(payer)) fail('Unsupported sender alias');
    const recipient = encoded.recipient === SENDER_RECIPIENT ? payer : encoded.recipient;
    if (encodeOutcomeRouter(encoded) !== hex) fail('Noncanonical Universal Router ABI encoding');
    return {supported: true, reason: null, action: {tokenIn: encoded.tokenIn, tokenOut: encoded.tokenOut,
      recipient, recipientEncoded: encoded.recipient, payer, amountInRaw: encoded.amountInRaw,
      amountOutMinimumRaw: encoded.amountOutMinimumRaw, fee: encoded.fee, deadline: encoded.deadline,
      minHopPriceX36: encoded.minHopPriceX36}, ...(apiMetadata ? {apiMetadata} : {})};
  } catch (error) {
    return {supported: false, reason: error instanceof Error ? error.message : 'Malformed or unsupported Universal Router calldata', action: null};
  }
}
