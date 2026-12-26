/**
 * Provider-date selection for date-only catalog rows.
 * `asOf` is an absolute instant. The provider zone supplies the calendar date.
 */

import { raiseDataInvalid } from "../../errors/domains/data.js";

export interface Period {
    amount: number;
    effective_from: string | null;
    effective_to: string | null;
}

export function providerDate(instant: Date, zone: string): string {
    if (Number.isNaN(instant.getTime())) {
        raiseDataInvalid("as_of must be a valid instant");
    }
    let parts: Intl.DateTimeFormatPart[];
    try {
        parts = new Intl.DateTimeFormat("en-US", {
            timeZone: zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).formatToParts(instant);
    } catch (error) {
        raiseDataInvalid(`Unknown timezone: ${zone}`, { details: { timezone: zone } });
        throw error;
    }
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (!year || !month || !day) {
        raiseDataInvalid(`Unknown timezone: ${zone}`, { details: { timezone: zone } });
    }
    return `${year}-${month}-${day}`;
}

export function contains(
    on: string | null | undefined,
    start: string | null | undefined,
    end: string | null | undefined,
): boolean {
    if (!on) return true;
    if (start && on < start) return false;
    if (end && on >= end) return false;
    return true;
}

export function pick(periods: Period[], on: string | null | undefined): Period | null {
    if (!on) {
        if (periods.length > 1) {
            raiseDataInvalid("Overlapping price periods", {
                details: { effective_from: periods.map((row) => row.effective_from) },
            });
        }
        return periods[0] ?? null;
    }
    const hits = periods.filter((row) => contains(on, row.effective_from, row.effective_to));
    if (hits.length > 1) {
        raiseDataInvalid("Overlapping price periods", {
            details: { effective_from: hits.map((row) => row.effective_from) },
        });
    }
    return hits[0] ?? null;
}
