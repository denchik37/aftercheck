// Disposable harness setup only. A first V3 mint performs additional oracle
// storage work if inclusion crosses a second after gas estimation. Retain the
// actual three-branch regression in capital-setup-gas.test.mjs; do not retry a
// failed transaction or change the gas policy of a verified swap.
export const LOCAL_LIQUIDITY_SETUP_GAS_LIMIT = 1_000_000n;
