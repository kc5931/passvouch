// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EmailClaim, IZkEmailVerifier, ProofKind, Provider} from "../IZkEmailVerifier.sol";
import {CanonicalTicket} from "../lib/CanonicalTicket.sol";
import {DomainAllowlist} from "./DomainAllowlist.sol";
import {IDKIMRegistry} from "./DKIMRegistry.sol";

/// @notice snarkjs-generated verifier for a listing receipt circuit (provisional signal count, see `ZkEmailGroth16Verifier`).
interface IGroth16VerifierListing {
    function verifyProof(uint256[2] calldata pA, uint256[2][2] calldata pB, uint256[2] calldata pC, uint256[21] calldata pubSignals)
        external
        view
        returns (bool);
}

/// @notice snarkjs-generated verifier for a seller-side transfer accepted circuit.
interface IGroth16VerifierSeller {
    function verifyProof(uint256[2] calldata pA, uint256[2][2] calldata pB, uint256[2] calldata pC, uint256[22] calldata pubSignals)
        external
        view
        returns (bool);
}

/// @notice snarkjs-generated verifier for a buyer-side transfer accepted circuit.
interface IGroth16VerifierBuyer {
    function verifyProof(uint256[2] calldata pA, uint256[2][2] calldata pB, uint256[2] calldata pC, uint256[21] calldata pubSignals)
        external
        view
        returns (bool);
}

