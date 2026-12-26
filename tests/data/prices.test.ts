import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PricesLoader } from "../../src/data/entities/prices.js";
import { PortoDataLoader } from "../../src/data/loader.js";
import { type Period, pick } from "../../src/services/resolution/period.js";
import { resolvePortoDataPathForTests, testLoaderOptions } from "../support/porto-data-path.js";

const close = "2026-12-31";
const next = "2027-01-01";
const start = "2026-01-01";
const dataPath = resolvePortoDataPathForTests();

function readJson(...parts: string[]): Record<string, unknown> {
    return JSON.parse(readFileSync(join(dataPath, ...parts), "utf8")) as Record<string, unknown>;
}

function amount(periods: unknown, on: string): number | null {
    const rows: Period[] = [];
    for (const item of Array.isArray(periods) ? periods : []) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        rows.push({
            amount: Number(row.amount ?? row.price ?? 0),
            effective_from: (row.effective_from as string | null) ?? null,
            effective_to: (row.effective_to as string | null) ?? null,
        });
    }
    return pick(rows, on)?.amount ?? null;
}

describe("PricesLoader periods", () => {
    it("reads installed catalog prices on a provider date", () => {
        const products = readJson("providers", "deutschepost", "prices", "products.json");
        const services = readJson("providers", "deutschepost", "prices", "services.json");
        const row = (products.product_prices as Array<Record<string, unknown>>).find(
            (item) =>
                item.product_id === "standardbrief" &&
                item.zone === "domestic" &&
                item.weight_tier === "W0020",
        );
        const domestic = (services.service_prices as Array<Record<string, unknown>>).find(
            (item) => item.service_id === "einschreiben" && item.zone === "domestic",
        );
        expect(row).toBeTruthy();
        expect(domestic).toBeTruthy();

        const loader = new PortoDataLoader(dataPath, {
            provider: "deutschepost",
            ...testLoaderOptions,
        });
        loader.providerDate = close;
        expect(
            loader.getPriceByProductZoneWeightTier("standardbrief", "domestic", "W0020")?.price,
        ).toBe(amount(row?.price, close));
        loader.providerDate = next;
        expect(
            loader.getPriceByProductZoneWeightTier("standardbrief", "domestic", "W0020")?.price,
        ).toBe(amount(row?.price, next));
        loader.providerDate = "2025-01-01";
        expect(
            loader.getPriceByProductZoneWeightTier("standardbrief", "domestic", "W0020"),
        ).toBeNull();
        loader.providerDate = close;
        expect(loader.getServicePrice("einschreiben", "domestic")).toBe(
            amount(domestic?.price, close),
        );
        expect(loader.getServicePrice("einschreiben")).toBeNull();
        expect(loader.getServicePrice("unknown")).toBeNull();
        expect(
            loader.getPriceByProductZoneWeightTier("standardbrief", "domestic", "W0020")?.currency,
        ).toBe(String((products.unit as { currency?: string }).currency).toUpperCase());
    });

    it("skips bad rows and keeps file currency", () => {
        const loader = new PricesLoader("/tmp", new Map());
        loader.load({
            unit: { currency: " eur " },
            product_prices: [
                {
                    product_id: "example",
                    zone: "domestic",
                    weight_tier: "W0020",
                    price: [
                        { amount: 10, effective_from: start, effective_to: next },
                        { price: 12, effective_from: next },
                    ],
                },
            ],
            prices: {
                service_prices: [
                    {
                        service_id: "addon",
                        zone: "domestic",
                        price: [{ amount: 3, effective_from: start }],
                    },
                ],
            },
        });
        loader.loadServicePrices({
            service_prices: [
                {
                    service_id: "plain",
                    price: [{ amount: 4, effective_from: start }],
                },
            ],
        });

        expect(loader.getData()).toHaveLength(1);
        expect(loader.getPricesForProduct("example")).toHaveLength(1);
        expect(loader.getPricesForZone("domestic")).toHaveLength(1);
        expect(loader.getPricing("example", "domestic", "W0020")?.price).toBe(10);
        expect(loader.getPricing("example", "domestic", "W0020", close)?.price).toBe(10);
        expect(loader.getPricing("example", "domestic", "W0020", next)?.price).toBe(12);
        expect(loader.getPricing("example", "domestic", "W0020", "2025-01-01")).toBeNull();
        expect(loader.getPricing("missing", "domestic", "W0020")).toBeNull();
        expect(loader.getServicePrice("addon")).toBeNull();
        expect(loader.getServicePrice("addon", "domestic", "2026-06-01")).toBe(3);
        expect(loader.getServicePrice("plain", null, "2026-06-01")).toBe(4);
        expect(loader.getData()[0]?.currency).toBe("EUR");

        const blank = new PricesLoader("/tmp", new Map());
        blank.load({
            unit: { currency: "  " },
            product_prices: [
                {
                    product_id: "example",
                    zone: "domestic",
                    weight_tier: "W0020",
                    currency: " chf ",
                    price: [{ amount: 10 }],
                },
            ],
        });
        expect(blank.getData()[0]?.currency).toBe("CHF");
        expect(blank.getServicePrice("addon", "domestic")).toBeNull();

        const nested = new PricesLoader("/tmp", new Map());
        nested.load({
            prices: {
                unit: { currency: " eur " },
                product_prices: [
                    {
                        product_id: "example",
                        zone: "domestic",
                        weight_tier: "W0020",
                        price: [],
                    },
                ],
                service_prices: [
                    { price: [{ amount: 1 }] },
                    { service_id: "empty", price: [] },
                    {
                        service_id: "addon",
                        zone: "domestic",
                        price: [{ amount: 3, effective_from: start }],
                    },
                ],
            },
        });
        nested.loadServicePrices({});
        expect(nested.getPricing("example", "domestic", "W0020")?.price).toBe(0);
        expect(nested.getData()[0]?.currency).toBe("EUR");
        expect(nested.getServicePrice("addon", "domestic")).toBe(3);
        expect(nested.getServicePrice("addon", "world")).toBeNull();
        expect(nested.getServicePrice("addon", "domestic", "2025-01-01")).toBeNull();
        expect(nested.getServicePrice("unknown")).toBeNull();

        const empty = new PricesLoader("/tmp", new Map());
        empty.load({});
        empty.load({
            product_prices: [
                {
                    product_id: "example",
                    zone: "domestic",
                    weight_tier: "W0020",
                },
            ],
            prices: {
                service_prices: [{ service_id: "addon" }],
            },
        });
        empty.loadServicePrices({
            service_prices: [
                {
                    service_id: "plain",
                    price: [{ effective_from: start }],
                },
            ],
        });
        expect(empty.getPricing("example", "domestic", "W0020")?.price).toBe(0);
        expect(empty.getServicePrice("plain")).toBe(0);
        expect(empty.getServicePrice("plain", null, "2026-06-01")).toBe(0);
    });
});
