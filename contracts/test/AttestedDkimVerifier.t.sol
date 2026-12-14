// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EmailClaim, IZkEmailVerifierErrors, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {AttestedDkimVerifier} from "../src/verifiers/AttestedDkimVerifier.sol";
import {DKIMRegistry, IDKIMRegistry} from "../src/verifiers/DKIMRegistry.sol";
import {DomainAllowlist} from "../src/verifiers/DomainAllowlist.sol";
import {HookableUSD} from "./mocks/HookableUSD.sol";

contract AttestedDkimVerifierTest is Test {
    uint256 internal constant T0 = 1_781_000_000;
    string internal constant TM = "email.ticketmaster.com";
    string internal constant AXS_DOMAIN = "email.axs.com";
    string internal constant DEMO_DOMAIN = "demo-mail.passvouch.app";
    bytes32 internal constant TM_KEY = keccak256("tm-rsa-modulus");

    uint256 internal attesterKey = 0xA77E57;
    address internal attester = vm.addr(0xA77E57);
    address internal owner = makeAddr("owner");
    address internal stranger = makeAddr("stranger");
    address internal seller = makeAddr("seller");

    DKIMRegistry internal registry;
    AttestedDkimVerifier internal verifier;

    function setUp() public {
        vm.chainId(84_532);
        vm.warp(T0);
        registry = new DKIMRegistry(owner);
        verifier = new AttestedDkimVerifier(owner, attester, IDKIMRegistry(address(registry)));
        vm.startPrank(owner);
        registry.setDKIMPublicKeyHash(TM, TM_KEY);
        registry.setDKIMPublicKeyHash(AXS_DOMAIN, keccak256("axs-key"));
        registry.setDKIMPublicKeyHash(DEMO_DOMAIN, keccak256("demo-key"));
        verifier.setDomainProvider(TM, Provider.Ticketmaster);
        verifier.setDomainProvider(AXS_DOMAIN, Provider.AXS);
        verifier.setDomainProvider(DEMO_DOMAIN, Provider.Demo);
        vm.stopPrank();
    }

    function _claim(ProofKind kind) internal view returns (EmailClaim memory c) {
        c.kind = kind;
        c.provider = Provider.Ticketmaster;
        c.eventDay = 20_617;
        c.emailTimestamp = uint64(T0 - 60);
        c.subject = seller;
        c.emailNullifier = keccak256("nullifier");
        c.toEmailHash = keccak256("to");
        c.eventKeyHash = keccak256("event");
        c.seatHashes = new bytes32[](2);
        c.seatHashes[0] = keccak256("seat0");
        c.seatHashes[1] = keccak256("seat1");
        c.recipientHintHash = keccak256("hint");
        c.nameHintHash = keccak256("name");
    }

    function _sign(uint256 key, EmailClaim memory c, string memory domain, bytes32 keyHash, uint64 expiresAt)
        internal
        view
        returns (bytes memory sig)
    {
        bytes32 digest = verifier.attestationDigest(c, domain, keyHash, expiresAt);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        sig = abi.encodePacked(r, s, v);
    }

    function _proof(EmailClaim memory c, string memory domain, bytes32 keyHash, uint64 expiresAt, bytes memory sig)
        internal
        pure
        returns (bytes memory)
    {
        return abi.encode(c, domain, keyHash, expiresAt, sig);
    }

    function _good(EmailClaim memory c) internal view returns (bytes memory) {
        uint64 expiresAt = uint64(T0 + 600);
        return _proof(c, TM, TM_KEY, expiresAt, _sign(attesterKey, c, TM, TM_KEY, expiresAt));
    }

    /*//////////////////////////////////////////////////////////////
                              HAPPY PATH
    //////////////////////////////////////////////////////////////*/

    function test_validAttestationReturnsClaimForEveryKind() public view {
        ProofKind[3] memory kinds =
            [ProofKind.ListingReceipt, ProofKind.SellerTransferAccepted, ProofKind.BuyerTransferAccepted];
        for (uint256 i; i < 3; ++i) {
            EmailClaim memory c = _claim(kinds[i]);
            EmailClaim memory out = verifier.verifyEmail(kinds[i], _good(c));
            assertEq(uint8(out.kind), uint8(kinds[i]));
            assertEq(uint8(out.provider), uint8(Provider.Ticketmaster));
            assertEq(out.eventDay, c.eventDay);
            assertEq(out.emailTimestamp, c.emailTimestamp);
            assertEq(out.subject, c.subject);
            assertEq(out.emailNullifier, c.emailNullifier);
            assertEq(out.toEmailHash, c.toEmailHash);
            assertEq(out.eventKeyHash, c.eventKeyHash);
            assertEq(out.seatHashes.length, 2);
            assertEq(out.seatHashes[1], c.seatHashes[1]);
            assertEq(out.recipientHintHash, c.recipientHintHash);
            assertEq(out.nameHintHash, c.nameHintHash);
        }
    }

    function test_metadata() public view {
        assertEq(verifier.verifierKind(), keccak256("ATTESTED_DKIM_V1"));
        assertEq(verifier.dkimRegistry(), address(registry));
        assertEq(verifier.attester(), attester);
    }

    function test_eip712Domain() public view {
        (, string memory name, string memory version, uint256 chainId, address vc,,) = verifier.eip712Domain();
        assertEq(name, "PassVouchAttestedDkimVerifier");
        assertEq(version, "1");
        assertEq(chainId, 84_532);
        assertEq(vc, address(verifier));
    }

    function test_typehashMatchesSpec() public view {
        assertEq(
            verifier.EMAIL_ATTESTATION_TYPEHASH(),
            keccak256(
                "EmailAttestation(uint8 kind,uint8 provider,uint32 eventDay,uint64 emailTimestamp,address subject,bytes32 emailNullifier,bytes32 toEmailHash,bytes32 eventKeyHash,bytes32[] seatHashes,bytes32 recipientHintHash,bytes32 nameHintHash,string dkimDomain,bytes32 dkimPublicKeyHash,uint64 expiresAt)"
            )
        );
    }

    function _referenceStructHash(EmailClaim memory c, uint64 expiresAt) internal view returns (bytes32) {
        bytes memory head = abi.encode(
            verifier.EMAIL_ATTESTATION_TYPEHASH(),
            uint8(c.kind),
            uint8(c.provider),
            c.eventDay,
            c.emailTimestamp,
            c.subject,
            c.emailNullifier
        );
        bytes memory mid = abi.encode(
            c.toEmailHash,
            c.eventKeyHash,
            keccak256(abi.encodePacked(c.seatHashes)),
            c.recipientHintHash,
            c.nameHintHash
        );
        bytes memory tail = abi.encode(keccak256(bytes(TM)), TM_KEY, expiresAt);
        return keccak256(bytes.concat(head, mid, tail));
    }

    function test_digestMatchesIndependentEip712Computation() public view {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        uint64 expiresAt = uint64(T0 + 600);
        bytes32 structHash = _referenceStructHash(c, expiresAt);
        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("PassVouchAttestedDkimVerifier"),
                keccak256("1"),
                uint256(84_532),
                address(verifier)
            )
        );
        bytes32 expected = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        assertEq(verifier.attestationDigest(c, TM, TM_KEY, expiresAt), expected);
    }

    function test_expiryBoundaryInclusive() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        uint64 expiresAt = uint64(T0 + 100);
        bytes memory proof = _proof(c, TM, TM_KEY, expiresAt, _sign(attesterKey, c, TM, TM_KEY, expiresAt));
        vm.warp(T0 + 100);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
        vm.warp(T0 + 101);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_axsAndDemoProvidersAcceptedOnTestnet() public view {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        c.provider = Provider.AXS;
        uint64 expiresAt = uint64(T0 + 600);
        bytes memory proof =
            _proof(c, AXS_DOMAIN, keccak256("axs-key"), expiresAt, _sign(attesterKey, c, AXS_DOMAIN, keccak256("axs-key"), expiresAt));
        assertEq(uint8(verifier.verifyEmail(ProofKind.ListingReceipt, proof).provider), uint8(Provider.AXS));

        c.provider = Provider.Demo;
        proof = _proof(
            c, DEMO_DOMAIN, keccak256("demo-key"), expiresAt, _sign(attesterKey, c, DEMO_DOMAIN, keccak256("demo-key"), expiresAt)
        );
        assertEq(uint8(verifier.verifyEmail(ProofKind.ListingReceipt, proof).provider), uint8(Provider.Demo));
    }

    /*//////////////////////////////////////////////////////////////
                              REJECTIONS
    //////////////////////////////////////////////////////////////*/

    function test_wrongSignerRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        uint64 expiresAt = uint64(T0 + 600);
        bytes memory proof = _proof(c, TM, TM_KEY, expiresAt, _sign(0xBAD, c, TM, TM_KEY, expiresAt));
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_malformedSignatureRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        uint64 expiresAt = uint64(T0 + 600);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, _proof(c, TM, TM_KEY, expiresAt, hex"1234"));
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, _proof(c, TM, TM_KEY, expiresAt, new bytes(65)));
    }

    function test_tamperedClaimRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        bytes memory good = _good(c);
        (, string memory d, bytes32 k, uint64 e, bytes memory sig) =
            abi.decode(good, (EmailClaim, string, bytes32, uint64, bytes));
        c.subject = stranger;
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, _proof(c, d, k, e, sig));
    }

    function test_tamperedExpiryRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        bytes memory good = _good(c);
        (, string memory d, bytes32 k,, bytes memory sig) = abi.decode(good, (EmailClaim, string, bytes32, uint64, bytes));
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, _proof(c, d, k, uint64(T0 + 999_999), sig));
    }

    function test_expiredRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        bytes memory proof = _good(c);
        vm.warp(T0 + 601);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_kindMismatchRejected() public {
        bytes memory proof = _good(_claim(ProofKind.ListingReceipt));
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.SellerTransferAccepted, proof);
    }

    function test_noneKindRejected() public {
        EmailClaim memory c = _claim(ProofKind.None);
        bytes memory proof = _good(c);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.None, proof);
    }

    function test_tooManySeatsRejected() public {
        EmailClaim memory c = _claim(ProofKind.BuyerTransferAccepted);
        c.seatHashes = new bytes32[](9);
        bytes memory tooMany = _good(c);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.BuyerTransferAccepted, tooMany);

        c.seatHashes = new bytes32[](8);
        verifier.verifyEmail(ProofKind.BuyerTransferAccepted, _good(c));
    }

    function test_revokedKeyRejected() public {
        bytes memory proof = _good(_claim(ProofKind.ListingReceipt));
        vm.prank(owner);
        registry.revokeDKIMPublicKeyHash(TM_KEY);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.DkimKeyNotRegistered.selector, TM, TM_KEY));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_unregisteredKeyRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        bytes32 rogue = keccak256("rogue-key");
        uint64 expiresAt = uint64(T0 + 600);
        bytes memory proof = _proof(c, TM, rogue, expiresAt, _sign(attesterKey, c, TM, rogue, expiresAt));
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.DkimKeyNotRegistered.selector, TM, rogue));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_keyRegisteredForOtherDomainRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        uint64 expiresAt = uint64(T0 + 600);
        bytes32 axsKey = keccak256("axs-key");
        bytes memory proof = _proof(c, TM, axsKey, expiresAt, _sign(attesterKey, c, TM, axsKey, expiresAt));
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.DkimKeyNotRegistered.selector, TM, axsKey));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_unknownDomainRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        string memory evil = "evil.example";
        uint64 expiresAt = uint64(T0 + 600);
        vm.prank(owner);
        registry.setDKIMPublicKeyHash(evil, TM_KEY);
        bytes memory proof = _proof(c, evil, TM_KEY, expiresAt, _sign(attesterKey, c, evil, TM_KEY, expiresAt));
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.UnknownDkimDomain.selector, evil));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_domainMappedToDifferentProviderRejected() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        c.provider = Provider.AXS;
        bytes memory proof = _good(c);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.UnknownDkimDomain.selector, TM));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_removedDomainRejected() public {
        bytes memory proof = _good(_claim(ProofKind.ListingReceipt));
        vm.prank(owner);
        verifier.setDomainProvider(TM, Provider.None);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.UnknownDkimDomain.selector, TM));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_garbageProofReverts() public {
        vm.expectRevert();
        verifier.verifyEmail(ProofKind.ListingReceipt, hex"deadbeef");
    }

    /*//////////////////////////////////////////////////////////////
                          DEMO PROVIDER ON MAINNET
    //////////////////////////////////////////////////////////////*/

    function test_demoProviderForbiddenOnBaseMainnet_verify() public {
        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        c.provider = Provider.Demo;
        uint64 expiresAt = uint64(T0 + 600);
        bytes32 demoKey = keccak256("demo-key");
        bytes memory proof = _proof(c, DEMO_DOMAIN, demoKey, expiresAt, _sign(attesterKey, c, DEMO_DOMAIN, demoKey, expiresAt));
        vm.chainId(8453);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.ProviderNotAllowedOnChain.selector, Provider.Demo));
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }

    function test_demoProviderForbiddenOnBaseMainnet_setDomain() public {
        vm.chainId(8453);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(IZkEmailVerifierErrors.ProviderNotAllowedOnChain.selector, Provider.Demo));
        verifier.setDomainProvider("another-demo.example", Provider.Demo);
    }

    /*//////////////////////////////////////////////////////////////
                                  ADMIN
    //////////////////////////////////////////////////////////////*/

    function test_setAttester() public {
        address next = makeAddr("next-attester");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        verifier.setAttester(next);

        vm.prank(owner);
        vm.expectRevert(AttestedDkimVerifier.ZeroAddress.selector);
        verifier.setAttester(address(0));

        bytes memory oldProof = _good(_claim(ProofKind.ListingReceipt));
        vm.expectEmit(true, true, false, false);
        emit AttestedDkimVerifier.AttesterUpdated(attester, next);
        vm.prank(owner);
        verifier.setAttester(next);
        assertEq(verifier.attester(), next);

        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, oldProof);
    }

    function test_setDomainProviderOnlyOwner() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        verifier.setDomainProvider("x.example", Provider.AXS);

        vm.expectEmit(true, false, false, true);
        emit DomainAllowlist.DomainProviderSet(keccak256("x.example"), "x.example", Provider.AXS);
        vm.prank(owner);
        verifier.setDomainProvider("x.example", Provider.AXS);
        assertEq(uint8(verifier.providerOf(keccak256("x.example"))), uint8(Provider.AXS));
    }

    function test_ownershipTwoStep() public {
        vm.prank(owner);
        verifier.transferOwnership(stranger);
        assertEq(verifier.owner(), owner);
        vm.prank(stranger);
        verifier.acceptOwnership();
        assertEq(verifier.owner(), stranger);
    }

    function test_constructorRejectsZero() public {
        vm.expectRevert(AttestedDkimVerifier.ZeroAddress.selector);
        new AttestedDkimVerifier(owner, address(0), IDKIMRegistry(address(registry)));
        vm.expectRevert(AttestedDkimVerifier.ZeroAddress.selector);
        new AttestedDkimVerifier(owner, attester, IDKIMRegistry(address(0)));
    }

    /*//////////////////////////////////////////////////////////////
                         END TO END WITH THE ESCROW
    //////////////////////////////////////////////////////////////*/

    function test_escrowOpensDealFromAttestedListingAndRejectsReplayAcrossChains() public {
        HookableUSD usd = new HookableUSD();
        PassVouchEscrow escrow = new PassVouchEscrow(
            IERC20(address(usd)),
            verifier,
            makeAddr("fees"),
            owner,
            PassVouchEscrow.TimerConfig(7200, 14_400, 900, 1800, 300)
        );

        EmailClaim memory c = _claim(ProofKind.ListingReceipt);
        c.seatHashes = new bytes32[](1);
        c.seatHashes[0] = keccak256("seat0");
        bytes memory proof = _good(c);

        vm.prank(stranger);
        vm.expectRevert(PassVouchEscrow.ProofSubjectMismatch.selector);
        escrow.openDeal(bytes32("ref"), 100_000_000, proof);

        vm.prank(seller);
        bytes32 dealId = escrow.openDeal(bytes32("ref"), 100_000_000, proof);
        assertEq(escrow.getDeal(dealId).seller, seller);
        assertEq(escrow.getDeal(dealId).seatHash, keccak256("seat0"));

        vm.chainId(1);
        vm.expectRevert(IZkEmailVerifierErrors.InvalidProof.selector);
        verifier.verifyEmail(ProofKind.ListingReceipt, proof);
    }
}