/// @notice Production adapter around zk-email blueprint Groth16 verifiers (spec §2.3). Scaffold: signal counts and
/// ordering are provisional until the blueprints compile (spec §9 item 2), and the contract is not deployed.
/// @dev Public signals, in order:
/// `[0] dkimPublicKeyHash, [1] emailNullifier, [2] emailTimestamp, [3] subject, [4..5] dkimDomain, [6..9] to`, then
///  - listing (21): `[10..13] eventName, [14..15] eventDate, [16] section, [17] row, [18..19] seats, [20] ownerName`
///  - seller transfer (22): `[10..13] eventName, [14..15] eventDate, [16..17] recipientHint, [18] section, [19] row, [20..21] seats (optional)`
///  - buyer transfer (21): `[10..13] eventName, [14..15] eventDate, [16] section, [17] row, [18..19] seats, [20] senderName`
/// Strings are packed 31 bytes per field, little-endian, zero-padded.
contract ZkEmailGroth16Verifier is IZkEmailVerifier, DomainAllowlist {
    error ZeroAddress();

    bytes32 public constant VERIFIER_KIND = keccak256("ZKEMAIL_GROTH16_V1");
    uint256 public constant LISTING_SIGNALS = 21;
    uint256 public constant SELLER_SIGNALS = 22;
    uint256 public constant BUYER_SIGNALS = 21;
    uint256 internal constant FIELD_BYTES = 31;

    IDKIMRegistry public immutable registry;
    IGroth16VerifierListing public immutable listingVerifier;
    IGroth16VerifierSeller public immutable sellerVerifier;
    IGroth16VerifierBuyer public immutable buyerVerifier;

    struct Header {
        string domain;
        Provider provider;
    }

    constructor(
        address owner_,
        IDKIMRegistry registry_,
        IGroth16VerifierListing listingVerifier_,
        IGroth16VerifierSeller sellerVerifier_,
        IGroth16VerifierBuyer buyerVerifier_
    ) Ownable(owner_) {
        if (
            address(registry_) == address(0) || address(listingVerifier_) == address(0)
                || address(sellerVerifier_) == address(0) || address(buyerVerifier_) == address(0)
        ) revert ZeroAddress();
        registry = registry_;
        listingVerifier = listingVerifier_;
        sellerVerifier = sellerVerifier_;
        buyerVerifier = buyerVerifier_;
    }

    /// @inheritdoc IZkEmailVerifier
    function verifierKind() external pure returns (bytes32) {
        return VERIFIER_KIND;
    }

    /// @inheritdoc IZkEmailVerifier
    function dkimRegistry() external view returns (address) {
        return address(registry);
    }

    /// @notice `proof = abi.encode(uint256[2] a, uint256[2][2] b, uint256[2] c, uint256[] pubSignals, uint8 seatIndex)`.
    function verifyEmail(ProofKind expectedKind, bytes calldata proof) external view returns (EmailClaim memory claim) {
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c, uint256[] memory s, uint8 seatIndex) =
            abi.decode(proof, (uint256[2], uint256[2][2], uint256[2], uint256[], uint8));

        _verifyGroth16(expectedKind, a, b, c, s);

        Header memory header;
        header.domain = string(_unpack(s, 4, 2));
        header.provider = providerOf[keccak256(bytes(header.domain))];
        _requireProviderAllowed(header.provider);
        _requireDomainForProvider(header.domain, header.provider);
        if (!registry.isDKIMPublicKeyHashValid(header.domain, bytes32(s[0]))) {
            revert DkimKeyNotRegistered(header.domain, bytes32(s[0]));
        }

        claim.kind = expectedKind;
        claim.provider = header.provider;
        claim.emailNullifier = bytes32(s[1]);
        claim.emailTimestamp = _toUint64(s[2]);
        claim.subject = _toAddress(s[3]);
        claim.toEmailHash = CanonicalTicket.emailHash(_unpack(s, 6, 4));

        if (expectedKind == ProofKind.ListingReceipt) _fillListing(claim, s, seatIndex);
        else if (expectedKind == ProofKind.SellerTransferAccepted) _fillSeller(claim, s);
        else _fillBuyer(claim, s);
    }

    function _fillListing(EmailClaim memory claim, uint256[] memory s, uint8 seatIndex) private pure {
        (bytes memory eventName, bytes memory eventDate) = _eventFields(claim, s);
        bytes[] memory seats = CanonicalTicket.expandSeats(_unpack(s, 18, 2));
        if (seatIndex >= seats.length) revert InvalidProof();
        claim.seatHashes = new bytes32[](1);
        claim.seatHashes[0] = _seatHash(claim.provider, eventName, eventDate, s, 16, 17, seats[seatIndex]);
        claim.nameHintHash = CanonicalTicket.nameHintHash(_unpack(s, 20, 1));
    }

    function _fillSeller(EmailClaim memory claim, uint256[] memory s) private pure {
        (bytes memory eventName, bytes memory eventDate) = _eventFields(claim, s);
        claim.recipientHintHash = _hashOrZero(CanonicalTicket.canonMaskedHint(_unpack(s, 16, 2)));
        bytes memory rawSeats = _unpack(s, 20, 2);
        if (rawSeats.length == 0) return;
        _fillSeatHashes(claim, s, 18, 19, eventName, eventDate, rawSeats);
    }

    function _fillBuyer(EmailClaim memory claim, uint256[] memory s) private pure {
        (bytes memory eventName, bytes memory eventDate) = _eventFields(claim, s);
        claim.nameHintHash = CanonicalTicket.nameHintHash(_unpack(s, 20, 1));
        bytes memory rawSeats = _unpack(s, 18, 2);
        if (rawSeats.length == 0) return;
        _fillSeatHashes(claim, s, 16, 17, eventName, eventDate, rawSeats);
    }

    function _fillSeatHashes(
        EmailClaim memory claim,
        uint256[] memory s,
        uint256 sectionSlot,
        uint256 rowSlot,
        bytes memory eventName,
        bytes memory eventDate,
        bytes memory rawSeats
    ) private pure {
        bytes[] memory seats = CanonicalTicket.expandSeats(rawSeats);
        claim.seatHashes = new bytes32[](seats.length);
        for (uint256 i; i < seats.length; ++i) {
            claim.seatHashes[i] = _seatHash(claim.provider, eventName, eventDate, s, sectionSlot, rowSlot, seats[i]);
        }
    }

    /// @dev Sets `eventDay` and `eventKeyHash`, returns the canonical event name and ISO date.
    function _eventFields(EmailClaim memory claim, uint256[] memory s)
        private
        pure
        returns (bytes memory eventName, bytes memory eventDate)
    {
        eventName = CanonicalTicket.canonEventName(_unpack(s, 10, 4));
        uint32 day;
        (eventDate, day) = CanonicalTicket.canonDate(_unpack(s, 14, 2));
        claim.eventDay = day;
        claim.eventKeyHash = CanonicalTicket.eventKeyHash(claim.provider, eventName, eventDate);
    }

    function _seatHash(
        Provider provider,
        bytes memory eventName,
        bytes memory eventDate,
        uint256[] memory s,
        uint256 sectionSlot,
        uint256 rowSlot,
        bytes memory seat
    ) private pure returns (bytes32) {
        bytes memory section = CanonicalTicket.canonSeatField(_unpack(s, sectionSlot, 1), CanonicalTicket.SeatField.Section);
        bytes memory row = CanonicalTicket.canonSeatField(_unpack(s, rowSlot, 1), CanonicalTicket.SeatField.Row);
        return CanonicalTicket.seatHash(provider, eventName, eventDate, section, row, seat);
    }

    function _verifyGroth16(
        ProofKind kind,
        uint256[2] memory a,
        uint256[2][2] memory b,
        uint256[2] memory c,
        uint256[] memory s
    ) private view {
        bool ok;
        if (kind == ProofKind.ListingReceipt) {
            if (s.length != LISTING_SIGNALS) revert InvalidProof();
            uint256[21] memory fixedSignals;
            for (uint256 i; i < 21; ++i) {
                fixedSignals[i] = s[i];
            }
            ok = listingVerifier.verifyProof(a, b, c, fixedSignals);
        } else if (kind == ProofKind.SellerTransferAccepted) {
            if (s.length != SELLER_SIGNALS) revert InvalidProof();
            uint256[22] memory fixedSignals;
            for (uint256 i; i < 22; ++i) {
                fixedSignals[i] = s[i];
            }
            ok = sellerVerifier.verifyProof(a, b, c, fixedSignals);
        } else if (kind == ProofKind.BuyerTransferAccepted) {
            if (s.length != BUYER_SIGNALS) revert InvalidProof();
            uint256[21] memory fixedSignals;
            for (uint256 i; i < 21; ++i) {
                fixedSignals[i] = s[i];
            }
            ok = buyerVerifier.verifyProof(a, b, c, fixedSignals);
        }
        if (!ok) revert InvalidProof();
    }

    /// @dev Unpacks `count` fields starting at `start` (31 bytes each, little-endian) and trims at the first zero byte.
    function _unpack(uint256[] memory s, uint256 start, uint256 count) private pure returns (bytes memory out) {
        out = new bytes(count * FIELD_BYTES);
        uint256 len;
        for (uint256 f; f < count; ++f) {
            uint256 word = s[start + f];
            if (word >> (FIELD_BYTES * 8) != 0) revert InvalidProof();
            for (uint256 i; i < FIELD_BYTES; ++i) {
                uint8 byteValue = uint8(word >> (8 * i));
                if (byteValue == 0) {
                    assembly ("memory-safe") {
                        mstore(out, len)
                    }
                    return out;
                }
                out[len++] = bytes1(byteValue);
            }
        }
        assembly ("memory-safe") {
            mstore(out, len)
        }
    }

    function _toUint64(uint256 v) private pure returns (uint64) {
        if (v > type(uint64).max) revert InvalidProof();
        return uint64(v);
    }

    function _toAddress(uint256 v) private pure returns (address) {
        if (v > type(uint160).max) revert InvalidProof();
        return address(uint160(v));
    }

    function _hashOrZero(bytes memory b) private pure returns (bytes32) {
        return b.length == 0 ? bytes32(0) : keccak256(b);
    }
}
