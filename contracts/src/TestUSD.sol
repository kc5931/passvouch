// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Faucet-mintable 6-decimal test dollar for Base Sepolia and the local chain (spec §2.7). Never on mainnet.
contract TestUSD is ERC20, AccessControl {
    error UnsupportedChain(uint256 chainId);
    error MintCapExceeded(uint256 amount);

    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint256 public constant MINT_CAP = 100_000 * 1e6;

    constructor(address admin, address minter) ERC20("PassVouch Test Dollar", "tUSD") {
        if (block.chainid != 84532 && block.chainid != 31337) revert UnsupportedChain(block.chainid);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MINTER_ROLE, minter);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        if (amount > MINT_CAP) revert MintCapExceeded(amount);
        _mint(to, amount);
    }
}
