import {canonicalJson, parseJson} from './json-codec.ts';
import {rawToDecimal} from './amounts.ts';
import {
  createIntent, parseOperation, parseQuoteEvidence, prepareExecution, registerExecution,
  MAX_OUTCOME_BYTES, type Finding, type Operation
} from './outcome-contracts.ts';
import {decodeOutcomeRouter, OUTCOME_PROFILE} from './outcome-router.ts';
import {inspectQuote} from './outcome-quote.ts';
import {qualifiedOutcomeDeployment} from './outcome-deployments.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION, SEPOLIA_USDC, SEPOLIA_WETH} from './outcome-token-boundary.ts';
import {operationFeedback} from './outcome-feedback.ts';
import {
  parseOutcomeRecord, evaluateRecord, exportOutcomePackage, replayOutcomePackage,
  type OutcomeRecord
} from './outcome-package.ts';

// The browser evaluates local data. Only these explicitly selected, same-origin
// controlled examples use fetch; transport, RPC, wallets and signing stay out.
const SAMPLES = {
  accepted: './evidence/outcome-accepted.json',
  violation: './evidence/outcome-violation.json',
  mismatch: './evidence/outcome-mismatch.json',
  unknown: './evidence/outcome-unknown.json',
  'protection-gap': './evidence/outcome-protection-gap.json',
  'protected-positive': './evidence/outcome-protected-positive.json'
} as const;
type SampleName = keyof typeof SAMPLES;
type Reports = Awaited<ReturnType<typeof evaluateRecord>>;
type Feedback = Awaited<ReturnType<typeof operationFeedback>>;
let record: OutcomeRecord | null = null;
let reports: Reports | null = null;
let feedback: Feedback | null = null;
let sequence = 0;
let pendingController: AbortController | null = null;
let frozenRevision = 0;
let draftRevision = 1;
let editing = true;

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error('OUTCOME_UI_ELEMENT_MISSING');
  return found as T;
}
const input = (id: string) => el<HTMLInputElement>(id);
const button = (id: string) => el<HTMLButtonElement>(id);
const value = (id: string) => input(id).value.trim();
const now = () => Math.floor(Date.now() / 1000);
const set = (id: string, text: string) => { el(id).textContent = text; };
const describe = (value: string) => value.replaceAll('_', ' ');
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
const stamp = (value: number) => new Date(value * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
const short = (value: string) => /^0x[0-9a-f]{40,64}$/i.test(value) ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;

function integerField(id: string, maximum: number): number {
  const text = value(id);
  if (!/^(?:0|[1-9][0-9]*)$/.test(text)) throw new TypeError('OUTCOME_INTEGER_FIELD_REQUIRED');
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) throw new TypeError('OUTCOME_INTEGER_FIELD_RANGE');
  return number;
}

function listFacts(id: string, facts: Array<[string, string]>): void {
  const list = el(id); list.replaceChildren();
  for (const [label, text] of facts) {
    const row = document.createElement('div');
    const term = document.createElement('dt'); term.textContent = label;
    const detail = document.createElement('dd'); detail.textContent = text;
    row.append(term, detail); list.append(row);
  }
}

function badge(result: string): HTMLElement {
  const node = document.createElement('span'); node.className = 'badge';
  node.dataset.result = result; node.dataset.tone = result === 'PASS' ? 'pass' : result === 'VIOLATION' ? 'violation' : 'unknown';
  node.textContent = describe(result); return node;
}

function renderChecks(id: string, checks: Finding[], fallback: string): void {
  const list = el(id); list.replaceChildren();
  if (!checks.length) {
    const item = document.createElement('li'); item.className = 'empty-note'; item.textContent = fallback; list.append(item); return;
  }
  for (const check of checks) {
    const item = document.createElement('li'); item.dataset.check = check.id;
    const heading = document.createElement('div'); heading.className = 'check-heading';
    const title = document.createElement('h4'); title.textContent = check.id.replace(/([a-z])([A-Z])/g, '$1 $2');
    heading.append(title, badge(check.result));
    const reason = document.createElement('p'); reason.textContent = check.reason;
    item.append(heading, reason);
    const coded = feedback?.checks.find(finding => finding.phase === (id === 'preflight-checks' ? 'PREFLIGHT' : 'OUTCOME') && finding.checkId === check.id);
    if (coded) {
      item.dataset.reasonCode = coded.reasonCode;
      if (check.result !== 'PASS') {
        const code = document.createElement('code'); code.className = 'check-reason-code';
        code.textContent = coded.reasonCode; item.append(code);
      }
    }
    if (check.required !== undefined || check.observed !== undefined) {
      const amounts = document.createElement('p'); amounts.className = 'check-id';
      amounts.textContent = [check.required === undefined ? '' : `Required: ${check.required}`, check.observed === undefined ? '' : `Observed: ${check.observed}`].filter(Boolean).join(' · ');
      item.append(amounts);
    }
    list.append(item);
  }
}

