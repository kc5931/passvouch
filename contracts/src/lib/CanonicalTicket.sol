// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Provider} from "../IZkEmailVerifier.sol";

/// @notice Byte-level canonicalization of ticket facts (spec §5.2), byte-identical to `src/shared/canonical.ts`.
/// @dev Every function works on UTF-8 bytes, never on code points. Only ASCII is case-folded.
library CanonicalTicket {
    error TextLengthOutOfRange(uint256 length);
    error TicketUnsupported();
    error InvalidDate();
    error InvalidEmail();
    error TooManySeats(uint256 count);
    error UnknownProvider();

    enum SeatField {
        Section,
        Row,
        Seat
    }

    uint256 internal constant MAX_EVENT_NAME_BYTES = 128;
    uint256 internal constant MAX_SEAT_FIELD_BYTES = 32;
    uint256 internal constant MAX_SEATS = 8;
    uint256 internal constant MIN_YEAR = 1970;

    /*//////////////////////////////////////////////////////////////
                                  TEXT
    //////////////////////////////////////////////////////////////*/

    /// @notice Entity and punctuation pass, ASCII byte map, separator collapse and trim. No length cap.
    function canonText(bytes memory b) internal pure returns (bytes memory out) {
        uint256 n = b.length;
        out = new bytes(n);
        uint256 len;
        bool pending;
        uint256 i;
        while (i < n) {
            (uint256 consumed, Action action) = _punctuation(b, i);
            if (consumed != 0) {
                i += consumed;
                if (action == Action.Separator) pending = true;
                continue;
            }
            uint8 c = uint8(b[i]);
            ++i;
            if (c >= 0x61 && c <= 0x7A) c -= 32;
            else if (!((c >= 0x41 && c <= 0x5A) || (c >= 0x30 && c <= 0x39) || c >= 0x80)) {
                pending = true;
                continue;
            }
            if (pending && len != 0) out[len++] = 0x20;
            pending = false;
            out[len++] = bytes1(c);
        }
        assembly ("memory-safe") {
            mstore(out, len)
        }
    }

    /// @notice `canonText` with the eventName cap of 1..128 output bytes.
    function canonEventName(bytes memory b) internal pure returns (bytes memory out) {
        out = canonText(b);
        if (out.length == 0 || out.length > MAX_EVENT_NAME_BYTES) revert TextLengthOutOfRange(out.length);
    }

    /// @notice First token of `canonText`, empty if the text has no token.
    function nameHint(bytes memory b) internal pure returns (bytes memory out) {
        bytes memory t = canonText(b);
        uint256 end;
        while (end < t.length && t[end] != 0x20) ++end;
        out = new bytes(end);
        for (uint256 i; i < end; ++i) {
            out[i] = t[i];
        }
    }

    /// @notice `keccak256(nameHint(b))`, or zero when the hint is empty (absent in the template).
    function nameHintHash(bytes memory b) internal pure returns (bytes32) {
        bytes memory h = nameHint(b);
        return h.length == 0 ? bytes32(0) : keccak256(h);
    }

    /*//////////////////////////////////////////////////////////////
                                  SEATS
    //////////////////////////////////////////////////////////////*/

    /// @notice Canonical section, row, or seat. Drops one field prefix token, strips leading zeros of numeric tokens.
    function canonSeatField(bytes memory b, SeatField field) internal pure returns (bytes memory out) {
        bytes memory t = canonText(b);
        uint256 n = t.length;
        out = new bytes(n);
        uint256 len;
        uint256 i;
        uint256 firstEnd = _tokenEnd(t, 0);
        if (_isFieldPrefix(t, firstEnd, field)) i = firstEnd;

        while (i < n) {
            if (t[i] == 0x20) {
                ++i;
                continue;
            }
            uint256 end = _tokenEnd(t, i);
            uint256 start = i;
            if (_allDigits(t, start, end)) {
                while (end - start > 1 && t[start] == 0x30) ++start;
            }
            if (len != 0) out[len++] = 0x20;
            for (uint256 k = start; k < end; ++k) {
                out[len++] = t[k];
            }
            i = end;
        }
        assembly ("memory-safe") {
            mstore(out, len)
        }

        if (len == 0) revert TicketUnsupported();
        if (field == SeatField.Section && _isGeneralAdmission(out)) revert TicketUnsupported();
        if (len > MAX_SEAT_FIELD_BYTES) revert TextLengthOutOfRange(len);
    }

    /// @notice Expands a raw seat list ("Seats 5-7", "5, 6 and 7") into canonical seat fields, at most 8.
    function expandSeats(bytes memory b) internal pure returns (bytes[] memory seats) {
        uint256 n = b.length;
        uint256 i = _skipWhitespace(b, 0);
        if (_matchesIgnoreCase(b, i, "seat")) {
            i += 4;
            if (i < n && (b[i] == 0x53 || b[i] == 0x73)) ++i;
            i = _skipWhitespace(b, i);
            if (i < n && (b[i] == 0x3A || b[i] == 0x2D)) ++i;
            i = _skipWhitespace(b, i);
        } else {
            i = 0;
        }

        (bool isRange, uint256 low, uint256 high) = _parseRange(b, i);
        if (isRange && high > low && high - low <= MAX_SEATS - 1) {
            seats = new bytes[](high - low + 1);
            for (uint256 s; s < seats.length; ++s) {
                seats[s] = _decimal(low + s);
            }
            return seats;
        }

        uint256 count = 1;
        for (uint256 p = i; p < n; ++p) {
            uint256 skip = _separatorAt(b, p);
            if (skip != 0) {
                ++count;
                p += skip - 1;
            }
        }
        if (count > MAX_SEATS) revert TooManySeats(count);

        seats = new bytes[](count);
        uint256 partStart = i;
        uint256 idx;
        for (uint256 p = i; p < n; ++p) {
            uint256 skip = _separatorAt(b, p);
            if (skip == 0) continue;
            seats[idx++] = canonSeatField(_slice(b, partStart, p), SeatField.Seat);
            p += skip - 1;
            partStart = p + 1;
        }
        seats[idx] = canonSeatField(_slice(b, partStart, n), SeatField.Seat);
    }

    /*//////////////////////////////////////////////////////////////
                                  DATE
    //////////////////////////////////////////////////////////////*/

    /// @notice Canonical `YYYY-MM-DD` and days since 1970-01-01. Never infers a missing part.
    function canonDate(bytes memory b) internal pure returns (bytes memory iso, uint32 day) {
        (bool ok, uint256 y, uint256 m, uint256 d) = _parseIsoPrefix(b);
        if (!ok) (y, m, d) = _parseNamedDate(b);
        if (y < MIN_YEAR || y > 9999 || m == 0 || m > 12 || d == 0 || d > _daysInMonth(y, m)) revert InvalidDate();
        day = uint32(_daysFromCivil(y, m, d));
        iso = new bytes(10);
        iso[0] = bytes1(uint8(0x30 + y / 1000));
        iso[1] = bytes1(uint8(0x30 + (y / 100) % 10));
        iso[2] = bytes1(uint8(0x30 + (y / 10) % 10));
        iso[3] = bytes1(uint8(0x30 + y % 10));
        iso[4] = 0x2D;
        iso[5] = bytes1(uint8(0x30 + m / 10));
        iso[6] = bytes1(uint8(0x30 + m % 10));
        iso[7] = 0x2D;
        iso[8] = bytes1(uint8(0x30 + d / 10));
        iso[9] = bytes1(uint8(0x30 + d % 10));
    }

    /*//////////////////////////////////////////////////////////////
                                 EMAILS
    //////////////////////////////////////////////////////////////*/

    /// @notice Lowercased addr-spec. Takes the bytes between the last `<` and the next `>` when present.
    function normEmail(bytes memory b) internal pure returns (bytes memory out) {
        uint256 start = _skipWhitespace(b, 0);
        uint256 end = b.length;
        while (end > start && _isWhitespace(uint8(b[end - 1]))) --end;

        uint256 lt = type(uint256).max;
        for (uint256 i = start; i < end; ++i) {
            if (b[i] == 0x3C) lt = i;
        }
        if (lt != type(uint256).max) {
            uint256 gt = type(uint256).max;
            for (uint256 i = lt + 1; i < end; ++i) {
                if (b[i] == 0x3E) {
                    gt = i;
                    break;
                }
            }
            if (gt == type(uint256).max) revert InvalidEmail();
            start = lt + 1;
            end = gt;
        }

        uint256 total = end - start;
        if (total > 254) revert InvalidEmail();
        out = new bytes(total);
        uint256 at = type(uint256).max;
        for (uint256 i; i < total; ++i) {
            uint8 c = uint8(b[start + i]);
            if (c < 0x21 || c > 0x7E) revert InvalidEmail();
            if (c >= 0x41 && c <= 0x5A) c += 32;
            if (c == 0x40) {
                if (at != type(uint256).max) revert InvalidEmail();
                at = i;
            }
            out[i] = bytes1(c);
        }
        if (at == type(uint256).max) revert InvalidEmail();
        uint256 domainLength = total - at - 1;
        if (at == 0 || at > 64 || domainLength == 0 || domainLength > 253) revert InvalidEmail();
    }

    /// @notice `keccak256(normEmail(b))`.
    function emailHash(bytes memory b) internal pure returns (bytes32) {
        return keccak256(normEmail(b));
    }

    /// @notice `local[0:prefix] + "*" + local[len-suffix:] + "@" + domain` on an already normalized email.
    function maskHint(bytes memory email, uint256 prefix, uint256 suffix) internal pure returns (bytes memory out) {
        uint256 at;
        while (at < email.length && email[at] != 0x40) ++at;
        if (at == email.length) revert InvalidEmail();
        if (at <= prefix + suffix) return email;
        out = bytes.concat(_slice(email, 0, prefix), "*", _slice(email, at - suffix, email.length));
    }

    /// @notice Lowercase ASCII, trim, then collapse every run of `*`, U+2022, U+00B7 into one `*`.
    function canonMaskedHint(bytes memory b) internal pure returns (bytes memory out) {
        uint256 start = _skipWhitespace(b, 0);
        uint256 end = b.length;
        while (end > start && _isWhitespace(uint8(b[end - 1]))) --end;

        out = new bytes(end - start);
        uint256 len;
        bool inMask;
        uint256 i = start;
        while (i < end) {
            uint256 maskLength = _maskLength(b, i, end);
            if (maskLength != 0) {
                i += maskLength;
                if (!inMask) out[len++] = 0x2A;
                inMask = true;
                continue;
            }
            inMask = false;
            uint8 c = uint8(b[i++]);
            if (c >= 0x41 && c <= 0x5A) c += 32;
            out[len++] = bytes1(c);
        }
        assembly ("memory-safe") {
            mstore(out, len)
        }
    }

    /*//////////////////////////////////////////////////////////////
                                 HASHES
    //////////////////////////////////////////////////////////////*/

    /// @notice Provider name used in hash preimages.
    function providerName(Provider provider) internal pure returns (bytes memory) {
        if (provider == Provider.Ticketmaster) return "TICKETMASTER";
        if (provider == Provider.AXS) return "AXS";
        if (provider == Provider.Demo) return "DEMO";
        revert UnknownProvider();
    }

    /// @notice `keccak256(P | E | D)` over canonical event name `e` and canonical ISO date `d`.
    function eventKeyHash(Provider provider, bytes memory e, bytes memory d) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(providerName(provider), "|", e, "|", d));
    }

    /// @notice `keccak256(P | E | D | S | R | T)` over canonical fields.
    function seatHash(Provider provider, bytes memory e, bytes memory d, bytes memory s, bytes memory r, bytes memory t)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(providerName(provider), "|", e, "|", d, "|", s, "|", r, "|", t));
    }

    /*//////////////////////////////////////////////////////////////
                               INTERNALS
    //////////////////////////////////////////////////////////////*/

    enum Action {
        None,
        Separator,
        Delete
    }

    /// @dev Matches HTML entities (ASCII case-insensitive) and the listed UTF-8 sequences at `i`.
    function _punctuation(bytes memory b, uint256 i) private pure returns (uint256 consumed, Action action) {
        uint8 c = uint8(b[i]);
        if (c == 0x27) return (1, Action.Delete);
        if (c == 0x26) return _entity(b, i);
        if (c == 0xC2 && i + 1 < b.length) {
            uint8 c1 = uint8(b[i + 1]);
            if (c1 == 0xA0 || c1 == 0xB7 || c1 == 0xAE || c1 == 0xA9) return (2, Action.Separator);
            return (0, Action.None);
        }
        if (c == 0xE2 && i + 2 < b.length) {
            uint8 c1 = uint8(b[i + 1]);
            uint8 c2 = uint8(b[i + 2]);
            if (c1 == 0x80) {
                if ((c2 >= 0x90 && c2 <= 0x95) || c2 == 0x9C || c2 == 0x9D || c2 == 0xA2 || c2 == 0xA6) {
                    return (3, Action.Separator);
                }
                if (c2 == 0x98 || c2 == 0x99) return (3, Action.Delete);
            } else if (c1 == 0x84 && c2 == 0xA2) {
                return (3, Action.Separator);
            }
        }
        return (0, Action.None);
    }

    function _entity(bytes memory b, uint256 i) private pure returns (uint256, Action) {
        if (_matchesIgnoreCase(b, i, "&#8217;") || _matchesIgnoreCase(b, i, "&#8216;")) return (7, Action.Delete);
        if (_matchesIgnoreCase(b, i, "&rsquo;") || _matchesIgnoreCase(b, i, "&lsquo;")) return (7, Action.Delete);
        if (_matchesIgnoreCase(b, i, "&#x27;")) return (6, Action.Delete);
        if (_matchesIgnoreCase(b, i, "&apos;")) return (6, Action.Delete);
        if (_matchesIgnoreCase(b, i, "&#39;")) return (5, Action.Delete);

        if (_matchesIgnoreCase(b, i, "&#160;") || _matchesIgnoreCase(b, i, "&#xa0;")) return (6, Action.Separator);
        if (_matchesIgnoreCase(b, i, "&#x26;") || _matchesIgnoreCase(b, i, "&nbsp;")) return (6, Action.Separator);
        if (_matchesIgnoreCase(b, i, "&quot;")) return (6, Action.Separator);
        if (_matchesIgnoreCase(b, i, "&amp;") || _matchesIgnoreCase(b, i, "&#38;")) return (5, Action.Separator);
        if (_matchesIgnoreCase(b, i, "&#34;")) return (5, Action.Separator);
        if (_matchesIgnoreCase(b, i, "&lt;") || _matchesIgnoreCase(b, i, "&gt;")) return (4, Action.Separator);
        return (0, Action.None);
    }

    /// @dev `p` must be lowercase ASCII.
    function _matchesIgnoreCase(bytes memory b, uint256 i, bytes memory p) private pure returns (bool) {
        if (i + p.length > b.length) return false;
        for (uint256 k; k < p.length; ++k) {
            uint8 c = uint8(b[i + k]);
            if (c >= 0x41 && c <= 0x5A) c += 32;
            if (c != uint8(p[k])) return false;
        }
        return true;
    }

    function _tokenEnd(bytes memory t, uint256 from) private pure returns (uint256 end) {
        end = from;
        while (end < t.length && t[end] != 0x20) ++end;
    }

    function _allDigits(bytes memory t, uint256 start, uint256 end) private pure returns (bool) {
        if (start == end) return false;
        for (uint256 i = start; i < end; ++i) {
            if (t[i] < 0x30 || t[i] > 0x39) return false;
        }
        return true;
    }

    function _equals(bytes memory t, uint256 start, uint256 end, bytes memory p) private pure returns (bool) {
        if (end - start != p.length) return false;
        for (uint256 i; i < p.length; ++i) {
            if (t[start + i] != p[i]) return false;
        }
        return true;
    }

    function _isFieldPrefix(bytes memory t, uint256 end, SeatField field) private pure returns (bool) {
        if (field == SeatField.Section) {
            return _equals(t, 0, end, "SECTION") || _equals(t, 0, end, "SEC") || _equals(t, 0, end, "SECT");
        }
        if (field == SeatField.Row) return _equals(t, 0, end, "ROW");
        return _equals(t, 0, end, "SEAT") || _equals(t, 0, end, "SEATS");
    }

    function _isGeneralAdmission(bytes memory s) private pure returns (bool) {
        uint256 n = s.length;
        return _equals(s, 0, n, "GA") || _equals(s, 0, n, "GENERAL ADMISSION") || _equals(s, 0, n, "GEN ADM")
            || _equals(s, 0, n, "GEN ADMISSION");
    }

    function _isWhitespace(uint8 c) private pure returns (bool) {
        return c == 0x20 || (c >= 0x09 && c <= 0x0D);
    }

    function _skipWhitespace(bytes memory b, uint256 i) private pure returns (uint256) {
        while (i < b.length && _isWhitespace(uint8(b[i]))) ++i;
        return i;
    }

    function _isWordByte(uint8 c) private pure returns (bool) {
        return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x5F;
    }

    /// @dev Length of a seat list delimiter at `p` (`,`, `&`, or the standalone word `and`), else 0.
    function _separatorAt(bytes memory b, uint256 p) private pure returns (uint256) {
        if (b[p] == 0x2C || b[p] == 0x26) return 1;
        if (!_matchesIgnoreCase(b, p, "and")) return 0;
        if (p != 0 && _isWordByte(uint8(b[p - 1]))) return 0;
        if (p + 3 < b.length && _isWordByte(uint8(b[p + 3]))) return 0;
        return 3;
    }

    function _slice(bytes memory b, uint256 from, uint256 to) private pure returns (bytes memory out) {
        out = new bytes(to - from);
        for (uint256 i; i < out.length; ++i) {
            out[i] = b[from + i];
        }
    }

    function _decimal(uint256 v) private pure returns (bytes memory out) {
        if (v == 0) return "0";
        uint256 digits;
        for (uint256 t = v; t != 0; t /= 10) {
            ++digits;
        }
        out = new bytes(digits);
        while (v != 0) {
            out[--digits] = bytes1(uint8(0x30 + v % 10));
            v /= 10;
        }
    }

    /// @dev `^\s*(\d{1,4})\s*(-|\xE2\x80\x93)\s*(\d{1,4})\s*$` from index `i`.
    function _parseRange(bytes memory b, uint256 i) private pure returns (bool ok, uint256 low, uint256 high) {
        uint256 n = b.length;
        (bool a, uint256 first, uint256 afterFirst) = _digits(b, _skipWhitespace(b, i), 4);
        if (!a) return (false, 0, 0);
        uint256 p = _skipWhitespace(b, afterFirst);
        if (p < n && b[p] == 0x2D) ++p;
        else if (p + 2 < n && b[p] == 0xE2 && b[p + 1] == 0x80 && b[p + 2] == 0x93) p += 3;
        else return (false, 0, 0);
        (bool c, uint256 second, uint256 afterSecond) = _digits(b, _skipWhitespace(b, p), 4);
        if (!c) return (false, 0, 0);
        if (_skipWhitespace(b, afterSecond) != n) return (false, 0, 0);
        return (true, first, second);
    }

    /// @dev Reads 1..max ASCII digits at `i`. A run longer than `max` is not a match.
    function _digits(bytes memory b, uint256 i, uint256 max) private pure returns (bool ok, uint256 value, uint256 next) {
        next = i;
        while (next < b.length && b[next] >= 0x30 && b[next] <= 0x39) {
            value = value * 10 + (uint8(b[next]) - 0x30);
            ++next;
            if (next - i > max) return (false, 0, i);
        }
        ok = next != i;
    }

    /// @dev `^\s*(\d{4})-(\d{2})-(\d{2})` with no end anchor.
    function _parseIsoPrefix(bytes memory b) private pure returns (bool ok, uint256 y, uint256 m, uint256 d) {
        uint256 i = _skipWhitespace(b, 0);
        if (i + 10 > b.length) return (false, 0, 0, 0);
        for (uint256 k; k < 10; ++k) {
            uint8 c = uint8(b[i + k]);
            bool dash = k == 4 || k == 7;
            if (dash ? c != 0x2D : (c < 0x30 || c > 0x39)) return (false, 0, 0, 0);
        }
        y = _number(b, i, 4);
        m = _number(b, i + 5, 2);
        d = _number(b, i + 8, 2);
        ok = true;
    }

    function _number(bytes memory b, uint256 from, uint256 count) private pure returns (uint256 v) {
        for (uint256 i; i < count; ++i) {
            v = v * 10 + (uint8(b[from + i]) - 0x30);
        }
    }

    /// @dev Month token, adjacent day token, and first four-digit year token after the month.
    function _parseNamedDate(bytes memory b) private pure returns (uint256 y, uint256 m, uint256 d) {
        bytes memory t = canonText(b);
        uint256 n = t.length;

        uint256 monthStart;
        uint256 monthEnd;
        bool found;
        for (uint256 i; i < n && !found;) {
            uint256 end = _tokenEnd(t, i);
            if (i != end) {
                m = _monthNumber(t, i, end);
                if (m != 0) {
                    monthStart = i;
                    monthEnd = end;
                    found = true;
                }
            }
            i = end + 1;
        }
        if (!found) revert InvalidDate();

        bool haveDay;
        if (monthEnd + 1 < n) {
            uint256 nextEnd = _tokenEnd(t, monthEnd + 1);
            (haveDay, d) = _dayToken(t, monthEnd + 1, nextEnd);
        }
        if (!haveDay && monthStart >= 2) {
            uint256 prevStart = monthStart - 1;
            while (prevStart != 0 && t[prevStart - 1] != 0x20) --prevStart;
            (haveDay, d) = _dayToken(t, prevStart, monthStart - 1);
        }
        if (!haveDay) revert InvalidDate();

        bool haveYear;
        for (uint256 i = monthEnd + 1; i < n && !haveYear;) {
            uint256 end = _tokenEnd(t, i);
            if (end - i == 4 && _allDigits(t, i, end)) {
                y = _number(t, i, 4);
                haveYear = true;
            }
            i = end + 1;
        }
        if (!haveYear) revert InvalidDate();
    }

    /// @dev 1..12 when the token is a month name or an abbreviation of at least 3 letters, else 0.
    function _monthNumber(bytes memory t, uint256 start, uint256 end) private pure returns (uint256) {
        uint256 len = end - start;
        if (len < 3) return 0;
        bytes[12] memory names = [
            bytes("JANUARY"),
            "FEBRUARY",
            "MARCH",
            "APRIL",
            "MAY",
            "JUNE",
            "JULY",
            "AUGUST",
            "SEPTEMBER",
            "OCTOBER",
            "NOVEMBER",
            "DECEMBER"
        ];
        for (uint256 k; k < 12; ++k) {
            bytes memory name = names[k];
            if (len > name.length) continue;
            bool same = true;
            for (uint256 j; j < len; ++j) {
                if (t[start + j] != name[j]) {
                    same = false;
                    break;
                }
            }
            if (same) return k + 1;
        }
        return 0;
    }

    /// @dev `^\d{1,2}(ST|ND|RD|TH)?$` over `t[start:end]`.
    function _dayToken(bytes memory t, uint256 start, uint256 end) private pure returns (bool, uint256) {
        uint256 i = start;
        uint256 value;
        while (i < end && i - start < 2 && t[i] >= 0x30 && t[i] <= 0x39) {
            value = value * 10 + (uint8(t[i]) - 0x30);
            ++i;
        }
        if (i == start) return (false, 0);
        if (i == end) return (true, value);
        if (end - i != 2) return (false, 0);
        bytes1 a = t[i];
        bytes1 c = t[i + 1];
        bool suffix = (a == "S" && c == "T") || (a == "N" && c == "D") || (a == "R" && c == "D") || (a == "T" && c == "H");
        return (suffix, suffix ? value : 0);
    }

    function _daysInMonth(uint256 y, uint256 m) private pure returns (uint256) {
        if (m == 2) return (y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)) ? 29 : 28;
        if (m == 4 || m == 6 || m == 9 || m == 11) return 30;
        return 31;
    }

    /// @dev Days from civil (Hinnant), valid for years >= 1970.
    function _daysFromCivil(uint256 y, uint256 m, uint256 d) private pure returns (uint256) {
        if (m <= 2) --y;
        uint256 era = y / 400;
        uint256 yoe = y - era * 400;
        uint256 doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
        uint256 doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + doe - 719468;
    }

    /// @dev Byte length of a mask unit at `i` (`*`, U+2022, U+00B7), else 0.
    function _maskLength(bytes memory b, uint256 i, uint256 end) private pure returns (uint256) {
        if (b[i] == 0x2A) return 1;
        if (i + 2 < end && b[i] == 0xE2 && b[i + 1] == 0x80 && b[i + 2] == 0xA2) return 3;
        if (i + 1 < end && b[i] == 0xC2 && b[i + 1] == 0xB7) return 2;
        return 0;
    }
}
