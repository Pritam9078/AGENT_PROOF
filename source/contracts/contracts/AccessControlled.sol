// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * Shared admin/writer governance control for AgentProof on-chain registries.
 * Separates deployer admin privileges (writer grant, emergency pause, 2-step handover)
 * from backend writer credentials so a compromised API writer key cannot pause registries
 * or lock out governance administrators.
 */
abstract contract AccessControlled {
    address public admin;
    address public pendingAdmin;
    bool public paused;

    mapping(address => bool) public writers;

    event AdminTransferStarted(address indexed from, address indexed to);
    event AdminTransferred(address indexed from, address indexed to);
    event WriterSet(address indexed writer, bool allowed);
    event PausedSet(bool paused);

    error NotAdmin();
    error NotWriter();
    error ContractPaused();
    error ZeroAddress();

    constructor(address initialAdmin) {
        if (initialAdmin == address(0)) revert ZeroAddress();
        admin = initialAdmin;
        writers[initialAdmin] = true;
        emit AdminTransferred(address(0), initialAdmin);
        emit WriterSet(initialAdmin, true);
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier onlyWriter() {
        if (!writers[msg.sender]) revert NotWriter();
        if (paused) revert ContractPaused();
        _;
    }

    function setWriter(address writer, bool allowed) external onlyAdmin {
        if (writer == address(0)) revert ZeroAddress();
        writers[writer] = allowed;
        emit WriterSet(writer, allowed);
    }

    function setPaused(bool value) external onlyAdmin {
        paused = value;
        emit PausedSet(value);
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ZeroAddress();
        pendingAdmin = newAdmin;
        emit AdminTransferStarted(msg.sender, newAdmin);
    }

    function acceptAdmin() external {
        if (msg.sender != pendingAdmin) revert NotAdmin();
        address previous = admin;
        admin = pendingAdmin;
        pendingAdmin = address(0);
        emit AdminTransferred(previous, admin);
    }
}
