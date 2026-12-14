// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EmailClaim, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {MockZkEmailVerifier} from "./mocks/MockZkEmailVerifier.sol";
import {HookableUSD} from "./mocks/HookableUSD.sol";

/// @dev Drives the escrow through random, mostly-valid action sequences and records every deal it opens.
contract EscrowHandler is Test {
    uint256 internal constant T0 = 1_781_000_000;
    uint32 internal constant EVENT_DAY = 20_617;
    bytes32 internal constant EVENT_KEY = keccak256("event:E1");
    bytes32 internal constant OWNER_EMAIL = keccak256("email:owner");
    bytes32 internal constant HINT = keccak256("hint:buyer");

    PassVouchEscrow public immutable escrow;
    HookableUSD public immutable usd;
    MockZkEmailVerifier public immutable verifier;

    address[3] public sellers;
    address[3] public buyers;
    bytes32[4] public seats;
    bytes32[] public dealIds;
    uint256 internal nonce;

    constructor(PassVouchEscrow escrow_, HookableUSD usd_, MockZkEmailVerifier verifier_) {
        escrow = escrow_;
        usd = usd_;
        verifier = verifier_;
        for (uint256 i; i < 3; ++i) {
            sellers[i] = makeAddr(string.concat("handler-seller-", vm.toString(i)));
            buyers[i] = makeAddr(string.concat("handler-buyer-", vm.toString(i)));
            usd.mint(buyers[i], 1_000_000_000_000);
            vm.prank(buyers[i]);
            usd.approve(address(escrow), type(uint256).max);
        }
        for (uint256 i; i < 4; ++i) {
            seats[i] = keccak256(abi.encode("handler-seat", i));
        }
    }

    function dealCount() external view returns (uint256) {
        return dealIds.length;
    }

    function _register(EmailClaim memory c) internal returns (bytes memory proof) {
        proof = abi.encode(++nonce);
        verifier.setClaim(keccak256(proof), c);
    }

    function _pickDeal(uint256 seed) internal view returns (bool ok, bytes32 id) {
        if (dealIds.length == 0) return (false, bytes32(0));
        return (true, dealIds[seed % dealIds.length]);
    }

    function _claimBase(ProofKind kind, address subject) internal returns (EmailClaim memory c) {
        c.kind = kind;
        c.provider = Provider.Ticketmaster;
        c.subject = subject;
        c.emailNullifier = keccak256(abi.encode("email-nullifier", ++nonce));
        c.eventKeyHash = EVENT_KEY;
        c.emailTimestamp = uint64(block.timestamp);
    }

    function open(uint256 sellerSeed, uint256 seatSeed, uint256 priceSeed) external {
        address who = sellers[sellerSeed % 3];
        EmailClaim memory c = _claimBase(ProofKind.ListingReceipt, who);
        c.eventDay = EVENT_DAY;
        c.toEmailHash = OWNER_EMAIL;
        c.seatHashes = new bytes32[](1);
        c.seatHashes[0] = seats[seatSeed % 4];
        c.nameHintHash = keccak256("name:seller");
        uint128 amount = uint128(bound(priceSeed, 100, 100_000)) * 10_000;
        bytes memory proof = _register(c);
        vm.prank(who);
        try escrow.openDeal(bytes32(++nonce), amount, proof) returns (bytes32 id) {
            dealIds.push(id);
        } catch {}
    }

    function fund(uint256 dealSeed, uint256 buyerSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        address who = buyers[buyerSeed % 3];
        bytes32 commitment = escrow.buyerEmailCommitmentFor(id, keccak256(abi.encode("email:buyer", who)));
        vm.prank(who);
        try escrow.fund(id, commitment, HINT) {} catch {}
    }

    function mark(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        vm.prank(escrow.getDeal(id).seller);
        try escrow.markTransferred(id) {} catch {}
    }

    function confirm(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        vm.prank(escrow.getDeal(id).buyer);
        try escrow.confirmReceived(id) {} catch {}
    }

    function claim(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        PassVouchEscrow.Deal memory d = escrow.getDeal(id);
        EmailClaim memory c = _claimBase(ProofKind.SellerTransferAccepted, d.seller);
        c.toEmailHash = OWNER_EMAIL;
        c.recipientHintHash = HINT;
        c.eventKeyHash = d.eventKeyHash;
        bytes memory proof = _register(c);
        vm.prank(d.seller);
        try escrow.claimWithProof(id, proof) {} catch {}
    }

    function dispute(uint256 dealSeed, uint256 otherSeat) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        PassVouchEscrow.Deal memory d = escrow.getDeal(id);
        EmailClaim memory c = _claimBase(ProofKind.BuyerTransferAccepted, d.buyer);
        c.toEmailHash = keccak256(abi.encode("email:buyer", d.buyer));
        c.eventKeyHash = d.eventKeyHash;
        c.nameHintHash = keccak256("name:seller");
        c.seatHashes = new bytes32[](1);
        c.seatHashes[0] = seats[otherSeat % 4];
        bytes memory proof = _register(c);
        vm.prank(d.buyer);
        try escrow.disputeWithProof(id, proof) {} catch {}
    }

    function finalize(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        try escrow.finalizeClaim(id) {} catch {}
    }

    function expire(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        try escrow.refundExpired(id) {} catch {}
    }

    function refundBuyer(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        vm.prank(escrow.getDeal(id).seller);
        try escrow.refundBuyer(id) {} catch {}
    }

    function cancel(uint256 dealSeed) external {
        (bool ok, bytes32 id) = _pickDeal(dealSeed);
        if (!ok) return;
        vm.prank(escrow.getDeal(id).seller);
        try escrow.cancelListing(id) {} catch {}
    }

    function withdraw(uint256 actorSeed) external {
        address who = actorSeed % 2 == 0 ? sellers[actorSeed % 3] : buyers[actorSeed % 3];
        vm.prank(who);
        try escrow.withdraw() {} catch {}
    }

    function setBlocked(uint256 actorSeed, bool value) external {
        address who = actorSeed % 2 == 0 ? sellers[actorSeed % 3] : buyers[actorSeed % 3];
        usd.setBlocked(who, value);
    }

    function warp(uint256 secondsForward) external {
        vm.warp(block.timestamp + bound(secondsForward, 0, 6 hours));
    }
}

