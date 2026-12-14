import { createPublicClient, createWalletClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { AGENT_REGISTRY_ABI, PROOF_REGISTRY_ABI } from "./abi.js";
import type {
  BlockchainAdapter,
  ContractAddresses,
  OnChainAgentRecord,
  OnChainProofRecord,
  TxReceipt,
} from "./types.js";

/**
 * Live EVM Blockchain Adapter powered by viem (ECDSA / Keccak-256).
 * Executes real signed transactions against deployed Solidity ProofRegistry and AgentRegistry contracts.
 */
export class EvmBlockchainAdapter implements BlockchainAdapter {
  readonly kind = "evm" as const;
  readonly chainId: string;
  readonly addresses: ContractAddresses;

  private publicClient: any;
  private walletClient: any;

  constructor(cfg: {
    rpcUrl: string;
    privateKey: string;
    chainId: string;
    identityRegistry?: string;
    assetRegistry?: string;
    agentRegistry: string;
    proofRegistry: string;
  }) {
    this.chainId = cfg.chainId;
    this.addresses = {
      identityRegistry: cfg.identityRegistry || null,
      assetRegistry: cfg.assetRegistry || null,
      agentRegistry: cfg.agentRegistry,
      proofRegistry: cfg.proofRegistry,
    };
    const pk = cfg.privateKey.startsWith("0x") ? cfg.privateKey : `0x${cfg.privateKey}`;
    const chain = {
      id: Number(cfg.chainId),
      name: `agentproof-evm-${cfg.chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [cfg.rpcUrl] } },
    } as any;
    const account = privateKeyToAccount(pk as `0x${string}`);
    this.publicClient = createPublicClient({ chain, transport: http(cfg.rpcUrl) });
    this.walletClient = createWalletClient({ account, chain, transport: http(cfg.rpcUrl) });
  }

  private async write(address: string, abi: any, functionName: string, args: unknown[]): Promise<TxReceipt> {
    const hash = await this.walletClient.writeContract({
      address: address as Address,
      abi,
      functionName,
      args,
    });
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    return {
      txHash: hash,
      blockNumber: Number(receipt.blockNumber),
      chainId: this.chainId,
      simulated: false,
    };
  }

  async anchorProof(params: {
    commitment: `0x${string}`;
    subjectCommitment: `0x${string}`;
    pqcDigestCommitment: `0x${string}`;
  }): Promise<TxReceipt> {
    if (!this.addresses.proofRegistry) throw new Error("PROOF_REGISTRY_ADDRESS is not configured");
    return this.write(this.addresses.proofRegistry, PROOF_REGISTRY_ABI, "anchor", [
      params.commitment,
      params.subjectCommitment,
      params.pqcDigestCommitment,
    ]);
  }

  async verifyProof(commitment: `0x${string}`): Promise<OnChainProofRecord> {
    if (!this.addresses.proofRegistry) throw new Error("PROOF_REGISTRY_ADDRESS is not configured");
    const res = (await this.publicClient.readContract({
      address: this.addresses.proofRegistry as Address,
      abi: PROOF_REGISTRY_ABI,
      functionName: "verify",
      args: [commitment],
    })) as [boolean, string, string, bigint, bigint];
    return {
      exists: res[0],
      subjectCommitment: res[1],
      pqcDigestCommitment: res[2],
      anchoredAt: Number(res[3]),
      blockNumber: Number(res[4]),
    };
  }

  async registerAgent(params: {
    agentCommitment: `0x${string}`;
    ownerCommitment: `0x${string}`;
    capabilityCommitment: `0x${string}`;
  }): Promise<TxReceipt> {
    if (!this.addresses.agentRegistry) throw new Error("AGENT_REGISTRY_ADDRESS is not configured");
    return this.write(this.addresses.agentRegistry, AGENT_REGISTRY_ABI, "registerAgent", [
      params.agentCommitment,
      params.ownerCommitment,
      params.capabilityCommitment,
    ]);
  }

  async setAgentActive(agentCommitment: `0x${string}`, active: boolean): Promise<TxReceipt> {
    if (!this.addresses.agentRegistry) throw new Error("AGENT_REGISTRY_ADDRESS is not configured");
    return this.write(this.addresses.agentRegistry, AGENT_REGISTRY_ABI, "setActive", [agentCommitment, active]);
  }

  async getAgent(agentCommitment: `0x${string}`): Promise<OnChainAgentRecord> {
    if (!this.addresses.agentRegistry) throw new Error("AGENT_REGISTRY_ADDRESS is not configured");
    const res = (await this.publicClient.readContract({
      address: this.addresses.agentRegistry as Address,
      abi: AGENT_REGISTRY_ABI,
      functionName: "getAgent",
      args: [agentCommitment],
    })) as [boolean, boolean, boolean, string, string, bigint, bigint];
    return {
      exists: res[0],
      active: res[1],
      revoked: res[2],
      ownerCommitment: res[3],
      capabilityCommitment: res[4],
    };
  }
}
