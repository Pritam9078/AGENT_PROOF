export const PROOF_REGISTRY_ABI = [
  {
    type: "function",
    name: "anchor",
    stateMutability: "nonpayable",
    inputs: [
      { name: "commitment", type: "bytes32" },
      { name: "subjectCommitment", type: "bytes32" },
      { name: "pqcDigestCommitment", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "verify",
    stateMutability: "view",
    inputs: [{ name: "commitment", type: "bytes32" }],
    outputs: [
      { name: "exists", type: "bool" },
      { name: "subjectCommitment", type: "bytes32" },
      { name: "pqcDigestCommitment", type: "bytes32" },
      { name: "anchoredAt", type: "uint64" },
      { name: "blockNumber", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "isAnchored",
    stateMutability: "view",
    inputs: [{ name: "commitment", type: "bytes32" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "proofCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export const AGENT_REGISTRY_ABI = [
  {
    type: "function",
    name: "registerAgent",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentCommitment", type: "bytes32" },
      { name: "ownerCommitment", type: "bytes32" },
      { name: "capabilityCommitment", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "setActive",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentCommitment", type: "bytes32" },
      { name: "active", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getAgent",
    stateMutability: "view",
    inputs: [{ name: "agentCommitment", type: "bytes32" }],
    outputs: [
      { name: "exists", type: "bool" },
      { name: "active", type: "bool" },
      { name: "revoked", type: "bool" },
      { name: "ownerCommitment", type: "bytes32" },
      { name: "capabilityCommitment", type: "bytes32" },
      { name: "registeredAt", type: "uint64" },
      { name: "updatedAt", type: "uint64" },
    ],
  },
] as const;
