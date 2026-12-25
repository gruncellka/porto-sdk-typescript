import { describe, expect, it } from "vitest";

import type { FormatPeriod, PortoProduct } from "../../src/data/entities/products.js";
import { PortoErrorCode } from "../../src/errors/codes.js";
import { DataError, PortoError } from "../../src/errors/exceptions.js";
import {
    fitsFormat,
    formatMaxWeight,
    pickFormat,
    rejectOutsideFormat,
} from "../../src/services/resolution/format.js";

const close = "2026-12-31";
const next = "2027-01-01";
const start = "2026-01-01";

function period(overrides: Partial<FormatPeriod> = {}): FormatPeriod {
    return {
        zones: ["domestic"],
        effective_from: start,
        effective_to: next,
        length: { min: 100, max: 353 },
        width: { min: 70, max: 250 },
        thickness: { max: 20 },
        weight: { max: 500 },
        length_ratio: 1.4,
        ...overrides,
    };
}

function product(...format: FormatPeriod[]): PortoProduct {
    return {
        id: "grossbrief",
        name: "Grossbrief",
        envelope_ids: [],
        zones: ["domestic"],
        effective_from: start,
        effective_to: null,
        delivery: [],
        included_features: [],
        requires: [],
        format,
    };
}

describe("dated format periods", () => {
    it("picks the half-open format period", () => {
        const row = product(
            period(),
            period({ effective_from: next, effective_to: null, weight: { max: 1000 } }),
        );
        expect(pickFormat(row, "domestic", close)?.weight?.max).toBe(500);
        expect(pickFormat(row, "domestic", next)?.weight?.max).toBe(1000);
        expect(pickFormat(row, "world", close)).toBeNull();
        expect(formatMaxWeight(null)).toBeNull();
        expect(formatMaxWeight(period({ weight: undefined }))).toBeNull();
        expect(formatMaxWeight(period())).toBe(500);
    });

    it("rejects overlapping format periods", () => {
        const row = product(
            period({ effective_to: null }),
            period({ effective_from: "2026-06-01", effective_to: null }),
        );
        expect(() => pickFormat(row, "domestic", close)).toThrow(DataError);
    });

    it("checks weight, faces, thickness, and ratio", () => {
        const row = period();
        expect(fitsFormat(null, 900)).toBe(true);
        expect(fitsFormat(row, 500)).toBe(true);
        expect(fitsFormat(row, 501)).toBe(false);
        expect(fitsFormat(row, 20)).toBe(true);
        expect(fitsFormat(row, 20, { length: 220, width: 110, height: 5 })).toBe(true);
        expect(fitsFormat(row, 20, { length: 80, width: 200, height: 5 })).toBe(true);
        expect(fitsFormat(row, 20, { length: 220, width: 110, height: 25, thickness: 25 })).toBe(
            false,
        );
        expect(fitsFormat(row, 20, { length: 120, width: 120, height: 5 })).toBe(false);
        expect(fitsFormat(row, 20, { length: 90, width: 70, height: 5 })).toBe(false);
    });

    it("maps overweight and pack misses", () => {
        const row = period();
        rejectOutsideFormat(row, "grossbrief", 20);
        try {
            rejectOutsideFormat(row, "grossbrief", 501);
            throw new Error("expected too heavy");
        } catch (error) {
            expect(error).toBeInstanceOf(PortoError);
            expect((error as PortoError).code).toBe(PortoErrorCode.PORTO_TOO_HEAVY);
        }
        try {
            rejectOutsideFormat(row, "grossbrief", 20, {
                length: 220,
                width: 110,
                height: 25,
                thickness: 25,
            });
            throw new Error("expected pack miss");
        } catch (error) {
            expect(error).toBeInstanceOf(PortoError);
            expect((error as PortoError).code).toBe(PortoErrorCode.PORTO_PRODUCT_NOT_FOUND);
        }
    });
});
