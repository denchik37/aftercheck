// Trusted owner startup paths only. No path, RPC URL, account or signing option
// is accepted from a tool response or an agent request.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readPrivateJson} from '../../scripts/control-tower/session.mjs';
import {invokeAgentTool} from '../../src/agent-tools/runtime.mjs';
import {captureGatewayPreparation} from './capture.mjs';

export async function captureAssignedGatewayPreparation(configFile, {slippageBps = 300} = {}) {
  const path = resolve(configFile);
  const mandate = await invokeAgentTool(path, {schemaVersion:'aftercheck.agent-tool-request.v1', tool:'get_mandate', arguments:{}});
  if (mandate.status !== 'CURRENT' || mandate.executionAuthorized !== false) throw new Error('GATEWAY_CURRENT_MANDATE_REQUIRED');
  const binding = await readPrivateJson(path, 200_000);
  if (binding.operationId !== mandate.operationId || binding.actorId !== mandate.actorId) throw new Error('GATEWAY_ASSIGNMENT_CONFLICT');
  const operation = {policy: mandate.data.ownerPolicy, intent: mandate.data.intent,
    policyDigest: mandate.data.policyDigest, intentDigest: mandate.data.intentDigest};
  return captureGatewayPreparation(binding.configuration, operation, {slippageBps});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [flag, configFile, slipFlag, bps, ...extra] = process.argv.slice(2);
    if (flag !== '--config' || !configFile || slipFlag !== '--slippage-bps' || !/^(?:0|[1-9][0-9]{0,4})$/.test(bps ?? '') || extra.length)
      throw new Error('GATEWAY_CAPTURE_USAGE');
    const result = await captureAssignedGatewayPreparation(configFile, {slippageBps: Number(bps)});
    const text = JSON.stringify(result);
    if (Buffer.byteLength(text) > 1_000_000) throw new Error('GATEWAY_CAPTURE_RESPONSE_LIMIT');
    process.stdout.write(text + '\n');
  } catch (error) {
    process.stderr.write((/^GATEWAY_[A-Z0-9_]{1,90}$/.test(error.message) ? error.message : 'GATEWAY_CAPTURE_UNAVAILABLE') + '\n');
    process.exitCode = 1;
  }
}
