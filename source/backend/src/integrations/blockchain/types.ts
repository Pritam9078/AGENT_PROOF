export interface TxReceipt {
  txHash: string;
  blockNumber: number;
  chainId: string;
  simulated: boolean;
}

export interface OnChainProofRecord {
  exists: boolean;
  subjectCommitment: string;
  pqcDigestCommitment: string;
  anchoredAt: number;
  blockNumber: number;
}

export interface OnChainAgentRecord {
  exists: boolean;
  active: boolean;
  revoked: boolean;
  ownerCommitment: string;
  capabilityCommitment: string;
}

export interface ContractAddresses {
  identityRegistry: string | null;
  assetRegistry: string | null;
  agentRegistry: string | null;
  proofRegistry: string | null;
}

export interface BlockchainAdapter {
  readonly kind: "memory" | "evm";
  readonly chainId: string;
  readonly addresses: ContractAddresses;

  anchorProof(params: {
    commitment: `0x${string}`;
    subjectCommitment: `0x${string}`;
    pqcDigestCommitment: `0x${string}`;
  }): Promise<TxReceipt>;

  verifyProof(commitment: `0x${string}`): Promise<OnChainProofRecord>;

  registerAgent(params: {
    agentCommitment: `0x${string}`;
    ownerCommitment: `0x${string}`;
    capabilityCommitment: `0x${string}`;
  }): Promise<TxReceipt>;

  setAgentActive(agentCommitment: `0x${string}`, active: boolean): Promise<TxReceipt>;

  getAgent(agentCommitment: `0x${string}`): Promise<OnChainAgentRecord>;
}
