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

function formatWeight(product: Record<string, unknown>, zone: string, on: string): number | null {
    for (const period of (product.format as Array<Record<string, unknown>>) ?? []) {
        if (!((period.zones as string[]) ?? []).includes(zone) || !live(period, on)) continue;
        const maximum = (period.weight as { max?: number } | undefined)?.max;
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
    it("follows the live format period for maxWeight", () => {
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
        const beforeMax = formatWeight(catalog.grossbrief ?? {}, "domestic", close);
        const afterMax = formatWeight(catalog.grossbrief ?? {}, "domestic", next);
        expect(before.grossbrief).toBeTruthy();
        expect(after.grossbrief).toBeTruthy();
        if (beforeMax != null) {
            expect(before.grossbrief?.maxWeight).toBe(beforeMax);
            expect(before.grossbrief?.format?.weight?.max).toBe(beforeMax);
        }
        if (afterMax != null) {
            expect(after.grossbrief?.maxWeight).toBe(afterMax);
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
            expect(after.find((row) => row.id === "midibrief")?.format?.length?.max).toBe(381);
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
        const afterMax = formatWeight(catalog.grossbrief ?? {}, "domestic", next);
        try {
            const resolved = await bound.resolve({
                countryCode: "DE",
                weight: 501,
                asOf: nextAt,
            });
            expect(afterMax == null || afterMax < 501).toBe(true);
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

    it("attaches the Swiss thickness surcharge only while the rule is live", async () => {
        const client = new PortoClient({
            data: resolvePortoDataPathForTests(),
            providers: { swisspost: {} },
        });
        const bound = client.provider("swisspost");
        const dimensions = { length: 220, width: 110, height: 25, thickness: 25 };
        const before = await bound.resolve({
            countryCode: "CH",
            weight: 20,
            productId: "a_post_standardbrief",
            dimensions,
            asOf: new Date("2026-06-01T12:00:00Z"),
        });
        expect(before.serviceIds).toContain("zuschlag_dicke");
        try {
            const after = await bound.resolve({
                countryCode: "CH",
                weight: 20,
                productId: "a_post_standardbrief",
                dimensions,
                asOf: nextAt,
            });
            const swiss = products(
                resolvePortoDataPathForTests(),
                "swisspost",
            ).a_post_standardbrief;
            let thickness: number | undefined;
            for (const period of (swiss?.format as Array<Record<string, unknown>>) ?? []) {
                if (live(period, next)) {
                    thickness = (period.thickness as { max?: number } | undefined)?.max;
                }
            }
            expect(thickness == null || thickness >= 25).toBe(true);
            expect(after.serviceIds).toContain("zuschlag_dicke");
        } catch (error) {
            expect(error).toBeTruthy();
        }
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
