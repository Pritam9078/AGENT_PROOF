import { keccak256, toHex } from "viem";
import type {
  BlockchainAdapter,
  ContractAddresses,
  OnChainAgentRecord,
  OnChainProofRecord,
  TxReceipt,
} from "./types.js";

/**
 * Deterministic in-memory EVM chain simulator used when CHAIN_RPC_URL or CHAIN_PRIVATE_KEY
 * are not configured. All receipts explicitly return simulated: true so nothing claims
 * to have anchored to a public blockchain without live RPC verification.
 */
export class MemoryBlockchainAdapter implements BlockchainAdapter {
  readonly kind = "memory" as const;
  readonly chainId: string;
  readonly addresses: ContractAddresses;

  private blockHeight = 1000;
  private proofs = new Map<string, OnChainProofRecord>();
  private agents = new Map<string, OnChainAgentRecord>();

  constructor(chainId = "31337", addresses?: Partial<ContractAddresses>) {
    this.chainId = chainId;
    this.addresses = {
      identityRegistry: addresses?.identityRegistry || null,
      assetRegistry: addresses?.assetRegistry || null,
      agentRegistry: addresses?.agentRegistry || null,
      proofRegistry: addresses?.proofRegistry || null,
    };
  }

  private nextReceipt(seed: string): TxReceipt {
    this.blockHeight += 1;
    return {
      txHash: keccak256(toHex(`${seed}:${this.blockHeight}:${this.chainId}`)),
      blockNumber: this.blockHeight,
      chainId: this.chainId,
      simulated: true,
    };
  }

  async anchorProof(params: {
    commitment: `0x${string}`;
    subjectCommitment: `0x${string}`;
    pqcDigestCommitment: `0x${string}`;
  }): Promise<TxReceipt> {
    if (this.proofs.has(params.commitment)) {
      throw new Error("Proof commitment already anchored in ledger");
    }
    const receipt = this.nextReceipt(params.commitment);
    this.proofs.set(params.commitment, {
      exists: true,
      subjectCommitment: params.subjectCommitment,
      pqcDigestCommitment: params.pqcDigestCommitment,
      anchoredAt: Math.floor(Date.now() / 1000),
      blockNumber: receipt.blockNumber,
    });
    return receipt;
  }

  async verifyProof(commitment: `0x${string}`): Promise<OnChainProofRecord> {
    return (
      this.proofs.get(commitment) ?? {
        exists: false,
        subjectCommitment: "0x" + "0".repeat(64),
        pqcDigestCommitment: "0x" + "0".repeat(64),
        anchoredAt: 0,
        blockNumber: 0,
      }
    );
  }

  async registerAgent(params: {
    agentCommitment: `0x${string}`;
    ownerCommitment: `0x${string}`;
    capabilityCommitment: `0x${string}`;
  }): Promise<TxReceipt> {
    const existing = this.agents.get(params.agentCommitment);
    if (!existing) {
      this.agents.set(params.agentCommitment, {
        exists: true,
        active: true,
        revoked: false,
        ownerCommitment: params.ownerCommitment,
        capabilityCommitment: params.capabilityCommitment,
      });
    }
    return this.nextReceipt(`agt:${params.agentCommitment}`);
  }

  async setAgentActive(agentCommitment: `0x${string}`, active: boolean): Promise<TxReceipt> {
    const existing = this.agents.get(agentCommitment);
    if (existing) existing.active = active;
    return this.nextReceipt(`agt_active:${agentCommitment}:${active}`);
  }

  async getAgent(agentCommitment: `0x${string}`): Promise<OnChainAgentRecord> {
    return (
      this.agents.get(agentCommitment) ?? {
        exists: false,
        active: false,
        revoked: false,
        ownerCommitment: "0x" + "0".repeat(64),
        capabilityCommitment: "0x" + "0".repeat(64),
      }
    );
  }
}
