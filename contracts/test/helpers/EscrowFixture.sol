// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EmailClaim, ProofKind, Provider} from "../../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../../src/PassVouchEscrow.sol";
import {MockZkEmailVerifier} from "../mocks/MockZkEmailVerifier.sol";
import {HookableUSD} from "../mocks/HookableUSD.sol";

/// @dev Shared setup: escrow on the local chain with the standard timers, a mock verifier, and claim builders.
abstract contract EscrowFixture is Test {
    uint256 internal constant T0 = 1_781_000_000;
    uint32 internal constant EVENT_DAY = 20_617;
    uint128 internal constant AMOUNT = 100_000_000;
    uint128 internal constant FEE = 1_000_000;
    uint256 internal constant START_BALANCE = 1_000_000_000;

    PassVouchEscrow internal escrow;
    HookableUSD internal usd;
    MockZkEmailVerifier internal mockVerifier;

    address internal owner = makeAddr("owner");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");
    address internal buyer2 = makeAddr("buyer2");
    address internal stranger = makeAddr("stranger");
    address internal feeRecipient = makeAddr("feeRecipient");

    bytes32 internal constant REF = bytes32("ref-1");
    bytes32 internal constant EVENT_KEY = keccak256("event:E1");
    bytes32 internal constant SEAT_A = keccak256("seat:A");
    bytes32 internal constant SEAT_B = keccak256("seat:B");
    bytes32 internal constant OWNER_EMAIL = keccak256("email:owner");
    bytes32 internal constant BUYER_EMAIL = keccak256("email:buyer");
    bytes32 internal constant BUYER2_EMAIL = keccak256("email:buyer2");
    bytes32 internal constant HINT = keccak256("hint:buyer");
    bytes32 internal constant NAME = keccak256("name:seller");

    uint256 internal proofCounter;

    function setUp() public virtual {
        vm.chainId(31_337);
        vm.warp(T0);
        usd = new HookableUSD();
        mockVerifier = new MockZkEmailVerifier();
        escrow = new PassVouchEscrow(
            IERC20(address(usd)), mockVerifier, feeRecipient, owner, _standardTimers()
        );
        usd.mint(buyer, START_BALANCE);
        usd.mint(buyer2, START_BALANCE);
        vm.prank(buyer);
        usd.approve(address(escrow), type(uint256).max);
        vm.prank(buyer2);
        usd.approve(address(escrow), type(uint256).max);
    }

    function _standardTimers() internal pure returns (PassVouchEscrow.TimerConfig memory) {
        return PassVouchEscrow.TimerConfig(7200, 14_400, 900, 1800, 300);
    }

    /*//////////////////////////////////////////////////////////////
                                 CLAIMS
    //////////////////////////////////////////////////////////////*/

    function _seats(bytes32 a) internal pure returns (bytes32[] memory s) {
        s = new bytes32[](1);
        s[0] = a;
    }

    function _listingClaim(address subject, bytes32 seat) internal pure returns (EmailClaim memory c) {
        c.kind = ProofKind.ListingReceipt;
        c.provider = Provider.Ticketmaster;
        c.eventDay = EVENT_DAY;
        c.emailTimestamp = uint64(T0 - 3600);
        c.subject = subject;
        c.emailNullifier = keccak256("nullifier:listing");
        c.toEmailHash = OWNER_EMAIL;
        c.eventKeyHash = EVENT_KEY;
        c.seatHashes = _seats(seat);
        c.nameHintHash = NAME;
    }

    function _sellerClaim(address subject, uint64 emailTimestamp, bytes32 nullifier)
        internal
        pure
        returns (EmailClaim memory c)
    {
        c.kind = ProofKind.SellerTransferAccepted;
        c.provider = Provider.Ticketmaster;
        c.emailTimestamp = emailTimestamp;
        c.subject = subject;
        c.emailNullifier = nullifier;
        c.toEmailHash = OWNER_EMAIL;
        c.eventKeyHash = EVENT_KEY;
        c.recipientHintHash = HINT;
    }

    function _buyerClaim(address subject, bytes32[] memory seats, uint64 emailTimestamp, bytes32 nullifier)
        internal
        pure
        returns (EmailClaim memory c)
    {
        c.kind = ProofKind.BuyerTransferAccepted;
        c.provider = Provider.Ticketmaster;
        c.emailTimestamp = emailTimestamp;
        c.subject = subject;
        c.emailNullifier = nullifier;
        c.toEmailHash = BUYER_EMAIL;
        c.eventKeyHash = EVENT_KEY;
        c.seatHashes = seats;
        c.nameHintHash = NAME;
    }

    function _proof(EmailClaim memory c) internal returns (bytes memory proof) {
        proof = abi.encode(++proofCounter);
        mockVerifier.setClaim(keccak256(proof), c);
    }

    /*//////////////////////////////////////////////////////////////
                                 ACTIONS
    //////////////////////////////////////////////////////////////*/

    function _open() internal returns (bytes32 dealId) {
        return _open(seller, REF, SEAT_A, AMOUNT);
    }

    function _open(address who, bytes32 ref, bytes32 seat, uint128 amount) internal returns (bytes32 dealId) {
        bytes memory proof = _proof(_listingClaim(who, seat));
        vm.prank(who);
        dealId = escrow.openDeal(ref, amount, proof);
    }

    function _fund(bytes32 dealId, address who, bytes32 emailHash) internal {
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, emailHash);
        vm.prank(who);
        escrow.fund(dealId, commitment, HINT);
    }

    function _fund(bytes32 dealId) internal {
        _fund(dealId, buyer, BUYER_EMAIL);
    }

    function _openAndFund() internal returns (bytes32 dealId) {
        dealId = _open();
        _fund(dealId);
    }

    function _mark(bytes32 dealId) internal {
        vm.prank(seller);
        escrow.markTransferred(dealId);
    }

    function _claim(bytes32 dealId, bytes32 nullifier) internal {
        uint64 ts = uint64(block.timestamp);
        bytes memory proof = _proof(_sellerClaim(seller, ts, nullifier));
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);
    }

    function _wrongSeatProof(address who, bytes32 nullifier) internal returns (bytes memory) {
        return _proof(_buyerClaim(who, _seats(SEAT_B), uint64(block.timestamp), nullifier));
    }

    function _state(bytes32 dealId) internal view returns (PassVouchEscrow.DealState) {
        return escrow.getDeal(dealId).state;
    }

    function _reason(bytes32 dealId) internal view returns (PassVouchEscrow.ResolutionReason) {
        return escrow.getDeal(dealId).reason;
    }

    function _expectRevert(bytes4 selector) internal {
        vm.expectRevert(selector);
    }
}
