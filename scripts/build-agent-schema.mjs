// Additive native-preparation schema generated from the same bounded envelope
// used by the runtime. Existing seven-tool v1 request shapes stay unchanged.
import {readFile, writeFile} from 'node:fs/promises';
import {GATEWAY_PREPARATION_MODE} from '../src/gateway-preparation.ts';
import {gatewayPreparationJsonSchema} from '../src/agent-tools/gateway-schema.mjs';
const path = new URL('../src/agent-tools/schemas.json', import.meta.url);
const original = await readFile(path, 'utf8'), schema = JSON.parse(original);
const existing = schema.tools.propose_swap.inputSchema;
const legacy = structuredClone(existing.oneOf?.[0] ?? existing);
const native = structuredClone(legacy);
native.properties.preparation = {const:GATEWAY_PREPARATION_MODE};
native.properties.externalPreparation = gatewayPreparationJsonSchema;
native.required.push('externalPreparation');
const proposal = {type:'object',properties:{...legacy.properties,
  preparation:{type:'string',enum:['DEFAULT','OWNER_FLOOR',GATEWAY_PREPARATION_MODE]},
  externalPreparation:gatewayPreparationJsonSchema},required:legacy.required,additionalProperties:false,oneOf:[legacy,native]};
schema.tools.propose_swap.inputSchema = proposal;
schema.request.oneOf.find(v => v.properties.tool.const === 'propose_swap').properties.arguments = proposal;
schema.tools.propose_swap.description = 'Prepare the assigned fixed-size operation using DEFAULT or OWNER_FLOOR. After capability negotiation, NATIVE_GATEWAY_V1 imports a complete bounded externalPreparation envelope without rewriting its bytes. The same financial authority independently assesses all paths. Recording a preparation is not a reservation or execution permission. Never automatically retry uncertain mutations.';
const output = JSON.stringify(schema, null, 2) + '\n';
if (process.argv.includes('--check')) {if (original !== output) throw new Error('AGENT_SCHEMA_STALE');}
else await writeFile(path, output);
