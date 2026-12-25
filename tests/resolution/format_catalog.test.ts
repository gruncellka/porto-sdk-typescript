import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PortoClient } from "../../src/client.js";
import { PortoDataLoader } from "../../src/data/loader.js";
import { ExecutionBinding } from "../../src/services/execution-binding.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

const close = "2026-12-31";
const next = "2027-01-01";
const closeAt = new Date(`${close}T12:00:00Z`);
const nextAt = new Date(`${next}T12:00:00Z`);

function provider() {
    const client = new PortoClient({
        data: resolvePortoDataPathForTests(),
        providers: { deutschepost: {} },
    });
    return { client, bound: client.provider("deutschepost") };
}

function readJson(path: string, ...parts: string[]): Record<string, unknown> {
    return JSON.parse(readFileSync(join(path, ...parts), "utf8")) as Record<string, unknown>;
}

function products(
    path: string,
    providerId = "deutschepost",
): Record<string, Record<string, unknown>> {
    const rows = (readJson(path, "providers", providerId, "products.json").products ?? []) as Array<
        Record<string, unknown>
    >;
    return Object.fromEntries(rows.map((row) => [String(row.id), row]));
}

function live(period: Record<string, unknown>, on: string): boolean {
    const start = period.effective_from as string | undefined;
    const end = period.effective_to as string | undefined;
    if (start && on < start) return false;
    return !(end && on >= end);
}

function formatThickness(
    product: Record<string, unknown>,
    zone: string,
    on: string,
): number | null {
    for (const period of (product.format as Array<Record<string, unknown>>) ?? []) {
        if (!((period.zones as string[]) ?? []).includes(zone) || !live(period, on)) continue;
        const maximum = (period.thickness as { max?: number } | undefined)?.max;
        return maximum ?? null;
    }
    return null;
}

function wireBase(path: string, productId: string, zoneId: string, on: string): unknown {
    const graph = readJson(path, "providers", "deutschepost", "graph.json");
    const edges = (graph.edges ?? graph) as Record<string, unknown>;
    const wire = ((edges.wire as Record<string, unknown>)?.internetmarke ?? {}) as Record<
        string,
        Record<string, { base?: unknown }>
    >;
    const raw = wire[productId]?.[zoneId]?.base;
    if (!Array.isArray(raw)) return raw;
    for (const period of raw as Array<Record<string, unknown>>) {
        if (live(period, on)) return period.code;
    }
    return null;
}

