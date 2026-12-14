// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlled} from "./AccessControlled.sol";

/**
 * AssetRegistry tracks governed workflow/model artifact commitments (e.g. eval artifacts,
 * workspace release bundles, or execution snapshots) without exposing unprotected transfers.
 */
contract AssetRegistry is AccessControlled {
    struct Asset {
        bool exists;
        bool frozen;
        bool revoked;
        bytes32 ownerCommitment;
        bytes32 metadataCommitment;
        uint64 mintedAt;
        uint64 updatedAt;
    }

    mapping(bytes32 => Asset) private _assets;
    uint256 public assetCount;

    event AssetMinted(bytes32 indexed assetId, bytes32 indexed ownerCommitment, bytes32 metadataCommitment, uint64 at);
    event AssetTransferred(bytes32 indexed assetId, bytes32 indexed from, bytes32 indexed to, uint64 at);
    event AssetFrozenSet(bytes32 indexed assetId, bool frozen, uint64 at);
    event AssetRevoked(bytes32 indexed assetId, uint64 at);
    event AssetMetadataUpdated(bytes32 indexed assetId, bytes32 previous, bytes32 current, uint64 at);

    error AlreadyMinted();
    error UnknownAsset();
    error AssetIsFrozen();
    error AssetIsRevoked();
    error InvalidCommitment();
    error SameOwner();

    constructor(address initialAdmin) AccessControlled(initialAdmin) {}

    function mint(bytes32 assetId, bytes32 ownerCommitment, bytes32 metadataCommitment) external onlyWriter {
        if (assetId == bytes32(0) || ownerCommitment == bytes32(0)) revert InvalidCommitment();
        if (_assets[assetId].exists) revert AlreadyMinted();

        _assets[assetId] = Asset({
            exists: true,
            frozen: false,
            revoked: false,
            ownerCommitment: ownerCommitment,
            metadataCommitment: metadataCommitment,
            mintedAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp)
        });
        unchecked { assetCount++; }
        emit AssetMinted(assetId, ownerCommitment, metadataCommitment, uint64(block.timestamp));
    }

    function transfer(bytes32 assetId, bytes32 newOwnerCommitment) external onlyWriter {
        Asset storage asset = _mutable(assetId);
        if (newOwnerCommitment == bytes32(0)) revert InvalidCommitment();
        if (asset.ownerCommitment == newOwnerCommitment) revert SameOwner();

        bytes32 previous = asset.ownerCommitment;
        asset.ownerCommitment = newOwnerCommitment;
        asset.updatedAt = uint64(block.timestamp);
        emit AssetTransferred(assetId, previous, newOwnerCommitment, uint64(block.timestamp));
    }

    function setFrozen(bytes32 assetId, bool frozen) external onlyWriter {
        Asset storage asset = _assets[assetId];
        if (!asset.exists) revert UnknownAsset();
        if (asset.revoked) revert AssetIsRevoked();
        asset.frozen = frozen;
        asset.updatedAt = uint64(block.timestamp);
        emit AssetFrozenSet(assetId, frozen, uint64(block.timestamp));
    }

    function revoke(bytes32 assetId) external onlyWriter {
        Asset storage asset = _assets[assetId];
        if (!asset.exists) revert UnknownAsset();
        if (asset.revoked) revert AssetIsRevoked();
        asset.revoked = true;
        asset.updatedAt = uint64(block.timestamp);
        emit AssetRevoked(assetId, uint64(block.timestamp));
    }

    function updateMetadata(bytes32 assetId, bytes32 metadataCommitment) external onlyWriter {
        Asset storage asset = _mutable(assetId);
        bytes32 previous = asset.metadataCommitment;
        asset.metadataCommitment = metadataCommitment;
        asset.updatedAt = uint64(block.timestamp);
        emit AssetMetadataUpdated(assetId, previous, metadataCommitment, uint64(block.timestamp));
    }

    function getAsset(bytes32 assetId)
        external view
        returns (bool exists, bool frozen, bool revoked, bytes32 ownerCommitment, bytes32 metadataCommitment, uint64 mintedAt, uint64 updatedAt)
    {
        Asset memory asset = _assets[assetId];
        return (asset.exists, asset.frozen, asset.revoked, asset.ownerCommitment, asset.metadataCommitment, asset.mintedAt, asset.updatedAt);
    }

    function _mutable(bytes32 assetId) private view returns (Asset storage asset) {
        asset = _assets[assetId];
        if (!asset.exists) revert UnknownAsset();
        if (asset.revoked) revert AssetIsRevoked();
        if (asset.frozen) revert AssetIsFrozen();
    }
}
