import type {QualifiedDeployment} from './outcome-reconcile.ts';

/** Trusted evaluator registry. Imported packages cannot add runtime qualifications. */
export const QUALIFIED_OUTCOME_DEPLOYMENTS: readonly QualifiedDeployment[] = [{
  "chainId": 31337,
  "router": "0xdc64a140aa3e981100a9beca4e685f962f0cf6c9",
  "factory": "0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0",
  "permit2": "0xcf7ed3acca5a467e9e704c703e8d87f634fb0fc9",
  "tokenIn": "0x5fbdb2315678afecb367f032d93f642f64180aa3",
  "tokenOut": "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512",
  "pool": "0x0dac8fca3592681792d9f47aa621f42b2a847fc7",
  "fee": 3000,
  "profileId": "uniswap-universal-router-2.1.2-v3-single-exact-in",
  "environment": "LOCAL_EVM",
  "runtimeHashes": {
    "router": "0x94785211717a7af79c4d63c877b3fe2e36b4b3b81a22a0f06dd321f5f0bf4f3b",
    "factory": "0xe17cd35f3cd404c82eca81b97f6dba87c57ce18c7a3d3fa96623983c45837ac4",
    "permit2": "0xf578fda2d594228f0b1e63acfd5c6f4c6ee88e4c167f7e39600eceee636ebad9",
    "tokenIn": "0x1800a7cdac5f13cef7268a967e03e1cff17d72779cf38ab29ef178c3a8b0ac15",
    "tokenOut": "0x1800a7cdac5f13cef7268a967e03e1cff17d72779cf38ab29ef178c3a8b0ac15",
    "pool": "0x2b85506a41fa3fb65505a5ce32fc8e1870138644aea7b8ca1260467cf2a5b3b2"
  }
}];

for(const deployment of QUALIFIED_OUTCOME_DEPLOYMENTS){Object.freeze(deployment.runtimeHashes);Object.freeze(deployment);}
Object.freeze(QUALIFIED_OUTCOME_DEPLOYMENTS);

export function qualifiedOutcomeDeployment(chainId: number, router: string): QualifiedDeployment | null {
  return QUALIFIED_OUTCOME_DEPLOYMENTS.find(item => item.chainId === chainId && item.router === router.toLowerCase()) ?? null;
}

export const SEPOLIA_CANDIDATE = Object.freeze({chainId:11155111,router:'0x7e4f6c5e954da5c61b3423d81e2277431ac043f3',factory:'0x0227628f3f023bb0b980b67d528571c95c6dac1c',permit2:'0x000000000022d473030f116ddee9f6b43ac78ba3',routerVersion:'2.1.2',qualification:'DOCUMENTED_ADDRESS_ONLY'});
