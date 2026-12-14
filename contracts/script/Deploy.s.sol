// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IZkEmailVerifier, Provider} from "../src/IZkEmailVerifier.sol";
import {PassVouchEscrow} from "../src/PassVouchEscrow.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {AttestedDkimVerifier} from "../src/verifiers/AttestedDkimVerifier.sol";
import {DKIMRegistry, IDKIMRegistry} from "../src/verifiers/DKIMRegistry.sol";

/// @notice Deploys PassVouch (spec §2.7, §8).
///
/// - 84532 (Base Sepolia) and 31337 (local): `DKIMRegistry`, `AttestedDkimVerifier`, `TestUSD`, `PassVouchEscrow`.
///   Env: `TIMER_PROFILE` (`standard` default, or `demo`), `ATTESTER` (required off the local chain), `OWNER` and
///   `FEE_RECIPIENT` (both default to the deployer). Ownership transfers to a different `OWNER` are two-step, so the
///   new owner must call `acceptOwnership()` on the registry and verifier.
/// - 8453 (Base mainnet): refuses `AttestedDkimVerifier`, `TestUSD`, and demo timers. Needs env `VERIFIER` (a
///   pre-deployed production verifier), `TOKEN` (Base USDC), and `OWNER`.
///
/// Writes `deployments/<chainId>.json` when broadcasting, or when `WRITE_DEPLOYMENT=true`.
contract Deploy is Script {
    error UnsupportedChain(uint256 chainId);
    error AttestedVerifierForbidden();
    error TestTokenForbidden();
    error DemoTimersForbidden(uint256 chainId);
    error UnknownTimerProfile(string profile);
    error AttesterRequired();
    error OwnerRequired();
    error NotUsdc(address token);

    address internal constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    bytes32 internal constant ATTESTED_KIND = keccak256("ATTESTED_DKIM_V1");
    bytes32 internal constant GROTH16_KIND = keccak256("ZKEMAIL_GROTH16_V1");

    struct Config {
        string timerProfile;
        address owner;
        address feeRecipient;
        address attester;
        address verifier;
        address token;
        bool write;
    }

    struct Deployment {
        address escrow;
        address verifier;
        address dkimRegistry;
        address token;
        uint256 deployBlock;
    }

    function run() external returns (Deployment memory) {
        Config memory config = Config({
            timerProfile: vm.envOr("TIMER_PROFILE", string("standard")),
            owner: vm.envOr("OWNER", address(0)),
            feeRecipient: vm.envOr("FEE_RECIPIENT", address(0)),
            attester: vm.envOr("ATTESTER", address(0)),
            verifier: vm.envOr("VERIFIER", address(0)),
            token: vm.envOr("TOKEN", address(0)),
            write: vm.isContext(VmSafe.ForgeContext.ScriptBroadcast) || vm.envOr("WRITE_DEPLOYMENT", false)
        });
        return deploy(config);
    }

    function deploy(Config memory config) public returns (Deployment memory deployment) {
        PassVouchEscrow.TimerConfig memory timers = timerProfile(config.timerProfile);

        if (block.chainid == 8453) deployment = _deployMainnet(config, timers);
        else if (block.chainid == 84_532 || block.chainid == 31_337) deployment = _deployTestnet(config, timers);
        else revert UnsupportedChain(block.chainid);

        console2.log("chainId", block.chainid);
        console2.log("escrow", deployment.escrow);
        console2.log("verifier", deployment.verifier);
        console2.log("dkimRegistry", deployment.dkimRegistry);
        console2.log("token", deployment.token);
        console2.log("deployBlock", deployment.deployBlock);

        if (config.write) _write(deployment);
    }

    function timerProfile(string memory profile) public pure returns (PassVouchEscrow.TimerConfig memory) {
        bytes32 h = keccak256(bytes(profile));
        if (h == keccak256("standard")) return PassVouchEscrow.TimerConfig(7200, 14_400, 900, 1800, 300);
        if (h == keccak256("demo")) return PassVouchEscrow.TimerConfig(120, 180, 60, 30, 300);
        revert UnknownTimerProfile(profile);
    }

    function _deployTestnet(Config memory config, PassVouchEscrow.TimerConfig memory timers)
        internal
        returns (Deployment memory d)
    {
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        address owner = config.owner == address(0) ? deployer : config.owner;
        address feeRecipient = config.feeRecipient == address(0) ? owner : config.feeRecipient;
        address attester = config.attester;
        if (attester == address(0)) {
            if (block.chainid != 31_337) revert AttesterRequired();
            attester = deployer;
        }

        DKIMRegistry registry = new DKIMRegistry(deployer);
        AttestedDkimVerifier verifier = new AttestedDkimVerifier(deployer, attester, IDKIMRegistry(address(registry)));
        _registerDefaultDomains(verifier);
        TestUSD token = new TestUSD(owner, deployer);
        PassVouchEscrow escrow = new PassVouchEscrow(IERC20(address(token)), verifier, feeRecipient, owner, timers);

        if (owner != deployer) {
            registry.transferOwnership(owner);
            verifier.transferOwnership(owner);
        }
        vm.stopBroadcast();

        d = Deployment(address(escrow), address(verifier), address(registry), address(token), block.number);
    }

    function _deployMainnet(Config memory config, PassVouchEscrow.TimerConfig memory timers)
        internal
        returns (Deployment memory d)
    {
        if (keccak256(bytes(config.timerProfile)) != keccak256("standard")) revert DemoTimersForbidden(block.chainid);
        if (config.verifier == address(0) || IZkEmailVerifier(config.verifier).verifierKind() != GROTH16_KIND) {
            revert AttestedVerifierForbidden();
        }
        if (config.token == address(0)) revert TestTokenForbidden();
        if (config.token != BASE_USDC) revert NotUsdc(config.token);
        if (config.owner == address(0)) revert OwnerRequired();
        address feeRecipient = config.feeRecipient == address(0) ? config.owner : config.feeRecipient;

        vm.startBroadcast();
        PassVouchEscrow escrow = new PassVouchEscrow(
            IERC20(config.token), IZkEmailVerifier(config.verifier), feeRecipient, config.owner, timers
        );
        vm.stopBroadcast();

        d = Deployment(
            address(escrow),
            config.verifier,
            IZkEmailVerifier(config.verifier).dkimRegistry(),
            config.token,
            block.number
        );
    }

    function _registerDefaultDomains(AttestedDkimVerifier verifier) internal {
        verifier.setDomainProvider("ticketmaster.com", Provider.Ticketmaster);
        verifier.setDomainProvider("email.ticketmaster.com", Provider.Ticketmaster);
        verifier.setDomainProvider("axs.com", Provider.AXS);
        verifier.setDomainProvider("email.axs.com", Provider.AXS);
        verifier.setDomainProvider("demo-mail.passvouch.app", Provider.Demo);
    }

    function _write(Deployment memory d) internal {
        vm.createDir("./deployments", true);
        string memory key = "deployment";
        vm.serializeAddress(key, "escrow", d.escrow);
        vm.serializeAddress(key, "verifier", d.verifier);
        vm.serializeAddress(key, "dkimRegistry", d.dkimRegistry);
        vm.serializeAddress(key, "token", d.token);
        string memory json = vm.serializeUint(key, "deployBlock", d.deployBlock);
        vm.writeJson(json, string.concat("./deployments/", vm.toString(block.chainid), ".json"));
    }
}
