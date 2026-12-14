// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

contract SmokeTest is Test {
    function test_keccakMatchesKnownVector() public pure {
        assertEq(keccak256(""), 0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470);
    }

    function testFuzz_packedHashIsDeterministic(bytes32 a, bytes32 b) public pure {
        assertEq(keccak256(abi.encodePacked(a, b)), keccak256(abi.encodePacked(a, b)));
    }
}