// ControlledAssets.sol fixes decimals = 18. This exact compiled plain-token
// runtime is also pinned by the evaluator. Neither an address alone nor imported
// decimals metadata qualifies a display unit.
const CONTROLLED_TOKEN_RUNTIME = '0x1800a7cdac5f13cef7268a967e03e1cff17d72779cf38ab29ef178c3a8b0ac15';
function verifiedLocalUnits(): {tokenIn: string; tokenOut: string; decimals: 18} | null {
  if (!record?.executionEvidence || !reports || record.executionEvidence.environment !== 'LOCAL_EVM' ||
    reports.outcome.execution !== 'SUCCEEDED' || reports.outcome.support !== 'SUPPORTED' ||
    reports.outcome.coverage === 'CONFLICTED' || !reports.outcome.effects) return null;
  const deployment = qualifiedOutcomeDeployment(record.executionEvidence.chainId, record.operation.policy.router);
  if (!deployment || deployment.environment !== 'LOCAL_EVM' || deployment.chainId !== 31337 ||
    deployment.profileId !== OUTCOME_PROFILE || deployment.runtimeHashes.tokenIn !== CONTROLLED_TOKEN_RUNTIME ||
    deployment.runtimeHashes.tokenOut !== CONTROLLED_TOKEN_RUNTIME ||
    reports.outcome.effects.tokenIn !== deployment.tokenIn || reports.outcome.effects.tokenOut !== deployment.tokenOut) return null;
  // SUPPORTED effects are emitted only after the shared reconciler verifies all
  // block-bound full runtime hashes and pool identities. This remains source
  // qualification of retained observations, not authentication of their origin.
  return {tokenIn: deployment.tokenIn, tokenOut: deployment.tokenOut, decimals: 18};
}
function publicDeploymentForRecord(): ReturnType<typeof qualifiedOutcomeDeployment> {
  if (!record) return null;
  const {policy, intent} = record.operation;
  const state = record.preflightState, evidence = record.executionEvidence;
  const explicitPublic = (state?.schemaVersion === 'aftercheck.preflight-state.v2' && state.profileRevision === PUBLIC_OUTCOME_PROFILE_REVISION) ||
    (evidence?.schemaVersion === 'aftercheck.execution-evidence.v2' && evidence.profileRevision === PUBLIC_OUTCOME_PROFILE_REVISION);
  if (!explicitPublic) return null;
  const deployment = qualifiedOutcomeDeployment(policy.chainId, policy.router, 'PUBLIC_V2', PUBLIC_OUTCOME_PROFILE_REVISION);
  return deployment?.environment === 'PUBLIC_TESTNET' && deployment.profileId === OUTCOME_PROFILE &&
    intent.chainId === policy.chainId && policy.tokenIn === deployment.tokenIn && policy.tokenOut === deployment.tokenOut &&
    intent.tokenIn === deployment.tokenIn && intent.tokenOut === deployment.tokenOut ? deployment : null;
}
interface DisplayUnits {
  kind: 'LOCAL_EVM' | 'PUBLIC_TESTNET'; tokenIn: string; tokenOut: string;
  inputDecimals: 6 | 18; outputDecimals: 18;
}
function verifiedDisplayUnits(): DisplayUnits | null {
  const local = verifiedLocalUnits();
  if (local) return {kind: 'LOCAL_EVM', tokenIn: local.tokenIn, tokenOut: local.tokenOut, inputDecimals: 18, outputDecimals: 18};
  const deployment = publicDeploymentForRecord(), state = record?.preflightState;
  if (!deployment || !reports || state?.schemaVersion !== 'aftercheck.preflight-state.v2' ||
    state.profileRevision !== PUBLIC_OUTCOME_PROFILE_REVISION || deployment.tokenIn !== SEPOLIA_USDC ||
    deployment.tokenOut !== SEPOLIA_WETH) return null;
  // USDC precision is stored metadata: matching its implementation alone cannot
  // establish decimals. The shared evaluator must also verify the exact two
  // hash-bound decimals reads, their freshness, canonicality and identities.
  // These units describe captured preflight precision, never a later block.
  const required = ['tokenInRuntime', 'tokenOutRuntime', 'tokenImplementation', 'tokenDecimals'];
  if (!required.every(id => reports!.preflight.checks.some(check => check.id === id && check.result === 'PASS')) ||
    reports.preflight.checks.some(check => ['stateIntegrity', 'stateFreshness', 'state'].includes(check.id) && check.result !== 'PASS')) return null;
  return {kind: 'PUBLIC_TESTNET', tokenIn: deployment.tokenIn, tokenOut: deployment.tokenOut, inputDecimals: 6, outputDecimals: 18};
}
interface ComparisonCell {value: string; note?: string; display?: string; decimal?: string;}
function cell(text: string | null | undefined, note?: string): ComparisonCell { return {value: text ?? 'Unavailable', note}; }
function amountCell(raw: string | null | undefined, token: string | null | undefined, note: string): ComparisonCell {
  const units = verifiedDisplayUnits();
  if (!units || raw === null || raw === undefined || (token !== units.tokenIn && token !== units.tokenOut)) return cell(raw, note);
  const negative = raw.startsWith('-');
  const decimal = (negative ? '-' : '') + rawToDecimal(negative ? raw.slice(1) : raw, token === units.tokenIn ? units.inputDecimals : units.outputDecimals);
  return {...cell(raw, note), decimal, display: units.kind === 'PUBLIC_TESTNET'
    ? `${decimal} ${token === units.tokenIn ? 'USDC' : 'WETH'}`
    : `${decimal} ${token === units.tokenIn ? 'input' : 'output'} ${decimal === '1' ? 'token' : 'tokens'}`};
}
function renderOutputComparison(): void {
  const fields = [
    ['output-quote', 'quotedOutput'], ['output-owner-minimum', 'ownerMinimum'],
    ['output-effective-minimum', 'effectiveEncodedMinimum'], ['output-observed', 'observedOutput'],
    ['output-protection-gap', 'ownerMinusEncoded'], ['output-shortfall', 'ownerMinusObserved']
  ] as const;
  for (const [id, key] of fields) {
    const target = el(id), quantity = feedback?.comparison[key];
    target.replaceChildren();
    target.dataset.status = quantity?.status ?? 'UNAVAILABLE';
    delete target.dataset.raw;
    if (quantity?.amountRaw !== null && quantity?.amountRaw !== undefined) {
      const formatted = amountCell(quantity.amountRaw, quantity.token, '');
      target.dataset.raw = quantity.amountRaw;
      if (formatted.display) {
        const human = document.createElement('span'); human.className = 'cell-display';
        human.textContent = formatted.display; human.dataset.decimal = formatted.decimal; target.append(human);
      }
      const raw = document.createElement('span'); raw.className = 'cell-value';
      raw.textContent = `${quantity.amountRaw} raw`; target.append(raw);
    } else target.textContent = 'Unavailable';
    if (key === 'ownerMinusEncoded' || key === 'ownerMinusObserved') {
      target.parentElement!.dataset.tone = quantity?.amountRaw && BigInt(quantity.amountRaw) > 0n ? 'violation' : 'neutral';
    }
  }
  const comparison = feedback?.comparison;
  set('output-effective-note', comparison?.protection?.status === 'ESTABLISHED'
    ? comparison.protection.minHopPriceX36 === null
      ? 'The ABI minimum under the complete reviewed action.'
      : 'Includes the ABI minimum and the per-hop price constraint.'
    : 'Complete supported output protection has not been established.');
  set('output-observed-note', !record?.executionEvidence ? 'No execution evidence has been collected.'
    : reports?.outcome.binding !== 'MATCH' ? 'This execution does not bind to the prepared action. See its separate actual-transaction findings below.'
      : comparison?.observedOutput.amountRaw === null ? 'The retained evidence cannot establish this output.'
        : 'Supported receipt-scoped output from the matching action.');
  set('output-comparison-context', !comparison
    ? 'No current financial comparison. A quote does not establish an execution outcome.'
    : comparison.favorableQuoteProtectionGap === true
      ? `The quote meets the owner minimum, but the effective encoded protection is lower. Advisory decision: ${describe(feedback!.assessment.preflight.decision)}. The owner requirement remains unchanged.`
      : 'These quantities retain their separate sources. Differences are exact output-token quantities; no price conversion, loss valuation or capital reservation is implied.');
}
function renderComparison(): void {
  const table = el('comparison-rows'); table.replaceChildren();
  const units = verifiedDisplayUnits();
  set('comparison-unit-label', units ? 'EXACT TOKEN + RAW UNITS' : 'EXACT RAW UNITS');
  set('precision-provenance', units
    ? units.kind === 'LOCAL_EVM'
      ? 'Token units use 18 decimals from the controlled token source and matched runtime observations. These are local test tokens. Policy checks remain in raw integers.'
      : 'Token units use captured preflight precision: USDC 6 decimals; WETH 18 decimals. Hash-bound metadata, runtime and implementation observations match the reviewed public profile. These units do not establish precision at a later execution block. Replay makes no new observation; policy checks remain in raw integers.'
    : 'Token precision is unverified for this record. Amounts are shown only in exact raw units.');
  if (!record || !reports) {
    set('comparison-note', 'Amounts use token base units. No current policy comparison or observed outcome is available.');
    const row = document.createElement('tr'), column = document.createElement('td');
    column.colSpan = 6; column.className = 'empty-note'; column.textContent = 'No valid frozen operation.'; row.append(column); table.append(row); return;
  }
  const {policy: p, intent: i} = record.operation;
  const actual = reports.outcome.effects;
  const tx = record.prepared?.transaction;
  const prepared = tx ? decodeOutcomeRouter(tx.data, tx.from, publicDeploymentForRecord() ? {allowApiMetadata: true} : undefined).action : null;
  const observed = record.executionEvidence;
  const observedTx = observed?.transaction;
  const findings = observed ? reports.outcome.checks : reports.preflight.checks;
  const lookup = (...ids: string[]) => {
    const matches = findings.filter(item => ids.includes(item.id));
    return matches.find(item => item.result === 'VIOLATION') ?? matches.find(item => item.result === 'UNKNOWN') ?? matches.at(-1);
  };
  const rows: Array<{id: string; label: string; cells: ComparisonCell[]; finding?: Finding}> = [
    {id: 'input', label: 'Input spent', cells: [amountCell(p.maxInputRaw, p.tokenIn, 'Maximum · raw'), amountCell(i.amountInRaw, i.tokenIn, 'Exact input · raw'), amountCell(prepared?.amountInRaw, prepared?.tokenIn, 'Decoded · raw'), amountCell(actual?.amountInRaw, actual?.tokenIn, 'Receipt-scoped · raw')], finding: lookup('maxInputRaw', 'preparedInput', 'quoteInput')},
    {id: 'output', label: 'Output received', cells: [amountCell(p.minOutputRaw, p.tokenOut, 'Minimum · raw'), cell('No output guarantee', 'Exact-input proposal'), amountCell(prepared?.amountOutMinimumRaw, prepared?.tokenOut, 'ABI minimum · raw'), amountCell(actual?.amountOutRaw, actual?.tokenOut, 'Receipt-scoped · raw')], finding: lookup('minOutputRaw', 'encodedOutputProtection', 'quoteOutput')},
    {id: 'recipient', label: 'Recipient', cells: [cell(p.recipient), cell(i.recipient), cell(prepared?.recipient), cell(actual?.recipient)], finding: lookup('recipient', 'preparedRecipient', 'intentRecipient')},
    {id: 'account', label: 'Paying account', cells: [cell(p.account), cell(i.account), cell(tx?.from), cell(typeof observedTx?.from === 'string' ? observedTx.from : null)], finding: lookup('account', 'preparedSender', 'intentAccount')},
    {id: 'chain', label: 'Chain ID', cells: [cell(String(p.chainId)), cell(String(i.chainId)), cell(tx ? String(tx.chainId) : null), cell(observed ? String(observed.chainId) : null)], finding: lookup('chainId', 'preparedChain', 'intentChain')},
    {id: 'token-in', label: 'Input token', cells: [cell(p.tokenIn), cell(i.tokenIn), cell(prepared?.tokenIn), cell(actual?.tokenIn)], finding: lookup('tokenPair', 'preparedTokens', 'intentTokens')},
    {id: 'token-out', label: 'Output token', cells: [cell(p.tokenOut), cell(i.tokenOut), cell(prepared?.tokenOut), cell(actual?.tokenOut)], finding: lookup('tokenPair', 'preparedTokens', 'intentTokens')},
    {id: 'target', label: 'Router', cells: [cell(p.router, 'Version 2.1.2'), cell('Policy-bound profile'), cell(tx?.to), cell(typeof observedTx?.to === 'string' ? observedTx.to : null)], finding: lookup('preparedTarget')},
    {id: 'reserve', label: 'Remaining reserve', cells: [p.reserveFloorRaw === undefined ? cell('Not required') : amountCell(p.reserveFloorRaw, p.tokenIn, 'Minimum · raw'), cell('No state guarantee'), cell('No reserve guarantee'), cell('Not established', 'No transaction-boundary state')], finding: lookup('reserveFloorRaw')},
    {id: 'gas', label: 'Actual gas cost', cells: [cell(p.maxGasCostWei ?? 'Not required', p.maxGasCostWei === undefined ? undefined : 'Maximum · wei'), cell('Not an actual cost'), cell('Not an actual cost'), cell(actual?.gasCostWei, 'Actual receipt cost · wei')], finding: lookup('maxGasCostWei')}
  ];
  if (p.approvalRequirement) rows.push({id: 'allowance', label: 'Allowance provenance', cells: [cell('Existing Permit2 allowance'), cell('No spending signature'), cell('External prerequisite'), cell('Not established', 'No transaction-boundary allowance')], finding: lookup('approvalRequirement')});
  for (const row of rows) {
    const tr = document.createElement('tr'); tr.dataset.condition = row.id;
    const heading = document.createElement('td'); heading.textContent = row.label; tr.append(heading);
    for (const column of row.cells) {
      const td = document.createElement('td');
      if (column.display) {
        const displayed = document.createElement('span'); displayed.className = 'cell-display'; displayed.textContent = column.display;
        displayed.dataset.decimal = column.decimal; td.append(displayed);
      }
      const text = document.createElement('span'); text.className = 'cell-value'; text.textContent = short(column.value); text.title = column.value;
      td.append(text);
      if (column.note) { const note = document.createElement('small'); note.textContent = column.note; td.append(note); }
      tr.append(td);
    }
    const finding = document.createElement('td');
    if (row.finding) { finding.append(badge(row.finding.result)); finding.title = row.finding.reason; }
    else { finding.textContent = (row.id === 'reserve' && p.reserveFloorRaw === undefined) || (row.id === 'gas' && p.maxGasCostWei === undefined) ? 'Not required' : observed ? 'See checks' : 'Awaiting evidence'; }
    tr.append(finding); table.append(tr);
  }
  set('comparison-note', observed
    ? `Observed amounts are scoped to this receipt and qualified token runtimes. Separate actual-transaction policy: ${reports.outcome.actualPolicyVerdict}. Binding: ${reports.outcome.binding}.`
    : 'Findings are from advisory preflight. There is no observed execution; all actual amounts remain unavailable.');
}

