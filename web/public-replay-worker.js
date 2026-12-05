import {replayPublicPackage, deriveDisplay} from './demo-assets/public-demo.js';

// The worker has no acquisition or mutation interface. All inputs are retained
// text; the shared engines own parsing, report checks and financial arithmetic.
self.onmessage = async event => {
  const request = event.data;
  try {
    if (!request || !['replay','checkpoint'].includes(request.task) || typeof request.input !== 'string' ||
        new TextEncoder().encode(request.input).byteLength > 8_000_000) throw new Error('PUBLIC_PACKAGE_LIMIT');
    if (request.task === 'checkpoint' && (!Number.isSafeInteger(request.sequence) || request.sequence < 1 || request.sequence > 512)) throw new Error('PUBLIC_CHECKPOINT_INVALID');
    const result = request.task === 'replay' ? await replayPublicPackage(request.input) : await deriveDisplay(request.input, request.sequence);
    self.postMessage({id:request.id,ok:true,result});
  } catch (error) {
    const code = /^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message) ? error.message : 'PACKAGE_REJECTED';
    self.postMessage({id:request?.id,ok:false,error:code});
  }
};
