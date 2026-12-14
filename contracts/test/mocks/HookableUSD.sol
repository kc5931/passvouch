// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice 6-decimal test token with two hostile behaviours: a USDC-style blocklist (transfers touching a blocked
/// address revert) and an optional hook that fires on every transfer, used to attempt reentrancy into the escrow.
contract HookableUSD is ERC20 {
    error Blocked(address account);

    mapping(address => bool) public blocked;
    address public hookTarget;
    bytes public hookCall;
    /// @dev When true the hook's revert is swallowed so the transfer still succeeds.
    bool public swallowHookRevert;
    bool public hookFired;
    bool public hookSucceeded;
    bytes public hookReturn;

    constructor() ERC20("Hookable USD", "hUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setBlocked(address account, bool value) external {
        blocked[account] = value;
    }

    function arm(address target, bytes calldata data, bool swallow) external {
        hookTarget = target;
        hookCall = data;
        swallowHookRevert = swallow;
        hookFired = false;
        hookSucceeded = false;
        delete hookReturn;
    }

    function disarm() external {
        hookTarget = address(0);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (blocked[from]) revert Blocked(from);
        if (blocked[to]) revert Blocked(to);
        super._update(from, to, value);
        if (hookTarget == address(0) || hookFired) return;
        hookFired = true;
        (bool ok, bytes memory ret) = hookTarget.call(hookCall);
        hookSucceeded = ok;
        hookReturn = ret;
        if (!ok && !swallowHookRevert) {
            assembly ("memory-safe") {
                revert(add(ret, 0x20), mload(ret))
            }
        }
    }
}