function updateLifecycle(): void {
  const states: Record<string, [boolean, string]> = {
    intent: [!!record, record ? 'Frozen' : 'Not recorded'],
    quote: [!!record?.quote, record?.quote ? 'Retained' : 'Not acquired'],
    preflight: [!!record?.quote, record?.quote && reports ? describe(reports.preflight.decision) : 'Awaiting quote'],
    prepared: [!!record?.prepared, record?.prepared ? 'Exact action retained' : 'Not prepared'],
    execution: [!!record?.registrations.length, record?.registrations.length ? 'Hash registered' : 'Not registered'],
    outcome: [!!record?.executionEvidence, record?.executionEvidence && reports ? reports.outcome.verdict : 'Not observed'],
    evidence: [!!record?.executionEvidence, record?.executionEvidence ? 'Outcome package' : record ? 'Awaiting outcome' : 'Not available']
  };
  for (const node of document.querySelectorAll<HTMLButtonElement>('[data-stage]')) {
    const [available, text] = states[node.dataset.stage!]; node.disabled = !available;
    node.dataset.complete = String(available);
    node.querySelector('small')!.textContent = text;
  }
}

function render(): void {
  const ready = record !== null && reports !== null && feedback !== null;
  document.body.dataset.evaluationComplete = String(ready);
  for (const id of ['download-package', 'download-operation', 'download-record', 'download-feedback']) button(id).disabled = !ready;
  for (const id of ['external-tx-hash', 'execution-file']) input(id).disabled = !ready || (id === 'execution-file' && !record?.registrations.length);
  button('register-transaction').disabled = !ready;
  const executionAssociated = !!record?.registrations.length || !!record?.executionEvidence;
  button('refresh-quote').disabled = !record?.quote || executionAssociated;
  button('refresh-quote').title = executionAssociated ? 'The registered execution keeps its original quote and prepared action. It cannot be refreshed.' : '';
  const quote = record?.quote ? inspectQuote(record.quote) : null;
  button('prepare-action').disabled = !quote?.transaction || !!record?.prepared || executionAssociated;
  button('prepare-action').textContent = record?.prepared ? 'Prepared action retained' : 'Inspect prepared transaction';
  const latest = record?.registrations.at(-1);
  el('replacement-control').hidden = !latest;
  set('revision-label', ready ? `FROZEN · REVISION ${record!.operation.policy.revision}` : `NEW REVISION ${draftRevision}`);
  set('quote-command', 'npm run outcome -- quote outcome-record.json output/quoted');
  set('collect-command', latest ? 'npm run outcome -- collect outcome-record.json output/observed' : 'npm run outcome -- register outcome-record.json 0xHASH output/registered\nnpm run outcome -- collect output/registered/outcome-record.json output/observed');
  set('execution-reference', latest ? `${record!.registrations.length} registration(s) · Latest: ${latest.transactionHash}${latest.replaces ? ` · Replaces ${latest.replaces}` : ''}` : 'No execution reference.');
  updateLifecycle(); renderComparison(); renderOutputComparison();
  if (!ready) {
    set('mode-label', 'No current frozen operation'); set('results-title', 'From instruction to outcome'); set('operation-identity', 'Freeze or import an operation to begin');
    set('preflight-decision', 'NOT EVALUATED'); set('preflight-note', 'A retained quote and prepared action are required for a complete advisory assessment.');
    set('execution-binding', 'NOT PREPARED'); set('binding-note', 'The sender, target, chain, value and exact calldata must match.');
    set('outcome-verdict', 'NOT EVALUATED'); set('verdict-note', 'Execution evidence is required for an observed financial outcome.');
    set('execution-status', 'NOT OBSERVED'); set('protocol-support', 'NOT ASSESSED'); set('evidence-coverage', 'NOT LOADED'); set('observation-finality', 'NOT OBSERVED');
    el('binding-warning').hidden = true;
    for (const id of ['binding-block', 'verdict-block']) delete el(id).dataset.tone;
    listFacts('quote-facts', [['Quote', 'Awaiting a frozen operation and retained quote.']]);
    listFacts('operation-provenance', [['Provenance', 'No current frozen operation.']]);
    for (const id of ['operation-json', 'quote-json', 'prepared-json', 'execution-json', 'assessments-json', 'feedback-json']) set(id, 'No current record.');
    renderChecks('preflight-checks', [], 'No current assessment.'); renderChecks('outcome-checks', [], 'No execution evidence.');
    set('finding-count', 'NO CURRENT RESULT');
    el('outcome-limitations').replaceChildren();
    set('download-status', 'A valid current record is required.');
    return;
  }
  const current = record!, {preflight, outcome} = reports!, {policy, intent} = current.operation;
  const mode = current.executionEvidence?.environment === 'LOCAL_EVM' || current.quote?.source === 'LOCAL_EVM_SIMULATION'
    ? 'ISOLATED LOCAL EVM · LOCAL QUOTER SIMULATION'
    : current.quote?.source === 'UNISWAP_TRADING_API' ? 'RETAINED UNISWAP TRADING API QUOTE'
      : current.quote?.source === 'SYNTHETIC_FIXTURE' || current.executionEvidence?.environment === 'SYNTHETIC_FIXTURE' ? 'SYNTHETIC TEST FIXTURE' : 'LOCALLY RECORDED INSTRUCTIONS';
  set('mode-label', mode); set('results-title', intent.operationId);
  set('operation-identity', `Revision ${intent.revision} · Chain ${intent.chainId} · ${intent.agentId} (supplied label)`);
  set('preflight-decision', describe(preflight.decision));
  set('preflight-note', `Evaluated at ${stamp(current.evaluatedAt)}. Advisory only; no execution authority. Replay does not refresh this assessment.`);
  set('execution-binding', describe(outcome.binding));
  set('binding-note', outcome.binding === 'MATCH' ? 'The observed financial action equals the prepared chain, sender, target, value and exact calldata.'
    : outcome.binding === 'MISMATCH' ? `Observed differences: ${outcome.bindingDifferences.join(', ')}. This execution is not the prepared action.`
      : 'Retain the prepared transaction and collect an observed external execution to compare them.');
  el('binding-block').dataset.tone = outcome.binding === 'MATCH' ? 'pass' : outcome.binding === 'MISMATCH' ? 'violation' : 'unknown';
  set('outcome-verdict', outcome.verdict); el('verdict-block').dataset.tone = outcome.verdict.toLowerCase();
  set('verdict-note', outcome.binding === 'MISMATCH' ? `Unbound execution. Its separate actual-policy finding is ${outcome.actualPolicyVerdict}; the intended operation remains UNKNOWN.`
    : !current.executionEvidence ? 'No execution evidence has been collected. A quote and preflight are not an observed financial outcome.'
      : outcome.verdict === 'PASS' ? 'The supported, matched receipt satisfies all retained policy checks. This is a scoped evidence finding.'
        : outcome.verdict === 'VIOLATION' ? 'The matched execution violated at least one frozen financial instruction.'
          : 'One or more required facts cannot be established from the retained evidence.');
  set('execution-status', outcome.execution); set('protocol-support', outcome.support); set('evidence-coverage', outcome.coverage); set('observation-finality', describe(outcome.observationFinality));
  el('binding-warning').hidden = outcome.binding !== 'MISMATCH';
  set('binding-warning', `Prepared-action MISMATCH: ${outcome.bindingDifferences.join(', ')}. Actual transaction policy = ${outcome.actualPolicyVerdict}. These observations cannot establish completion of the intended operation.`);
  const quotedDisplay = amountCell(quote?.amountOutRaw, quote?.tokenOut, '').display;
  const quoteFacts: Array<[string, string]> = current.quote ? [
    ['Source', describe(current.quote.source)], ['Quote revision', String(current.quote.revision)],
    ['Acquired', stamp(current.quote.acquiredAt)],
    ['Age at evaluation', `${current.evaluatedAt - current.quote.acquiredAt} seconds · Allowed ${policy.quoteMaxAgeSeconds} seconds`],
    ['Quoted output estimate', `${quotedDisplay ? quotedDisplay + ' · ' : ''}${quote?.amountOutRaw ?? 'Unavailable'} raw · not an observed receipt`],
    ['Profile', quote?.supported ? 'Conforming quote structure; deployment and prepared action checked separately' : quote?.reason ?? 'Unsupported quote'],
    ['Prepared digest', current.prepared?.digest ?? 'Not prepared']
  ] : [['Quote', 'Not acquired. Export the frozen operation and use the read-only local client.']];
  listFacts('quote-facts', quoteFacts);
  listFacts('operation-provenance', [
    ['Policy provenance', describe(policy.provenance)], ['Recorded', stamp(policy.createdAt)], ['Expires', stamp(policy.expiresAt)],
    ['Chronology', describe(outcome.chronology)], ['Agent identity', `${intent.agentId} · supplied, unauthenticated label`],
    ['Policy digest', current.operation.policyDigest], ['Intent digest', current.operation.intentDigest],
    ['Token display precision', verifiedDisplayUnits()?.kind === 'PUBLIC_TESTNET'
      ? `USDC 6 decimals · WETH 18 decimals · CAPTURED_PREFLIGHT_PRECISION · profile ${PUBLIC_OUTCOME_PROFILE_REVISION} · not a later execution-block metadata claim`
      : verifiedLocalUnits() ? `18 decimals · LOCAL_SOURCE_RUNTIME_QUALIFIED · ControlledAssets.sol · runtime ${CONTROLLED_TOKEN_RUNTIME}` : 'Unverified; raw units only'],
    ['Evaluator', outcome.evaluatorVersion], ['Execution evidence', outcome.evidenceDigest ?? 'Not collected']
  ]);
  set('operation-json', pretty(current.operation));
  set('quote-json', current.quote ? pretty(current.quote) : 'No retained quote.');
  set('prepared-json', current.prepared ? pretty(current.prepared) : 'No prepared action.');
  set('execution-json', pretty({preflightState: current.preflightState, registrations: current.registrations, executionEvidence: current.executionEvidence}));
  set('assessments-json', pretty(reports));
  set('feedback-json', pretty(feedback));
  renderChecks('preflight-checks', preflight.checks, 'No current assessment.'); renderChecks('outcome-checks', outcome.checks, 'No observed execution findings.');
  set('finding-count', `${preflight.checks.length} PREFLIGHT · ${outcome.checks.length} OUTCOME`);
  const limits = el('outcome-limitations'); limits.replaceChildren();
  for (const text of new Set([...preflight.limitations, ...outcome.limitations])) { const item = document.createElement('li'); item.textContent = text; limits.append(item); }
  set('download-status', current.executionEvidence ? 'Download the evidence and recomputed results for independent offline replay.' : 'The package will preserve this incomplete stage. Its observed outcome remains UNKNOWN.');
}