contract PassVouchEscrowInvariantTest is Test {
    uint256 internal constant T0 = 1_781_000_000;

    PassVouchEscrow internal escrow;
    HookableUSD internal usd;
    MockZkEmailVerifier internal verifier;
    EscrowHandler internal handler;
    address internal feeRecipient = makeAddr("feeRecipient");

    function setUp() public {
        vm.chainId(31_337);
        vm.warp(T0);
        usd = new HookableUSD();
        verifier = new MockZkEmailVerifier();
        escrow = new PassVouchEscrow(
            IERC20(address(usd)),
            verifier,
            feeRecipient,
            makeAddr("owner"),
            PassVouchEscrow.TimerConfig(7200, 14_400, 900, 1800, 300)
        );
        handler = new EscrowHandler(escrow, usd, verifier);
        targetContract(address(handler));
        bytes4[] memory selectors = new bytes4[](12);
        selectors[0] = EscrowHandler.open.selector;
        selectors[1] = EscrowHandler.fund.selector;
        selectors[2] = EscrowHandler.mark.selector;
        selectors[3] = EscrowHandler.confirm.selector;
        selectors[4] = EscrowHandler.claim.selector;
        selectors[5] = EscrowHandler.dispute.selector;
        selectors[6] = EscrowHandler.finalize.selector;
        selectors[7] = EscrowHandler.expire.selector;
        selectors[8] = EscrowHandler.refundBuyer.selector;
        selectors[9] = EscrowHandler.cancel.selector;
        selectors[10] = EscrowHandler.withdraw.selector;
        selectors[11] = EscrowHandler.warp.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    function _isActive(PassVouchEscrow.DealState s) internal pure returns (bool) {
        return s == PassVouchEscrow.DealState.Funded || s == PassVouchEscrow.DealState.Transferred
            || s == PassVouchEscrow.DealState.ClaimPending;
    }

    function _owed() internal view returns (uint256 owed) {
        uint256 n = handler.dealCount();
        for (uint256 i; i < n; ++i) {
            PassVouchEscrow.Deal memory d = escrow.getDeal(handler.dealIds(i));
            if (_isActive(d.state)) owed += d.amount;
        }
        for (uint256 i; i < 3; ++i) {
            owed += escrow.pendingWithdrawal(handler.sellers(i));
            owed += escrow.pendingWithdrawal(handler.buyers(i));
        }
        owed += escrow.pendingWithdrawal(feeRecipient);
    }

    /// @dev The escrow holds exactly what active deals and deferred credits are owed, no more and no less.
    function invariant_escrowBalanceEqualsLiabilities() public view {
        assertEq(usd.balanceOf(address(escrow)), _owed());
    }

    /// @dev A seat lock points at exactly the active deal that holds it, and terminal deals never hold one.
    function invariant_lockMatchesState() public view {
        uint256 n = handler.dealCount();
        for (uint256 i; i < n; ++i) {
            bytes32 id = handler.dealIds(i);
            PassVouchEscrow.Deal memory d = escrow.getDeal(id);
            bytes32 holder = escrow.listingLockOf(d.listingNullifier);
            if (_isActive(d.state)) {
                assertEq(holder, id, "active deal must hold its lock");
            } else {
                assertTrue(holder != id, "terminal or unfunded deal must not hold a lock");
            }
            if (d.state == PassVouchEscrow.DealState.Released) {
                assertTrue(escrow.listingBurned(d.listingNullifier), "released seat must be burned");
            }
            if (
                d.state == PassVouchEscrow.DealState.Refunded
                    && d.reason == PassVouchEscrow.ResolutionReason.SeatMismatchProven
            ) {
                assertTrue(escrow.listingBurned(d.listingNullifier), "seat_mismatch_proven must burn");
            }
        }
    }

    /// @dev At most one active deal per seat, and a burned seat has no active deal.
    function invariant_oneActiveDealPerSeat() public view {
        uint256 n = handler.dealCount();
        for (uint256 i; i < n; ++i) {
            PassVouchEscrow.Deal memory a = escrow.getDeal(handler.dealIds(i));
            if (!_isActive(a.state)) continue;
            assertFalse(escrow.listingBurned(a.listingNullifier), "active deal on burned seat");
            for (uint256 j = i + 1; j < n; ++j) {
                PassVouchEscrow.Deal memory b = escrow.getDeal(handler.dealIds(j));
                if (!_isActive(b.state)) continue;
                assertTrue(a.listingNullifier != b.listingNullifier, "two active deals share a seat");
            }
        }
    }

    /// @dev Terminal deals carry a reason and a resolution time, active and open deals do not.
    function invariant_resolutionFieldsConsistent() public view {
        uint256 n = handler.dealCount();
        for (uint256 i; i < n; ++i) {
            PassVouchEscrow.Deal memory d = escrow.getDeal(handler.dealIds(i));
            bool terminal = d.state == PassVouchEscrow.DealState.Released
                || d.state == PassVouchEscrow.DealState.Refunded || d.state == PassVouchEscrow.DealState.Cancelled;
            assertEq(terminal, d.resolvedAt != 0, "resolvedAt iff terminal");
            assertEq(terminal, uint8(d.reason) != 0, "reason iff terminal");
        }
    }

    /// @dev Tokens are only ever moved, never created or destroyed by the escrow.
    function invariant_supplyConserved() public view {
        uint256 sum = usd.balanceOf(address(escrow)) + usd.balanceOf(feeRecipient);
        for (uint256 i; i < 3; ++i) {
            sum += usd.balanceOf(handler.sellers(i)) + usd.balanceOf(handler.buyers(i));
        }
        assertEq(sum, usd.totalSupply());
    }
}
