import { describe, expect, it } from "vitest";

import { DataError } from "../../src/errors/exceptions.js";
import { contains, pick, providerDate } from "../../src/services/resolution/period.js";

const rows = [
    { amount: 100, effective_from: "2026-01-01", effective_to: "2027-01-01" },
    { amount: 120, effective_from: "2027-01-01", effective_to: null },
];

describe("provider date periods", () => {
    it("reads the provider calendar date from one instant", () => {
        const instant = new Date("2026-12-31T22:30:00Z");
        expect(providerDate(instant, "Europe/Berlin")).toBe("2026-12-31");
        expect(providerDate(instant, "Europe/Paris")).toBe("2026-12-31");
        expect(providerDate(instant, "Europe/Zurich")).toBe("2026-12-31");
        expect(providerDate(instant, "Europe/Kyiv")).toBe("2027-01-01");
    });

    it("keeps winter and summer offsets on the provider date", () => {
        expect(providerDate(new Date("2026-01-15T23:30:00Z"), "Europe/Berlin")).toBe("2026-01-16");
        expect(providerDate(new Date("2026-07-15T21:30:00Z"), "Europe/Berlin")).toBe("2026-07-15");
    });

    it("rejects an invalid instant and an unknown zone", () => {
        expect(() => providerDate(new Date("not-an-instant"), "Europe/Berlin")).toThrow(DataError);
        expect(() => providerDate(new Date("2026-12-31T22:30:00Z"), "Not/AZone")).toThrow(
            DataError,
        );
    });

    it("selects the half-open period and keeps history", () => {
        expect(pick(rows, "2026-12-31")?.amount).toBe(100);
        expect(pick(rows, "2027-01-01")?.amount).toBe(120);
        expect(pick(rows, "2025-12-31")).toBeNull();
        expect(pick([], "2026-12-31")).toBeNull();
        expect(pick([rows[0]], null)?.amount).toBe(100);
        expect(() => pick(rows, null)).toThrow(DataError);
        expect(() =>
            pick(
                [
                    { amount: 100, effective_from: "2026-01-01", effective_to: null },
                    { amount: 120, effective_from: "2026-06-01", effective_to: null },
                ],
                "2026-12-31",
            ),
        ).toThrow(DataError);
    });

    it("does not filter when the provider date is missing", () => {
        expect(contains(null, "2026-01-01", "2027-01-01")).toBe(true);
        expect(contains("2026-06-01", "2026-01-01", "2027-01-01")).toBe(true);
        expect(contains("2026-06-01", "2026-07-01", null)).toBe(false);
        expect(contains("2026-06-01", null, "2026-06-01")).toBe(false);
    });
});
