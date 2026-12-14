// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {EmailClaim, IZkEmailVerifier, ProofKind, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {AttestedDkimVerifier} from "../src/verifiers/AttestedDkimVerifier.sol";
import {DKIMRegistry} from "../src/verifiers/DKIMRegistry.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {MockZkEmailVerifier} from "./mocks/MockZkEmailVerifier.sol";

/// @dev Minimal production-kind stub for mainnet deploy dry-runs.
contract StubProdVerifier is IZkEmailVerifier {
    address public immutable dkimRegistry;

    constructor(address registry_) {
        dkimRegistry = registry_;
    }

    function verifyEmail(ProofKind, bytes calldata) external pure returns (EmailClaim memory) {
        revert InvalidProof();
    }

    function verifierKind() external pure returns (bytes32) {
        return keccak256("ZKEMAIL_GROTH16_V1");
    }
}

/// @dev Dry-runs the deploy script in memory. Nothing is broadcast.
contract DeployTest is Test {
    address internal constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    Deploy internal script;
    address internal attester = makeAddr("attester");
    address internal owner = makeAddr("owner");
    address internal fees = makeAddr("fees");

    function setUp() public {
        script = new Deploy();
    }

    function _config(string memory profile) internal view returns (Deploy.Config memory c) {
        c.timerProfile = profile;
        c.attester = attester;
    }

    function _escrow(Deploy.Deployment memory d) internal pure returns (PassVouchEscrow) {
        return PassVouchEscrow(d.escrow);
    }

    function test_baseSepolia_wiresEverything() public {
        vm.chainId(84_532);
        vm.roll(1234);
        Deploy.Config memory c = _config("standard");
        c.owner = owner;
        c.feeRecipient = fees;
        Deploy.Deployment memory d = script.deploy(c);

        PassVouchEscrow escrow = _escrow(d);
        assertEq(d.deployBlock, 1234);
        assertEq(address(escrow.token()), d.token);
        assertEq(address(escrow.verifier()), d.verifier);
        assertEq(escrow.feeRecipient(), fees);
        assertEq(escrow.owner(), owner);
        PassVouchEscrow.TimerConfig memory t = escrow.timerConfig();
        assertEq(t.transferWindow, 7200);
        assertEq(t.inspectWindow, 14_400);
        assertEq(t.challengeWindow, 900);
        assertEq(t.settlementGrace, 1800);
        assertEq(t.maxClockSkew, 300);

        AttestedDkimVerifier verifier = AttestedDkimVerifier(d.verifier);
        assertEq(verifier.verifierKind(), keccak256("ATTESTED_DKIM_V1"));
        assertEq(verifier.attester(), attester);
        assertEq(verifier.dkimRegistry(), d.dkimRegistry);
        assertEq(uint8(verifier.providerOf(keccak256("ticketmaster.com"))), uint8(Provider.Ticketmaster));
        assertEq(uint8(verifier.providerOf(keccak256("email.ticketmaster.com"))), uint8(Provider.Ticketmaster));
        assertEq(uint8(verifier.providerOf(keccak256("axs.com"))), uint8(Provider.AXS));
        assertEq(uint8(verifier.providerOf(keccak256("email.axs.com"))), uint8(Provider.AXS));
        assertEq(uint8(verifier.providerOf(keccak256("demo-mail.passvouch.app"))), uint8(Provider.Demo));
        assertEq(verifier.pendingOwner(), owner);
        assertEq(DKIMRegistry(d.dkimRegistry).pendingOwner(), owner);

        TestUSD token = TestUSD(d.token);
        assertEq(token.decimals(), 6);
        assertTrue(token.hasRole(token.DEFAULT_ADMIN_ROLE(), owner));
    }

    function test_baseSepolia_demoTimers() public {
        vm.chainId(84_532);
        Deploy.Deployment memory d = script.deploy(_config("demo"));
        PassVouchEscrow.TimerConfig memory t = _escrow(d).timerConfig();
        assertEq(t.transferWindow, 120);
        assertEq(t.inspectWindow, 180);
        assertEq(t.challengeWindow, 60);
        assertEq(t.settlementGrace, 30);
        assertEq(t.maxClockSkew, 300);
    }

    function test_baseSepolia_requiresAttester() public {
        vm.chainId(84_532);
        Deploy.Config memory c = _config("standard");
        c.attester = address(0);
        vm.expectRevert(Deploy.AttesterRequired.selector);
        script.deploy(c);
    }

    function test_local_defaultsToDeployerForEveryRole() public {
        vm.chainId(31_337);
        Deploy.Config memory c;
        c.timerProfile = "standard";
        Deploy.Deployment memory d = script.deploy(c);
        PassVouchEscrow escrow = _escrow(d);
        assertTrue(escrow.owner() != address(0));
        assertEq(AttestedDkimVerifier(d.verifier).attester(), escrow.owner());
        assertEq(escrow.feeRecipient(), escrow.owner());
        assertEq(AttestedDkimVerifier(d.verifier).owner(), escrow.owner());
    }

    function test_unknownTimerProfile() public {
        vm.chainId(84_532);
        vm.expectRevert(abi.encodeWithSelector(Deploy.UnknownTimerProfile.selector, "fast"));
        script.deploy(_config("fast"));
    }

    function test_unsupportedChains() public {
        uint256[3] memory chains = [uint256(1), 10, 11_155_111];
        for (uint256 i; i < chains.length; ++i) {
            vm.chainId(chains[i]);
            vm.expectRevert(abi.encodeWithSelector(Deploy.UnsupportedChain.selector, chains[i]));
            script.deploy(_config("standard"));
        }
    }

    /*//////////////////////////////////////////////////////////////
                              BASE MAINNET
    //////////////////////////////////////////////////////////////*/

    function _productionVerifier() internal returns (address) {
        vm.chainId(8453);
        return address(new StubProdVerifier(makeAddr("dkim-registry")));
    }

    function test_mainnet_refusesMockVerifier() public {
        vm.chainId(31_337);
        address mock = address(new MockZkEmailVerifier());
        vm.chainId(8453);
        Deploy.Config memory c = _config("standard");
        c.verifier = mock;
        c.token = BASE_USDC;
        c.owner = owner;
        vm.expectRevert(Deploy.AttestedVerifierForbidden.selector);
        script.deploy(c);
    }

    function test_mainnet_refusesDemoTimers() public {
        vm.chainId(8453);
        Deploy.Config memory c = _config("demo");
        vm.expectRevert(abi.encodeWithSelector(Deploy.DemoTimersForbidden.selector, 8453));
        script.deploy(c);
    }

    function test_mainnet_refusesMissingVerifier() public {
        vm.chainId(8453);
        Deploy.Config memory c = _config("standard");
        c.token = BASE_USDC;
        c.owner = owner;
        vm.expectRevert(Deploy.AttestedVerifierForbidden.selector);
        script.deploy(c);
    }

    function test_mainnet_refusesAttestedVerifier() public {
        vm.chainId(84_532);
        DKIMRegistry registry = new DKIMRegistry(owner);
        AttestedDkimVerifier attested = new AttestedDkimVerifier(owner, attester, registry);
        vm.chainId(8453);
        Deploy.Config memory c = _config("standard");
        c.verifier = address(attested);
        c.token = BASE_USDC;
        c.owner = owner;
        vm.expectRevert(Deploy.AttestedVerifierForbidden.selector);
        script.deploy(c);
    }

    function test_mainnet_refusesTestToken() public {
        address verifier = _productionVerifier();
        Deploy.Config memory c = _config("standard");
        c.verifier = verifier;
        c.owner = owner;
        vm.expectRevert(Deploy.TestTokenForbidden.selector);
        script.deploy(c);

        vm.chainId(84_532);
        address tUsd = address(new TestUSD(owner, owner));
        vm.chainId(8453);
        c.token = tUsd;
        vm.expectRevert(abi.encodeWithSelector(Deploy.NotUsdc.selector, tUsd));
        script.deploy(c);
    }

    function test_mainnet_requiresOwner() public {
        address verifier = _productionVerifier();
        Deploy.Config memory c = _config("standard");
        c.verifier = verifier;
        c.token = BASE_USDC;
        vm.expectRevert(Deploy.OwnerRequired.selector);
        script.deploy(c);
    }

    function test_mainnet_deploysOnlyTheEscrowAgainstAProductionVerifier() public {
        address verifier = _productionVerifier();
        Deploy.Config memory c = _config("standard");
        c.verifier = verifier;
        c.token = BASE_USDC;
        c.owner = owner;
        Deploy.Deployment memory d = script.deploy(c);

        PassVouchEscrow escrow = _escrow(d);
        assertEq(address(escrow.token()), BASE_USDC);
        assertEq(address(escrow.verifier()), verifier);
        assertEq(escrow.owner(), owner);
        assertEq(escrow.feeRecipient(), owner);
        assertEq(escrow.timerConfig().transferWindow, 7200);
        assertEq(d.verifier, verifier);
    }

    /*//////////////////////////////////////////////////////////////
                              DEPLOYMENT FILE
    //////////////////////////////////////////////////////////////*/

    function test_writesDeploymentFile() public {
        vm.chainId(31_337);
        vm.roll(777);
        Deploy.Config memory c = _config("standard");
        c.write = true;
        Deploy.Deployment memory d = script.deploy(c);

        string memory path = "./deployments/31337.json";
        string memory json = vm.readFile(path);
        assertEq(vm.parseJsonAddress(json, ".escrow"), d.escrow);
        assertEq(vm.parseJsonAddress(json, ".verifier"), d.verifier);
        assertEq(vm.parseJsonAddress(json, ".dkimRegistry"), d.dkimRegistry);
        assertEq(vm.parseJsonAddress(json, ".token"), d.token);
        assertEq(vm.parseJsonUint(json, ".deployBlock"), 777);
        vm.removeFile(path);
    }

    function test_dryRunWritesNothing() public {
        vm.chainId(84_532);
        script.deploy(_config("standard"));
        assertFalse(vm.exists("./deployments/84532.json"));
    }
}
