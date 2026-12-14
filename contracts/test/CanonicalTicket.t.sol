// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Provider} from "../src/IZkEmailVerifier.sol";
import {CanonicalTicket} from "../src/lib/CanonicalTicket.sol";

/// @dev External wrapper so tests can `expectRevert` on library calls.
contract CanonicalHarness {
    function canonText(bytes calldata b) external pure returns (bytes memory) {
        return CanonicalTicket.canonText(b);
    }

    function canonEventName(bytes calldata b) external pure returns (bytes memory) {
        return CanonicalTicket.canonEventName(b);
    }

    function canonSeatField(bytes calldata b, uint8 field) external pure returns (bytes memory) {
        return CanonicalTicket.canonSeatField(b, CanonicalTicket.SeatField(field));
    }

    function expandSeats(bytes calldata b) external pure returns (bytes[] memory) {
        return CanonicalTicket.expandSeats(b);
    }

    function canonDate(bytes calldata b) external pure returns (bytes memory iso, uint32 day) {
        return CanonicalTicket.canonDate(b);
    }

    function normEmail(bytes calldata b) external pure returns (bytes memory) {
        return CanonicalTicket.normEmail(b);
    }

    function maskHint(bytes calldata email, uint256 prefix, uint256 suffix) external pure returns (bytes memory) {
        return CanonicalTicket.maskHint(email, prefix, suffix);
    }

    function canonMaskedHint(bytes calldata b) external pure returns (bytes memory) {
        return CanonicalTicket.canonMaskedHint(b);
    }

    function nameHint(bytes calldata b) external pure returns (bytes memory) {
        return CanonicalTicket.nameHint(b);
    }

    function nameHintHash(bytes calldata b) external pure returns (bytes32) {
        return CanonicalTicket.nameHintHash(b);
    }

    function eventKeyHash(Provider provider, bytes calldata e, bytes calldata d) external pure returns (bytes32) {
        return CanonicalTicket.eventKeyHash(provider, e, d);
    }

    function seatHash(
        Provider provider,
        bytes calldata e,
        bytes calldata d,
        bytes calldata s,
        bytes calldata r,
        bytes calldata t
    ) external pure returns (bytes32) {
        return CanonicalTicket.seatHash(provider, e, d, s, r, t);
    }
}

