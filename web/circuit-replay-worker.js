// Dedicated bounded worker. The imported graph has no networking or storage capability.
import {replayCircuitPackage} from './circuit-assets/circuit-package.js';
self.onmessage = async event => {
  const {id, input, task} = event.data ?? {};
  if (task === 'ready') {self.postMessage({id, ok:true, result:{ready:true}});return;}
  try {
    if (task !== 'replay' || typeof input !== 'string' || new TextEncoder().encode(input).byteLength > 2_000_000) throw new Error('CIRCUIT_PACKAGE_LIMIT');
    const result = await replayCircuitPackage(input);
    self.postMessage({id,ok:true,result});
  } catch (error) {
    const code = /^CIRCUIT_[A-Z0-9_]{1,100}$/.test(error?.message ?? '') ? error.message : 'CIRCUIT_PACKAGE_REJECTED';
    self.postMessage({id,ok:false,error:code});
  }
};
