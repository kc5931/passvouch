import { asHex32, isHex32 } from "../../shared/canonical";
import type { Address, UserId } from "./adapter";

export { asHex32, isHex32 };

const ADDRESS_PATTERN = /^0x[0-9a-f]{40}$/;

export function isAddress(value: string): value is Address {
  return ADDRESS_PATTERN.test(value);
}

/** Validates and lowercases a 20-byte hex string into the `Address` brand. */
export function asAddress(value: string): Address {
  const lower = value.toLowerCase();
  if (isAddress(lower)) return lower;
  throw new TypeError("Expected a 20-byte hex address.");
}

function isUserId(value: string): value is UserId {
  return value.length > 0;
}

export function asUserId(value: string): UserId {
  if (isUserId(value)) return value;
  throw new TypeError("Expected a non-empty user id.");
}
