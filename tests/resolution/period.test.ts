import { describe, expect, it, vi } from "vitest";

import { DataError } from "../../src/errors/exceptions.js";
import { contains, pick, providerDate } from "../../src/services/resolution/period.js";

const close = "2026-12-31";
const next = "2027-01-01";
const start = "2026-01-01";

const rows = [
    { amount: 100, effective_from: start, effective_to: next },
    { amount: 120, effective_from: next, effective_to: null },
];

describe("provider date periods", () => {
    it("reads the provider calendar date from one instant", () => {
        const instant = new Date(`${close}T22:30:00Z`);
        expect(providerDate(instant, "Europe/Berlin")).toBe(close);
        expect(providerDate(instant, "Europe/Paris")).toBe(close);
        expect(providerDate(instant, "Europe/Zurich")).toBe(close);
        expect(providerDate(instant, "Europe/Kyiv")).toBe(next);
    });

    it("keeps winter and summer offsets on the provider date", () => {
        expect(providerDate(new Date("2026-01-15T23:30:00Z"), "Europe/Berlin")).toBe("2026-01-16");
        expect(providerDate(new Date("2026-07-15T21:30:00Z"), "Europe/Berlin")).toBe("2026-07-15");
    });

    it("rejects an invalid instant and an unknown zone", () => {
        expect(() => providerDate(new Date("not-an-instant"), "Europe/Berlin")).toThrow(DataError);
        expect(() => providerDate(new Date(`${close}T22:30:00Z`), "Not/AZone")).toThrow(DataError);
    });

    it("rejects a zone that yields no calendar parts", () => {
        const spy = vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
            () =>
                ({
                    formatToParts: () => [],
                }) as unknown as Intl.DateTimeFormat,
        );
        expect(() => providerDate(new Date(`${close}T22:30:00Z`), "Europe/Berlin")).toThrow(
            DataError,
        );
        spy.mockRestore();
    });

    it("selects the half-open period and keeps history", () => {
        expect(pick(rows, close)?.amount).toBe(100);
        expect(pick(rows, next)?.amount).toBe(120);
        expect(pick(rows, "2025-12-31")).toBeNull();
        expect(pick([], close)).toBeNull();
        expect(pick([], null)).toBeNull();
        expect(pick([rows[0]], null)?.amount).toBe(100);
        expect(() => pick(rows, null)).toThrow(DataError);
        expect(() =>
            pick(
                [
                    { amount: 100, effective_from: start, effective_to: null },
                    { amount: 120, effective_from: "2026-06-01", effective_to: null },
                ],
                close,
            ),
        ).toThrow(DataError);
    });

    it("does not filter when the provider date is missing", () => {
        expect(contains(null, start, next)).toBe(true);
        expect(contains("2026-06-01", start, next)).toBe(true);
        expect(contains("2026-06-01", "2026-07-01", null)).toBe(false);
        expect(contains("2026-06-01", null, "2026-06-01")).toBe(false);
    });
});
