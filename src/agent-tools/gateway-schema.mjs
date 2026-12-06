import {GATEWAY_PREPARATION_SCHEMA, GATEWAY_SOURCE} from '../gateway-preparation.ts';
// Reused by the canonical tool schema. Bounds on uint256 and complete action
// semantics remain runtime checks; JSON Schema alone never grants admission.
const object = (properties) => ({type:'object', properties,
  required:Object.keys(properties), additionalProperties:false});
const hash = {type:'string', pattern:'^0x[0-9a-f]{64}$', minLength:66, maxLength:66};
const addr = {type:'string', pattern:'^0x[0-9a-f]{40}$', minLength:42, maxLength:42};
const ident = {type:'string', pattern:'^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$', minLength:1, maxLength:96};
const raw = {type:'string', pattern:'^(0|[1-9][0-9]{0,77})$', minLength:1, maxLength:78};
const positive = {type:'string', pattern:'^[1-9][0-9]{0,77}$', minLength:1, maxLength:78};
const hexQuantity = {type:'string', pattern:'^0x(0|[1-9a-f][0-9a-f]{0,63})$', minLength:3, maxLength:66};
export const gatewayPreparationJsonSchema = object({
  schemaVersion:{const:GATEWAY_PREPARATION_SCHEMA}, captureId:ident,
  source:object(Object.fromEntries(Object.entries(GATEWAY_SOURCE).map(([k,v])=>[k,{const:v}]))),
  operationId:ident, policyDigest:hash, intentDigest:hash,
  environment:object({schemaVersion:{const:'aftercheck.environment.v1'},kind:{const:'LOCAL_EVM'},chainId:{const:31337},
    genesisHash:hash,instanceId:ident,forkOrigin:{const:null}}),
  capturedAt:{type:'integer',minimum:0,maximum:253402300799},
  quote:object({block:object({hash,number:hexQuantity,timestamp:hexQuantity}),
    tokenIn:object({address:addr,decimals:{const:18}}),tokenOut:object({address:addr,decimals:{const:18}}),
    amountInRaw:positive,amountOutRaw:positive,pool:addr,fee:{enum:[100,500,3000,10000]},
    slippageBps:{type:'integer',minimum:0,maximum:10000},deadline:positive}),
  transaction:object({chainId:{const:31337},from:addr,to:addr,value:raw,
    data:{type:'string',pattern:'^0x(?:[0-9a-f]{2}){1,2048}$',minLength:4,maxLength:4098}}),digest:hash
});
