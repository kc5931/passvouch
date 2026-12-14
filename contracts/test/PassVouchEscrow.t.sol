// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EmailClaim, IZkEmailVerifier, IZkEmailVerifierErrors, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {EscrowFixture} from "./helpers/EscrowFixture.sol";
import {HookableUSD} from "./mocks/HookableUSD.sol";

contract PassVouchEscrowTest is EscrowFixture {
    PassVouchEscrow.DealState internal constant OPEN = PassVouchEscrow.DealState.Open;
    PassVouchEscrow.DealState internal constant FUNDED = PassVouchEscrow.DealState.Funded;
    PassVouchEscrow.DealState internal constant TRANSFERRED = PassVouchEscrow.DealState.Transferred;
    PassVouchEscrow.DealState internal constant CLAIM_PENDING = PassVouchEscrow.DealState.ClaimPending;
    PassVouchEscrow.DealState internal constant RELEASED = PassVouchEscrow.DealState.Released;
    PassVouchEscrow.DealState internal constant REFUNDED = PassVouchEscrow.DealState.Refunded;
    PassVouchEscrow.DealState internal constant CANCELLED = PassVouchEscrow.DealState.Cancelled;

    uint256 internal constant REFUNDABLE_UNMARKED = 7200 + 1800;
    uint256 internal constant EVENT_DEADLINE = (uint256(EVENT_DAY) + 2) * 86_400;

    /*//////////////////////////////////////////////////////////////
                               CONSTRUCTOR
    //////////////////////////////////////////////////////////////*/

    function test_constructor_storesConfig() public view {
        assertEq(address(escrow.token()), address(usd));
        assertEq(address(escrow.verifier()), address(mockVerifier));
        assertEq(escrow.feeRecipient(), feeRecipient);
        assertEq(escrow.owner(), owner);
        PassVouchEscrow.TimerConfig memory t = escrow.timerConfig();
        assertEq(t.transferWindow, 7200);
        assertEq(t.inspectWindow, 14_400);
        assertEq(t.challengeWindow, 900);
        assertEq(t.settlementGrace, 1800);
        assertEq(t.maxClockSkew, 300);
        assertEq(escrow.FEE_BPS(), 100);
        assertEq(escrow.CENT(), 10_000);
        assertEq(escrow.MIN_AMOUNT(), 1_000_000);
        assertEq(escrow.MAX_AMOUNT(), 10_000_000_000);
        assertFalse(escrow.paused());
    }

    function test_constructor_revertsOnZeroAddresses() public {
        PassVouchEscrow.TimerConfig memory t = _standardTimers();
        vm.expectRevert(PassVouchEscrow.ZeroAddress.selector);
        new PassVouchEscrow(IERC20(address(0)), mockVerifier, feeRecipient, owner, t);
        vm.expectRevert(PassVouchEscrow.ZeroAddress.selector);
        new PassVouchEscrow(IERC20(address(usd)), IZkEmailVerifier(address(0)), feeRecipient, owner, t);
        vm.expectRevert(PassVouchEscrow.ZeroAddress.selector);
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, address(0), owner, t);
        vm.expectRevert(PassVouchEscrow.ZeroAddress.selector);
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, address(0), t);
    }

    function test_constructor_revertsOnInvalidTimers() public {
        PassVouchEscrow.TimerConfig memory t;
        for (uint256 i; i < 6; ++i) {
            t = _standardTimers();
            if (i == 0) t.transferWindow = 0;
            if (i == 1) t.inspectWindow = 0;
            if (i == 2) t.challengeWindow = 59;
            if (i == 3) t.settlementGrace = 0;
            if (i == 4) t.maxClockSkew = 0;
            if (i == 5) t.maxClockSkew = 901;
            vm.expectRevert(PassVouchEscrow.InvalidTimerConfig.selector);
            new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, t);
        }
        t = _standardTimers();
        t.challengeWindow = 60;
        t.maxClockSkew = 900;
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, t);
    }

    function _demoTimers() internal pure returns (PassVouchEscrow.TimerConfig memory) {
        return PassVouchEscrow.TimerConfig(120, 180, 60, 30, 300);
    }

    function test_constructor_demoTimersForbiddenOnMainnet() public {
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DemoTimersForbidden.selector, 8453));
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _demoTimers());
    }

    function test_constructor_demoTimersForbiddenOnOtherChains() public {
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DemoTimersForbidden.selector, 1));
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _demoTimers());
    }

    function test_constructor_demoTimersAllowedOnTestnets() public {
        vm.chainId(84_532);
        PassVouchEscrow sepolia =
            new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _demoTimers());
        assertEq(sepolia.timerConfig().transferWindow, 120);
        vm.chainId(31_337);
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _demoTimers());
    }

    function test_constructor_standardTimersAllowedOnMainnet() public {
        vm.chainId(8453);
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _standardTimers());
    }

    function test_constructor_partialDemoOverrideIsStillDemo() public {
        vm.chainId(8453);
        PassVouchEscrow.TimerConfig memory t = _standardTimers();
        t.settlementGrace = 1799;
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DemoTimersForbidden.selector, 8453));
        new PassVouchEscrow(IERC20(address(usd)), mockVerifier, feeRecipient, owner, t);
    }

    /*//////////////////////////////////////////////////////////////
                                 OPEN DEAL
    //////////////////////////////////////////////////////////////*/

    function test_openDeal_storesDealAndEmits() public {
        bytes memory proof = _proof(_listingClaim(seller, SEAT_A));
        bytes32 dealId = escrow.computeDealId(seller, REF);
        bytes32 nullifier = escrow.listingNullifierFor(SEAT_A, OWNER_EMAIL);

        vm.expectEmit(true, true, false, true);
        emit PassVouchEscrow.DealOpened(
            dealId, seller, REF, uint8(Provider.Ticketmaster), AMOUNT, FEE, SEAT_A, EVENT_KEY, nullifier, EVENT_DAY
        );
        vm.prank(seller);
        bytes32 returned = escrow.openDeal(REF, AMOUNT, proof);

        assertEq(returned, dealId);
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(d.seller, seller);
        assertEq(d.buyer, address(0));
        assertEq(d.amount, AMOUNT);
        assertEq(d.fee, FEE);
        assertEq(uint8(d.provider), uint8(Provider.Ticketmaster));
        assertEq(uint8(d.state), uint8(OPEN));
        assertEq(uint8(d.reason), 0);
        assertEq(d.eventDay, EVENT_DAY);
        assertEq(d.openedAt, T0);
        assertEq(d.ref, REF);
        assertEq(d.seatHash, SEAT_A);
        assertEq(d.eventKeyHash, EVENT_KEY);
        assertEq(d.listingNullifier, nullifier);
        assertEq(d.sellerNameHintHash, NAME);
        assertEq(escrow.listingLockOf(nullifier), bytes32(0));
    }

    function test_openDeal_amountBoundsAndWholeCents() public {
        bytes memory proof = _proof(_listingClaim(seller, SEAT_A));
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.AmountNotWholeCents.selector, 100_000_001));
        escrow.openDeal(REF, 100_000_001, proof);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.AmountOutOfRange.selector, 990_000));
        escrow.openDeal(REF, 990_000, proof);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.AmountOutOfRange.selector, 10_000_010_000));
        escrow.openDeal(REF, 10_000_010_000, proof);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.AmountOutOfRange.selector, 0));
        escrow.openDeal(REF, 0, proof);

        vm.prank(seller);
        bytes32 low = escrow.openDeal(REF, 1_000_000, proof);
        assertEq(escrow.getDeal(low).fee, 10_000);

        bytes memory proof2 = _proof(_listingClaim(seller, SEAT_B));
        vm.prank(seller);
        bytes32 high = escrow.openDeal(bytes32("ref-2"), 10_000_000_000, proof2);
        assertEq(escrow.getDeal(high).fee, 100_000_000);
    }

    function test_openDeal_wrongKind() public {
        EmailClaim memory c = _listingClaim(seller, SEAT_A);
        c.kind = ProofKind.SellerTransferAccepted;
        bytes memory proof = _proof(c);
        vm.prank(seller);
        vm.expectRevert(
            abi.encodeWithSelector(
                PassVouchEscrow.ProofKindMismatch.selector,
                uint8(ProofKind.ListingReceipt),
                uint8(ProofKind.SellerTransferAccepted)
            )
        );
        escrow.openDeal(REF, AMOUNT, proof);
    }

    function test_openDeal_proofFrontRunRejected() public {
        bytes memory proof = _proof(_listingClaim(seller, SEAT_A));
        vm.prank(stranger);
        vm.expectRevert(PassVouchEscrow.ProofSubjectMismatch.selector);
        escrow.openDeal(REF, AMOUNT, proof);
        assertEq(uint8(escrow.getDeal(escrow.computeDealId(stranger, REF)).state), 0);
    }

    function test_openDeal_unknownProofBubblesVerifierError() public {
        vm.prank(seller);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        escrow.openDeal(REF, AMOUNT, hex"deadbeef");
    }

    function test_openDeal_seatCountMustBeOne() public {
        EmailClaim memory c = _listingClaim(seller, SEAT_A);
        c.seatHashes = new bytes32[](0);
        bytes memory none = _proof(c);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.ListingSeatCount.selector, 0));
        escrow.openDeal(REF, AMOUNT, none);

        c.seatHashes = new bytes32[](2);
        c.seatHashes[0] = SEAT_A;
        c.seatHashes[1] = SEAT_B;
        bytes memory two = _proof(c);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.ListingSeatCount.selector, 2));
        escrow.openDeal(REF, AMOUNT, two);
    }

    function test_openDeal_eventDeadlineBoundary() public {
        bytes memory proof = _proof(_listingClaim(seller, SEAT_A));
        vm.warp(EVENT_DEADLINE - 1);
        vm.prank(seller);
        escrow.openDeal(REF, AMOUNT, proof);

        bytes memory proof2 = _proof(_listingClaim(seller, SEAT_B));
        vm.warp(EVENT_DEADLINE);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.EventAlreadyPassed.selector, EVENT_DAY));
        escrow.openDeal(bytes32("ref-2"), AMOUNT, proof2);
    }

    function test_openDeal_absentEventDayRejected() public {
        EmailClaim memory c = _listingClaim(seller, SEAT_A);
        c.eventDay = 0;
        bytes memory proof = _proof(c);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.EventAlreadyPassed.selector, 0));
        escrow.openDeal(REF, AMOUNT, proof);
    }

    function test_openDeal_duplicateRefRejected() public {
        bytes32 dealId = _open();
        bytes memory proof = _proof(_listingClaim(seller, SEAT_B));
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealAlreadyExists.selector, dealId));
        escrow.openDeal(REF, AMOUNT, proof);
    }

    function test_openDeal_sameRefDifferentSellersDoNotCollide() public {
        bytes32 a = _open(seller, REF, SEAT_A, AMOUNT);
        bytes32 b = _open(stranger, REF, SEAT_B, AMOUNT);
        assertTrue(a != b);
    }

    function test_openDeal_openListingsHoldNoLock() public {
        bytes32 a = _open(seller, REF, SEAT_A, AMOUNT);
        bytes32 b = _open(stranger, REF, SEAT_A, AMOUNT);
        assertTrue(a != b);
        assertEq(escrow.listingLockOf(escrow.listingNullifierFor(SEAT_A, OWNER_EMAIL)), bytes32(0));
    }

    function test_openDeal_pausedBlocks() public {
        vm.prank(owner);
        escrow.pause();
        bytes memory proof = _proof(_listingClaim(seller, SEAT_A));
        vm.prank(seller);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.openDeal(REF, AMOUNT, proof);
    }

    /*//////////////////////////////////////////////////////////////
                                   FUND
    //////////////////////////////////////////////////////////////*/

    function test_fund_movesTokensAndLocksSeat() public {
        bytes32 dealId = _open();
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER_EMAIL);

        vm.expectEmit(true, true, false, true);
        emit PassVouchEscrow.DealFunded(dealId, buyer, commitment, HINT, uint64(T0), uint64(T0 + 7200));
        vm.prank(buyer);
        escrow.fund(dealId, commitment, HINT);

        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(FUNDED));
        assertEq(d.buyer, buyer);
        assertEq(d.buyerEmailCommitment, commitment);
        assertEq(d.recipientHintHash, HINT);
        assertEq(d.fundedAt, T0);
        assertEq(d.transferWindowEndsAt, T0 + 7200);
        assertEq(escrow.listingLockOf(d.listingNullifier), dealId);
        assertEq(escrow.fundedDealBySeat(SEAT_A), dealId);
        assertEq(usd.balanceOf(address(escrow)), AMOUNT);
        assertEq(usd.balanceOf(buyer), START_BALANCE - AMOUNT);
        assertEq(escrow.refundableAt(dealId), T0 + REFUNDABLE_UNMARKED);
    }

    function test_fund_secondBuyerRevertsInvalidState() public {
        bytes32 dealId = _openAndFund();
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER2_EMAIL);
        vm.prank(buyer2);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(FUNDED)));
        escrow.fund(dealId, commitment, HINT);
    }

    function test_fund_sellerCannotBuy() public {
        bytes32 dealId = _open();
        usd.mint(seller, AMOUNT);
        vm.startPrank(seller);
        usd.approve(address(escrow), AMOUNT);
        vm.expectRevert(PassVouchEscrow.SellerCannotBuy.selector);
        escrow.fund(dealId, keccak256("c"), HINT);
        vm.stopPrank();
    }

    function test_fund_zeroCommitmentOrHint() public {
        bytes32 dealId = _open();
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.ZeroCommitment.selector);
        escrow.fund(dealId, bytes32(0), HINT);
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.ZeroCommitment.selector);
        escrow.fund(dealId, keccak256("c"), bytes32(0));
    }

    function test_fund_unknownDeal() public {
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealNotFound.selector, bytes32("nope")));
        escrow.fund(bytes32("nope"), keccak256("c"), HINT);
    }

    function test_fund_eventDeadlineBoundary() public {
        bytes32 dealId = _open();
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER_EMAIL);
        vm.warp(EVENT_DEADLINE);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.EventAlreadyPassed.selector, EVENT_DAY));
        escrow.fund(dealId, commitment, HINT);

        vm.warp(EVENT_DEADLINE - 1);
        vm.prank(buyer);
        escrow.fund(dealId, commitment, HINT);
        assertEq(uint8(_state(dealId)), uint8(FUNDED));
    }

    function test_fund_seatInEscrowBlocksSecondListing() public {
        bytes32 first = _open(seller, REF, SEAT_A, AMOUNT);
        bytes32 second = _open(stranger, REF, SEAT_A, AMOUNT);
        _fund(first);
        bytes32 nullifier = escrow.listingNullifierFor(SEAT_A, OWNER_EMAIL);

        bytes32 commitment = escrow.buyerEmailCommitmentFor(second, BUYER2_EMAIL);
        vm.prank(buyer2);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.SeatInEscrow.selector, nullifier, first));
        escrow.fund(second, commitment, HINT);
    }

    function test_fund_seatAlreadySoldAfterRelease() public {
        bytes32 first = _open(seller, REF, SEAT_A, AMOUNT);
        bytes32 second = _open(stranger, REF, SEAT_A, AMOUNT);
        _fund(first);
        vm.prank(buyer);
        escrow.confirmReceived(first);

        bytes32 nullifier = escrow.listingNullifierFor(SEAT_A, OWNER_EMAIL);
        bytes32 commitment = escrow.buyerEmailCommitmentFor(second, BUYER2_EMAIL);
        vm.prank(buyer2);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.SeatAlreadySold.selector, nullifier));
        escrow.fund(second, commitment, HINT);
    }

    function test_fund_pausedBlocks() public {
        bytes32 dealId = _open();
        vm.prank(owner);
        escrow.pause();
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER_EMAIL);
        vm.prank(buyer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.fund(dealId, commitment, HINT);
    }

    function test_fund_failedTokenPullLeavesDealOpen() public {
        bytes32 dealId = _open();
        vm.prank(buyer);
        usd.approve(address(escrow), 0);
        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER_EMAIL);
        vm.prank(buyer);
        vm.expectRevert();
        escrow.fund(dealId, commitment, HINT);
        assertEq(uint8(_state(dealId)), uint8(OPEN));
        assertEq(escrow.listingLockOf(escrow.listingNullifierFor(SEAT_A, OWNER_EMAIL)), bytes32(0));
    }

    /*//////////////////////////////////////////////////////////////
                             MARK TRANSFERRED
    //////////////////////////////////////////////////////////////*/

    function test_markTransferred_setsInspectWindow() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 100);
        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.TransferMarked(dealId, uint64(T0 + 100), uint64(T0 + 100 + 14_400));
        _mark(dealId);
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(TRANSFERRED));
        assertEq(d.transferMarkedAt, T0 + 100);
        assertEq(d.inspectWindowEndsAt, T0 + 100 + 14_400);
        assertEq(escrow.refundableAt(dealId), T0 + 100 + 14_400 + 1800);
    }

    function test_markTransferred_windowBoundary() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 7200);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.TransferWindowClosed.selector, uint64(T0 + 7200)));
        escrow.markTransferred(dealId);

        vm.warp(T0 + 7199);
        _mark(dealId);
        assertEq(uint8(_state(dealId)), uint8(TRANSFERRED));
    }

    function test_markTransferred_guards() public {
        bytes32 dealId = _open();
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(OPEN)));
        escrow.markTransferred(dealId);

        _fund(dealId);
        vm.prank(stranger);
        vm.expectRevert(PassVouchEscrow.NotSeller.selector);
        escrow.markTransferred(dealId);

        _mark(dealId);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(TRANSFERRED)));
        escrow.markTransferred(dealId);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealNotFound.selector, bytes32("x")));
        escrow.markTransferred(bytes32("x"));
    }

    /*//////////////////////////////////////////////////////////////
                             CONFIRM RECEIVED
    //////////////////////////////////////////////////////////////*/

    function test_confirmReceived_releasesAndSplitsFee() public {
        bytes32 dealId = _openAndFund();
        _mark(dealId);

        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.DealResolved(
            dealId, uint8(RELEASED), uint8(PassVouchEscrow.ResolutionReason.BuyerConfirmed), AMOUNT - FEE, FEE, 0, uint64(T0)
        );
        vm.prank(buyer);
        escrow.confirmReceived(dealId);

        assertEq(uint8(_state(dealId)), uint8(RELEASED));
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.BuyerConfirmed));
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(usd.balanceOf(feeRecipient), FEE);
        assertEq(usd.balanceOf(address(escrow)), 0);
        assertEq(escrow.getDeal(dealId).resolvedAt, T0);

        bytes32 n = escrow.getDeal(dealId).listingNullifier;
        assertTrue(escrow.listingBurned(n));
        assertEq(escrow.listingLockOf(n), bytes32(0));
    }

    function test_confirmReceived_fromFundedAndClaimPending() public {
        bytes32 a = _openAndFund();
        vm.prank(buyer);
        escrow.confirmReceived(a);
        assertEq(uint8(_reason(a)), uint8(PassVouchEscrow.ResolutionReason.BuyerConfirmed));

        bytes32 b = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(b);
        _claim(b, keccak256("n1"));
        assertEq(uint8(_state(b)), uint8(CLAIM_PENDING));
        vm.prank(buyer);
        escrow.confirmReceived(b);
        assertEq(uint8(_state(b)), uint8(RELEASED));
        assertEq(uint8(_reason(b)), uint8(PassVouchEscrow.ResolutionReason.BuyerConfirmed));
    }

    function test_confirmReceived_allowedAfterDeadlines() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + REFUNDABLE_UNMARKED + 10 days);
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        assertEq(uint8(_state(dealId)), uint8(RELEASED));
    }

    function test_confirmReceived_guards() public {
        bytes32 dealId = _open();
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.confirmReceived(dealId);

        _fund(dealId);
        vm.prank(stranger);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.confirmReceived(dealId);
        vm.prank(seller);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.confirmReceived(dealId);

        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(RELEASED)));
        escrow.confirmReceived(dealId);
    }

    /*//////////////////////////////////////////////////////////////
                              CLAIM WITH PROOF
    //////////////////////////////////////////////////////////////*/

    function test_claimWithProof_startsChallengeWindow() public {
        bytes32 dealId = _openAndFund();
        _mark(dealId);
        vm.warp(T0 + 500);
        bytes32 emailNullifier = keccak256("n1");
        bytes32 accept = escrow.acceptNullifierFor(emailNullifier);

        bytes memory proof = _proof(_sellerClaim(seller, uint64(T0 + 500), emailNullifier));
        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.ClaimInitiated(dealId, accept, uint64(T0 + 500), uint64(T0 + 500), uint64(T0 + 1400));
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);

        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint8(d.state), uint8(CLAIM_PENDING));
        assertEq(d.claimInitiatedAt, T0 + 500);
        assertEq(d.claimWindowEndsAt, T0 + 1400);
        assertEq(d.claimEmailAt, T0 + 500);
        assertEq(d.claimAcceptNullifier, accept);
        assertTrue(escrow.acceptNullifierUsed(accept));
        assertEq(usd.balanceOf(address(escrow)), AMOUNT);
    }

    function test_claimWithProof_deadlineBoundaryFromFunded() public {
        bytes32 dealId = _openAndFund();
        bytes memory late = _proof(_sellerClaim(seller, uint64(T0 + REFUNDABLE_UNMARKED), keccak256("late")));
        vm.warp(T0 + REFUNDABLE_UNMARKED);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DeadlinePassed.selector, uint64(T0 + REFUNDABLE_UNMARKED)));
        escrow.claimWithProof(dealId, late);

        vm.warp(T0 + REFUNDABLE_UNMARKED - 1);
        _claim(dealId, keccak256("ok"));
        assertEq(uint8(_state(dealId)), uint8(CLAIM_PENDING));
    }

    function test_claimWithProof_deadlineBoundaryFromTransferred() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 100);
        _mark(dealId);
        uint256 refundable = T0 + 100 + 14_400 + 1800;
        bytes memory late = _proof(_sellerClaim(seller, uint64(refundable), keccak256("late")));
        vm.warp(refundable);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DeadlinePassed.selector, uint64(refundable)));
        escrow.claimWithProof(dealId, late);

        vm.warp(refundable - 1);
        _claim(dealId, keccak256("ok"));
        assertEq(uint8(_state(dealId)), uint8(CLAIM_PENDING));
    }

    function test_claimWithProof_guards() public {
        bytes32 dealId = _open();
        bytes memory p = _proof(_sellerClaim(seller, uint64(T0), keccak256("n")));
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(OPEN)));
        escrow.claimWithProof(dealId, p);

        _fund(dealId);
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.NotSeller.selector);
        escrow.claimWithProof(dealId, p);

        _claim(dealId, keccak256("n1"));
        bytes memory again = _proof(_sellerClaim(seller, uint64(T0), keccak256("n2")));
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(CLAIM_PENDING)));
        escrow.claimWithProof(dealId, again);
    }

    function test_claimWithProof_proofChecks() public {
        bytes32 dealId = _openAndFund();
        EmailClaim memory c = _sellerClaim(seller, uint64(T0), keccak256("n"));

        c.kind = ProofKind.BuyerTransferAccepted;
        _expectClaimRevert(
            dealId,
            c,
            abi.encodeWithSelector(
                PassVouchEscrow.ProofKindMismatch.selector,
                uint8(ProofKind.SellerTransferAccepted),
                uint8(ProofKind.BuyerTransferAccepted)
            )
        );

        c = _sellerClaim(stranger, uint64(T0), keccak256("n"));
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.ProofSubjectMismatch.selector));

        c = _sellerClaim(seller, uint64(T0), keccak256("n"));
        c.provider = Provider.AXS;
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.ProviderMismatch.selector));

        c = _sellerClaim(seller, uint64(T0), keccak256("n"));
        c.eventKeyHash = keccak256("event:other");
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.EventMismatch.selector));

        c = _sellerClaim(seller, uint64(T0), keccak256("n"));
        c.recipientHintHash = bytes32(0);
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.RecipientMismatch.selector));

        c.recipientHintHash = keccak256("hint:someone-else");
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.RecipientMismatch.selector));

        c = _sellerClaim(seller, uint64(T0), keccak256("n"));
        c.seatHashes = _seats(SEAT_B);
        _expectClaimRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.ClaimSeatMismatch.selector));
    }

    function test_claimWithProof_acceptsSeatListContainingDealSeat() public {
        bytes32 dealId = _openAndFund();
        EmailClaim memory c = _sellerClaim(seller, uint64(T0), keccak256("n"));
        c.seatHashes = new bytes32[](2);
        c.seatHashes[0] = SEAT_B;
        c.seatHashes[1] = SEAT_A;
        bytes memory proof = _proof(c);
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);
        assertEq(uint8(_state(dealId)), uint8(CLAIM_PENDING));
    }

    function test_claimWithProof_emailTimestampBoundaries() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 1000);

        EmailClaim memory c = _sellerClaim(seller, uint64(T0 - 301), keccak256("n"));
        _expectClaimRevert(
            dealId, c, abi.encodeWithSelector(PassVouchEscrow.EmailTooEarly.selector, uint64(T0 - 301), uint64(T0))
        );

        c = _sellerClaim(seller, uint64(T0 + 1000 + 301), keccak256("n"));
        _expectClaimRevert(
            dealId, c, abi.encodeWithSelector(PassVouchEscrow.EmailInFuture.selector, uint64(T0 + 1000 + 301))
        );

        c = _sellerClaim(seller, uint64(T0 + 1000 + 300), keccak256("future-edge"));
        bytes memory proof = _proof(c);
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);
        assertEq(uint8(_state(dealId)), uint8(CLAIM_PENDING));
    }

    function test_claimWithProof_emailTimestampEarlyEdgeAccepted() public {
        bytes32 dealId = _openAndFund();
        bytes memory proof = _proof(_sellerClaim(seller, uint64(T0 - 300), keccak256("early-edge")));
        vm.prank(seller);
        escrow.claimWithProof(dealId, proof);
        assertEq(uint8(_state(dealId)), uint8(CLAIM_PENDING));
    }

    function test_claimWithProof_replayAcrossDeals() public {
        bytes32 first = _openAndFund();
        bytes32 second = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(second);

        bytes32 emailNullifier = keccak256("shared-email");
        _claim(first, emailNullifier);

        bytes memory replay = _proof(_sellerClaim(seller, uint64(T0), emailNullifier));
        bytes memory err =
            abi.encodeWithSelector(PassVouchEscrow.AcceptNullifierAlreadyUsed.selector, escrow.acceptNullifierFor(emailNullifier));
        vm.prank(seller);
        vm.expectRevert(err);
        escrow.claimWithProof(second, replay);
    }

    function test_claimWithProof_unknownDeal() public {
        bytes memory p = _proof(_sellerClaim(seller, uint64(T0), keccak256("n")));
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealNotFound.selector, bytes32("nope")));
        escrow.claimWithProof(bytes32("nope"), p);
    }

    function _expectClaimRevert(bytes32 dealId, EmailClaim memory c, bytes memory err) internal {
        bytes memory proof = _proof(c);
        vm.prank(seller);
        vm.expectRevert(err);
        escrow.claimWithProof(dealId, proof);
    }

    /*//////////////////////////////////////////////////////////////
                               FINALIZE CLAIM
    //////////////////////////////////////////////////////////////*/

    function test_finalizeClaim_boundary() public {
        bytes32 dealId = _openAndFund();
        _claim(dealId, keccak256("n"));
        uint256 endsAt = T0 + 900;

        vm.warp(endsAt - 1);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.ChallengeWindowOpen.selector, uint64(endsAt)));
        escrow.finalizeClaim(dealId);

        vm.warp(endsAt);
        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.DealResolved(
            dealId, uint8(RELEASED), uint8(PassVouchEscrow.ResolutionReason.ClaimFinalized), AMOUNT - FEE, FEE, 0, uint64(endsAt)
        );
        vm.prank(stranger);
        escrow.finalizeClaim(dealId);

        assertEq(uint8(_state(dealId)), uint8(RELEASED));
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.ClaimFinalized));
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(usd.balanceOf(feeRecipient), FEE);
    }

    function test_finalizeClaim_requiresClaimPending() public {
        bytes32 dealId = _openAndFund();
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(FUNDED)));
        escrow.finalizeClaim(dealId);
    }

    function test_finalizeClaim_lateClaimStillGetsFullChallengeWindow() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + REFUNDABLE_UNMARKED - 1);
        _claim(dealId, keccak256("n"));
        PassVouchEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(d.claimWindowEndsAt, T0 + REFUNDABLE_UNMARKED - 1 + 900);

        vm.warp(T0 + REFUNDABLE_UNMARKED + 100);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(CLAIM_PENDING)));
        escrow.refundExpired(dealId);
    }

    /*//////////////////////////////////////////////////////////////
                              DISPUTE WITH PROOF
    //////////////////////////////////////////////////////////////*/

    function test_disputeWithProof_wrongSeatRefundsAndBurnsLock() public {
        bytes32 dealId = _openAndFund();
        _mark(dealId);
        _claim(dealId, keccak256("seller-claim"));

        bytes32 emailNullifier = keccak256("wrong-seat-email");
        bytes memory proof = _wrongSeatProof(buyer, emailNullifier);
        bytes32 accept = escrow.acceptNullifierFor(emailNullifier);

        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.DisputeProven(dealId, accept, _seats(SEAT_B));
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);

        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.SeatMismatchProven));
        assertEq(usd.balanceOf(buyer), START_BALANCE);
        assertEq(usd.balanceOf(seller), 0);
        assertEq(usd.balanceOf(feeRecipient), 0);
        assertEq(usd.balanceOf(address(escrow)), 0);
        assertTrue(escrow.acceptNullifierUsed(accept));

        bytes32 n = escrow.getDeal(dealId).listingNullifier;
        assertTrue(escrow.listingBurned(n));
        assertEq(escrow.listingLockOf(n), bytes32(0));

        bytes memory relist = _proof(_listingClaim(stranger, SEAT_A));
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.SeatAlreadySold.selector, n));
        escrow.openDeal(bytes32("ref-2"), AMOUNT, relist);
    }

    function test_disputeWithProof_preemptiveFromFundedAndTransferred() public {
        bytes32 a = _openAndFund();
        bytes memory pa = _wrongSeatProof(buyer, keccak256("e1"));
        vm.prank(buyer);
        escrow.disputeWithProof(a, pa);
        assertEq(uint8(_state(a)), uint8(REFUNDED));

        bytes32 b = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(b);
        _mark(b);
        EmailClaim memory c = _buyerClaim(buyer, _seats(keccak256("seat:C")), uint64(T0), keccak256("e2"));
        bytes memory pb = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(b, pb);
        assertEq(uint8(_state(b)), uint8(REFUNDED));
    }

    function test_disputeWithProof_challengeWindowBoundary() public {
        bytes32 dealId = _openAndFund();
        _claim(dealId, keccak256("seller-claim"));
        uint256 endsAt = T0 + 900;

        bytes memory late = _wrongSeatProof(buyer, keccak256("late"));
        vm.warp(endsAt);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.ChallengeWindowClosed.selector, uint64(endsAt)));
        escrow.disputeWithProof(dealId, late);

        vm.warp(endsAt - 1);
        bytes memory inTime = _wrongSeatProof(buyer, keccak256("in-time"));
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, inTime);
        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
    }

    function test_disputeWithProof_stillAllowedFromFundedAfterRefundableAt() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + REFUNDABLE_UNMARKED + 1);
        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.SeatMismatchProven));
    }

    function test_disputeWithProof_guards() public {
        bytes32 dealId = _open();
        bytes memory p = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.disputeWithProof(dealId, p);

        _fund(dealId);
        vm.prank(seller);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.disputeWithProof(dealId, p);

        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(RELEASED)));
        escrow.disputeWithProof(dealId, p);
    }

    function test_disputeWithProof_proofChecks() public {
        bytes32 dealId = _openAndFund();
        EmailClaim memory c;

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.kind = ProofKind.SellerTransferAccepted;
        _expectDisputeRevert(
            dealId,
            c,
            abi.encodeWithSelector(
                PassVouchEscrow.ProofKindMismatch.selector,
                uint8(ProofKind.BuyerTransferAccepted),
                uint8(ProofKind.SellerTransferAccepted)
            )
        );

        c = _buyerClaim(stranger, _seats(SEAT_B), uint64(T0), keccak256("n"));
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.ProofSubjectMismatch.selector));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.provider = Provider.AXS;
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.ProviderMismatch.selector));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.eventKeyHash = keccak256("event:other");
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.EventMismatch.selector));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.toEmailHash = keccak256("email:someone-else");
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.NotDealRecipient.selector));

        c = _buyerClaim(buyer, new bytes32[](0), uint64(T0), keccak256("n"));
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.NoSeatsProven.selector));

        c = _buyerClaim(buyer, _seats(SEAT_A), uint64(T0), keccak256("n"));
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.SeatMatches.selector));

        c = _buyerClaim(buyer, _both(SEAT_B, SEAT_A), uint64(T0), keccak256("n"));
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.SeatMatches.selector));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.nameHintHash = keccak256("name:other");
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.SenderMismatch.selector));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.nameHintHash = bytes32(0);
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.SenderMismatch.selector));
    }

    function test_disputeWithProof_nameCheckSkippedWhenListingHadNoName() public {
        EmailClaim memory listing = _listingClaim(seller, SEAT_A);
        listing.nameHintHash = bytes32(0);
        bytes memory lp = _proof(listing);
        vm.prank(seller);
        bytes32 dealId = escrow.openDeal(REF, AMOUNT, lp);
        _fund(dealId);

        EmailClaim memory c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0), keccak256("n"));
        c.nameHintHash = keccak256("name:anyone");
        bytes memory proof = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);
        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
    }

    function test_disputeWithProof_emailTimestampBoundaries() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 1000);

        EmailClaim memory c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0 - 301), keccak256("n"));
        _expectDisputeRevert(
            dealId, c, abi.encodeWithSelector(PassVouchEscrow.EmailTooEarly.selector, uint64(T0 - 301), uint64(T0))
        );

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0 + 1301), keccak256("n"));
        _expectDisputeRevert(dealId, c, abi.encodeWithSelector(PassVouchEscrow.EmailInFuture.selector, uint64(T0 + 1301)));

        c = _buyerClaim(buyer, _seats(SEAT_B), uint64(T0 - 300), keccak256("edge"));
        bytes memory proof = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);
        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
    }

    function test_disputeWithProof_emailReplayAcrossDeals() public {
        bytes32 first = _openAndFund();
        bytes32 second = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(second);

        bytes32 emailNullifier = keccak256("shared-email");
        EmailClaim memory c = _buyerClaim(buyer, _seats(keccak256("seat:C")), uint64(T0), emailNullifier);
        bytes memory p1 = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(first, p1);

        bytes memory p2 = _proof(c);
        bytes memory err =
            abi.encodeWithSelector(PassVouchEscrow.AcceptNullifierAlreadyUsed.selector, escrow.acceptNullifierFor(emailNullifier));
        vm.prank(buyer);
        vm.expectRevert(err);
        escrow.disputeWithProof(second, p2);
    }

    function test_disputeWithProof_proofFrontRunRejected() public {
        bytes32 dealId = _openAndFund();
        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(stranger);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.disputeWithProof(dealId, proof);

        vm.prank(seller);
        vm.expectRevert(PassVouchEscrow.NotBuyer.selector);
        escrow.disputeWithProof(dealId, proof);
    }

    function _expectDisputeRevert(bytes32 dealId, EmailClaim memory c, bytes memory err) internal {
        bytes memory proof = _proof(c);
        vm.prank(buyer);
        vm.expectRevert(err);
        escrow.disputeWithProof(dealId, proof);
    }

    function _both(bytes32 a, bytes32 b) internal pure returns (bytes32[] memory s) {
        s = new bytes32[](2);
        s[0] = a;
        s[1] = b;
    }

    /*//////////////////////////////////////////////////////////////
                          T8: CROSS-DEAL FALSE DISPUTE
    //////////////////////////////////////////////////////////////*/

    function _twoDealsSameBuyer() internal returns (bytes32 dealA, bytes32 dealB) {
        dealA = _open(seller, REF, SEAT_A, AMOUNT);
        dealB = _open(stranger, bytes32("ref-b"), SEAT_B, AMOUNT);
        _fund(dealA);
        _fund(dealB);
    }

    function test_T8_otherSeatBoughtOnPlatformByTheSameBuyerCannotDispute() public {
        (bytes32 dealA, bytes32 dealB) = _twoDealsSameBuyer();
        bytes memory proof = _wrongSeatProof(buyer, keccak256("seat-b-transfer-email"));
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.SeatBelongsToOtherDeal.selector, dealB));
        escrow.disputeWithProof(dealA, proof);
        assertEq(uint8(_state(dealA)), uint8(FUNDED));
        assertEq(usd.balanceOf(address(escrow)), 2 * uint256(AMOUNT));
    }

    function test_T8_rejectedEvenAfterOtherDealResolved() public {
        (bytes32 dealA, bytes32 dealB) = _twoDealsSameBuyer();
        vm.prank(buyer);
        escrow.confirmReceived(dealB);
        bytes memory proof = _wrongSeatProof(buyer, keccak256("seat-b-transfer-email"));
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.SeatBelongsToOtherDeal.selector, dealB));
        escrow.disputeWithProof(dealA, proof);
    }

    function test_T8_unrelatedSeatInTheEmailStillAllowsDispute() public {
        (bytes32 dealA,) = _twoDealsSameBuyer();
        bytes32 seatC = keccak256("seat:C");
        EmailClaim memory c = _buyerClaim(buyer, _both(SEAT_B, seatC), uint64(T0), keccak256("e"));
        bytes memory proof = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(dealA, proof);
        assertEq(uint8(_state(dealA)), uint8(REFUNDED));
    }

    function test_T8_otherDealBelongsToAnotherBuyerDoesNotBlock() public {
        bytes32 dealA = _open(seller, REF, SEAT_A, AMOUNT);
        bytes32 dealB = _open(stranger, bytes32("ref-b"), SEAT_B, AMOUNT);
        _fund(dealA);
        _fund(dealB, buyer2, BUYER2_EMAIL);

        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(buyer);
        escrow.disputeWithProof(dealA, proof);
        assertEq(uint8(_state(dealA)), uint8(REFUNDED));
        assertEq(uint8(_state(dealB)), uint8(FUNDED));
    }

    function test_T8_seatNeverFundedOnPlatformIsAcceptedResidualRisk() public {
        bytes32 dealA = _openAndFund();
        assertEq(escrow.fundedDealBySeat(SEAT_B), bytes32(0));
        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(buyer);
        escrow.disputeWithProof(dealA, proof);
        assertEq(uint8(_state(dealA)), uint8(REFUNDED));
    }

    function test_T8_seatOfCancelledOrOpenDealDoesNotBlock() public {
        bytes32 dealA = _open(seller, REF, SEAT_A, AMOUNT);
        _open(stranger, bytes32("ref-b"), SEAT_B, AMOUNT);
        _fund(dealA);
        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        vm.prank(buyer);
        escrow.disputeWithProof(dealA, proof);
        assertEq(uint8(_state(dealA)), uint8(REFUNDED));
    }

    /*//////////////////////////////////////////////////////////////
                               REFUND EXPIRED
    //////////////////////////////////////////////////////////////*/

    function test_refundExpired_transferWindowBoundary() public {
        bytes32 dealId = _openAndFund();
        uint256 at = T0 + REFUNDABLE_UNMARKED;

        vm.warp(at - 1);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DeadlineNotReached.selector, uint64(at)));
        escrow.refundExpired(dealId);

        vm.warp(at);
        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.DealResolved(
            dealId, uint8(REFUNDED), uint8(PassVouchEscrow.ResolutionReason.TransferWindowExpired), 0, 0, AMOUNT, uint64(at)
        );
        vm.prank(stranger);
        escrow.refundExpired(dealId);

        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.TransferWindowExpired));
        assertEq(usd.balanceOf(buyer), START_BALANCE);
        assertEq(usd.balanceOf(address(escrow)), 0);

        bytes32 n = escrow.getDeal(dealId).listingNullifier;
        assertFalse(escrow.listingBurned(n));
        assertEq(escrow.listingLockOf(n), bytes32(0));
    }

    function test_refundExpired_inspectWindowBoundary() public {
        bytes32 dealId = _openAndFund();
        vm.warp(T0 + 100);
        _mark(dealId);
        uint256 at = T0 + 100 + 14_400 + 1800;

        vm.warp(at - 1);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DeadlineNotReached.selector, uint64(at)));
        escrow.refundExpired(dealId);

        vm.warp(at);
        escrow.refundExpired(dealId);
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.InspectWindowExpired));
    }

    function test_refundExpired_guards() public {
        bytes32 dealId = _open();
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(OPEN)));
        escrow.refundExpired(dealId);

        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealNotFound.selector, bytes32("x")));
        escrow.refundExpired(bytes32("x"));

        _fund(dealId);
        vm.warp(T0 + REFUNDABLE_UNMARKED);
        escrow.refundExpired(dealId);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(REFUNDED)));
        escrow.refundExpired(dealId);
    }

    function test_refundExpired_seatCanBeRelistedAndSold() public {
        bytes32 first = _openAndFund();
        vm.warp(T0 + REFUNDABLE_UNMARKED);
        escrow.refundExpired(first);

        bytes32 second = _open(seller, bytes32("ref-2"), SEAT_A, AMOUNT);
        _fund(second, buyer2, BUYER2_EMAIL);
        assertEq(uint8(_state(second)), uint8(FUNDED));
        assertEq(escrow.fundedDealBySeat(SEAT_A), second);
    }

    function test_partition_claimAndRefundNeverOverlap() public {
        bytes32 dealId = _openAndFund();
        uint256 at = T0 + REFUNDABLE_UNMARKED;
        for (uint256 dt = at - 2; dt <= at + 1; ++dt) {
            uint256 snap = vm.snapshotState();
            vm.warp(dt);
            bytes memory proof = _proof(_sellerClaim(seller, uint64(dt), keccak256(abi.encode("p", dt))));

            vm.prank(seller);
            try escrow.claimWithProof(dealId, proof) {
                assertLt(dt, at, "claim allowed at or after refundableAt");
                vm.expectRevert();
                escrow.refundExpired(dealId);
            } catch {
                assertGe(dt, at, "claim rejected before refundableAt");
                escrow.refundExpired(dealId);
                assertEq(uint8(_state(dealId)), uint8(REFUNDED));
            }
            vm.revertToState(snap);
        }
    }

    function test_partition_finalizeAndDisputeNeverOverlap() public {
        bytes32 dealId = _openAndFund();
        _claim(dealId, keccak256("n"));
        uint256 endsAt = T0 + 900;
        for (uint256 dt = endsAt - 2; dt <= endsAt + 1; ++dt) {
            uint256 snap = vm.snapshotState();
            vm.warp(dt);
            bytes memory proof = _wrongSeatProof(buyer, keccak256(abi.encode("d", dt)));

            vm.prank(buyer);
            try escrow.disputeWithProof(dealId, proof) {
                assertLt(dt, endsAt, "dispute allowed at or after window end");
                vm.expectRevert();
                escrow.finalizeClaim(dealId);
            } catch {
                assertGe(dt, endsAt, "dispute rejected inside window");
                escrow.finalizeClaim(dealId);
                assertEq(uint8(_state(dealId)), uint8(RELEASED));
            }
            vm.revertToState(snap);
        }
    }

    /*//////////////////////////////////////////////////////////////
                         CANCEL LISTING AND SELLER REFUND
    //////////////////////////////////////////////////////////////*/

    function test_cancelListing() public {
        bytes32 dealId = _open();
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.NotSeller.selector);
        escrow.cancelListing(dealId);

        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.DealResolved(
            dealId, uint8(CANCELLED), uint8(PassVouchEscrow.ResolutionReason.SellerCancelled), 0, 0, 0, uint64(T0)
        );
        vm.prank(seller);
        escrow.cancelListing(dealId);
        assertEq(uint8(_state(dealId)), uint8(CANCELLED));
        assertEq(uint8(_reason(dealId)), uint8(PassVouchEscrow.ResolutionReason.SellerCancelled));

        bytes32 commitment = escrow.buyerEmailCommitmentFor(dealId, BUYER_EMAIL);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(CANCELLED)));
        escrow.fund(dealId, commitment, HINT);

        bytes32 relist = _open(seller, bytes32("ref-2"), SEAT_A, AMOUNT);
        assertEq(uint8(_state(relist)), uint8(OPEN));
    }

    function test_cancelListing_onlyWhileOpen() public {
        bytes32 dealId = _openAndFund();
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(FUNDED)));
        escrow.cancelListing(dealId);
    }

    function test_refundBuyer_fromEveryActiveState() public {
        bytes32 funded = _openAndFund();
        vm.prank(seller);
        escrow.refundBuyer(funded);
        assertEq(uint8(_reason(funded)), uint8(PassVouchEscrow.ResolutionReason.SellerRefunded));
        assertEq(usd.balanceOf(buyer), START_BALANCE);

        bytes32 transferred = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(transferred);
        _mark(transferred);
        vm.prank(seller);
        escrow.refundBuyer(transferred);
        assertEq(uint8(_state(transferred)), uint8(REFUNDED));

        bytes32 pending = _open(seller, bytes32("ref-3"), keccak256("seat:C"), AMOUNT);
        _fund(pending);
        _claim(pending, keccak256("n"));
        vm.prank(seller);
        escrow.refundBuyer(pending);
        assertEq(uint8(_state(pending)), uint8(REFUNDED));
        assertEq(usd.balanceOf(buyer), START_BALANCE);
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function test_refundBuyer_releasesLockNotBurn() public {
        bytes32 dealId = _openAndFund();
        bytes32 n = escrow.getDeal(dealId).listingNullifier;
        vm.prank(seller);
        escrow.refundBuyer(dealId);
        assertFalse(escrow.listingBurned(n));
        assertEq(escrow.listingLockOf(n), bytes32(0));
    }

    function test_refundBuyer_guards() public {
        bytes32 dealId = _open();
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(OPEN)));
        escrow.refundBuyer(dealId);

        _fund(dealId);
        vm.prank(buyer);
        vm.expectRevert(PassVouchEscrow.NotSeller.selector);
        escrow.refundBuyer(dealId);

        vm.prank(seller);
        escrow.refundBuyer(dealId);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.InvalidState.selector, dealId, uint8(REFUNDED)));
        escrow.refundBuyer(dealId);
    }

    /*//////////////////////////////////////////////////////////////
                         PAUSE: EXITS ARE NEVER BLOCKED
    //////////////////////////////////////////////////////////////*/

    function test_pause_everyExitStillWorks() public {
        bytes32 toMark = _openAndFund();
        bytes32 toConfirm = _open(seller, bytes32("r2"), SEAT_B, AMOUNT);
        _fund(toConfirm);
        bytes32 toFinalize = _open(seller, bytes32("r3"), keccak256("seat:C"), AMOUNT);
        _fund(toFinalize);
        _claim(toFinalize, keccak256("n3"));
        bytes32 toDispute = _open(seller, bytes32("r4"), keccak256("seat:D"), AMOUNT);
        _fund(toDispute);
        bytes32 toExpire = _open(seller, bytes32("r5"), keccak256("seat:E"), AMOUNT);
        _fund(toExpire);
        bytes32 toRefund = _open(seller, bytes32("r6"), keccak256("seat:F"), AMOUNT);
        _fund(toRefund);
        bytes32 toCancel = _open(seller, bytes32("r7"), keccak256("seat:G"), AMOUNT);

        vm.prank(owner);
        escrow.pause();
        assertTrue(escrow.paused());

        vm.prank(seller);
        escrow.markTransferred(toMark);

        vm.prank(buyer);
        escrow.confirmReceived(toConfirm);

        bytes32 toClaim = toMark;
        bytes memory claimProof = _proof(_sellerClaim(seller, uint64(T0), keccak256("n-claim")));
        vm.prank(seller);
        escrow.claimWithProof(toClaim, claimProof);

        vm.warp(T0 + 900);
        escrow.finalizeClaim(toFinalize);

        EmailClaim memory c = _buyerClaim(buyer, _seats(keccak256("seat:Z")), uint64(T0 + 900), keccak256("e"));
        bytes memory dispute = _proof(c);
        vm.prank(buyer);
        escrow.disputeWithProof(toDispute, dispute);

        vm.warp(T0 + REFUNDABLE_UNMARKED);
        escrow.refundExpired(toExpire);

        vm.prank(seller);
        escrow.refundBuyer(toRefund);

        vm.prank(seller);
        escrow.cancelListing(toCancel);

        assertEq(uint8(_state(toConfirm)), uint8(RELEASED));
        assertEq(uint8(_state(toFinalize)), uint8(RELEASED));
        assertEq(uint8(_state(toDispute)), uint8(REFUNDED));
        assertEq(uint8(_state(toExpire)), uint8(REFUNDED));
        assertEq(uint8(_state(toRefund)), uint8(REFUNDED));
        assertEq(uint8(_state(toCancel)), uint8(CANCELLED));
    }

    function test_pause_withdrawStillWorks() public {
        usd.setBlocked(seller, true);
        bytes32 dealId = _openAndFund();
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        usd.setBlocked(seller, false);

        vm.prank(owner);
        escrow.pause();
        vm.prank(seller);
        escrow.withdraw();
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
    }

    function test_pause_adminOnly() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.pause();

        vm.prank(owner);
        escrow.pause();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.unpause();

        vm.prank(owner);
        escrow.unpause();
        assertFalse(escrow.paused());
        _open();
    }

    /*//////////////////////////////////////////////////////////////
                         ADMIN: FEE RECIPIENT, OWNERSHIP
    //////////////////////////////////////////////////////////////*/

    function test_setFeeRecipient() public {
        address next = makeAddr("next-fee-recipient");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        escrow.setFeeRecipient(next);

        vm.prank(owner);
        vm.expectRevert(PassVouchEscrow.ZeroAddress.selector);
        escrow.setFeeRecipient(address(0));

        vm.expectEmit(true, true, false, false);
        emit PassVouchEscrow.FeeRecipientUpdated(feeRecipient, next);
        vm.prank(owner);
        escrow.setFeeRecipient(next);

        bytes32 dealId = _openAndFund();
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        assertEq(usd.balanceOf(next), FEE);
        assertEq(usd.balanceOf(feeRecipient), 0);
    }

    function test_ownershipIsTwoStep() public {
        address next = makeAddr("next-owner");
        vm.prank(owner);
        escrow.transferOwnership(next);
        assertEq(escrow.owner(), owner);
        vm.prank(next);
        escrow.acceptOwnership();
        assertEq(escrow.owner(), next);
    }

    /*//////////////////////////////////////////////////////////////
                           T18: BLOCKLISTED PAYOUTS
    //////////////////////////////////////////////////////////////*/

    function test_blocklistedSeller_payoutDeferredAndWithdrawable() public {
        bytes32 dealId = _openAndFund();
        usd.setBlocked(seller, true);

        vm.expectEmit(true, true, false, true);
        emit PassVouchEscrow.PayoutDeferred(dealId, seller, AMOUNT - FEE);
        vm.prank(buyer);
        escrow.confirmReceived(dealId);

        assertEq(uint8(_state(dealId)), uint8(RELEASED));
        assertEq(usd.balanceOf(seller), 0);
        assertEq(usd.balanceOf(feeRecipient), FEE);
        assertEq(escrow.pendingWithdrawal(seller), AMOUNT - FEE);
        assertEq(usd.balanceOf(address(escrow)), AMOUNT - FEE);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(HookableUSD.Blocked.selector, seller));
        escrow.withdraw();
        assertEq(escrow.pendingWithdrawal(seller), AMOUNT - FEE);

        usd.setBlocked(seller, false);
        vm.expectEmit(true, false, false, true);
        emit PassVouchEscrow.Withdrawn(seller, AMOUNT - FEE);
        vm.prank(seller);
        escrow.withdraw();
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(escrow.pendingWithdrawal(seller), 0);
        assertEq(usd.balanceOf(address(escrow)), 0);

        vm.prank(seller);
        vm.expectRevert(PassVouchEscrow.NothingToWithdraw.selector);
        escrow.withdraw();
    }

    function test_blocklistedBuyer_refundDeferredWithoutBlockingSeller() public {
        bytes32 dealId = _openAndFund();
        usd.setBlocked(buyer, true);
        vm.warp(T0 + REFUNDABLE_UNMARKED);

        vm.expectEmit(true, true, false, true);
        emit PassVouchEscrow.PayoutDeferred(dealId, buyer, AMOUNT);
        escrow.refundExpired(dealId);

        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
        assertEq(escrow.pendingWithdrawal(buyer), AMOUNT);

        bytes32 next = _open(seller, bytes32("ref-2"), SEAT_A, AMOUNT);
        _fund(next, buyer2, BUYER2_EMAIL);
        assertEq(uint8(_state(next)), uint8(FUNDED));
    }

    function test_blocklistedFeeRecipient_doesNotBlockSeller() public {
        bytes32 dealId = _openAndFund();
        usd.setBlocked(feeRecipient, true);
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(escrow.pendingWithdrawal(feeRecipient), FEE);
    }

    function test_blocklist_deferredCreditsAccumulate() public {
        usd.setBlocked(seller, true);
        bytes32 a = _openAndFund();
        bytes32 b = _open(seller, bytes32("ref-2"), SEAT_B, AMOUNT);
        _fund(b);
        vm.startPrank(buyer);
        escrow.confirmReceived(a);
        escrow.confirmReceived(b);
        vm.stopPrank();
        assertEq(escrow.pendingWithdrawal(seller), 2 * (AMOUNT - FEE));
        assertEq(usd.balanceOf(address(escrow)), 2 * (AMOUNT - FEE));
    }

    /*//////////////////////////////////////////////////////////////
                              T1: REENTRANCY
    //////////////////////////////////////////////////////////////*/

    function test_reentrancy_fundPullCannotReenterEscrow() public {
        bytes32 first = _open();
        bytes32 second = _open(stranger, bytes32("ref-b"), SEAT_B, AMOUNT);
        bytes32 commitment = escrow.buyerEmailCommitmentFor(second, BUYER_EMAIL);
        usd.arm(address(escrow), abi.encodeCall(PassVouchEscrow.fund, (second, commitment, HINT)), false);

        bytes32 firstCommitment = escrow.buyerEmailCommitmentFor(first, BUYER_EMAIL);
        vm.prank(buyer);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        escrow.fund(first, firstCommitment, HINT);

        assertEq(uint8(_state(first)), uint8(OPEN));
        assertEq(uint8(_state(second)), uint8(OPEN));
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function test_reentrancy_payoutCallbackIsRejectedAndPayoutStillSucceeds() public {
        bytes32 dealId = _openAndFund();
        usd.arm(address(escrow), abi.encodeCall(PassVouchEscrow.refundBuyer, (dealId)), true);

        vm.prank(buyer);
        escrow.confirmReceived(dealId);

        assertTrue(usd.hookFired());
        assertFalse(usd.hookSucceeded());
        assertEq(bytes4(usd.hookReturn()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(uint8(_state(dealId)), uint8(RELEASED));
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(usd.balanceOf(feeRecipient), FEE);
        assertEq(usd.balanceOf(buyer), START_BALANCE - AMOUNT);
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function test_reentrancy_withdrawCallbackIsRejected() public {
        usd.setBlocked(seller, true);
        bytes32 dealId = _openAndFund();
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        usd.setBlocked(seller, false);

        usd.arm(address(escrow), abi.encodeCall(PassVouchEscrow.withdraw, ()), true);
        vm.prank(seller);
        escrow.withdraw();

        assertTrue(usd.hookFired());
        assertFalse(usd.hookSucceeded());
        assertEq(bytes4(usd.hookReturn()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
        assertEq(escrow.pendingWithdrawal(seller), 0);
    }

    function test_reentrancy_hostilePayoutRevertDefersInsteadOfFreezing() public {
        bytes32 dealId = _openAndFund();
        usd.arm(address(escrow), abi.encodeCall(PassVouchEscrow.refundBuyer, (dealId)), false);

        vm.prank(buyer);
        escrow.confirmReceived(dealId);

        assertEq(uint8(_state(dealId)), uint8(RELEASED));
        assertEq(escrow.pendingWithdrawal(seller), AMOUNT - FEE);
        assertEq(usd.balanceOf(address(escrow)), AMOUNT - FEE + FEE);

        usd.disarm();
        vm.prank(seller);
        escrow.withdraw();
        assertEq(usd.balanceOf(seller), AMOUNT - FEE);
    }

    function test_reentrancy_disputeRefundCallbackIsRejected() public {
        bytes32 dealId = _openAndFund();
        bytes memory proof = _wrongSeatProof(buyer, keccak256("e"));
        usd.arm(address(escrow), abi.encodeCall(PassVouchEscrow.confirmReceived, (dealId)), true);
        vm.prank(buyer);
        escrow.disputeWithProof(dealId, proof);

        assertEq(bytes4(usd.hookReturn()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(uint8(_state(dealId)), uint8(REFUNDED));
        assertEq(usd.balanceOf(buyer), START_BALANCE);
    }

    /*//////////////////////////////////////////////////////////////
                              VIEWS AND MATH
    //////////////////////////////////////////////////////////////*/

    function test_getDeal_unknownIsZero() public view {
        PassVouchEscrow.Deal memory d = escrow.getDeal(bytes32("nope"));
        assertEq(uint8(d.state), 0);
        assertEq(d.seller, address(0));
    }

    function test_refundableAt_unknownReverts() public {
        vm.expectRevert(abi.encodeWithSelector(PassVouchEscrow.DealNotFound.selector, bytes32("nope")));
        escrow.refundableAt(bytes32("nope"));
    }

    function test_feeOf_knownValues() public view {
        assertEq(escrow.feeOf(1_000_000), 10_000);
        assertEq(escrow.feeOf(100_000_000), 1_000_000);
        assertEq(escrow.feeOf(10_000_000_000), 100_000_000);
        assertEq(escrow.feeOf(1_010_000), 10_000);
        assertEq(escrow.feeOf(1_990_000), 10_000);
        assertEq(escrow.feeOf(2_000_000), 20_000);
        assertEq(escrow.feeOf(0), 0);
    }

    function testFuzz_feeOf_conservationAndCentIdentity(uint32 priceCents) public view {
        priceCents = uint32(bound(priceCents, 100, 1_000_000));
        uint128 amount = uint128(priceCents) * escrow.CENT();
        uint128 fee = escrow.feeOf(amount);
        uint128 sellerAmount = amount - fee;
        assertEq(sellerAmount + fee, amount);
        assertEq(fee, uint128((uint256(priceCents) * 100 / 10_000) * 10_000));
        assertEq(fee % escrow.CENT(), 0);
        assertLe(fee, amount / 100);
    }

    function testFuzz_feeOf_neverExceedsOnePercent(uint128 amount) public view {
        uint128 fee = escrow.feeOf(amount);
        assertLe(uint256(fee) * 100, uint256(amount));
        assertEq(fee % escrow.CENT(), 0);
    }

    function testFuzz_releasePaysExactlyAmount(uint32 priceCents) public {
        priceCents = uint32(bound(priceCents, 100, 100_000));
        uint128 amount = uint128(priceCents) * escrow.CENT();
        bytes32 dealId = _open(seller, REF, SEAT_A, amount);
        _fund(dealId);
        vm.prank(buyer);
        escrow.confirmReceived(dealId);
        uint128 fee = escrow.feeOf(amount);
        assertEq(usd.balanceOf(seller), amount - fee);
        assertEq(usd.balanceOf(feeRecipient), fee);
        assertEq(usd.balanceOf(seller) + usd.balanceOf(feeRecipient), amount);
        assertEq(usd.balanceOf(address(escrow)), 0);
    }

    function testFuzz_refundPaysExactlyAmount(uint32 priceCents, bool viaSeller) public {
        priceCents = uint32(bound(priceCents, 100, 100_000));
        uint128 amount = uint128(priceCents) * escrow.CENT();
        bytes32 dealId = _open(seller, REF, SEAT_A, amount);
        _fund(dealId);
        if (viaSeller) {
            vm.prank(seller);
            escrow.refundBuyer(dealId);
        } else {
            vm.warp(T0 + REFUNDABLE_UNMARKED);
            escrow.refundExpired(dealId);
        }
        assertEq(usd.balanceOf(buyer), START_BALANCE);
        assertEq(usd.balanceOf(address(escrow)), 0);
        assertEq(usd.balanceOf(feeRecipient), 0);
    }

    function testFuzz_timeline_refundableAtMatchesSpec(uint32 markDelay, bool mark) public {
        bytes32 dealId = _openAndFund();
        if (mark) {
            markDelay = uint32(bound(markDelay, 0, 7199));
            vm.warp(T0 + markDelay);
            _mark(dealId);
            assertEq(escrow.refundableAt(dealId), T0 + markDelay + 14_400 + 1800);
        } else {
            assertEq(escrow.refundableAt(dealId), T0 + 7200 + 1800);
        }
    }

    function testFuzz_partition_exactlyOneOfClaimOrRefund(uint32 delta, bool mark) public {
        bytes32 dealId = _openAndFund();
        if (mark) {
            vm.warp(T0 + 10);
            _mark(dealId);
        }
        uint64 at = escrow.refundableAt(dealId);
        uint256 t = bound(delta, 0, 40_000);
        t = T0 + 10 + t;
        if (t >= EVENT_DEADLINE) return;
        vm.warp(t);

        bool claimOk;
        bool refundOk;
        uint256 snap = vm.snapshotState();
        bytes memory proof = _proof(_sellerClaim(seller, uint64(t), keccak256("n")));
        vm.prank(seller);
        try escrow.claimWithProof(dealId, proof) {
            claimOk = true;
        } catch {}
        vm.revertToState(snap);
        try escrow.refundExpired(dealId) {
            refundOk = true;
        } catch {}

        assertTrue(claimOk != refundOk, "exactly one of claim/refund must be available");
        assertEq(claimOk, t < at);
    }

    function test_derivedHashesMatchSharedVectors() public {
        string memory json = vm.readFile("test/vectors/canonical.json");
        address fixedEscrow = vm.parseJsonAddress(json, ".derived.escrow");
        address fixedSeller = vm.parseJsonAddress(json, ".derived.seller");
        uint256 chain = vm.parseJsonUint(json, ".derived.chainId");

        vm.chainId(chain);
        deployCodeTo(
            "PassVouchEscrow.sol:PassVouchEscrow",
            abi.encode(IERC20(address(usd)), mockVerifier, feeRecipient, owner, _standardTimers()),
            fixedEscrow
        );
        PassVouchEscrow fixedInstance = PassVouchEscrow(fixedEscrow);

        assertEq(fixedInstance.computeDealId(fixedSeller, vm.parseJsonBytes32(json, ".derived.ref")), vm.parseJsonBytes32(json, ".derived.dealId"));
        assertEq(
            fixedInstance.listingNullifierFor(
                vm.parseJsonBytes32(json, ".derived.seatHash"), vm.parseJsonBytes32(json, ".derived.ownerEmailHash")
            ),
            vm.parseJsonBytes32(json, ".derived.listingNullifier")
        );
        assertEq(
            fixedInstance.acceptNullifierFor(vm.parseJsonBytes32(json, ".derived.emailNullifier")),
            vm.parseJsonBytes32(json, ".derived.acceptNullifier")
        );
        assertEq(
            fixedInstance.buyerEmailCommitmentFor(
                vm.parseJsonBytes32(json, ".derived.dealId"), vm.parseJsonBytes32(json, ".derived.buyerEmailHash")
            ),
            vm.parseJsonBytes32(json, ".derived.buyerEmailCommitment")
        );
    }

    function test_domainConstantsMatchSpec() public view {
        string memory json = vm.readFile("test/vectors/canonical.json");
        assertEq(vm.parseJsonBytes32(json, ".derived.domains.LISTING_DOMAIN"), keccak256("PassVouch.ListingNullifier.v1"));
        assertEq(vm.parseJsonBytes32(json, ".derived.domains.ACCEPT_DOMAIN"), keccak256("PassVouch.AcceptNullifier.v1"));
        assertEq(vm.parseJsonBytes32(json, ".derived.domains.BUYER_EMAIL_DOMAIN"), keccak256("PassVouch.BuyerEmail.v1"));
        assertEq(vm.parseJsonBytes32(json, ".derived.domains.DEAL_ID_DOMAIN"), keccak256("PassVouch.DealId.v1"));
        bytes32 viaContract = escrow.computeDealId(seller, REF);
        assertEq(
            viaContract,
            keccak256(
                abi.encode(
                    keccak256("PassVouch.DealId.v1"), block.chainid, address(escrow), seller, REF
                )
            )
        );
    }
}