function populateForm(operation: Operation): void {
  const {policy: p, intent: i} = operation;
  const fields: Record<string, string> = {
    'policy-id': p.policyId, 'chain-id': String(p.chainId), 'quote-max-age': String(p.quoteMaxAgeSeconds),
    'owner-account': p.account, 'owner-recipient': p.recipient, 'token-in': p.tokenIn, 'token-out': p.tokenOut,
    'owner-max-input': p.maxInputRaw, 'owner-min-output': p.minOutputRaw, 'owner-router': p.router,
    'operation-duration': String(p.expiresAt - p.createdAt), 'owner-reserve': p.reserveFloorRaw ?? '0',
    'owner-gas': p.maxGasCostWei ?? '10000000000000000', 'operation-id': i.operationId,
    'agent-id': i.agentId, 'decision-origin': i.decisionOrigin, 'proposed-input': i.amountInRaw,
    'proposed-recipient': i.recipient, 'operation-purpose': i.purpose ?? ''
  };
  // Unknown imported chain IDs remain visible rather than silently selecting Sepolia.
  const chains = el<HTMLSelectElement>('chain-id');
  if (![...chains.options].some(option => option.value === String(p.chainId))) {
    const option = document.createElement('option'); option.value = String(p.chainId); option.textContent = `Imported chain · ${p.chainId}`; chains.append(option);
  }
  for (const [id, text] of Object.entries(fields)) input(id).value = text;
  input('reserve-required').checked = p.reserveFloorRaw !== undefined;
  input('gas-required').checked = p.maxGasCostWei !== undefined;
  input('approval-required').checked = p.approvalRequirement !== undefined;
  el('reserve-fields').hidden = !input('reserve-required').checked;
  el('gas-fields').hidden = !input('gas-required').checked;
}

