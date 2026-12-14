import type { EventIdentity, SeatLocation } from "./types";

export function normalizeEventName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/[^\p{L}\p{N}\s]/gu, "")
    .replaceAll(/\s+/g, " ")
    .trim();
}

export function eventKey(event: EventIdentity): string {
  return `${normalizeEventName(event.name)}@${event.startsAtLocal}`;
}

function token(value: string): string {
  return value.toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
}

export function normalizeSeat(seat: SeatLocation): SeatLocation {
  return {
    section: token(seat.section),
    row: token(seat.row),
    seat: seat.seat
      .replaceAll(/\s*(?:-|to)\s*/gi, "-")
      .replaceAll(/\s*,\s*/g, ",")
      .replaceAll(/\s+/g, ""),
  };
}

export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").trim().toLowerCase();
}
