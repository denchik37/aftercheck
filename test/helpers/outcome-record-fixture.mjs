import {readFile} from 'node:fs/promises';
import {createIntent, recordQuote, prepareExecution, registerExecution, outcomeDigest} from '../../src/outcome-contracts.ts';

const read = async url => JSON.parse(await readFile(url, 'utf8'));
/** Genuine retained local-EVM cases. Temporary harness fallback is for development. */
export async function loadRecord(name = 'accepted') {
  const canonical = new URL(`../../examples/outcomes/${name}/outcome-record.json`, import.meta.url);
  try {return await read(canonical);} catch (error) {if (error.code !== 'ENOENT') throw error;}
  const base = new URL(`../../scripts/outcome-local-evm/output/cases/${name}/`, import.meta.url);
  const [operation, quote, prepared, preflightState, preflight, reference, executionEvidence] = await Promise.all([
    'operation-before-quote.json', 'quote-before-send.json', 'prepared-before-send.json', 'preflight-state-before-send.json',
    'preflight-before-send.json', 'execution-reference.json', 'execution-evidence.json'
  ].map(file => read(new URL(file, base))));
  return {operation, quote, prepared, preflightState, evaluatedAt: preflight.evaluatedAt, registrations: [reference], executionEvidence};
}
export async function loadExpectations(name = 'accepted') {
  try {return await read(new URL(`../../examples/outcomes/${name}/independent-expectations.json`, import.meta.url));}
  catch (error) {if (error.code !== 'ENOENT') throw error;}
  return read(new URL(`../../scripts/outcome-local-evm/output/cases/${name}/independent-expectations.json`, import.meta.url));
}
export async function reseal(input) {
  const {digest, ...payload} = structuredClone(input);
  return {...payload, digest: await outcomeDigest(payload)};
}
/** Explicit test mutation; no rewritten policy is presented as original consent. */
export async function rewriteRecord(original, changes = {}) {
  const source = structuredClone(original);
  const policy = {...source.operation.policy, ...changes.policy};
  const {policyId, policyDigest, ...oldProposal} = source.operation.intent;
  const proposal = {...oldProposal, ...changes.intent};
  const operation = await createIntent(policy, proposal);
  const quote = source.quote === null ? null : await recordQuote(operation, {
    revision: source.quote.revision, acquiredAt: changes.quoteTime ?? source.quote.acquiredAt,
    source: source.quote.source, requestText: source.quote.requestText, responseText: source.quote.responseText,
    ...changes.quote
  });
  const prepared = source.prepared === null ? null : await prepareExecution(operation, quote,
    changes.preparedTransaction ?? source.prepared.transaction, changes.preparedTime ?? source.prepared.preparedAt);
  const previous = source.registrations.at(-1);
  const registrations = previous ? await registerExecution(operation, prepared, previous.transactionHash,
    changes.referenceTime ?? Math.max(previous.registeredAt, operation.intent.createdAt, prepared?.preparedAt ?? 0)) : [];
  return {operation, quote, prepared, preflightState: changes.preflightState === undefined ? source.preflightState : changes.preflightState,
    evaluatedAt: changes.evaluatedAt ?? source.evaluatedAt, registrations, executionEvidence: changes.executionEvidence === undefined ? source.executionEvidence : changes.executionEvidence};
}
