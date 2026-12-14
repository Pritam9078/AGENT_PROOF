import { keccak256, toHex } from "viem";
import { env } from "../../config/env.js";
import { EvmBlockchainAdapter } from "./evmAdapter.js";
import { MemoryBlockchainAdapter } from "./memoryAdapter.js";
import type { BlockchainAdapter } from "./types.js";

export type { BlockchainAdapter, TxReceipt, OnChainProofRecord, OnChainAgentRecord } from "./types.js";
export { EvmBlockchainAdapter } from "./evmAdapter.js";
export { MemoryBlockchainAdapter } from "./memoryAdapter.js";

let instance: BlockchainAdapter | null = null;

export function toCommitment(raw: string): `0x${string}` {
  return keccak256(toHex(raw));
}

export function createBlockchainAdapter(): BlockchainAdapter {
  const hasLiveConfig =
    Boolean(env.CHAIN_RPC_URL) &&
    Boolean(env.CHAIN_PRIVATE_KEY) &&
    Boolean(env.PROOF_REGISTRY_ADDRESS) &&
    Boolean(env.AGENT_REGISTRY_ADDRESS);

  if (env.BLOCKCHAIN_ADAPTER === "evm" && hasLiveConfig) {
    return new EvmBlockchainAdapter({
      rpcUrl: env.CHAIN_RPC_URL,
      privateKey: env.CHAIN_PRIVATE_KEY,
      chainId: env.CHAIN_ID,
      identityRegistry: env.IDENTITY_REGISTRY_ADDRESS,
      assetRegistry: env.ASSET_REGISTRY_ADDRESS,
      agentRegistry: env.AGENT_REGISTRY_ADDRESS,
      proofRegistry: env.PROOF_REGISTRY_ADDRESS,
    });
  }

  if (!env.BLOCKCHAIN_ADAPTER && hasLiveConfig) {
    return new EvmBlockchainAdapter({
      rpcUrl: env.CHAIN_RPC_URL,
      privateKey: env.CHAIN_PRIVATE_KEY,
      chainId: env.CHAIN_ID,
      identityRegistry: env.IDENTITY_REGISTRY_ADDRESS,
      assetRegistry: env.ASSET_REGISTRY_ADDRESS,
      agentRegistry: env.AGENT_REGISTRY_ADDRESS,
      proofRegistry: env.PROOF_REGISTRY_ADDRESS,
    });
  }

  return new MemoryBlockchainAdapter(env.CHAIN_ID, {
    identityRegistry: env.IDENTITY_REGISTRY_ADDRESS,
    assetRegistry: env.ASSET_REGISTRY_ADDRESS,
    agentRegistry: env.AGENT_REGISTRY_ADDRESS,
    proofRegistry: env.PROOF_REGISTRY_ADDRESS,
  });
}

export function getBlockchainAdapter(): BlockchainAdapter {
  if (!instance) instance = createBlockchainAdapter();
  return instance;
}

export function resetBlockchainAdapter(): void {
  instance = null;
}
