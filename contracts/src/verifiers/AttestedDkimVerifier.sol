// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EmailClaim, IZkEmailVerifier, ProofKind, Provider} from "../IZkEmailVerifier.sol";
import {DomainAllowlist} from "./DomainAllowlist.sol";
import {IDKIMRegistry} from "./DKIMRegistry.sol";

/// @notice Base Sepolia prototype verifier (spec §2.3). The server verifies DKIM in TypeScript and signs an EIP-712
/// attestation of the extracted claim. Never deployed on Base mainnet.
contract AttestedDkimVerifier is IZkEmailVerifier, DomainAllowlist, EIP712 {
    error ZeroAddress();

    event AttesterUpdated(address indexed previous, address indexed current);

    bytes32 public constant VERIFIER_KIND = keccak256("ATTESTED_DKIM_V1");
    uint256 public constant MAX_SEATS = 8;

    bytes32 public constant EMAIL_ATTESTATION_TYPEHASH = keccak256(
        "EmailAttestation(uint8 kind,uint8 provider,uint32 eventDay,uint64 emailTimestamp,address subject,bytes32 emailNullifier,bytes32 toEmailHash,bytes32 eventKeyHash,bytes32[] seatHashes,bytes32 recipientHintHash,bytes32 nameHintHash,string dkimDomain,bytes32 dkimPublicKeyHash,uint64 expiresAt)"
    );

    IDKIMRegistry public immutable registry;
    address public attester;

    constructor(address owner_, address attester_, IDKIMRegistry registry_)
        Ownable(owner_)
        EIP712("PassVouchAttestedDkimVerifier", "1")
    {
        if (attester_ == address(0) || address(registry_) == address(0)) revert ZeroAddress();
        registry = registry_;
        attester = attester_;
        emit AttesterUpdated(address(0), attester_);
    }

    function setAttester(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit AttesterUpdated(attester, next);
        attester = next;
    }

    /// @inheritdoc IZkEmailVerifier
    function verifierKind() external pure returns (bytes32) {
        return VERIFIER_KIND;
    }

    /// @inheritdoc IZkEmailVerifier
    function dkimRegistry() external view returns (address) {
        return address(registry);
    }

    /// @notice `proof = abi.encode(EmailClaim claim, string dkimDomain, bytes32 dkimPublicKeyHash, uint64 expiresAt, bytes signature)`.
    function verifyEmail(ProofKind expectedKind, bytes calldata proof) external view returns (EmailClaim memory claim) {
        string memory dkimDomain;
        bytes32 dkimPublicKeyHash;
        uint64 expiresAt;
        bytes memory signature;
        (claim, dkimDomain, dkimPublicKeyHash, expiresAt, signature) =
            abi.decode(proof, (EmailClaim, string, bytes32, uint64, bytes));

        if (block.timestamp > expiresAt) revert InvalidProof();
        if (claim.kind != expectedKind || expectedKind == ProofKind.None) revert InvalidProof();
        if (claim.seatHashes.length > MAX_SEATS) revert InvalidProof();
        _requireProviderAllowed(claim.provider);
        _requireDomainForProvider(dkimDomain, claim.provider);
        if (!registry.isDKIMPublicKeyHashValid(dkimDomain, dkimPublicKeyHash)) {
            revert DkimKeyNotRegistered(dkimDomain, dkimPublicKeyHash);
        }

        bytes32 digest = attestationDigest(claim, dkimDomain, dkimPublicKeyHash, expiresAt);
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, signature);
        if (err != ECDSA.RecoverError.NoError || signer != attester) revert InvalidProof();
    }

    /// @notice EIP-712 digest the attester signs for `claim`.
    function attestationDigest(EmailClaim memory claim, string memory dkimDomain, bytes32 dkimPublicKeyHash, uint64 expiresAt)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(_encodeStruct(claim, dkimDomain, dkimPublicKeyHash, expiresAt)));
    }

    /// @dev Static words only, so concatenating three `abi.encode` chunks equals one `abi.encode` of all fields.
    function _encodeStruct(EmailClaim memory claim, string memory dkimDomain, bytes32 dkimPublicKeyHash, uint64 expiresAt)
        private
        pure
        returns (bytes memory)
    {
        return bytes.concat(
            abi.encode(
                EMAIL_ATTESTATION_TYPEHASH,
                uint8(claim.kind),
                uint8(claim.provider),
                claim.eventDay,
                claim.emailTimestamp,
                claim.subject,
                claim.emailNullifier
            ),
            abi.encode(
                claim.toEmailHash,
                claim.eventKeyHash,
                keccak256(abi.encodePacked(claim.seatHashes)),
                claim.recipientHintHash,
                claim.nameHintHash
            ),
            abi.encode(keccak256(bytes(dkimDomain)), dkimPublicKeyHash, expiresAt)
        );
    }
}