function clearSelection(): void {
  for (const name of Object.keys(SAMPLES)) button(`sample-${name}`).setAttribute('aria-pressed', 'false');
}
function begin(status: string): number {
  pendingController?.abort(); pendingController = new AbortController();
  sequence++; record = null; reports = null; feedback = null;
  el('operation-error').hidden = true; set('operation-error', ''); clearSelection();
  set('operation-status', status); render(); return sequence;
}
function invalidate(status: string): void {
  if (!editing) { draftRevision = Math.max(draftRevision, frozenRevision + 1); editing = true; }
  begin(status); pendingController?.abort(); pendingController = null;
  set('revision-label', `DRAFT · REVISION ${draftRevision}`);
  set('freeze-help', 'The prior assessment has been cleared. Freeze this new revision before obtaining another quote.');
}
function showError(error: unknown, ticket: number): void {
  if (ticket !== sequence) return;
  record = null; reports = null; feedback = null; pendingController = null;
  if (!editing) { draftRevision = Math.max(draftRevision, frozenRevision + 1); editing = true; }
  render();
  const message = error instanceof Error ? error.message : '';
  const code = /^[A-Z][A-Z0-9_]{2,120}$/.test(message) ? message : 'OUTCOME_IMPORT_OR_EVALUATION_FAILED';
  set('operation-error', `${code}. Current results and downloads have been cleared. Correct the input or import a valid record.`);
  el('operation-error').hidden = false;
  set('operation-status', 'The input could not be validated. No prior result remains active.');
}
async function accept(next: unknown, ticket: number, status: string, fill = true): Promise<void> {
  const validated = await parseOutcomeRecord(next);
  const nextFeedback = await operationFeedback(validated);
  const assessed = nextFeedback.reports;
  if (ticket !== sequence) return;
  record = validated; reports = assessed; feedback = nextFeedback; pendingController = null;
  frozenRevision = Math.max(validated.operation.policy.revision, validated.operation.intent.revision);
  draftRevision = frozenRevision; editing = false;
  if (fill) populateForm(validated.operation);
  input('replacement-hash').checked = false;
  input('external-tx-hash').value = '';
  el<HTMLDetailsElement>('authoring').open = false;
  set('operation-status', status);
  set('freeze-help', 'Editing any instruction clears this assessment and starts a new revision.');
  render();
}
function blank(operation: Operation): OutcomeRecord {
  return {operation, quote: null, prepared: null, preflightState: null, evaluatedAt: now(), registrations: [], executionEvidence: null};
}
async function normalizeImport(text: string, base: OutcomeRecord | null): Promise<OutcomeRecord> {
  const parsed = parseJson(text, MAX_OUTCOME_BYTES);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('OUTCOME_UNRECOGNIZED_IMPORT');
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion === 'aftercheck.outcome-package.v1') return (await replayOutcomePackage(parsed)).record;
  if (obj.schemaVersion === 'aftercheck.operation.v1') return blank(await parseOperation(parsed));
  if (Object.hasOwn(obj, 'operation')) return parseOutcomeRecord(parsed);
  if (obj.schemaVersion === 'aftercheck.quote-evidence.v1') {
    if (!base) throw new TypeError('OUTCOME_QUOTE_REQUIRES_FROZEN_OPERATION');
    if (base.registrations.length || base.executionEvidence) throw new TypeError('OUTCOME_EXECUTION_REFRESH_FORBIDDEN');
    const quote = await parseQuoteEvidence(parsed, base.operation);
    if (base.quote && quote.revision <= base.quote.revision) throw new TypeError('OUTCOME_QUOTE_REVISION_MUST_INCREASE');
    return {...base, quote, prepared: null, preflightState: null, evaluatedAt: quote.acquiredAt, registrations: [], executionEvidence: null};
  }
  if (obj.schemaVersion === 'aftercheck.execution-evidence.v1') {
    if (!base?.registrations.length) throw new TypeError('OUTCOME_EVIDENCE_REQUIRES_REGISTRATION');
    return parseOutcomeRecord({...base, executionEvidence: parsed});
  }
  throw new TypeError('OUTCOME_UNRECOGNIZED_IMPORT');
}

