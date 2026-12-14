// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {EmailClaim, IZkEmailVerifierErrors, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {CanonicalTicket} from "../src/lib/CanonicalTicket.sol";
import {DKIMRegistry, IDKIMRegistry} from "../src/verifiers/DKIMRegistry.sol";
import {
    IGroth16VerifierBuyer,
    IGroth16VerifierListing,
    IGroth16VerifierSeller,
    ZkEmailGroth16Verifier
} from "../src/verifiers/ZkEmailGroth16Verifier.sol";
import {MockZkEmailVerifier} from "./mocks/MockZkEmailVerifier.sol";

contract DKIMRegistryTest is Test {
    DKIMRegistry internal registry;
    address internal owner = makeAddr("owner");
    address internal stranger = makeAddr("stranger");

    function setUp() public {
        registry = new DKIMRegistry(owner);
    }

    function test_setAndQuery() public {
        bytes32 key = keccak256("key");
        assertFalse(registry.isDKIMPublicKeyHashValid("a.example", key));

        vm.expectEmit(false, true, false, true);
        emit DKIMRegistry.DKIMPublicKeyHashRegistered("a.example", key);
        vm.prank(owner);
        registry.setDKIMPublicKeyHash("a.example", key);

        assertTrue(registry.isDKIMPublicKeyHashValid("a.example", key));
        assertFalse(registry.isDKIMPublicKeyHashValid("b.example", key));
        assertFalse(registry.isDKIMPublicKeyHashValid("a.example", keccak256("other")));
    }

    function test_batchSet() public {
        bytes32[] memory keys = new bytes32[](3);
        for (uint256 i; i < 3; ++i) {
            keys[i] = keccak256(abi.encode(i + 1));
        }
        vm.prank(owner);
        registry.setDKIMPublicKeyHashes("a.example", keys);
        for (uint256 i; i < 3; ++i) {
            assertTrue(registry.isDKIMPublicKeyHashValid("a.example", keys[i]));
        }
    }

    function test_onlyOwnerWrites() public {
        vm.startPrank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        registry.setDKIMPublicKeyHash("a.example", keccak256("key"));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        registry.setDKIMPublicKeyHashes("a.example", new bytes32[](0));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        registry.revokeDKIMPublicKeyHash(keccak256("key"));
        vm.stopPrank();
    }

    function test_zeroHashRejected() public {
        vm.prank(owner);
        vm.expectRevert(DKIMRegistry.ZeroPublicKeyHash.selector);
        registry.setDKIMPublicKeyHash("a.example", bytes32(0));
    }

    function test_revocationIsGlobalAndPermanent() public {
        bytes32 key = keccak256("key");
        vm.startPrank(owner);
        registry.setDKIMPublicKeyHash("a.example", key);
        registry.setDKIMPublicKeyHash("b.example", key);

        vm.expectEmit(true, false, false, false);
        emit DKIMRegistry.DKIMPublicKeyHashRevoked(key);
        registry.revokeDKIMPublicKeyHash(key);

        assertFalse(registry.isDKIMPublicKeyHashValid("a.example", key));
        assertFalse(registry.isDKIMPublicKeyHashValid("b.example", key));

        vm.expectRevert(abi.encodeWithSelector(DKIMRegistry.PublicKeyHashRevoked.selector, key));
        registry.setDKIMPublicKeyHash("a.example", key);
        vm.stopPrank();
    }

    function test_twoStepOwnership() public {
        vm.prank(owner);
        registry.transferOwnership(stranger);
        assertEq(registry.owner(), owner);
        vm.prank(stranger);
        registry.acceptOwnership();
        assertEq(registry.owner(), stranger);
    }
}