describe("dated format catalog", () => {
    it("follows live priced graph tiers for maxWeight", () => {
        const { bound } = provider();
        const dataPath = resolvePortoDataPathForTests();
        const catalog = products(dataPath);
        const before = Object.fromEntries(
            bound
                .options({
                    countryCode: "DE",
                    weight: 500,
                    asOf: closeAt,
                })
                .map((row) => [row.id, row]),
        );
        const after = Object.fromEntries(
            bound
                .options({
                    countryCode: "DE",
                    weight: 500,
                    asOf: nextAt,
                })
                .map((row) => [row.id, row]),
        );
        const beforeThickness = formatThickness(catalog.grossbrief ?? {}, "domestic", close);
        const afterThickness = formatThickness(catalog.grossbrief ?? {}, "domestic", next);
        expect(before.grossbrief).toBeTruthy();
        expect(after.grossbrief).toBeTruthy();
        if (beforeThickness != null) {
            expect(before.grossbrief?.maxWeight).toBe(500);
            expect(before.grossbrief?.format?.thickness?.max).toBe(beforeThickness);
        }
        if (afterThickness != null) {
            expect(after.grossbrief?.maxWeight).toBe(1000);
            expect(after.grossbrief?.format?.thickness?.max).toBe(afterThickness);
        } else {
            expect(after.grossbrief?.maxWeight).toBe(before.grossbrief?.maxWeight);
        }
    });

    it("lists products without a weight ladder", () => {
        const { bound } = provider();
        const dataPath = resolvePortoDataPathForTests();
        const catalog = products(dataPath);
        const before = bound.products({ asOf: closeAt }).map((row) => row.id);
        const after = bound.products({
            countryCode: "FR",
            asOf: nextAt,
        });
        expect(before).toContain("grossbrief");
        const midi = catalog.midibrief;
        if (midi && live(midi, next) && !live(midi, close)) {
            expect(before).not.toContain("midibrief");
            expect(after.map((row) => row.id)).toContain("midibrief");
            expect(after.find((row) => row.id === "midibrief")?.format?.thickness?.max).toBe(20);
        } else {
            expect(before).not.toContain("midibrief");
            expect(after.map((row) => row.id)).not.toContain("midibrief");
        }
    });

    it("keeps omitted asOf as now", () => {
        const { bound } = provider();
        expect(
            bound
                .options({ countryCode: "DE", weight: 20 })
                .some((row) => row.id === "standardbrief"),
        ).toBe(true);
    });

    it("exposes envelopes.match", () => {
        const { client } = provider();
        expect(client.envelopes.match("C5", "grossbrief").kind).toBe("strict_match");
    });

    it("returns structured candidates for 501 g on the next day", async () => {
        const { bound } = provider();
        const catalog = products(resolvePortoDataPathForTests());
        const afterThickness = formatThickness(catalog.grossbrief ?? {}, "domestic", next);
        try {
            const resolved = await bound.resolve({
                countryCode: "DE",
                weight: 501,
                asOf: nextAt,
            });
            expect(afterThickness).toBeNull();
            expect(resolved.product.id).toBe("maxibrief");
        } catch (error) {
            expect(error).toMatchObject({ code: "PORTO_PRODUCT_AMBIGUOUS" });
            const details = (error as { details?: { candidates?: Array<{ product_id?: string }> } })
                .details;
            const ids = new Set((details?.candidates ?? []).map((row) => row.product_id));
            expect(ids.has("grossbrief")).toBe(true);
            expect(ids.has("maxibrief")).toBe(true);
        }
    });

    function expectLiveFormat(
        porto: { format?: { thickness?: { max?: number | null } | null } | null },
        expected: number | null,
    ) {
        if (expected == null) {
            expect(porto.format?.thickness?.max ?? null).toBeNull();
            return;
        }
        expect(porto.format?.thickness?.max).toBe(expected);
    }

    it("informs the live thickness bound when thickness is omitted", async () => {
        const { bound } = provider();
        const catalog = products(resolvePortoDataPathForTests());
        const expected = formatThickness(
            catalog.standardbrief ?? {},
            "domestic",
            new Date().toISOString().slice(0, 10),
        );
        const porto = await bound.resolve({ countryCode: "DE", weight: 20 });
        expect(porto.product.id).toBe("standardbrief");
        expectLiveFormat(porto, expected);
    });

    it("keeps standardbrief when supplied thickness fits", async () => {
        const { bound } = provider();
        const catalog = products(resolvePortoDataPathForTests());
        const expected = formatThickness(
            catalog.standardbrief ?? {},
            "domestic",
            new Date().toISOString().slice(0, 10),
        );
        const porto = await bound.resolve({
            countryCode: "DE",
            weight: 20,
            dimensions: { length: 220, width: 110, height: 110, thickness: 5 },
        });
        expect(porto.product.id).toBe("standardbrief");
        expectLiveFormat(porto, expected);
    });

    it("rejects supplied thickness that misses the live bound", async () => {
        const { bound } = provider();
        const catalog = products(resolvePortoDataPathForTests());
        const expected = formatThickness(
            catalog.standardbrief ?? {},
            "domestic",
            new Date().toISOString().slice(0, 10),
        );
        const dimensions = { length: 220, width: 110, height: 110, thickness: 6 };
        if (expected == null || 6 <= expected) {
            const porto = await bound.resolve({ countryCode: "DE", weight: 20, dimensions });
            expect(porto.product.id).toBe("standardbrief");
            return;
        }
        await expect(
            bound.resolve({ countryCode: "DE", weight: 20, dimensions }),
        ).rejects.toMatchObject({ code: "PORTO_PRODUCT_NOT_FOUND" });
        await expect(
            bound.resolve({
                countryCode: "DE",
                weight: 20,
                productId: "standardbrief",
                dimensions,
            }),
        ).rejects.toMatchObject({ code: "PORTO_PRODUCT_NOT_FOUND" });
    });

    it("ignores face height when thickness is omitted", async () => {
        const { bound } = provider();
        const catalog = products(resolvePortoDataPathForTests());
        const expected = formatThickness(
            catalog.standardbrief ?? {},
            "domestic",
            new Date().toISOString().slice(0, 10),
        );
        const porto = await bound.resolve({
            countryCode: "DE",
            weight: 20,
            dimensions: { length: 220, width: 110, height: 6 },
        });
        expect(porto.product.id).toBe("standardbrief");
        expectLiveFormat(porto, expected);
    });

    it("attaches the Swiss thickness surcharge only while the rule is live", async () => {
        const client = new PortoClient({
            data: resolvePortoDataPathForTests(),
            providers: { swisspost: {} },
        });
        const bound = client.provider("swisspost");
        const dimensions = { length: 220, width: 110, height: 25, thickness: 25 };
        const liveAt = new Date("2026-06-01T12:00:00Z");
        const swiss = products(resolvePortoDataPathForTests(), "swisspost").a_post_standardbrief;
        const liveMax = formatThickness(swiss ?? {}, "domestic", "2026-06-01");
        const nextMax = formatThickness(swiss ?? {}, "domestic", next);
        const omitted = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            asOf: liveAt,
        });
        expectLiveFormat(omitted, liveMax);
        expect(omitted.serviceIds).not.toContain("zuschlag_dicke");
        const before = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            dimensions,
            asOf: liveAt,
        });
        expect(before.serviceIds).toContain("zuschlag_dicke");
        const afterOmitted = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            asOf: nextAt,
        });
        expectLiveFormat(afterOmitted, nextMax);
        expect(afterOmitted.serviceIds).not.toContain("zuschlag_dicke");
        try {
            const after = await bound.resolve({
                countryCode: "CH",
                weight: 20,
                productId: "a_post_standardbrief",
                dimensions,
                asOf: nextAt,
            });
            expect(nextMax == null || 25 <= nextMax).toBe(true);
            expect(after.serviceIds).toContain("zuschlag_dicke");
        } catch (error) {
            expect(nextMax != null && 25 > nextMax).toBe(true);
            expect(error).toMatchObject({ code: "PORTO_PRODUCT_NOT_FOUND" });
        }
    });

    it("does not reuse a cached resolve across thickness", async () => {
        const client = new PortoClient({
            data: resolvePortoDataPathForTests(),
            providers: { swisspost: {} },
        });
        const bound = client.provider("swisspost");
        const liveAt = new Date("2026-06-01T12:00:00Z");
        const omitted = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            asOf: liveAt,
        });
        const thick = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            dimensions: { length: 220, width: 110, height: 25, thickness: 25 },
            asOf: liveAt,
        });
        expect(omitted.serviceIds).not.toContain("zuschlag_dicke");
        expect(thick.serviceIds).toContain("zuschlag_dicke");
    });

    it("picks dated international wire codes", () => {
        const dataPath = resolvePortoDataPathForTests();
        const loader = new PortoDataLoader(dataPath, {
            provider: "deutschepost",
        });
        const binding = new ExecutionBinding(loader);
        loader.providerDate = close;
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
            }),
        ).toBe(wireBase(dataPath, "grossbrief", "world", close));
        loader.providerDate = next;
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
            }),
        ).toBe(wireBase(dataPath, "grossbrief", "world", next));
        if (products(dataPath).midibrief) {
            expect(
                binding.resolveWireCode({
                    wire: "internetmarke",
                    productId: "midibrief",
                    zoneId: "world",
                }),
            ).toBe(wireBase(dataPath, "midibrief", "world", next));
        }
    });
});
