import { Temporal } from "temporal-polyfill";

import type { DealViewT } from "~/shared/schemas";

type Ticket = Pick<DealViewT["ticket"], "provider" | "eventName" | "eventDate" | "venue">;
type Seat = Pick<DealViewT["ticket"], "section" | "row" | "seat">;

export const PROVIDER_LABEL: Record<DealViewT["ticket"]["provider"], string> = {
  ticketmaster: "Ticketmaster",
  axs: "AXS",
  demo: "Demo",
};

/** A calendar date with no timezone shift, e.g. `Sat, Jun 19, 2027`. */
export function formatEventDate(isoDate: string): string {
  return Temporal.PlainDate.from(isoDate).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** `19 JUN 2027` for the printed overline. */
export function formatPrintDate(isoDate: string): string {
  const date = Temporal.PlainDate.from(isoDate);
  return `${String(date.day).padStart(2, "0")} ${MONTHS[date.month - 1] ?? ""} ${date.year}`;
}

/** `Section 112, Row 14, Seat 7`. */
export function formatSeatLine(seat: Seat): string {
  return `Section ${seat.section}, Row ${seat.row}, Seat ${seat.seat}`;
}

export function ticketSummaryLabel(ticket: Ticket & Seat): string {
  const venue = ticket.venue ? `, ${ticket.venue}` : "";
  return `${ticket.eventName}, ${formatEventDate(ticket.eventDate)}${venue}. ${formatSeatLine(ticket)}.`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`;
}

export function ticketProvider(provider: Ticket["provider"]): string {
  return provider === "demo" ? "Demo ticket" : PROVIDER_LABEL[provider];
}

/** `9:42 PM EST`, plus the date when the instant is not today. */
export function formatDeadline(iso: string, nowMs: number, seconds = false): string {
  const instant = Temporal.Instant.from(iso);
  const zone = Temporal.Now.timeZoneId();
  const zoned = instant.toZonedDateTimeISO(zone);
  const sameDay = Temporal.Instant.fromEpochMilliseconds(nowMs)
    .toZonedDateTimeISO(zone)
    .toPlainDate()
    .equals(zoned.toPlainDate());
  const time = zoned.toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" as const } : {}),
    ...(sameDay ? {} : { month: "short", day: "numeric" }),
    timeZoneName: "short",
  });
  return time;
}

/** `9:42 PM` without the zone, for the large clock value. */
export function formatClockTime(iso: string): string {
  return Temporal.Instant.from(iso)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/** Show the two most significant clock units. */
export function formatTransferWindow(seconds: number): string {
  if (seconds >= 3600 && seconds % 3600 === 0) return pluralize(seconds / 3600, "hour");
  return pluralize(Math.max(1, Math.round(seconds / 60)), "minute");
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${twoDigits(minutes)}m`;
  return `${minutes}m ${twoDigits(seconds)}s`;
}

export function spokenRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts = [
    hours > 0 ? pluralize(hours, "hour") : null,
    minutes > 0 ? pluralize(minutes, "minute") : null,
    hours === 0 ? pluralize(seconds, "second") : null,
  ].filter((part): part is string => part !== null);
  return `${parts.join(", ")} left`;
}

export function formatRetryTime(iso: string): string {
  return Temporal.Instant.from(iso)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** Whole minutes until `iso`, never below 1, for cooldown copy. */
export function minutesUntil(iso: string, nowMs: number): number {
  return Math.max(1, Math.ceil((Temporal.Instant.from(iso).epochMilliseconds - nowMs) / 60_000));
}

function compactDate(value: Temporal.PlainDate): string {
  return `${value.year}${String(value.month).padStart(2, "0")}${String(value.day).padStart(2, "0")}`;
}

function escapeIcsText(value: string): string {
  return value.replaceAll(/[,;\\]/g, (char) => `\\${char}`);
}

/** All-day calendar file for the event date, built locally. */
export function calendarFileUrl(ticket: Ticket): string {
  const date = Temporal.PlainDate.from(ticket.eventDate);
  const next = date.add({ days: 1 });
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PassVouch//Swap//EN",
    "BEGIN:VEVENT",
    `UID:${compactDate(date)}-${ticket.eventName.length}@passvouch`,
    `DTSTART;VALUE=DATE:${compactDate(date)}`,
    `DTEND;VALUE=DATE:${compactDate(next)}`,
    `SUMMARY:${escapeIcsText(ticket.eventName)}`,
    ...(ticket.venue ? [`LOCATION:${escapeIcsText(ticket.venue)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}