contract TestUSDTest is Test {
    address internal admin = makeAddr("admin");
    address internal minter = makeAddr("minter");
    address internal user = makeAddr("user");

    function test_deployAllowedOnTestnetsOnly() public {
        vm.chainId(84_532);
        new TestUSD(admin, minter);
        vm.chainId(31_337);
        new TestUSD(admin, minter);

        uint256[3] memory forbidden = [uint256(8453), 1, 10];
        for (uint256 i; i < forbidden.length; ++i) {
            vm.chainId(forbidden[i]);
            vm.expectRevert(abi.encodeWithSelector(TestUSD.UnsupportedChain.selector, forbidden[i]));
            new TestUSD(admin, minter);
        }
    }

    function test_metadataAndRoles() public {
        vm.chainId(84_532);
        TestUSD token = new TestUSD(admin, minter);
        assertEq(token.decimals(), 6);
        assertEq(token.symbol(), "tUSD");
        assertEq(token.name(), "PassVouch Test Dollar");
        assertEq(token.MINT_CAP(), 100_000 * 1e6);
        assertTrue(token.hasRole(token.DEFAULT_ADMIN_ROLE(), admin));
        assertTrue(token.hasRole(token.MINTER_ROLE(), minter));
        assertFalse(token.hasRole(token.MINTER_ROLE(), admin));
    }

    function test_mintCapAndRole() public {
        vm.chainId(84_532);
        TestUSD token = new TestUSD(admin, minter);

        vm.prank(minter);
        token.mint(user, 100_000 * 1e6);
        assertEq(token.balanceOf(user), 100_000 * 1e6);

        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(TestUSD.MintCapExceeded.selector, 100_000 * 1e6 + 1));
        token.mint(user, 100_000 * 1e6 + 1);

        bytes32 minterRole = token.MINTER_ROLE();
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, user, minterRole));
        token.mint(user, 1);

        vm.prank(admin);
        token.grantRole(minterRole, user);
        vm.prank(user);
        token.mint(user, 1);
    }

    function testFuzz_mintCap(uint256 amount) public {
        vm.chainId(84_532);
        TestUSD token = new TestUSD(admin, minter);
        uint256 cap = token.MINT_CAP();
        vm.prank(minter);
        if (amount > cap) vm.expectRevert(abi.encodeWithSelector(TestUSD.MintCapExceeded.selector, amount));
        token.mint(user, amount);
    }
}

contract MockZkEmailVerifierTest is Test {
    function test_onlyLocalChain() public {
        vm.chainId(31_337);
        MockZkEmailVerifier mock = new MockZkEmailVerifier();
        assertEq(mock.verifierKind(), keccak256("MOCK_V1"));
        assertEq(mock.dkimRegistry(), address(0));

        vm.chainId(84_532);
        vm.expectRevert(abi.encodeWithSelector(MockZkEmailVerifier.WrongChain.selector, 84_532));
        new MockZkEmailVerifier();
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(MockZkEmailVerifier.WrongChain.selector, 8453));
        new MockZkEmailVerifier();
    }

    function test_returnsRegisteredClaimOnly() public {
        vm.chainId(31_337);
        MockZkEmailVerifier mock = new MockZkEmailVerifier();
        EmailClaim memory c;
        c.kind = ProofKind.ListingReceipt;
        c.subject = address(0xBEEF);
        c.seatHashes = new bytes32[](1);
        c.seatHashes[0] = keccak256("seat");
        bytes memory proof = hex"01";
        mock.setClaim(keccak256(proof), c);

        EmailClaim memory out = mock.verifyEmail(ProofKind.ListingReceipt, proof);
        assertEq(out.subject, address(0xBEEF));
        assertEq(out.seatHashes[0], keccak256("seat"));

        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        mock.verifyEmail(ProofKind.ListingReceipt, hex"02");
    }
}

contract StubListing is IGroth16VerifierListing {
    bool public ok = true;

    function set(bool value) external {
        ok = value;
    }

    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[21] calldata)
        external
        view
        returns (bool)
    {
        return ok;
    }
}

contract StubSeller is IGroth16VerifierSeller {
    bool public ok = true;

    function set(bool value) external {
        ok = value;
    }

    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[22] calldata)
        external
        view
        returns (bool)
    {
        return ok;
    }
}

contract StubBuyer is IGroth16VerifierBuyer {
    bool public ok = true;

    function set(bool value) external {
        ok = value;
    }

    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[21] calldata)
        external
        view
        returns (bool)
    {
        return ok;
    }
}