contract CanonicalTicketTest is Test {
    CanonicalHarness internal h;
    string internal json;

    function setUp() public {
        h = new CanonicalHarness();
        json = vm.readFile("test/vectors/canonical.json");
    }

    function _count(string memory path) internal view returns (uint256) {
        return vm.parseJsonUint(json, string.concat(".counts", path));
    }

    function _at(string memory path, uint256 i, string memory key) internal pure returns (string memory) {
        return string.concat(path, "[", vm.toString(i), "].", key);
    }

    /*//////////////////////////////////////////////////////////////
                           SHARED VECTOR FILE
    //////////////////////////////////////////////////////////////*/

    function test_vectors_canonText() public view {
        uint256 n = _count(".canonText");
        assertGe(n, 20);
        for (uint256 i; i < n; ++i) {
            bytes memory input = vm.parseJsonBytes(json, _at(".canonText", i, "inputHex"));
            bytes memory expected = vm.parseJsonBytes(json, _at(".canonText", i, "outputHex"));
            assertEq(h.canonText(input), expected, vm.parseJsonString(json, _at(".canonText", i, "id")));
        }
    }

    function test_vectors_canonSeatField() public {
        uint256 n = _count(".canonSeatField");
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".canonSeatField", i, "id"));
            bytes memory input = vm.parseJsonBytes(json, _at(".canonSeatField", i, "inputHex"));
            uint8 field = _field(vm.parseJsonString(json, _at(".canonSeatField", i, "field")));
            if (vm.parseJsonBool(json, _at(".canonSeatField", i, "reject"))) {
                vm.expectRevert();
                h.canonSeatField(input, field);
                continue;
            }
            bytes memory expected = vm.parseJsonBytes(json, _at(".canonSeatField", i, "outputHex"));
            assertEq(h.canonSeatField(input, field), expected, id);
        }
    }

    function test_vectors_expandSeats() public {
        uint256 n = _count(".expandSeats");
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".expandSeats", i, "id"));
            bytes memory input = vm.parseJsonBytes(json, _at(".expandSeats", i, "inputHex"));
            if (vm.parseJsonBool(json, _at(".expandSeats", i, "reject"))) {
                vm.expectRevert();
                h.expandSeats(input);
                continue;
            }
            string[] memory expected = vm.parseJsonStringArray(json, _at(".expandSeats", i, "output"));
            bytes[] memory actual = h.expandSeats(input);
            assertEq(actual.length, expected.length, id);
            for (uint256 k; k < expected.length; ++k) {
                assertEq(string(actual[k]), expected[k], id);
            }
        }
    }

    function test_vectors_canonDate() public {
        uint256 n = _count(".canonDate");
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".canonDate", i, "id"));
            bytes memory input = vm.parseJsonBytes(json, _at(".canonDate", i, "inputHex"));
            if (vm.parseJsonBool(json, _at(".canonDate", i, "reject"))) {
                vm.expectRevert();
                h.canonDate(input);
                continue;
            }
            (bytes memory iso, uint32 day) = h.canonDate(input);
            assertEq(string(iso), vm.parseJsonString(json, _at(".canonDate", i, "iso")), id);
            assertEq(uint256(day), vm.parseJsonUint(json, _at(".canonDate", i, "day")), id);
        }
    }

    function test_vectors_normEmail() public {
        uint256 n = _count(".normEmail");
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".normEmail", i, "id"));
            bytes memory input = vm.parseJsonBytes(json, _at(".normEmail", i, "inputHex"));
            if (vm.parseJsonBool(json, _at(".normEmail", i, "reject"))) {
                vm.expectRevert();
                h.normEmail(input);
                continue;
            }
            assertEq(h.normEmail(input), vm.parseJsonBytes(json, _at(".normEmail", i, "outputHex")), id);
        }
    }

    function test_vectors_maskHint() public view {
        uint256 n = _count(".maskHint");
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".maskHint", i, "id"));
            bytes memory email = bytes(vm.parseJsonString(json, _at(".maskHint", i, "email")));
            uint256 prefix = vm.parseJsonUint(json, _at(".maskHint", i, "prefix"));
            uint256 suffix = vm.parseJsonUint(json, _at(".maskHint", i, "suffix"));
            string memory expected = vm.parseJsonString(json, _at(".maskHint", i, "output"));
            assertEq(string(h.maskHint(email, prefix, suffix)), expected, id);
        }
    }

    function test_vectors_canonMaskedHint() public view {
        uint256 n = _count(".canonMaskedHint");
        for (uint256 i; i < n; ++i) {
            bytes memory input = vm.parseJsonBytes(json, _at(".canonMaskedHint", i, "inputHex"));
            bytes memory expected = vm.parseJsonBytes(json, _at(".canonMaskedHint", i, "outputHex"));
            assertEq(h.canonMaskedHint(input), expected, vm.parseJsonString(json, _at(".canonMaskedHint", i, "id")));
        }
    }

    function test_vectors_nameHint() public view {
        uint256 n = _count(".nameHint");
        for (uint256 i; i < n; ++i) {
            bytes memory input = vm.parseJsonBytes(json, _at(".nameHint", i, "inputHex"));
            bytes memory expected = vm.parseJsonBytes(json, _at(".nameHint", i, "outputHex"));
            assertEq(h.nameHint(input), expected, vm.parseJsonString(json, _at(".nameHint", i, "id")));
        }
    }

    function test_vectors_hashes() public view {
        uint256 n = _count(".hashes");
        assertGe(n, 3);
        for (uint256 i; i < n; ++i) {
            string memory id = vm.parseJsonString(json, _at(".hashes", i, "id"));
            (bytes32 eventKey, bytes32 seatKey) = _hashesFromRaw(i);
            assertEq(eventKey, keccak256(bytes(vm.parseJsonString(json, _at(".hashes", i, "eventKeyPreimage")))), id);
            assertEq(seatKey, keccak256(bytes(vm.parseJsonString(json, _at(".hashes", i, "seatPreimage")))), id);
            assertEq(eventKey, vm.parseJsonBytes32(json, _at(".hashes", i, "eventKeyHash")), id);
            assertEq(seatKey, vm.parseJsonBytes32(json, _at(".hashes", i, "seatHash")), id);
        }
    }

    function _hashesFromRaw(uint256 i) internal view returns (bytes32 eventKey, bytes32 seatKey) {
        Provider provider = _provider(vm.parseJsonString(json, _at(".hashes", i, "provider")));
        bytes memory eventName = h.canonText(bytes(vm.parseJsonString(json, _at(".hashes", i, "eventName"))));
        (bytes memory date,) = h.canonDate(bytes(vm.parseJsonString(json, _at(".hashes", i, "eventDate"))));
        bytes memory section = h.canonSeatField(bytes(vm.parseJsonString(json, _at(".hashes", i, "section"))), 0);
        bytes memory row = h.canonSeatField(bytes(vm.parseJsonString(json, _at(".hashes", i, "row"))), 1);
        bytes memory seat = h.canonSeatField(bytes(vm.parseJsonString(json, _at(".hashes", i, "seat"))), 2);
        eventKey = h.eventKeyHash(provider, eventName, date);
        seatKey = h.seatHash(provider, eventName, date, section, row, seat);
    }

    function test_vectors_specSeatHashPreimage() public view {
        bytes memory preimage = bytes("TICKETMASTER|TAYLOR SWIFT THE ERAS TOUR|2026-06-13|112|5|7");
        assertEq(vm.parseJsonBytes32(json, ".hashes[0].seatHash"), keccak256(preimage));
        assertEq(vm.parseJsonString(json, ".hashes[0].seatPreimage"), string(preimage));
    }

    function test_vectors_emailAndHintHashes() public view {
        uint256 n = _count(".emailHashes");
        for (uint256 i; i < n; ++i) {
            bytes memory raw = bytes(vm.parseJsonString(json, _at(".emailHashes", i, "raw")));
            bytes32 expected = vm.parseJsonBytes32(json, _at(".emailHashes", i, "emailHash"));
            assertEq(keccak256(h.normEmail(raw)), expected);
        }
        n = _count(".maskedHashes");
        for (uint256 i; i < n; ++i) {
            bytes memory raw = bytes(vm.parseJsonString(json, _at(".maskedHashes", i, "raw")));
            bytes32 expected = vm.parseJsonBytes32(json, _at(".maskedHashes", i, "recipientHintHash"));
            assertEq(keccak256(h.canonMaskedHint(raw)), expected);
        }
        n = _count(".nameHashes");
        for (uint256 i; i < n; ++i) {
            bytes memory raw = bytes(vm.parseJsonString(json, _at(".nameHashes", i, "raw")));
            bytes32 expected = vm.parseJsonBytes32(json, _at(".nameHashes", i, "nameHintHash"));
            assertEq(h.nameHintHash(raw), expected);
        }
    }

    /*//////////////////////////////////////////////////////////////
                              EXPLICIT SPEC ROWS
    //////////////////////////////////////////////////////////////*/

    function test_spec_canonText() public view {
        assertEq(string(h.canonText("Taylor Swift | The Eras Tour")), "TAYLOR SWIFT THE ERAS TOUR");
        assertEq(string(h.canonText("Guns N&#39; Roses")), "GUNS N ROSES");
        assertEq(string(h.canonText("Rock &amp;  Roll Hall")), "ROCK ROLL HALL");
        assertEq(h.canonText(bytes(unicode"Beyoncé – Renaissance™")), bytes(unicode"BEYONCé RENAISSANCE"));
    }

    function test_spec_seatFields() public {
        assertEq(string(h.canonSeatField("Sec 112", 0)), "112");
        assertEq(string(h.canonSeatField("Row 05", 1)), "5");
        assertEq(string(h.canonSeatField("FLR A", 0)), "FLR A");
        vm.expectRevert(CanonicalTicket.TicketUnsupported.selector);
        h.canonSeatField("General Admission", 0);
    }

    function test_spec_expandSeats() public view {
        bytes[] memory seats = h.expandSeats("Seats 5-7");
        assertEq(seats.length, 3);
        assertEq(string(seats[0]), "5");
        assertEq(string(seats[1]), "6");
        assertEq(string(seats[2]), "7");
    }

    function test_spec_canonDate() public {
        (bytes memory iso, uint32 day) = h.canonDate(bytes(unicode"Sat • Jun 13, 2026 • 7:00 PM"));
        assertEq(string(iso), "2026-06-13");
        assertEq(day, 20_617);
        (iso, day) = h.canonDate("Saturday, 13 June 2026");
        assertEq(string(iso), "2026-06-13");
        assertEq(day, 20_617);
        (iso, day) = h.canonDate("2026-06-13T19:00:00-04:00");
        assertEq(string(iso), "2026-06-13");
        assertEq(day, 20_617);
        vm.expectRevert(CanonicalTicket.InvalidDate.selector);
        h.canonDate("Jun 13");
    }

    function test_spec_emailAndHints() public view {
        assertEq(string(h.normEmail(" Jane Doe <Jane.Doe+TM@Gmail.COM> ")), "jane.doe+tm@gmail.com");
        assertEq(string(h.maskHint("jane.doe+tm@gmail.com", 1, 0)), "j*@gmail.com");
        assertEq(string(h.canonMaskedHint("J*******@Gmail.com")), "j*@gmail.com");
        assertEq(string(h.nameHint("Kapui C.")), "KAPUI");
    }

    function test_canonEventName_lengthCaps() public {
        assertEq(h.canonEventName(bytes(_repeat("A", 128))).length, 128);
        vm.expectRevert(abi.encodeWithSelector(CanonicalTicket.TextLengthOutOfRange.selector, 129));
        h.canonEventName(bytes(_repeat("A", 129)));
        vm.expectRevert(abi.encodeWithSelector(CanonicalTicket.TextLengthOutOfRange.selector, 0));
        h.canonEventName(" | ");
    }

    function test_nameHintHash_zeroWhenEmpty() public view {
        assertEq(h.nameHintHash(""), bytes32(0));
        assertEq(h.nameHintHash("Kapui C."), keccak256("KAPUI"));
    }

    function test_providerNames_inPreimage() public view {
        bytes32 tm = h.eventKeyHash(Provider.Ticketmaster, "E", "2026-06-13");
        bytes32 axs = h.eventKeyHash(Provider.AXS, "E", "2026-06-13");
        bytes32 demo = h.eventKeyHash(Provider.Demo, "E", "2026-06-13");
        assertEq(tm, keccak256("TICKETMASTER|E|2026-06-13"));
        assertEq(axs, keccak256("AXS|E|2026-06-13"));
        assertEq(demo, keccak256("DEMO|E|2026-06-13"));
    }

    function test_unknownProviderReverts() public {
        vm.expectRevert(CanonicalTicket.UnknownProvider.selector);
        h.eventKeyHash(Provider.None, "E", "2026-06-13");
    }

    /*//////////////////////////////////////////////////////////////
                                 FUZZING
    //////////////////////////////////////////////////////////////*/

    function testFuzz_canonText_outputShape(bytes memory input) public view {
        bytes memory out = h.canonText(input);
        assertLe(out.length, input.length);
        if (out.length == 0) return;
        assertTrue(out[0] != 0x20 && out[out.length - 1] != 0x20);
        for (uint256 i; i < out.length; ++i) {
            uint8 c = uint8(out[i]);
            bool ok = c == 0x20 || (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || c >= 0x80;
            assertTrue(ok);
            if (c == 0x20) assertTrue(out[i + 1] != 0x20);
        }
    }

    function testFuzz_canonText_asciiMatchesReference(bytes memory input) public view {
        bytes memory clean = new bytes(input.length);
        uint256 len;
        for (uint256 i; i < input.length; ++i) {
            uint8 c = uint8(input[i]);
            if (c < 0x80 && c != 0x26 && c != 0x27) clean[len++] = input[i];
        }
        assembly ("memory-safe") {
            mstore(clean, len)
        }
        assertEq(h.canonText(clean), _referenceCanonAscii(clean));
    }

    function testFuzz_canonText_caseInsensitive(string memory s) public view {
        bytes memory lower = bytes(vm.toLowercase(s));
        bytes memory upper = bytes(vm.toUppercase(s));
        if (_hasEntityOrHigh(bytes(s))) return;
        assertEq(h.canonText(lower), h.canonText(upper));
    }

    function testFuzz_canonDate_isoRoundTrip(uint16 yearSeed, uint8 monthSeed, uint8 daySeed) public view {
        uint256 y = 1970 + (yearSeed % 8000);
        uint256 m = 1 + (monthSeed % 12);
        uint256 d = 1 + (daySeed % _dim(y, m));
        bytes memory raw = bytes(string.concat(vm.toString(y), "-", _two(m), "-", _two(d), "T10:00:00Z"));
        (bytes memory iso, uint32 day) = h.canonDate(raw);
        assertEq(string(iso), string.concat(vm.toString(y), "-", _two(m), "-", _two(d)));
        assertEq(uint256(day), _referenceDay(y, m, d));
    }

    function testFuzz_canonDate_namedMatchesIso(uint16 yearSeed, uint8 monthSeed, uint8 daySeed) public view {
        uint256 y = 1970 + (yearSeed % 8000);
        uint256 m = 1 + (monthSeed % 12);
        uint256 d = 1 + (daySeed % _dim(y, m));
        string[12] memory names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        bytes memory raw = bytes(string.concat("Sat ", names[m - 1], " ", vm.toString(d), ", ", vm.toString(y), " 7 PM"));
        (bytes memory iso, uint32 day) = h.canonDate(raw);
        assertEq(string(iso), string.concat(vm.toString(y), "-", _two(m), "-", _two(d)));
        assertEq(uint256(day), _referenceDay(y, m, d));
    }

    function testFuzz_canonSeatField_numericStripsZeros(uint32 n, uint8 zeros) public view {
        string memory padded = string.concat(_repeat("0", zeros % 6), vm.toString(n));
        assertEq(string(h.canonSeatField(bytes(padded), 2)), vm.toString(n));
    }

    function testFuzz_expandSeats_range(uint16 start, uint8 span) public view {
        uint256 low = uint256(start) % 9000;
        uint256 count = 1 + (span % 7);
        string memory raw = string.concat("Seats ", vm.toString(low), "-", vm.toString(low + count));
        bytes[] memory seats = h.expandSeats(bytes(raw));
        assertEq(seats.length, count + 1);
        for (uint256 i; i < seats.length; ++i) {
            assertEq(string(seats[i]), vm.toString(low + i));
        }
    }

    function testFuzz_normEmail_lowercasesAddrSpec(uint8 localLen, uint8 domainLen, uint256 seed) public view {
        uint256 l = 1 + (localLen % 64);
        uint256 dl = 1 + (domainLen % 100);
        bytes memory local = _randomPrintable(l, seed, 0x40);
        bytes memory domain = _randomPrintable(dl, seed >> 1, 0x40);
        bytes memory raw = bytes.concat(local, "@", domain);
        bytes memory out = h.normEmail(raw);
        assertEq(out.length, raw.length);
        for (uint256 i; i < out.length; ++i) {
            uint8 c = uint8(raw[i]);
            if (c >= 0x41 && c <= 0x5A) c += 32;
            assertEq(uint8(out[i]), c);
        }
    }

    function testFuzz_maskHint_keepsDomain(uint8 localLen, uint8 prefix, uint8 suffix) public view {
        uint256 l = 1 + (localLen % 20);
        bytes memory local = new bytes(l);
        for (uint256 i; i < l; ++i) {
            local[i] = "x";
        }
        uint256 p = prefix % 3;
        uint256 s = suffix % 3;
        bytes memory email = bytes.concat(local, "@x.com");
        bytes memory masked = h.maskHint(email, p, s);
        if (l <= p + s) assertEq(masked, email);
        else assertEq(masked.length, p + 1 + s + 6);
    }

    function testFuzz_canonMaskedHint_noAdjacentMasks(bytes memory input) public view {
        bytes memory out = h.canonMaskedHint(input);
        for (uint256 i = 1; i < out.length; ++i) {
            assertFalse(out[i] == 0x2A && out[i - 1] == 0x2A);
        }
    }

    function testFuzz_hashesBindProvider(bytes calldata e, bytes calldata d) public view {
        assertTrue(h.eventKeyHash(Provider.Ticketmaster, e, d) != h.eventKeyHash(Provider.AXS, e, d));
    }

    /*//////////////////////////////////////////////////////////////
                                 HELPERS
    //////////////////////////////////////////////////////////////*/

    function _field(string memory name) internal pure returns (uint8) {
        bytes32 k = keccak256(bytes(name));
        if (k == keccak256("section")) return 0;
        if (k == keccak256("row")) return 1;
        if (k == keccak256("seat")) return 2;
        revert("unknown field");
    }

    function _provider(string memory name) internal pure returns (Provider) {
        bytes32 k = keccak256(bytes(name));
        if (k == keccak256("TICKETMASTER")) return Provider.Ticketmaster;
        if (k == keccak256("AXS")) return Provider.AXS;
        if (k == keccak256("DEMO")) return Provider.Demo;
        revert("unknown provider");
    }

    function _repeat(string memory s, uint256 times) internal pure returns (string memory out) {
        for (uint256 i; i < times; ++i) {
            out = string.concat(out, s);
        }
    }

    function _two(uint256 v) internal pure returns (string memory) {
        return v < 10 ? string.concat("0", vm.toString(v)) : vm.toString(v);
    }

    function _isLeap(uint256 y) internal pure returns (bool) {
        return y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    }

    function _dim(uint256 y, uint256 m) internal pure returns (uint256) {
        if (m == 2) return _isLeap(y) ? 29 : 28;
        if (m == 4 || m == 6 || m == 9 || m == 11) return 30;
        return 31;
    }

    /// @dev Independent day count: sums whole years, then months, then days.
    function _referenceDay(uint256 y, uint256 m, uint256 d) internal pure returns (uint256 days_) {
        for (uint256 yy = 1970; yy < y; ++yy) {
            days_ += _isLeap(yy) ? 366 : 365;
        }
        for (uint256 mm = 1; mm < m; ++mm) {
            days_ += _dim(y, mm);
        }
        days_ += d - 1;
    }

    /// @dev Straight-line reference for pure ASCII input without `&` or `'`.
    function _referenceCanonAscii(bytes memory b) internal pure returns (bytes memory) {
        bytes memory out = new bytes(b.length);
        uint256 len;
        bool gap;
        for (uint256 i; i < b.length; ++i) {
            uint8 c = uint8(b[i]);
            bool lower = c >= 0x61 && c <= 0x7A;
            bool keep = lower || (c >= 0x41 && c <= 0x5A) || (c >= 0x30 && c <= 0x39);
            if (!keep) {
                gap = true;
                continue;
            }
            if (gap && len > 0) out[len++] = 0x20;
            gap = false;
            out[len++] = lower ? bytes1(c - 32) : b[i];
        }
        assembly ("memory-safe") {
            mstore(out, len)
        }
        return out;
    }

    function _hasEntityOrHigh(bytes memory b) internal pure returns (bool) {
        for (uint256 i; i < b.length; ++i) {
            if (b[i] == 0x26 || uint8(b[i]) >= 0x80) return true;
        }
        return false;
    }

    function _randomPrintable(uint256 len, uint256 seed, uint8 exclude) internal pure returns (bytes memory out) {
        out = new bytes(len);
        for (uint256 i; i < len; ++i) {
            seed = uint256(keccak256(abi.encode(seed, i)));
            uint8 c = uint8(0x21 + (seed % 0x5E));
            if (c == exclude || c == 0x3C || c == 0x3E) c = 0x61;
            out[i] = bytes1(c);
        }
    }
}
