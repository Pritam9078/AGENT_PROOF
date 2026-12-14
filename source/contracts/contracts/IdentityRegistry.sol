// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlled} from "./AccessControlled.sol";

/**
 * IdentityRegistry anchors opaque workspace/operator commitment hashes (keccak256)
 * on-chain without exposing emails, PII, or personal names. Revocation is permanent.
 */
contract IdentityRegistry is AccessControlled {
    enum Status { NONE, ACTIVE, SUSPENDED, REVOKED }

    struct Identity {
        Status status;
        uint64 registeredAt;
        uint64 updatedAt;
        bytes32 orgCommitment;
    }

    mapping(bytes32 => Identity) private _identities;
    uint256 public identityCount;

    event IdentityRegistered(bytes32 indexed identityCommitment, bytes32 indexed orgCommitment, uint64 at);
    event IdentityStatusChanged(bytes32 indexed identityCommitment, Status previous, Status current, uint64 at);

    error AlreadyRegistered();
    error UnknownIdentity();
    error RevocationIsFinal();
    error InvalidCommitment();

    constructor(address initialAdmin) AccessControlled(initialAdmin) {}

    function registerIdentity(bytes32 identityCommitment, bytes32 orgCommitment) external onlyWriter {
        if (identityCommitment == bytes32(0)) revert InvalidCommitment();
        if (_identities[identityCommitment].status != Status.NONE) revert AlreadyRegistered();

        _identities[identityCommitment] = Identity({
            status: Status.ACTIVE,
            registeredAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp),
            orgCommitment: orgCommitment
        });
        unchecked { identityCount++; }
        emit IdentityRegistered(identityCommitment, orgCommitment, uint64(block.timestamp));
    }

    function setIdentityStatus(bytes32 identityCommitment, Status status) external onlyWriter {
        Identity storage identity = _identities[identityCommitment];
        if (identity.status == Status.NONE) revert UnknownIdentity();
        if (identity.status == Status.REVOKED) revert RevocationIsFinal();
        if (status == Status.NONE) revert UnknownIdentity();

        Status previous = identity.status;
        identity.status = status;
        identity.updatedAt = uint64(block.timestamp);
        emit IdentityStatusChanged(identityCommitment, previous, status, uint64(block.timestamp));
    }

    function getIdentity(bytes32 identityCommitment)
        external view
        returns (bool exists, Status status, uint64 registeredAt, uint64 updatedAt, bytes32 orgCommitment)
    {
        Identity memory identity = _identities[identityCommitment];
        return (identity.status != Status.NONE, identity.status, identity.registeredAt, identity.updatedAt, identity.orgCommitment);
    }

    function isActive(bytes32 identityCommitment) external view returns (bool) {
        return _identities[identityCommitment].status == Status.ACTIVE;
    }
}
