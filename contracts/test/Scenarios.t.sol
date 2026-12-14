// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {EmailClaim} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {EscrowFixture} from "./helpers/EscrowFixture.sol";

/// @dev Replays `test/vectors/scenarios.json` against the escrow. The same file drives the TypeScript state machine
/// in Stage 2B, so the two implementations cannot drift.
contract ScenariosTest is EscrowFixture {
    /// @dev Field order is alphabetical because Foundry decodes JSON objects into structs by sorted key.
    struct Step {
        string actor;
        uint256 amount;
        uint256 at;
        string call;
        string deal;
        string expectError;
        string nullifier;
        string ref;
        string seat;
        string text;
        uint256 value;
    }

    mapping(bytes32 labelHash => bytes32 dealId) internal dealByLabel;
    mapping(bytes32 labelHash => bytes32 listingNullifier) internal nullifierByLabel;

    function test_replayAllScenarios() public {
        string memory json = vm.readFile("test/vectors/scenarios.json");
        uint256 total = vm.parseJsonUint(json, ".counts.scenarios");
        assertGt(total, 0);
        for (uint256 i; i < total; ++i) {
            string memory base = string.concat(".scenarios[", vm.toString(i), "]");
            string memory id = vm.parseJsonString(json, string.concat(base, ".id"));
            uint256 stepCount = vm.parseJsonUint(json, string.concat(base, ".stepCount"));
            uint256 snap = vm.snapshotState();
            for (uint256 j; j < stepCount; ++j) {
                bytes memory raw = vm.parseJson(json, string.concat(base, ".steps[", vm.toString(j), "]"));
                _exec(abi.decode(raw, (Step)), string.concat(id, "#", vm.toString(j)));
            }
            vm.revertToState(snap);
        }
    }

    /*//////////////////////////////////////////////////////////////
                                 STEPS
    //////////////////////////////////////////////////////////////*/

    function _exec(Step memory s, string memory where) internal {
        vm.warp(T0 + s.at);
        bytes32 c = keccak256(bytes(s.call));

        if (c == keccak256("open")) return _open(s);
        if (c == keccak256("fund")) return _fund(s);
        if (c == keccak256("claim")) return _claimStep(s);
        if (c == keccak256("dispute")) return _dispute(s);
        if (c == keccak256("pause") || c == keccak256("unpause") || c == keccak256("block") || c == keccak256("unblock")) {
            return _admin(s, c);
        }
        if (c == keccak256("assertState")) {
            assertEq(_stateName(_state(_dealId(s.deal))), s.text, where);
            return;
        }
        if (c == keccak256("assertReason")) {
            assertEq(_reasonName(_reason(_dealId(s.deal))), s.text, where);
            return;
        }
        if (c == keccak256("assertBalance")) {
            assertEq(usd.balanceOf(_addr(s.actor)), s.value, where);
            return;
        }
        if (c == keccak256("assertPending")) {
            assertEq(escrow.pendingWithdrawal(_addr(s.actor)), s.value, where);
            return;
        }
        if (c == keccak256("assertEscrowBalance")) {
            assertEq(usd.balanceOf(address(escrow)), s.value, where);
            return;
        }
        if (c == keccak256("assertLock")) return _assertLock(s, where);
        _simple(s, c, where);
    }

    function _simple(Step memory s, bytes32 c, string memory where) internal {
        bytes32 id = _dealId(s.deal);
        _expect(s);
        vm.prank(_addr(s.actor));
        if (c == keccak256("mark")) escrow.markTransferred(id);
        else if (c == keccak256("confirm")) escrow.confirmReceived(id);
        else if (c == keccak256("finalize")) escrow.finalizeClaim(id);
        else if (c == keccak256("expire")) escrow.refundExpired(id);
        else if (c == keccak256("refundBuyer")) escrow.refundBuyer(id);
        else if (c == keccak256("cancel")) escrow.cancelListing(id);
        else if (c == keccak256("withdraw")) escrow.withdraw();
        else revert(string.concat("unknown step call in ", where));
    }

    function _open(Step memory s) internal {
        address subject = bytes(s.text).length == 0 ? _addr(s.actor) : _addr(s.text);
        EmailClaim memory claim = _listingClaim(subject, _seat(s.seat));
        claim.emailTimestamp = uint64(block.timestamp - 3600);
        claim.emailNullifier = keccak256(abi.encode("listing", s.deal));
        bytes memory proof = _proof(claim);
        _expect(s);
        vm.prank(_addr(s.actor));
        bytes32 dealId = escrow.openDeal(_ref(s.ref), uint128(s.amount), proof);
        dealByLabel[keccak256(bytes(s.deal))] = dealId;
    }

    function _fund(Step memory s) internal {
        address who = _addr(s.actor);
        bytes32 id = _dealId(s.deal);
        bytes32 commitment = escrow.buyerEmailCommitmentFor(id, _emailHash(who));
        _expect(s);
        vm.prank(who);
        escrow.fund(id, commitment, HINT);
    }

    function _claimStep(Step memory s) internal {
        EmailClaim memory claim = _sellerClaim(_addr(s.actor), uint64(block.timestamp), keccak256(bytes(string.concat("email:", s.nullifier))));
        bytes memory proof = _proof(claim);
        bytes32 id = _dealId(s.deal);
        _expect(s);
        vm.prank(_addr(s.actor));
        escrow.claimWithProof(id, proof);
    }

    function _dispute(Step memory s) internal {
        bytes32[] memory seats = new bytes32[](1);
        seats[0] = _seat(s.seat);
        EmailClaim memory claim =
            _buyerClaim(_addr(s.actor), seats, uint64(block.timestamp), keccak256(bytes(string.concat("email:", s.nullifier))));
        claim.toEmailHash = _emailHash(_addr(s.actor));
        bytes memory proof = _proof(claim);
        bytes32 id = _dealId(s.deal);
        _expect(s);
        vm.prank(_addr(s.actor));
        escrow.disputeWithProof(id, proof);
    }

    function _admin(Step memory s, bytes32 c) internal {
        if (c == keccak256("pause")) {
            vm.prank(_addr(s.actor));
            escrow.pause();
        } else if (c == keccak256("unpause")) {
            vm.prank(_addr(s.actor));
            escrow.unpause();
        } else {
            usd.setBlocked(_addr(s.actor), c == keccak256("block"));
        }
    }

    function _assertLock(Step memory s, string memory where) internal view {
        bytes32 id = _dealId(s.deal);
        bytes32 n = escrow.getDeal(id).listingNullifier;
        bytes32 mode = keccak256(bytes(s.text));
        if (mode == keccak256("held")) {
            assertEq(escrow.listingLockOf(n), id, where);
        } else if (mode == keccak256("free")) {
            assertEq(escrow.listingLockOf(n), bytes32(0), where);
            assertFalse(escrow.listingBurned(n), where);
        } else if (mode == keccak256("burned")) {
            assertEq(escrow.listingLockOf(n), bytes32(0), where);
            assertTrue(escrow.listingBurned(n), where);
        } else {
            revert(string.concat("unknown lock mode in ", where));
        }
    }

    /*//////////////////////////////////////////////////////////////
                                HELPERS
    //////////////////////////////////////////////////////////////*/

    function _expect(Step memory s) internal {
        if (bytes(s.expectError).length != 0) vm.expectPartialRevert(_errorSelector(s.expectError));
    }

    function _dealId(string memory label) internal view returns (bytes32) {
        return dealByLabel[keccak256(bytes(label))];
    }

    function _seat(string memory label) internal pure returns (bytes32) {
        return keccak256(bytes(string.concat("seat:", label)));
    }

    function _ref(string memory label) internal pure returns (bytes32) {
        return keccak256(bytes(label));
    }

    function _emailHash(address who) internal pure returns (bytes32) {
        return keccak256(abi.encode("email:", who));
    }

    function _addr(string memory name) internal view returns (address) {
        bytes32 h = keccak256(bytes(name));
        if (h == keccak256("seller")) return seller;
        if (h == keccak256("buyer")) return buyer;
        if (h == keccak256("buyer2")) return buyer2;
        if (h == keccak256("stranger")) return stranger;
        if (h == keccak256("owner")) return owner;
        if (h == keccak256("feeRecipient")) return feeRecipient;
        revert(string.concat("unknown actor ", name));
    }

    function _stateName(PassVouchEscrow.DealState s) internal pure returns (string memory) {
        string[8] memory names =
            ["None", "Open", "Funded", "Transferred", "ClaimPending", "Released", "Refunded", "Cancelled"];
        return names[uint8(s)];
    }

    function _reasonName(PassVouchEscrow.ResolutionReason r) internal pure returns (string memory) {
        string[8] memory names = [
            "None",
            "BuyerConfirmed",
            "ClaimFinalized",
            "SeatMismatchProven",
            "TransferWindowExpired",
            "InspectWindowExpired",
            "SellerCancelled",
            "SellerRefunded"
        ];
        return names[uint8(r)];
    }

    function _errorSelector(string memory name) internal pure returns (bytes4) {
        bytes32 h = keccak256(bytes(name));
        if (h == keccak256("EnforcedPause")) return Pausable.EnforcedPause.selector;
        if (h == keccak256("InvalidState")) return PassVouchEscrow.InvalidState.selector;
        if (h == keccak256("NotSeller")) return PassVouchEscrow.NotSeller.selector;
        if (h == keccak256("NotBuyer")) return PassVouchEscrow.NotBuyer.selector;
        if (h == keccak256("SellerCannotBuy")) return PassVouchEscrow.SellerCannotBuy.selector;
        if (h == keccak256("AmountOutOfRange")) return PassVouchEscrow.AmountOutOfRange.selector;
        if (h == keccak256("AmountNotWholeCents")) return PassVouchEscrow.AmountNotWholeCents.selector;
        if (h == keccak256("DealAlreadyExists")) return PassVouchEscrow.DealAlreadyExists.selector;
        if (h == keccak256("EventAlreadyPassed")) return PassVouchEscrow.EventAlreadyPassed.selector;
        if (h == keccak256("SeatInEscrow")) return PassVouchEscrow.SeatInEscrow.selector;
        if (h == keccak256("SeatAlreadySold")) return PassVouchEscrow.SeatAlreadySold.selector;
        if (h == keccak256("TransferWindowClosed")) return PassVouchEscrow.TransferWindowClosed.selector;
        if (h == keccak256("DeadlinePassed")) return PassVouchEscrow.DeadlinePassed.selector;
        if (h == keccak256("DeadlineNotReached")) return PassVouchEscrow.DeadlineNotReached.selector;
        if (h == keccak256("ChallengeWindowOpen")) return PassVouchEscrow.ChallengeWindowOpen.selector;
        if (h == keccak256("ChallengeWindowClosed")) return PassVouchEscrow.ChallengeWindowClosed.selector;
        if (h == keccak256("ProofSubjectMismatch")) return PassVouchEscrow.ProofSubjectMismatch.selector;
        if (h == keccak256("AcceptNullifierAlreadyUsed")) return PassVouchEscrow.AcceptNullifierAlreadyUsed.selector;
        if (h == keccak256("SeatMatches")) return PassVouchEscrow.SeatMatches.selector;
        if (h == keccak256("SeatBelongsToOtherDeal")) return PassVouchEscrow.SeatBelongsToOtherDeal.selector;
        if (h == keccak256("NothingToWithdraw")) return PassVouchEscrow.NothingToWithdraw.selector;
        revert(string.concat("unmapped error ", name));
    }
}