/// @dev Exercises the adapter's signal unpacking and claim assembly against stub Groth16 verifiers. The real
/// verification equation is out of scope until the blueprints compile (spec §9 item 2).
contract ZkEmailGroth16VerifierTest is Test {
    uint256 internal constant T0 = 1_781_000_000;
    string internal constant DOMAIN = "email.ticketmaster.com";
    bytes32 internal constant KEY = keccak256("poseidon-key");

    DKIMRegistry internal registry;
    StubListing internal listing;
    StubSeller internal seller;
    StubBuyer internal buyer;
    ZkEmailGroth16Verifier internal verifier;
    address internal owner = makeAddr("owner");
    address internal subject = makeAddr("subject");

    function setUp() public {
        vm.chainId(84_532);
        registry = new DKIMRegistry(owner);
        listing = new StubListing();
        seller = new StubSeller();
        buyer = new StubBuyer();
        verifier = new ZkEmailGroth16Verifier(
            owner, IDKIMRegistry(address(registry)), listing, seller, buyer
        );
        vm.startPrank(owner);
        registry.setDKIMPublicKeyHash(DOMAIN, KEY);
        verifier.setDomainProvider(DOMAIN, Provider.Ticketmaster);
        vm.stopPrank();
    }

    function _pack(string memory text, uint256 fields) internal pure returns (uint256[] memory out) {
        bytes memory b = bytes(text);
        require(b.length <= fields * 31, "too long");
        out = new uint256[](fields);
        for (uint256 i; i < b.length; ++i) {
            out[i / 31] |= uint256(uint8(b[i])) << (8 * (i % 31));
        }
    }

    function _put(uint256[] memory s, uint256 at, uint256[] memory fields) internal pure {
        for (uint256 i; i < fields.length; ++i) {
            s[at + i] = fields[i];
        }
    }

    function _emailLocal() internal pure returns (string memory) {
        return string.concat("Jane.Doe+tm", "@", "gmail.com");
    }

    function _head(uint256 length) internal view returns (uint256[] memory s) {
        s = new uint256[](length);
        s[0] = uint256(KEY);
        s[1] = uint256(keccak256("email-nullifier"));
        s[2] = T0 - 60;
        s[3] = uint256(uint160(subject));
        _put(s, 4, _pack(DOMAIN, 2));
        _put(s, 6, _pack(_emailLocal(), 4));
        _put(s, 10, _pack("Taylor Swift The Eras Tour", 4));
        _put(s, 14, _pack("2026-12-12", 2));
    }

    function _listingSignals(string memory seats) internal view returns (uint256[] memory s) {
        s = _head(21);
        _put(s, 16, _pack("SEC 101", 1));
        _put(s, 17, _pack("ROW A", 1));
        _put(s, 18, _pack(seats, 2));
        _put(s, 20, _pack("Jane Doe", 1));
    }

    function _proof(uint256[] memory s, uint8 seatIndex) internal pure returns (bytes memory) {
        uint256[2] memory a = [uint256(1), 2];
        uint256[2][2] memory b = [[uint256(3), 4], [uint256(5), 6]];
        uint256[2] memory c = [uint256(7), 8];
        return abi.encode(a, b, c, s, seatIndex);
    }

    function _expectedSeatHash(string memory seat) internal pure returns (bytes32) {
        bytes memory name = CanonicalTicket.canonEventName(bytes("Taylor Swift The Eras Tour"));
        (bytes memory date,) = CanonicalTicket.canonDate(bytes("2026-12-12"));
        bytes memory section = CanonicalTicket.canonSeatField(bytes("SEC 101"), CanonicalTicket.SeatField.Section);
        bytes memory row = CanonicalTicket.canonSeatField(bytes("ROW A"), CanonicalTicket.SeatField.Row);
        return CanonicalTicket.seatHash(Provider.Ticketmaster, name, date, section, row, bytes(seat));
    }

    function test_listingClaimAssembledFromSignals() public view {
        EmailClaim memory c = verifier.verifyEmail(ProofKind.ListingReceipt, _proof(_listingSignals("5"), 0));
        bytes memory name = CanonicalTicket.canonEventName(bytes("Taylor Swift The Eras Tour"));
        (bytes memory date, uint32 day) = CanonicalTicket.canonDate(bytes("2026-12-12"));

        assertEq(uint8(c.kind), uint8(ProofKind.ListingReceipt));
        assertEq(uint8(c.provider), uint8(Provider.Ticketmaster));
        assertEq(c.emailNullifier, keccak256("email-nullifier"));
        assertEq(c.emailTimestamp, T0 - 60);
        assertEq(c.subject, subject);
        assertEq(c.eventDay, day);
        assertEq(c.eventKeyHash, CanonicalTicket.eventKeyHash(Provider.Ticketmaster, name, date));
        assertEq(c.toEmailHash, CanonicalTicket.emailHash(bytes(_emailLocal())));
        assertEq(c.nameHintHash, CanonicalTicket.nameHintHash(bytes("Jane Doe")));
        assertEq(c.seatHashes.length, 1);
        assertEq(c.seatHashes[0], _expectedSeatHash("5"));
    }

    function test_listingSeatIndexPicksOneSeat() public view {
        EmailClaim memory first = verifier.verifyEmail(ProofKind.ListingReceipt, _proof(_listingSignals("5, 6"), 0));
        EmailClaim memory second = verifier.verifyEmail(ProofKind.ListingReceipt, _proof(_listingSignals("5, 6"), 1));
        assertEq(first.seatHashes[0], _expectedSeatHash("5"));
        assertEq(second.seatHashes[0], _expectedSeatHash("6"));
    }

    function test_listingSeatIndexOutOfRange() public {
        bytes memory proof = _proof(_listingSignals("5, 6"), 2);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_sellerClaimCarriesRecipientHintAndOptionalSeats() public view {
        uint256[] memory s = _head(22);
        _put(s, 16, _pack("j*@gmail.com", 2));
        EmailClaim memory c = verifier.verifyEmail(ProofKind.SellerTransferAccepted, _proof(s, 0));
        assertEq(c.recipientHintHash, keccak256(CanonicalTicket.canonMaskedHint(bytes("j*@gmail.com"))));
        assertEq(c.seatHashes.length, 0);
        assertEq(c.nameHintHash, bytes32(0));
    }

    function test_sellerClaimWithSeatsReadsSeatSlotsNotRecipientHint() public view {
        uint256[] memory s = _head(22);
        _put(s, 16, _pack("j*@gmail.com", 2));
        _put(s, 18, _pack("SEC 101", 1));
        _put(s, 19, _pack("ROW A", 1));
        _put(s, 20, _pack("5, 6", 2));
        EmailClaim memory c = verifier.verifyEmail(ProofKind.SellerTransferAccepted, _proof(s, 0));
        assertEq(c.recipientHintHash, keccak256(CanonicalTicket.canonMaskedHint(bytes("j*@gmail.com"))));
        assertEq(c.seatHashes.length, 2);
        assertEq(c.seatHashes[0], _expectedSeatHash("5"));
        assertEq(c.seatHashes[1], _expectedSeatHash("6"));
    }

    function test_buyerClaimCarriesSeatsAndSenderName() public view {
        uint256[] memory s = _head(21);
        _put(s, 16, _pack("SEC 101", 1));
        _put(s, 17, _pack("ROW A", 1));
        _put(s, 18, _pack("5, 6", 2));
        _put(s, 20, _pack("Jane Doe", 1));
        EmailClaim memory c = verifier.verifyEmail(ProofKind.BuyerTransferAccepted, _proof(s, 0));
        assertEq(c.seatHashes.length, 2);
        assertEq(c.seatHashes[0], _expectedSeatHash("5"));
        assertEq(c.seatHashes[1], _expectedSeatHash("6"));
        assertEq(c.nameHintHash, CanonicalTicket.nameHintHash(bytes("Jane Doe")));
    }

    function test_failedGroth16ProofRejected() public {
        listing.set(false);
        bytes memory proof = _proof(_listingSignals("5"), 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_wrongSignalCountRejected() public {
        bytes memory proof = _proof(_head(20), 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_noneKindRejected() public {
        bytes memory proof = _proof(_head(21), 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.None, proof);
    }

    function test_revokedKeyRejected() public {
        bytes memory proof = _proof(_listingSignals("5"), 0);
        vm.prank(owner);
        registry.revokeDKIMPublicKeyHash(KEY);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.DkimKeyNotRegistered.selector, DOMAIN, KEY));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_unknownDomainRejected() public {
        uint256[] memory s = _listingSignals("5");
        _put(s, 4, _pack("evil.example", 2));
        bytes memory proof = _proof(s, 0);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.UnknownDkimDomain.selector, "evil.example"));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_oversizedFieldRejected() public {
        uint256[] memory s = _listingSignals("5");
        s[10] = uint256(1) << 248;
        bytes memory proof = _proof(s, 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_timestampAndSubjectRangeChecked() public {
        uint256[] memory s = _listingSignals("5");
        s[2] = uint256(type(uint64).max) + 1;
        bytes memory badTime = _proof(s, 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, badTime);

        s = _listingSignals("5");
        s[3] = uint256(type(uint160).max) + 1;
        bytes memory badSubject = _proof(s, 0);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, badSubject);
    }

    function test_metadata() public view {
        assertEq(verifier.verifierKind(), keccak256("ZKEMAIL_GROTH16_V1"));
        assertEq(verifier.dkimRegistry(), address(registry));
        assertEq(verifier.LISTING_SIGNALS(), 21);
        assertEq(verifier.SELLER_SIGNALS(), 22);
        assertEq(verifier.BUYER_SIGNALS(), 21);
    }

    function test_constructorRejectsZero() public {
        vm.expectRevert(ZkEmailGroth16Verifier.ZeroAddress.selector);
        new ZkEmailGroth16Verifier(owner, IDKIMRegistry(address(0)), listing, seller, buyer);
        vm.expectRevert(ZkEmailGroth16Verifier.ZeroAddress.selector);
        new ZkEmailGroth16Verifier(owner, IDKIMRegistry(address(registry)), IGroth16VerifierListing(address(0)), seller, buyer);
        vm.expectRevert(ZkEmailGroth16Verifier.ZeroAddress.selector);
        new ZkEmailGroth16Verifier(owner, IDKIMRegistry(address(registry)), listing, IGroth16VerifierSeller(address(0)), buyer);
        vm.expectRevert(ZkEmailGroth16Verifier.ZeroAddress.selector);
        new ZkEmailGroth16Verifier(owner, IDKIMRegistry(address(registry)), listing, seller, IGroth16VerifierBuyer(address(0)));
    }
}
