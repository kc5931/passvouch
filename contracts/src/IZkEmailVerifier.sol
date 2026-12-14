// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

enum ProofKind {
    None,
    ListingReceipt,
    SellerTransferAccepted,
    BuyerTransferAccepted
}

enum Provider {
    None,
    Ticketmaster,
    AXS,
    Demo
}

/// Normalized, hashed facts proven from one DKIM-signed email. Fields absent in a template are zero / empty.
struct EmailClaim {
    ProofKind kind;
    Provider provider;
    uint32 eventDay; // days since 1970-01-01 of canonical event date; 0 = absent
    uint64 emailTimestamp; // DKIM t= tag, else signed Date: header
    address subject; // address the proof is bound to (must equal msg.sender at the escrow)
    bytes32 emailNullifier; // unique per DKIM signature
    bytes32 toEmailHash; // keccak256(normEmail(To addr-spec))
    bytes32 eventKeyHash;
    bytes32[] seatHashes; // ListingReceipt: exactly 1 (selected seat); others: 0..8
    bytes32 recipientHintHash; // SellerTransferAccepted only
    bytes32 nameHintHash; // ListingReceipt: owner first name; BuyerTransferAccepted: sender first name
}

/// Verifier errors, split from `IZkEmailVerifier` so the escrow can inherit them and expose them in its ABI.
interface IZkEmailVerifierErrors {
    error InvalidProof();
    error UnknownDkimDomain(string domain);
    error DkimKeyNotRegistered(string domain, bytes32 publicKeyHash);
    error ProviderNotAllowedOnChain(Provider provider);
}

interface IZkEmailVerifier is IZkEmailVerifierErrors {
    /// MUST revert on any failure; MUST NOT return a partial claim. MUST set claim.kind == expectedKind.
    function verifyEmail(ProofKind expectedKind, bytes calldata proof) external view returns (EmailClaim memory claim);
    /// keccak256("ZKEMAIL_GROTH16_V1") | keccak256("ATTESTED_DKIM_V1") | keccak256("MOCK_V1")
    function verifierKind() external pure returns (bytes32);
    function dkimRegistry() external view returns (address);
}
