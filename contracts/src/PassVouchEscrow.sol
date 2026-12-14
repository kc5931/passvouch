// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EmailClaim, IZkEmailVerifier, IZkEmailVerifierErrors, ProofKind, Provider} from "./IZkEmailVerifier.sol";

/// @title PassVouchEscrow
/// @notice Peer-to-peer ticket escrow settled by DKIM-proven emails (spec §1 and §2.4). No upgradeability, no judges.
/// @dev Pause blocks only `openDeal` and `fund`. Every exit stays callable, and payouts that a token refuses are
/// credited to `pendingWithdrawal` so one blocked recipient never freezes the counterparty.
contract PassVouchEscrow is Ownable2Step, ReentrancyGuard, Pausable, IZkEmailVerifierErrors {
    using SafeERC20 for IERC20;

    enum DealState {
        None,
        Open,
        Funded,
        Transferred,
        ClaimPending,
        Released,
        Refunded,
        Cancelled
    }

    enum ResolutionReason {
        None,
        BuyerConfirmed,
        ClaimFinalized,
        SeatMismatchProven,
        TransferWindowExpired,
        InspectWindowExpired,
        SellerCancelled,
        SellerRefunded
    }

    struct TimerConfig {
        uint64 transferWindow;
        uint64 inspectWindow;
        uint64 challengeWindow;
        uint64 settlementGrace;
        uint64 maxClockSkew;
    }

    struct Deal {
        address seller;
        address buyer;
        uint128 amount;
        uint128 fee;
        Provider provider;
        DealState state;
        ResolutionReason reason;
        uint32 eventDay;
        uint64 openedAt;
        uint64 fundedAt;
        uint64 transferWindowEndsAt;
        uint64 transferMarkedAt;
        uint64 inspectWindowEndsAt;
        uint64 claimInitiatedAt;
        uint64 claimWindowEndsAt;
        uint64 claimEmailAt;
        uint64 resolvedAt;
        bytes32 ref;
        bytes32 seatHash;
        bytes32 eventKeyHash;
        bytes32 listingNullifier;
        bytes32 sellerNameHintHash;
        bytes32 buyerEmailCommitment;
        bytes32 recipientHintHash;
        bytes32 claimAcceptNullifier;
    }

    event DealOpened(
        bytes32 indexed dealId,
        address indexed seller,
        bytes32 ref,
        uint8 provider,
        uint128 amount,
        uint128 fee,
        bytes32 seatHash,
        bytes32 eventKeyHash,
        bytes32 listingNullifier,
        uint32 eventDay
    );
    event DealFunded(
        bytes32 indexed dealId,
        address indexed buyer,
        bytes32 buyerEmailCommitment,
        bytes32 recipientHintHash,
        uint64 fundedAt,
        uint64 transferWindowEndsAt
    );
    event TransferMarked(bytes32 indexed dealId, uint64 transferMarkedAt, uint64 inspectWindowEndsAt);
    event ClaimInitiated(
        bytes32 indexed dealId,
        bytes32 acceptNullifier,
        uint64 emailTimestamp,
        uint64 claimInitiatedAt,
        uint64 claimWindowEndsAt
    );
    event DisputeProven(bytes32 indexed dealId, bytes32 acceptNullifier, bytes32[] provedSeatHashes);
    event DealResolved(
        bytes32 indexed dealId,
        uint8 state,
        uint8 reason,
        uint128 sellerAmount,
        uint128 feeAmount,
        uint128 buyerAmount,
        uint64 resolvedAt
    );
    event PayoutDeferred(bytes32 indexed dealId, address indexed recipient, uint256 amount);
    event Withdrawn(address indexed recipient, uint256 amount);
    event FeeRecipientUpdated(address indexed previous, address indexed current);

    error ZeroAddress();
    error InvalidTimerConfig();
    error InvalidTransferWindow(uint64 window);
    error DemoTimersForbidden(uint256 chainId);
    error DealNotFound(bytes32 dealId);
    error InvalidState(bytes32 dealId, uint8 current);
    error NotSeller();
    error NotBuyer();
    error SellerCannotBuy();
    error AmountOutOfRange(uint256 amount);
    error AmountNotWholeCents(uint256 amount);
    error DealAlreadyExists(bytes32 dealId);
    error EventAlreadyPassed(uint32 eventDay);
    error ZeroCommitment();
    error SeatInEscrow(bytes32 listingNullifier, bytes32 lockedBy);
    error SeatAlreadySold(bytes32 listingNullifier);
    error ListingSeatCount(uint256 count);
    error TransferWindowClosed(uint64 endedAt);
    error DeadlinePassed(uint64 at);
    error DeadlineNotReached(uint64 at);
    error ChallengeWindowOpen(uint64 endsAt);
    error ChallengeWindowClosed(uint64 endsAt);
    error ProofKindMismatch(uint8 expected, uint8 actual);
    error ProofSubjectMismatch();
    error ProviderMismatch();
    error EventMismatch();
    error RecipientMismatch();
    error ClaimSeatMismatch();
    error EmailTooEarly(uint64 emailTimestamp, uint64 fundedAt);
    error EmailInFuture(uint64 emailTimestamp);
    error AcceptNullifierAlreadyUsed(bytes32 acceptNullifier);
    error NotDealRecipient();
    error NoSeatsProven();
    error SeatMatches();
    error SenderMismatch();
    error SeatBelongsToOtherDeal(bytes32 otherDealId);
    error NothingToWithdraw();

    uint16 public constant FEE_BPS = 100;
    uint128 public constant CENT = 10_000;
    uint128 public constant MIN_AMOUNT = 1_000_000;
    uint128 public constant MAX_AMOUNT = 10_000_000_000;

    bytes32 internal constant LISTING_DOMAIN = keccak256("PassVouch.ListingNullifier.v1");
    bytes32 internal constant ACCEPT_DOMAIN = keccak256("PassVouch.AcceptNullifier.v1");
    bytes32 internal constant BUYER_EMAIL_DOMAIN = keccak256("PassVouch.BuyerEmail.v1");
    bytes32 internal constant DEAL_ID_DOMAIN = keccak256("PassVouch.DealId.v1");

    uint256 internal constant BPS = 10_000;
    uint256 internal constant SECONDS_PER_DAY = 86_400;
    uint256 internal constant EVENT_GRACE_DAYS = 2;
    uint256 internal constant BASE_SEPOLIA = 84_532;
    uint256 internal constant LOCAL_CHAIN = 31_337;

    uint64 internal constant STANDARD_TRANSFER_WINDOW = 7200;
    uint64 internal constant MIN_DEMO_TRANSFER_WINDOW = 60;
    uint64 internal constant MAX_TRANSFER_WINDOW = 86_400;
    uint64 internal constant STANDARD_INSPECT_WINDOW = 14_400;
    uint64 internal constant STANDARD_CHALLENGE_WINDOW = 900;
    uint64 internal constant STANDARD_SETTLEMENT_GRACE = 1800;
    uint64 internal constant STANDARD_MAX_CLOCK_SKEW = 300;
    uint64 internal constant MIN_CHALLENGE_WINDOW = 60;
    uint64 internal constant MAX_CLOCK_SKEW_LIMIT = 900;

    IERC20 public immutable token;
    IZkEmailVerifier public immutable verifier;
    uint64 public immutable transferWindow;
    uint64 public immutable inspectWindow;
    uint64 public immutable challengeWindow;
    uint64 public immutable settlementGrace;
    uint64 public immutable maxClockSkew;
    address public feeRecipient;

    mapping(bytes32 dealId => Deal) internal _deals;
    mapping(bytes32 dealId => uint64) public dealTransferWindow;
    mapping(bytes32 listingNullifier => bytes32 dealId) public listingLockOf;
    mapping(bytes32 listingNullifier => bool) public listingBurned;
    mapping(bytes32 acceptNullifier => bool) public acceptNullifierUsed;
    mapping(bytes32 seatHash => bytes32 dealId) public fundedDealBySeat;
    mapping(address account => uint256) public pendingWithdrawal;

    constructor(
        IERC20 token_,
        IZkEmailVerifier verifier_,
        address feeRecipient_,
        address owner_,
        TimerConfig memory timers_
    ) Ownable(_nonZero(owner_)) {
        if (
            address(token_) == address(0) || address(verifier_) == address(0) || feeRecipient_ == address(0)
        ) revert ZeroAddress();
        if (
            timers_.transferWindow == 0 || timers_.inspectWindow == 0 || timers_.challengeWindow < MIN_CHALLENGE_WINDOW
                || timers_.settlementGrace == 0 || timers_.maxClockSkew == 0 || timers_.maxClockSkew > MAX_CLOCK_SKEW_LIMIT
        ) revert InvalidTimerConfig();

        bool isStandard = timers_.transferWindow == STANDARD_TRANSFER_WINDOW
            && timers_.inspectWindow == STANDARD_INSPECT_WINDOW && timers_.challengeWindow == STANDARD_CHALLENGE_WINDOW
            && timers_.settlementGrace == STANDARD_SETTLEMENT_GRACE && timers_.maxClockSkew == STANDARD_MAX_CLOCK_SKEW;
        if (!isStandard && block.chainid != BASE_SEPOLIA && block.chainid != LOCAL_CHAIN) {
            revert DemoTimersForbidden(block.chainid);
        }

        token = token_;
        verifier = verifier_;
        feeRecipient = feeRecipient_;
        transferWindow = timers_.transferWindow;
        inspectWindow = timers_.inspectWindow;
        challengeWindow = timers_.challengeWindow;
        settlementGrace = timers_.settlementGrace;
        maxClockSkew = timers_.maxClockSkew;
    }

    /*//////////////////////////////////////////////////////////////
                                 ADMIN
    //////////////////////////////////////////////////////////////*/

    function setFeeRecipient(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit FeeRecipientUpdated(feeRecipient, next);
        feeRecipient = next;
    }

    /// @notice Blocks `openDeal` and `fund` only. Exits are never pausable.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /*//////////////////////////////////////////////////////////////
                              STATE CHANGES
    //////////////////////////////////////////////////////////////*/

    function openDeal(bytes32 ref, uint128 amount, bytes calldata proof)
        external
        nonReentrant
        whenNotPaused
        returns (bytes32 dealId)
    {
        return _openDeal(ref, amount, transferWindow, proof);
    }

    function openDealWithWindow(bytes32 ref, uint128 amount, uint64 transferWindowSeconds, bytes calldata proof)
        external
        nonReentrant
        whenNotPaused
        returns (bytes32 dealId)
    {
        return _openDeal(ref, amount, transferWindowSeconds, proof);
    }

    function _openDeal(bytes32 ref, uint128 amount, uint64 customTransferWindow, bytes calldata proof)
        internal
        returns (bytes32 dealId)
    {
        if (amount % CENT != 0) revert AmountNotWholeCents(amount);
        if (amount < MIN_AMOUNT || amount > MAX_AMOUNT) revert AmountOutOfRange(amount);
        uint64 minWindow =
            (block.chainid == BASE_SEPOLIA || block.chainid == LOCAL_CHAIN) ? MIN_DEMO_TRANSFER_WINDOW : STANDARD_TRANSFER_WINDOW;
        if (customTransferWindow < minWindow || customTransferWindow > MAX_TRANSFER_WINDOW) {
            revert InvalidTransferWindow(customTransferWindow);
        }

        EmailClaim memory c = verifier.verifyEmail(ProofKind.ListingReceipt, proof);
        _requireKind(c, ProofKind.ListingReceipt);
        if (c.subject != msg.sender) revert ProofSubjectMismatch();
        if (c.seatHashes.length != 1) revert ListingSeatCount(c.seatHashes.length);
        if (c.eventDay == 0 || block.timestamp >= _eventDeadline(c.eventDay)) revert EventAlreadyPassed(c.eventDay);

        bytes32 n = listingNullifierFor(c.seatHashes[0], c.toEmailHash);
        if (listingBurned[n]) revert SeatAlreadySold(n);

        dealId = computeDealId(msg.sender, ref);
        if (_deals[dealId].state != DealState.None) revert DealAlreadyExists(dealId);

        uint128 fee = feeOf(amount);
        Deal storage d = _deals[dealId];
        d.seller = msg.sender;
        d.amount = amount;
        d.fee = fee;
        d.provider = c.provider;
        d.state = DealState.Open;
        d.eventDay = c.eventDay;
        d.openedAt = uint64(block.timestamp);
        d.ref = ref;
        d.seatHash = c.seatHashes[0];
        d.eventKeyHash = c.eventKeyHash;
        d.listingNullifier = n;
        d.sellerNameHintHash = c.nameHintHash;
        dealTransferWindow[dealId] = customTransferWindow;

        emit DealOpened(
            dealId, msg.sender, ref, uint8(c.provider), amount, fee, c.seatHashes[0], c.eventKeyHash, n, c.eventDay
        );
    }

    function fund(bytes32 dealId, bytes32 buyerEmailCommitment, bytes32 recipientHintHash)
        external
        nonReentrant
        whenNotPaused
    {
        Deal storage d = _load(dealId);
        if (d.state != DealState.Open) revert InvalidState(dealId, uint8(d.state));
        if (msg.sender == d.seller) revert SellerCannotBuy();
        if (buyerEmailCommitment == bytes32(0) || recipientHintHash == bytes32(0)) revert ZeroCommitment();
        if (block.timestamp >= _eventDeadline(d.eventDay)) revert EventAlreadyPassed(d.eventDay);

        bytes32 n = d.listingNullifier;
        if (listingBurned[n]) revert SeatAlreadySold(n);
        bytes32 lockedBy = listingLockOf[n];
        if (lockedBy != bytes32(0)) revert SeatInEscrow(n, lockedBy);

        uint64 nowTs = uint64(block.timestamp);
        uint64 window = dealTransferWindow[dealId];
        if (window == 0) window = transferWindow;
        uint64 windowEnd = nowTs + window;
        listingLockOf[n] = dealId;
        fundedDealBySeat[d.seatHash] = dealId;
        d.state = DealState.Funded;
        d.buyer = msg.sender;
        d.buyerEmailCommitment = buyerEmailCommitment;
        d.recipientHintHash = recipientHintHash;
        d.fundedAt = nowTs;
        d.transferWindowEndsAt = windowEnd;

        emit DealFunded(dealId, msg.sender, buyerEmailCommitment, recipientHintHash, nowTs, windowEnd);

        token.safeTransferFrom(msg.sender, address(this), d.amount);
    }

    function markTransferred(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.state != DealState.Funded) revert InvalidState(dealId, uint8(d.state));
        if (block.timestamp >= d.transferWindowEndsAt) revert TransferWindowClosed(d.transferWindowEndsAt);

        uint64 nowTs = uint64(block.timestamp);
        uint64 inspectEnds = nowTs + inspectWindow;
        d.state = DealState.Transferred;
        d.transferMarkedAt = nowTs;
        d.inspectWindowEndsAt = inspectEnds;

        emit TransferMarked(dealId, nowTs, inspectEnds);
    }

    function confirmReceived(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.buyer) revert NotBuyer();
        _requireActive(dealId, d);
        _release(dealId, d, ResolutionReason.BuyerConfirmed);
    }

    function claimWithProof(bytes32 dealId, bytes calldata proof) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.state != DealState.Funded && d.state != DealState.Transferred) {
            revert InvalidState(dealId, uint8(d.state));
        }
        uint64 deadline = _refundableAt(d);
        if (block.timestamp >= deadline) revert DeadlinePassed(deadline);

        EmailClaim memory c = verifier.verifyEmail(ProofKind.SellerTransferAccepted, proof);
        _requireCommon(d, c, ProofKind.SellerTransferAccepted);
        if (c.recipientHintHash == bytes32(0) || c.recipientHintHash != d.recipientHintHash) revert RecipientMismatch();
        if (c.seatHashes.length != 0 && !_contains(c.seatHashes, d.seatHash)) revert ClaimSeatMismatch();
        _requireEmailTime(c.emailTimestamp, d.fundedAt);
        bytes32 a = _consumeAcceptNullifier(c.emailNullifier);

        uint64 nowTs = uint64(block.timestamp);
        uint64 windowEnd = nowTs + challengeWindow;
        d.state = DealState.ClaimPending;
        d.claimInitiatedAt = nowTs;
        d.claimWindowEndsAt = windowEnd;
        d.claimEmailAt = c.emailTimestamp;
        d.claimAcceptNullifier = a;

        emit ClaimInitiated(dealId, a, c.emailTimestamp, nowTs, windowEnd);
    }

    function finalizeClaim(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (d.state != DealState.ClaimPending) revert InvalidState(dealId, uint8(d.state));
        if (block.timestamp < d.claimWindowEndsAt) revert ChallengeWindowOpen(d.claimWindowEndsAt);
        _release(dealId, d, ResolutionReason.ClaimFinalized);
    }

    function disputeWithProof(bytes32 dealId, bytes calldata proof) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.buyer) revert NotBuyer();
        _requireActive(dealId, d);
        if (d.state == DealState.ClaimPending && block.timestamp >= d.claimWindowEndsAt) {
            revert ChallengeWindowClosed(d.claimWindowEndsAt);
        }

        EmailClaim memory c = verifier.verifyEmail(ProofKind.BuyerTransferAccepted, proof);
        _requireCommon(d, c, ProofKind.BuyerTransferAccepted);
        if (buyerEmailCommitmentFor(dealId, c.toEmailHash) != d.buyerEmailCommitment) revert NotDealRecipient();
        if (c.seatHashes.length == 0) revert NoSeatsProven();
        if (_contains(c.seatHashes, d.seatHash)) revert SeatMatches();
        _requireEmailTime(c.emailTimestamp, d.fundedAt);
        if (d.sellerNameHintHash != bytes32(0) && c.nameHintHash != d.sellerNameHintHash) revert SenderMismatch();
        _requireNotOtherDeal(dealId, c);
        bytes32 a = _consumeAcceptNullifier(c.emailNullifier);

        emit DisputeProven(dealId, a, c.seatHashes);
        _refund(dealId, d, ResolutionReason.SeatMismatchProven, true);
    }

    function refundExpired(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (d.state != DealState.Funded && d.state != DealState.Transferred) {
            revert InvalidState(dealId, uint8(d.state));
        }
        uint64 deadline = _refundableAt(d);
        if (block.timestamp < deadline) revert DeadlineNotReached(deadline);

        ResolutionReason reason = d.transferMarkedAt == 0
            ? ResolutionReason.TransferWindowExpired
            : ResolutionReason.InspectWindowExpired;
        _refund(dealId, d, reason, false);
    }

    function cancelListing(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        if (d.state != DealState.Open) revert InvalidState(dealId, uint8(d.state));

        d.state = DealState.Cancelled;
        d.reason = ResolutionReason.SellerCancelled;
        d.resolvedAt = uint64(block.timestamp);
        emit DealResolved(
            dealId, uint8(DealState.Cancelled), uint8(ResolutionReason.SellerCancelled), 0, 0, 0, d.resolvedAt
        );
    }

    function refundBuyer(bytes32 dealId) external nonReentrant {
        Deal storage d = _load(dealId);
        if (msg.sender != d.seller) revert NotSeller();
        _requireActive(dealId, d);
        _refund(dealId, d, ResolutionReason.SellerRefunded, false);
    }

    /// @notice Pulls a payout that `token` refused to push. Reverts, restoring the credit, if the transfer fails again.
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawal[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        pendingWithdrawal[msg.sender] = 0;
        emit Withdrawn(msg.sender, amount);
        token.safeTransfer(msg.sender, amount);
    }

    /*//////////////////////////////////////////////////////////////
                                 VIEWS
    //////////////////////////////////////////////////////////////*/

    /// @notice Returns an all-zero deal (state `None`) for unknown ids.
    function getDeal(bytes32 dealId) external view returns (Deal memory) {
        return _deals[dealId];
    }

    function computeDealId(address seller, bytes32 ref) public view returns (bytes32) {
        return keccak256(abi.encode(DEAL_ID_DOMAIN, block.chainid, address(this), seller, ref));
    }

    function buyerEmailCommitmentFor(bytes32 dealId, bytes32 buyerEmailHash) public view returns (bytes32) {
        return keccak256(abi.encode(BUYER_EMAIL_DOMAIN, block.chainid, address(this), dealId, buyerEmailHash));
    }

    function listingNullifierFor(bytes32 seatHash, bytes32 ownerEmailHash) public view returns (bytes32) {
        return keccak256(abi.encode(LISTING_DOMAIN, block.chainid, address(this), seatHash, ownerEmailHash));
    }

    function acceptNullifierFor(bytes32 emailNullifier) public view returns (bytes32) {
        return keccak256(abi.encode(ACCEPT_DOMAIN, block.chainid, address(this), emailNullifier));
    }

    /// @notice `(transferMarkedAt == 0 ? transferWindowEndsAt : inspectWindowEndsAt) + settlementGrace`.
    function refundableAt(bytes32 dealId) external view returns (uint64) {
        return _refundableAt(_load(dealId));
    }

    function feeOf(uint128 amount) public pure returns (uint128) {
        return uint128(((uint256(amount) * FEE_BPS / BPS) / CENT) * CENT);
    }

    function timerConfig() external view returns (TimerConfig memory) {
        return TimerConfig(transferWindow, inspectWindow, challengeWindow, settlementGrace, maxClockSkew);
    }

    /*//////////////////////////////////////////////////////////////
                               INTERNALS
    //////////////////////////////////////////////////////////////*/

    function _nonZero(address a) private pure returns (address) {
        if (a == address(0)) revert ZeroAddress();
        return a;
    }

    function _load(bytes32 dealId) private view returns (Deal storage d) {
        d = _deals[dealId];
        if (d.state == DealState.None) revert DealNotFound(dealId);
    }

    function _refundableAt(Deal storage d) private view returns (uint64) {
        return (d.transferMarkedAt == 0 ? d.transferWindowEndsAt : d.inspectWindowEndsAt) + settlementGrace;
    }

    function _eventDeadline(uint32 eventDay) private pure returns (uint256) {
        return (uint256(eventDay) + EVENT_GRACE_DAYS) * SECONDS_PER_DAY;
    }

    /// @dev Funded, Transferred, or ClaimPending.
    function _requireActive(bytes32 dealId, Deal storage d) private view {
        DealState s = d.state;
        if (s != DealState.Funded && s != DealState.Transferred && s != DealState.ClaimPending) {
            revert InvalidState(dealId, uint8(s));
        }
    }

    function _requireKind(EmailClaim memory c, ProofKind expected) private pure {
        if (c.kind != expected) revert ProofKindMismatch(uint8(expected), uint8(c.kind));
    }

    /// @dev Kind, subject, provider, and event checks shared by claim and dispute.
    function _requireCommon(Deal storage d, EmailClaim memory c, ProofKind expected) private view {
        _requireKind(c, expected);
        if (c.subject != msg.sender) revert ProofSubjectMismatch();
        if (c.provider != d.provider) revert ProviderMismatch();
        if (c.eventKeyHash != d.eventKeyHash) revert EventMismatch();
    }

    function _requireEmailTime(uint64 emailTimestamp, uint64 fundedAt) private view {
        if (uint256(emailTimestamp) + maxClockSkew < fundedAt) revert EmailTooEarly(emailTimestamp, fundedAt);
        if (emailTimestamp > block.timestamp + maxClockSkew) revert EmailInFuture(emailTimestamp);
    }

    function _consumeAcceptNullifier(bytes32 emailNullifier) private returns (bytes32 a) {
        a = acceptNullifierFor(emailNullifier);
        if (acceptNullifierUsed[a]) revert AcceptNullifierAlreadyUsed(a);
        acceptNullifierUsed[a] = true;
    }

    function _contains(bytes32[] memory list, bytes32 needle) private pure returns (bool) {
        for (uint256 i; i < list.length; ++i) {
            if (list[i] == needle) return true;
        }
        return false;
    }

    /// @dev T8: reverts only if every proved seat belongs to a different funded deal whose buyer is this email's recipient.
    function _requireNotOtherDeal(bytes32 dealId, EmailClaim memory c) private view {
        bytes32 first;
        for (uint256 i; i < c.seatHashes.length; ++i) {
            bytes32 other = fundedDealBySeat[c.seatHashes[i]];
            if (other == bytes32(0) || other == dealId) return;
            Deal storage o = _deals[other];
            if (o.state == DealState.Cancelled) return;
            if (buyerEmailCommitmentFor(other, c.toEmailHash) != o.buyerEmailCommitment) return;
            if (i == 0) first = other;
        }
        revert SeatBelongsToOtherDeal(first);
    }

    function _release(bytes32 dealId, Deal storage d, ResolutionReason reason) private {
        uint128 fee = d.fee;
        uint128 sellerAmount = d.amount - fee;
        address seller = d.seller;
        address recipient = feeRecipient;
        _settle(dealId, d, DealState.Released, reason, true);
        emit DealResolved(dealId, uint8(DealState.Released), uint8(reason), sellerAmount, fee, 0, uint64(block.timestamp));

        _pay(dealId, seller, sellerAmount);
        _pay(dealId, recipient, fee);
    }

    function _refund(bytes32 dealId, Deal storage d, ResolutionReason reason, bool burn) private {
        uint128 amount = d.amount;
        address buyer = d.buyer;
        _settle(dealId, d, DealState.Refunded, reason, burn);
        emit DealResolved(dealId, uint8(DealState.Refunded), uint8(reason), 0, 0, amount, uint64(block.timestamp));

        _pay(dealId, buyer, amount);
    }

    /// @dev Writes the terminal state and either burns the listing nullifier or releases its lock.
    function _settle(bytes32 dealId, Deal storage d, DealState state, ResolutionReason reason, bool burn) private {
        bytes32 n = d.listingNullifier;
        if (burn) listingBurned[n] = true;
        if (listingLockOf[n] == dealId) delete listingLockOf[n];
        d.state = state;
        d.reason = reason;
        d.resolvedAt = uint64(block.timestamp);
    }

    /// @dev Pushes `amount`, or credits `pendingWithdrawal` when the token refuses the transfer (T18).
    function _pay(bytes32 dealId, address to, uint256 amount) private {
        if (amount == 0) return;
        if (token.trySafeTransfer(to, amount)) return;
        pendingWithdrawal[to] += amount;
        emit PayoutDeferred(dealId, to, amount);
    }
}
