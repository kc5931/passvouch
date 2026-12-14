import { encodeAbiParameters, keccak256, stringToHex } from "viem";

import { asHex32, type Hex, type Hex32 } from "./canonical";

/** Chain-bound hashes: domain-separated by chain id and contract. */

export const LISTING_DOMAIN = keccak256(stringToHex("PassVouch.ListingNullifier.v1"));
export const ACCEPT_DOMAIN = keccak256(stringToHex("PassVouch.AcceptNullifier.v1"));
export const BUYER_EMAIL_DOMAIN = keccak256(stringToHex("PassVouch.BuyerEmail.v1"));
export const DEAL_ID_DOMAIN = keccak256(stringToHex("PassVouch.DealId.v1"));

export interface ChainScope {
  chainId: number;
  escrowAddress: Hex;
}

export function computeDealId(scope: ChainScope, seller: Hex, ref: Hex32): Hex32 {
  return asHex32(
    keccak256(
      encodeAbiParameters(
        [
          { type: "bytes32" },
          { type: "uint256" },
          { type: "address" },
          { type: "address" },
          { type: "bytes32" },
        ],
        [DEAL_ID_DOMAIN, BigInt(scope.chainId), scope.escrowAddress, seller, ref],
      ),
    ),
  );
}

export function listingNullifier(scope: ChainScope, seatHash: Hex32, ownerEmailHash: Hex32): Hex32 {
  return asHex32(
    keccak256(
      encodeAbiParameters(
        [
          { type: "bytes32" },
          { type: "uint256" },
          { type: "address" },
          { type: "bytes32" },
          { type: "bytes32" },
        ],
        [LISTING_DOMAIN, BigInt(scope.chainId), scope.escrowAddress, seatHash, ownerEmailHash],
      ),
    ),
  );
}

export function acceptNullifier(scope: ChainScope, emailNullifier: Hex32): Hex32 {
  return asHex32(
    keccak256(
      encodeAbiParameters(
        [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }],
        [ACCEPT_DOMAIN, BigInt(scope.chainId), scope.escrowAddress, emailNullifier],
      ),
    ),
  );
}

export function buyerEmailCommitment(
  scope: ChainScope,
  dealId: Hex32,
  buyerEmailHash: Hex32,
): Hex32 {
  return asHex32(
    keccak256(
      encodeAbiParameters(
        [
          { type: "bytes32" },
          { type: "uint256" },
          { type: "address" },
          { type: "bytes32" },
          { type: "bytes32" },
        ],
        [BUYER_EMAIL_DOMAIN, BigInt(scope.chainId), scope.escrowAddress, dealId, buyerEmailHash],
      ),
    ),
  );
}

/** `ref = bytes32(utf8(dealId))`, right-padded with zero bytes. */
export function refFromDealId(dealId: string): Hex32 {
  const bytes = new TextEncoder().encode(dealId);
  if (bytes.length > 32) throw new RangeError("deal id longer than 32 bytes");
  const padded = new Uint8Array(32);
  padded.set(bytes);
  return asHex32(`0x${[...padded].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`);
}

export function dealIdFromRef(ref: Hex32): string {
  const bytes = Uint8Array.from(ref.slice(2).match(/../g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
}