async function readSample(path: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(path, {signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'});
  if (!response.ok || !response.body) throw new Error('OUTCOME_SAMPLE_UNAVAILABLE');
  const contentType = response.headers.get('content-type')?.split(';')[0];
  if (contentType !== 'application/json') throw new TypeError('OUTCOME_SAMPLE_CONTENT_TYPE');
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > MAX_OUTCOME_BYTES) { await reader.cancel(); throw new RangeError('OUTCOME_SAMPLE_SIZE_LIMIT'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const data = new Uint8Array(bytes); let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', {fatal: true}).decode(data);
}

for (const name of Object.keys(SAMPLES) as SampleName[]) {
  button(`sample-${name}`).addEventListener('click', async () => {
    const ticket = begin('Loading and independently recomputing the controlled local execution…');
    const controller = pendingController!;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const text = await readSample(SAMPLES[name], controller.signal);
      if (ticket !== sequence) return;
      await accept(await normalizeImport(text, null), ticket, 'Controlled local EVM example recomputed from its retained record. No live API or RPC call was made.');
      if (ticket === sequence) button(`sample-${name}`).setAttribute('aria-pressed', 'true');
    } catch (error) { showError(error, ticket); }
    finally { clearTimeout(timeout); }
  });
}

async function importFile(id: string): Promise<void> {
  const file = input(id).files?.[0]; if (!file) return;
  const base = record, ticket = begin('Reading the local file and checking its bindings…'); input(id).value = '';
  try {
    if (file.size > MAX_OUTCOME_BYTES) throw new RangeError('OUTCOME_IMPORT_SIZE_LIMIT');
    const text = await file.text(); if (ticket !== sequence) return;
    const next = await normalizeImport(text, base);
    if (id === 'execution-file' && (!base ||
      next.operation.policyDigest !== base.operation.policyDigest || next.operation.intentDigest !== base.operation.intentDigest ||
      next.quote?.digest !== base.quote?.digest || next.prepared?.digest !== base.prepared?.digest ||
      next.registrations.at(-1)?.transactionHash !== base.registrations.at(-1)?.transactionHash)) {
      throw new TypeError('OUTCOME_EXECUTION_IMPORT_BINDING_MISMATCH');
    }
    await accept(next, ticket, 'Imported and independently recomputed. Quote freshness and state reflect the retained evaluation time.');
  } catch (error) {
    if (error instanceof Error && error.message === 'OUTCOME_EXECUTION_REFRESH_FORBIDDEN' && base) {
      await accept(base, ticket, 'Quote refresh refused. The existing external transaction association and evidence remain available.');
      if (ticket === sequence) {
        set('operation-error', 'OUTCOME_EXECUTION_REFRESH_FORBIDDEN. This execution remains bound to its original quote and prepared action.');
        el('operation-error').hidden = false;
      }
    } else showError(error, ticket);
  }
}
input('operation-file').addEventListener('change', () => { void importFile('operation-file'); });
input('execution-file').addEventListener('change', () => { void importFile('execution-file'); });

el('operation-form').addEventListener('input', () => {
  el('reserve-fields').hidden = !input('reserve-required').checked;
  el('gas-fields').hidden = !input('gas-required').checked;
  invalidate('Instructions edited. Freeze a new revision to continue; prior quote, preparation and results are no longer active.');
});
el('operation-form').addEventListener('submit', async event => {
  event.preventDefault();
  const ticket = begin('Freezing the owner policy and agent proposal…');
  try {
    const time = now(), chainId = integerField('chain-id', 2_147_483_647);
    const expiresAt = time + integerField('operation-duration', 31_536_000);
    const policy = {
      schemaVersion: 'aftercheck.outcome-policy.v1', policyId: value('policy-id'), revision: draftRevision,
      provenance: 'RECORDED_PROSPECTIVELY_LOCAL', chainId, account: value('owner-account'), recipient: value('owner-recipient'),
      tokenIn: value('token-in'), tokenOut: value('token-out'), maxInputRaw: value('owner-max-input'), minOutputRaw: value('owner-min-output'),
      profileId: OUTCOME_PROFILE, router: value('owner-router'), quoteMaxAgeSeconds: integerField('quote-max-age', 3600), createdAt: time, expiresAt,
      ...(input('reserve-required').checked ? {reserveFloorRaw: value('owner-reserve')} : {}),
      ...(input('gas-required').checked ? {maxGasCostWei: value('owner-gas')} : {}),
      ...(input('approval-required').checked ? {approvalRequirement: 'EXISTING_PERMIT2_ALLOWANCE'} : {})
    };
    const proposal = {
      schemaVersion: 'aftercheck.agent-intent.v1', operationId: value('operation-id'), revision: draftRevision,
      agentId: value('agent-id'), decisionOrigin: value('decision-origin'), chainId, account: value('owner-account'),
      recipient: value('proposed-recipient'), tokenIn: value('token-in'), tokenOut: value('token-out'), amountInRaw: value('proposed-input'),
      createdAt: time, expiresAt, ...(value('operation-purpose') ? {purpose: value('operation-purpose')} : {})
    };
    const operation = await createIntent(policy, proposal);
    await accept(blank(operation), ticket, 'Instructions frozen locally. Download the operation for quote acquisition; no transaction has been prepared or executed.');
  } catch (error) { showError(error, ticket); }
});
button('new-operation').addEventListener('click', () => {
  invalidate('Create a new revision below, then freeze it before acquiring a quote.');
  el<HTMLDetailsElement>('authoring').open = true;
  el('authoring').scrollIntoView({block: 'start'}); input('policy-id').focus({preventScroll: true});
});

button('refresh-quote').addEventListener('click', async () => {
  if (!record) return;
  if (record.registrations.length || record.executionEvidence) {
    set('operation-status', 'Quote refresh refused. The registered execution retains its original action and evidence.'); return;
  }
  const base = record, ticket = begin('Clearing the retained quote and its dependent action and observations…');
  try { await accept(blank(base.operation), ticket, 'Quote refresh started before execution registration. The previous quote and prepared action are no longer active. Run the local quote command and import the new record. Use the local operation journal to retain the complete revision history.', false); }
  catch (error) { showError(error, ticket); }
});
button('prepare-action').addEventListener('click', async () => {
  if (!record?.quote) return;
  const base = record, quote = base.quote!, view = inspectQuote(quote);
  if (!view.transaction) return;
  const ticket = begin('Binding the exact retained transaction to the frozen quote and intent…');
  try {
    const time = now(); const prepared = await prepareExecution(base.operation, quote, view.transaction, time);
    await accept({...base, prepared, evaluatedAt: time, registrations: [], executionEvidence: null}, ticket, 'Exact prepared action retained and evaluated at the current local time. No signing or execution occurred.', false);
  } catch (error) { showError(error, ticket); }
});
button('register-transaction').addEventListener('click', async () => {
  if (!record) return;
  const base = record, hash = value('external-tx-hash'), latest = base.registrations.at(-1);
  const replaces = input('replacement-hash').checked ? latest?.transactionHash ?? null : null;
  const ticket = begin('Binding an external transaction reference to this operation…');
  try {
    const registrations = await registerExecution(base.operation, base.prepared, hash, now(), base.registrations, replaces);
    const unchanged = registrations.at(-1)?.transactionHash === latest?.transactionHash;
    await accept({...base, registrations, executionEvidence: unchanged ? base.executionEvidence : null}, ticket, 'External hash registered. Download the working record for collection; registration does not prove execution.', false);
  } catch (error) { showError(error, ticket); }
});

function download(filename: string, content: unknown): void {
  const blob = new Blob([canonicalJson(content) + '\n'], {type: 'application/json'});
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.hidden = true; document.body.append(anchor);
  anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
button('download-operation').addEventListener('click', () => {
  if (record) { download('operation.json', record.operation); set('download-status', 'Frozen operation downloaded. The API key belongs only in your local environment.'); }
});
button('download-record').addEventListener('click', () => {
  if (record) { download('outcome-record.json', record); set('download-status', 'Working record downloaded for local collection or later import.'); }
});
button('download-feedback').addEventListener('click', () => {
  if (record && feedback) {
    download('operation-feedback.json', feedback);
    set('download-status', 'Structured feedback downloaded for the captured operation. It grants no execution or reservation authority.');
  }
});
button('download-package').addEventListener('click', async () => {
  if (!record) return;
  const current = record, ticket = sequence; button('download-package').disabled = true; button('download-package').setAttribute('aria-busy', 'true');
  try {
    const packaged = await exportOutcomePackage(current);
    if (ticket !== sequence || current !== record) return;
    download('outcome-package.json', packaged);
    set('download-status', 'Outcome Package downloaded. Replay recomputes these captured findings without API or RPC access.');
  } catch (error) { showError(error, ticket); }
  finally {
    button('download-package').removeAttribute('aria-busy');
    if (ticket === sequence) button('download-package').disabled = record === null;
  }
});

const stageTargets: Record<string, string> = {intent: 'authoring', quote: 'quote-section', preflight: 'checks-section', prepared: 'quote-section', execution: 'execution-section', outcome: 'operation-results', evidence: 'evidence-section'};
for (const node of document.querySelectorAll<HTMLButtonElement>('[data-stage]')) node.addEventListener('click', () => {
  const target = el(stageTargets[node.dataset.stage!]);
  if (target instanceof HTMLDetailsElement) target.open = true;
  target.scrollIntoView({block: 'start'});
});
render();
document.body.dataset.ready = 'true';
