// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlled} from "./AccessControlled.sol";

/**
 * ProofRegistry provides strictly append-only EVM anchoring for AgentProof governance
 * audit checkpoints (binding classical SHA-256 ledger heads with NIST PQC digests).
 * Once anchored, a commitment cannot be overwritten or deleted—even by an admin.
 */
contract ProofRegistry is AccessControlled {
    struct Proof {
        bool exists;
        bytes32 subjectCommitment;
        bytes32 pqcDigestCommitment;
        uint64 anchoredAt;
        uint256 blockNumber;
    }

    mapping(bytes32 => Proof) private _proofs;
    uint256 public proofCount;

    event ProofAnchored(
        bytes32 indexed commitment,
        bytes32 indexed subjectCommitment,
        bytes32 pqcDigestCommitment,
        uint64 at,
        uint256 blockNumber
    );

    error AlreadyAnchored();
    error InvalidCommitment();

    constructor(address initialAdmin) AccessControlled(initialAdmin) {}

    function anchor(bytes32 commitment, bytes32 subjectCommitment, bytes32 pqcDigestCommitment) external onlyWriter {
        if (commitment == bytes32(0)) revert InvalidCommitment();
        if (_proofs[commitment].exists) revert AlreadyAnchored();

        _proofs[commitment] = Proof({
            exists: true,
            subjectCommitment: subjectCommitment,
            pqcDigestCommitment: pqcDigestCommitment,
            anchoredAt: uint64(block.timestamp),
            blockNumber: block.number
        });
        unchecked { proofCount++; }
        emit ProofAnchored(commitment, subjectCommitment, pqcDigestCommitment, uint64(block.timestamp), block.number);
    }

    function verify(bytes32 commitment)
        external view
        returns (bool exists, bytes32 subjectCommitment, bytes32 pqcDigestCommitment, uint64 anchoredAt, uint256 blockNumber)
    {
        Proof memory proof = _proofs[commitment];
        return (proof.exists, proof.subjectCommitment, proof.pqcDigestCommitment, proof.anchoredAt, proof.blockNumber);
    }

    function isAnchored(bytes32 commitment) external view returns (bool) {
        return _proofs[commitment].exists;
    }
}
