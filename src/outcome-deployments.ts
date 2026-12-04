import type {QualifiedDeployment} from './outcome-reconcile.ts';
import {PUBLIC_OUTCOME_PROFILE_REVISION, PUBLIC_OUTCOME_PROFILE_REVISION_100, USDC_PROXY_IMPLEMENTATION_SLOT} from './outcome-token-boundary.ts';

/** Trusted evaluator registry. Imported packages cannot add runtime qualifications. */
const deployments: QualifiedDeployment[] = [{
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
}, {
  chainId: 11155111,
  router: '0x7e4f6c5e954da5c61b3423d81e2277431ac043f3',
  factory: '0x0227628f3f023bb0b980b67d528571c95c6dac1c',
  permit2: '0x000000000022d473030f116ddee9f6b43ac78ba3',
  tokenIn: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
  tokenOut: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14',
  pool: '0x3289680dd4d6c10bb19b899729cda5eef58aeff1',
  fee: 500,
  profileId: 'uniswap-universal-router-2.1.2-v3-single-exact-in',
  profileRevision: PUBLIC_OUTCOME_PROFILE_REVISION,
  environment: 'PUBLIC_TESTNET',
  // Full deployed-runtime pins from independently reproduced source comparisons.
  // The token implementation/library metadata exceptions remain documented;
  // outcome verification compares complete actual code, without masking bytes.
  runtimeHashes: {
    router: '0x4d44a2be9695bcbc36c3727389084742db1be51695198c365dd9f991f9382831',
    factory: '0xf4e0ac5ddb8b0ed6b47df04645557d13af2a8b7a1bc9583acd08b0788440928b',
    permit2: '0x6d20e2ac68e651c195d261e36a41022a5f1572f653e57d8cd2ee6af4f4971c82',
    tokenIn: '0x846efa39d1689bdcffea1cdabe788d0b6f81050c0667ad6444e722aed27f7e86',
    tokenOut: '0x9bbda01ae25d1f2b4171918cc6280a5769d6d6fc5500ed01e2143697902df4e1',
    pool: '0x599dcec0f812863fc9160404704f8d9d789431d62eb7e561fe22cdf48fbc376e'
  },
  tokenInProxy: {
    schemaVersion: 'aftercheck.usdc-proxy-profile.v1',
    implementation: '0xda317c1d3e835dd5f1be459006471acaa1289068',
    implementationSlot: USDC_PROXY_IMPLEMENTATION_SLOT,
    implementationRuntimeHash: '0xeb2726ec3ac0cb69704b0d37e7076470f47e87c6eaac452f173d58c607b4265f',
    signatureChecker: '0x36939d5a1ca73901058f3fa2ba0b7546e7144d7a',
    signatureCheckerRuntimeHash: '0xbab3386ca1c930bf704954390d5411b3d30a82f3b8be4a1810f8ef17f499bd04'
  }
}];

// The new pool changes only the proved pool program/identity and explicit revision.
deployments.push({...deployments[1]!,pool:'0xfeed501c2b21d315f04946f85fc6416b640240b5',fee:100,profileRevision:PUBLIC_OUTCOME_PROFILE_REVISION_100,
  runtimeHashes:{...deployments[1]!.runtimeHashes,pool:'0x2c67ad87d2d58a4544fd8e65ab80b0edc4ac86beb4507c9af7c730297e5fd671'}});
export const QUALIFIED_OUTCOME_DEPLOYMENTS: readonly QualifiedDeployment[] = deployments;

for(const deployment of QUALIFIED_OUTCOME_DEPLOYMENTS){Object.freeze(deployment.runtimeHashes);if(deployment.tokenInProxy)Object.freeze(deployment.tokenInProxy);Object.freeze(deployment);}
Object.freeze(QUALIFIED_OUTCOME_DEPLOYMENTS);

/** v1 records keep their original interpretation when a public profile is added. */
export function qualifiedOutcomeDeployment(chainId: number, router: string, publicCapability?: 'PUBLIC_V2', publicRevision?: string): QualifiedDeployment | null {
  return QUALIFIED_OUTCOME_DEPLOYMENTS.find(item => item.chainId === chainId && item.router === router.toLowerCase()
    && (item.environment === 'LOCAL_EVM' || (publicCapability === 'PUBLIC_V2' && item.profileRevision === publicRevision))) ?? null;
}

export const SEPOLIA_CANDIDATE = Object.freeze({chainId:11155111,router:'0x7e4f6c5e954da5c61b3423d81e2277431ac043f3',factory:'0x0227628f3f023bb0b980b67d528571c95c6dac1c',permit2:'0x000000000022d473030f116ddee9f6b43ac78ba3',routerVersion:'2.1.2',qualification:'DOCUMENTED_ADDRESS_ONLY'});
