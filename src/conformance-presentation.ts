/** Isolated F4-ready presentation projection; never an admission or financial engine. */
import type {ConformanceReport, ConformanceFinding} from './conformance-contracts.ts';
import {immutable} from './outcome-contracts.ts';

const provenanceLabels={RETAINED_TRADING_API:'Retained Trading API observation',FRESH_TRADING_API:'New on-demand Trading API observation',CONTROLLED_EVM:'Retained controlled local EVM observation',SYNTHETIC_FIXTURE:'Explicitly synthetic test observation'};
const utc=(n:number|null)=>n===null?'Unavailable':new Date(n*1000).toISOString();
const show=(v:string|null)=>v===null?'Unavailable':v;
export function compatibilityView(report:ConformanceReport){
  return immutable({schemaVersion:'aftercheck.compatibility-view.v1',reportDigest:report.digest,
    title:'Integration compatibility',provenance:provenanceLabels[report.evidenceScope.provenance],environment:report.evidenceScope.environment,chainId:report.evidenceScope.chainId,
    baselineProfile:report.baselineProfileRevision,observedProfile:report.observedProfileRevision,
    dimensions:[{name:'Transport',status:report.transport.status},{name:'Acquisition',status:report.acquisition.status},{name:'Semantics',status:report.semantic.status},{name:'Baseline comparison',status:report.comparison.status},{name:'Freshness',status:report.freshness.status},{name:'Evidence coverage',status:report.evidenceScope.coverage}],
    observedAt:utc(report.freshness.observedAt),comparedAt:utc(report.freshness.evaluatedAt),freshnessWindowSeconds:report.freshness.maxAgeSeconds,historical:report.freshness.historical,
    originalF1:{preflight:report.f1.preflight.decision,binding:report.f1.outcome.binding,execution:report.f1.outcome.execution,policyVerdict:report.f1.outcome.verdict,finality:report.f1.outcome.observationFinality,evaluatedAt:utc(report.f1.preflight.evaluatedAt),outcomeAcquiredAt:utc(report.f1.outcomeAcquiredAt)},
    findings:report.findings,limitations:report.limitations,executionAuthority:report.executionAuthority,currentOperationAdmission:report.currentOperationAdmission,admission:'Every later operation requires current F1 verification. This report grants no execution authority.'});
}
export type CompatibilityView = ReturnType<typeof compatibilityView>;
// Render evidence as text, including request IDs from an untrusted upstream.
// Escaping HTML alone does not stop Markdown image/link or code-fence syntax.
const md=(s:unknown)=>String(s).replace(/[\\`*_{}\[\]()!#+.\-|]/g,'\\$&').replace(/[\r\n]/g,' ').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function renderConformanceMarkdown(report:ConformanceReport):string{
  const v=compatibilityView(report);
  return [
    '# Aftercheck — Integration compatibility','',`**${v.provenance}.** ${v.environment}; chain ${v.chainId}.`,'',
    '| Dimension | Result |','|---|---|',...v.dimensions.map(d=>`| ${md(d.name)} | ${md(d.status)} |`),'',
    `Baseline: \`${v.baselineProfile}\`. Observed profile: \`${show(v.observedProfile)}\`.`,
    `Observed: ${v.observedAt}. Compared: ${v.comparedAt}. Freshness window: ${v.freshnessWindowSeconds} seconds.`,
    `Historical source: ${v.historical?'yes':'no — new acquisition recorded by the local producer'}.`,
    '',v.admission,'',
    '## Original F1 interpretation','',
    `Captured preflight: **${v.originalF1.preflight}** at ${v.originalF1.evaluatedAt}.`,
    `Binding: ${v.originalF1.binding}; execution: ${v.originalF1.execution}; financial verdict: **${v.originalF1.policyVerdict}**; finality: **${v.originalF1.finality}**.`,
    `Outcome evidence collected: ${v.originalF1.outcomeAcquiredAt}. The preflight time and outcome collection are separate observations. Monitor freshness does not amend them.`,'',
    '## Findings and next actions','',
    ...v.findings.flatMap(f=>[
      `### ${md(f.code)}`,'',`${f.severity} · ${f.scope} · ${md(f.invariant)}`,'',md(f.message),'',
      `Expected: ${md(show(f.expected))}. Observed: ${md(show(f.actual))}.`,'',`**Next action:** ${md(f.action)}`,'',
      `Requalification required: ${f.requalificationRequired?'yes':'no'}. Fresh operation verification required: ${f.freshOperationVerificationRequired?'yes':'no'}.`,
      `Evidence: ${f.evidenceRefs.map(md).join('; ')}.`,'']),
    '## Evidence scope','',`Source identity: \`${report.evidenceScope.sourceDigest}\`.`,
    `Source revision: \`${show(report.evidenceScope.sourceSha)}\`. Runtime block: \`${show(report.evidenceScope.runtimeBlockHash)}\`.`,
    `Recorded API endpoints: ${report.evidenceScope.endpoints.join(', ')||'none'}. Request count: ${report.evidenceScope.requestCount??'not retained; no count inferred'}.`,
    `Report identity: \`${report.digest}\`.`,
    '', '## Limits','',...v.limitations.map(x=>`- ${md(x)}`),''].join('\n');
}
const html=(s:unknown)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const severityClass=(f:ConformanceFinding)=>f.severity==='ERROR'?'error':f.severity==='WARNING'?'warning':'info';
/** Self-contained local HTML, no script/network/fonts or imported URLs. */
export function renderConformanceHtml(report:ConformanceReport):string{
  const v=compatibilityView(report);
  const finding=(f:ConformanceFinding)=>`<article class="finding ${severityClass(f)}"><div class="eyebrow">${html(f.scope)} · ${html(f.severity)}</div><h3>${html(f.code)}</h3><p>${html(f.message)}</p><dl><dt>Invariant</dt><dd>${html(f.invariant)}</dd><dt>Expected</dt><dd>${html(show(f.expected))}</dd><dt>Observed</dt><dd>${html(show(f.actual))}</dd></dl><p class="action"><strong>Next action</strong> ${html(f.action)}</p><details><summary>Evidence and follow-up scope</summary><p>${f.evidenceRefs.map(html).join('<br>')}</p><p>Requalification: ${f.requalificationRequired?'required':'not required by this finding'}. Fresh per-operation verification: ${f.freshOperationVerificationRequired?'required':'not applicable'}.</p></details></article>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; img-src 'none'"><title>Aftercheck — Integration compatibility</title>
<style>
:root{color-scheme:light;--ink:#172a38;--muted:#546674;--line:#d5dfe6;--paper:#f3f6f7;--navy:#112c3c;--teal:#086c70}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,sans-serif}header{background:var(--navy);color:#fff;padding:42px max(24px,calc((100vw - 1120px)/2)) 36px}.eyebrow{font-size:.77rem;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:var(--muted)}header .eyebrow{color:#90d7d2}h1{font-size:clamp(2rem,4vw,3rem);line-height:1.15;letter-spacing:-.03em;margin:10px 0 14px}header p{max-width:78ch;margin:0;color:#d9e7ed}.source{display:inline-block;margin-top:22px;border:1px solid #587b8c;padding:6px 12px;border-radius:4px;font-weight:600}main{max-width:1168px;margin:auto;padding:28px 24px 60px}.notice{border-left:4px solid var(--teal);background:#e2f1f0;padding:16px 20px;margin-bottom:24px}.dimensions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.dimension{background:white;border:1px solid var(--line);border-radius:8px;padding:18px}.dimension strong{display:block;font-size:1.02rem;word-break:break-word;margin-top:8px}section{margin-top:32px}h2{font-size:1.5rem;line-height:1.3;margin:0 0 16px}.context,.history{background:#fff;border:1px solid var(--line);border-radius:8px;padding:22px;margin-top:18px}.context dl,.history dl,.finding dl{display:grid;grid-template-columns:minmax(120px,1fr) minmax(0,4fr);gap:8px 18px;margin:12px 0}dt{font-weight:600;color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}code,.mono{font:13px/1.6 ui-monospace,monospace;overflow-wrap:anywhere}.findings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.finding{background:#fff;border:1px solid var(--line);border-top:4px solid #4f818d;border-radius:6px;padding:20px;min-width:0}.finding.error{border-top-color:#bd433d}.finding.warning{border-top-color:#b7831c}h3{font-size:1rem;overflow-wrap:anywhere;line-height:1.4;margin:8px 0 12px}.finding p{margin:12px 0}.action{background:#f1f6f8;padding:12px}.action strong{display:block}details{border-top:1px solid var(--line);padding-top:12px;font-size:.88rem;overflow-wrap:anywhere}summary{cursor:pointer;font-weight:650}a{color:var(--teal);font-weight:650}footer{margin-top:32px;font-size:.9rem;color:var(--muted);overflow-wrap:anywhere}.limits li{margin-bottom:10px}@media(max-width:740px){header{padding:28px 20px}main{padding:20px 16px}.dimensions{grid-template-columns:repeat(2,minmax(0,1fr))}.findings{grid-template-columns:1fr}.context dl,.history dl,.finding dl{grid-template-columns:1fr;gap:3px}dd{margin-bottom:10px}}@media print{body{background:#fff}header{background:#fff;color:#172a38}header p,header .eyebrow{color:#172a38}.finding{break-inside:avoid}.findings{display:block}.finding{margin:12px 0}}
</style></head><body><header><div class="eyebrow">Aftercheck · Compatibility evidence</div><h1>Integration compatibility</h1><p>Understand what changed in a reviewed Uniswap integration, what the evidence establishes, and what to do next.</p><div class="source" data-testid="provenance">${html(v.provenance)}</div></header>
<main><div class="notice" data-testid="authority">${html(v.admission)}</div><div class="dimensions">${v.dimensions.map(d=>`<div class="dimension"><span class="eyebrow">${html(d.name)}</span><strong data-testid="dimension-${html(d.name.toLowerCase().replaceAll(' ','-'))}">${html(d.status)}</strong></div>`).join('')}</div>
<div class="context"><h2>Observation context</h2><dl><dt>Environment</dt><dd>${html(v.environment)} · chain ${v.chainId}</dd><dt>Baseline profile</dt><dd class="mono">${html(v.baselineProfile)}</dd><dt>Observed profile</dt><dd class="mono">${html(show(v.observedProfile))}</dd><dt>Observed at</dt><dd>${html(v.observedAt)}</dd><dt>Compared at</dt><dd>${html(v.comparedAt)} · window ${v.freshnessWindowSeconds}s</dd><dt>Source status</dt><dd>${v.historical?'Historical retained source; no new API acquisition is claimed.':'New on-demand acquisition recorded by the local producer.'}</dd><dt>Preparation</dt><dd>${html(report.acquisition.mode)}</dd></dl></div>
<section class="history"><h2>Original F1 interpretation</h2><p>The original financial reports remain unchanged. Preflight evaluated: ${html(v.originalF1.evaluatedAt)}. Outcome evidence collected: ${html(v.originalF1.outcomeAcquiredAt)}.</p><dl><dt>Preflight</dt><dd data-testid="f1-preflight">${html(v.originalF1.preflight)}</dd><dt>Call binding</dt><dd>${html(v.originalF1.binding)}</dd><dt>Execution</dt><dd>${html(v.originalF1.execution)}</dd><dt>Policy verdict</dt><dd data-testid="f1-verdict">${html(v.originalF1.policyVerdict)}</dd><dt>Finality</dt><dd data-testid="f1-finality">${html(v.originalF1.finality)}</dd></dl></section>
<section><h2>Findings and next actions</h2><div class="findings">${v.findings.map(finding).join('')}</div></section>
<section class="context"><h2>Portable evidence</h2><p><a href="conformance-package.json" download>Download the complete replay package</a> · <a href="conformance.json" download>Machine-readable report</a> · <a href="compatibility.md" download>Markdown report</a></p><p>Replay recomputes findings from the original retained inputs, with networking disabled. Supplied verdicts and imported qualifications are not trusted.</p><dl><dt>API endpoints</dt><dd>${html(report.evidenceScope.endpoints.join(', ')||'None')}</dd><dt>Recorded requests</dt><dd>${report.evidenceScope.requestCount??'Unavailable; no count inferred'}</dd><dt>Runtime block</dt><dd class="mono">${html(show(report.evidenceScope.runtimeBlockHash))}</dd><dt>Source revision</dt><dd class="mono">${html(show(report.evidenceScope.sourceSha))}</dd><dt>Source identity</dt><dd class="mono">${html(report.evidenceScope.sourceDigest)}</dd></dl></section>
<section><h2>Scope and limitations</h2><ul class="limits">${v.limitations.map(x=>`<li>${html(x)}</li>`).join('')}</ul></section><footer>Report ${html(v.reportDigest)}<br>Deterministic local report. This page loads no scripts, remote assets, wallet integrations or network APIs.</footer></main></body></html>\n`;
}
