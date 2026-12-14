// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EmailClaim, IZkEmailVerifier, ProofKind} from "../../src/IZkEmailVerifier.sol";


/// @notice Test double for the local chain (31337). `verifyEmail` returns the claim registered for `keccak256(proof)`.
contract MockZkEmailVerifier is IZkEmailVerifier {
    error WrongChain(uint256 chainId);

    bytes32 public constant VERIFIER_KIND = keccak256("MOCK_V1");

    mapping(bytes32 proofHash => EmailClaim) private _claims;
    mapping(bytes32 proofHash => bool) private _registered;

    constructor() {
        if (block.chainid != 31337) revert WrongChain(block.chainid);
    }

    function setClaim(bytes32 proofHash, EmailClaim calldata claim) external {
        _claims[proofHash] = claim;
        _registered[proofHash] = true;
    }

    /// @dev Returns the registered claim as is, even when its kind differs from `expectedKind`, so tests can reach the
    /// escrow's own `ProofKindMismatch` guard.
    function verifyEmail(ProofKind, bytes calldata proof) external view returns (EmailClaim memory claim) {
        bytes32 proofHash = keccak256(proof);
        if (!_registered[proofHash]) revert InvalidProof();
        claim = _claims[proofHash];
    }

    function verifierKind() external pure returns (bytes32) {
        return VERIFIER_KIND;
    }

    function dkimRegistry() external pure returns (address) {
        return address(0);
    }
}
