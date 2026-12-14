// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @notice zk-email compatible registry interface.
interface IDKIMRegistry {
    function isDKIMPublicKeyHashValid(string memory domainName, bytes32 publicKeyHash) external view returns (bool);
}

/// @notice zk-email `DKIMRegistry` with two-step ownership, events, and custom errors.
/// @dev The meaning of `publicKeyHash` is fixed per deployment: `keccak256(RSA modulus)` for the attested prototype,
/// Poseidon of the modulus limbs for Groth16 circuits.
contract DKIMRegistry is IDKIMRegistry, Ownable2Step {
    error ZeroPublicKeyHash();
    error PublicKeyHashRevoked(bytes32 publicKeyHash);

    event DKIMPublicKeyHashRegistered(string domainName, bytes32 indexed publicKeyHash);
    event DKIMPublicKeyHashRevoked(bytes32 indexed publicKeyHash);

    mapping(string domainName => mapping(bytes32 publicKeyHash => bool)) public dkimPublicKeyHashes;
    mapping(bytes32 publicKeyHash => bool) public revokedDKIMPublicKeyHashes;

    constructor(address owner_) Ownable(owner_) {}

    function isDKIMPublicKeyHashValid(string memory domainName, bytes32 publicKeyHash) public view returns (bool) {
        if (revokedDKIMPublicKeyHashes[publicKeyHash]) return false;
        return dkimPublicKeyHashes[domainName][publicKeyHash];
    }

    function setDKIMPublicKeyHash(string memory domainName, bytes32 publicKeyHash) public onlyOwner {
        _register(domainName, publicKeyHash);
    }

    function setDKIMPublicKeyHashes(string memory domainName, bytes32[] memory publicKeyHashes) public onlyOwner {
        for (uint256 i; i < publicKeyHashes.length; ++i) {
            _register(domainName, publicKeyHashes[i]);
        }
    }

    /// @notice Revocation is global per hash and permanent, so a compromised key cannot be re-registered.
    function revokeDKIMPublicKeyHash(bytes32 publicKeyHash) public onlyOwner {
        revokedDKIMPublicKeyHashes[publicKeyHash] = true;
        emit DKIMPublicKeyHashRevoked(publicKeyHash);
    }

    function _register(string memory domainName, bytes32 publicKeyHash) private {
        if (publicKeyHash == bytes32(0)) revert ZeroPublicKeyHash();
        if (revokedDKIMPublicKeyHashes[publicKeyHash]) revert PublicKeyHashRevoked(publicKeyHash);
        dkimPublicKeyHashes[domainName][publicKeyHash] = true;
        emit DKIMPublicKeyHashRegistered(domainName, publicKeyHash);
    }
}
