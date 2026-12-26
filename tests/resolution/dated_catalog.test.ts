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

function wireCode(raw: unknown, on: string): unknown {
    if (!Array.isArray(raw)) return raw;
    for (const period of raw as Array<Record<string, unknown>>) {
        if (live(period, on)) return period.code;
    }
    return null;
}

function wireEntry(
    path: string,
    productId: string,
    zoneId: string,
): { base?: unknown; services?: Record<string, unknown> } {
    const graph = readJson(path, "providers", "deutschepost", "graph.json");
    const edges = (graph.edges ?? graph) as Record<string, unknown>;
    const wire = ((edges.wire as Record<string, unknown>)?.internetmarke ?? {}) as Record<
        string,
        Record<string, { base?: unknown; services?: Record<string, unknown> }>
    >;
    return wire[productId]?.[zoneId] ?? {};
}

function wireBase(path: string, productId: string, zoneId: string, on: string): unknown {
    return wireCode(wireEntry(path, productId, zoneId).base, on);
}

function wireService(
    path: string,
    productId: string,
    zoneId: string,
    serviceId: string,
    on: string,
): unknown {
    return wireCode(wireEntry(path, productId, zoneId).services?.[serviceId], on);
}

describe("dated catalog", () => {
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
        expect(before.grossbrief).toBeTruthy();
        expect(after.grossbrief).toBeTruthy();
        if (after.grossbrief?.maxWeight !== before.grossbrief?.maxWeight) {
            expect(before.grossbrief?.maxWeight).toBe(500);
            expect(after.grossbrief?.maxWeight).toBe(1000);
        }
        expect(catalog.grossbrief).toBeTruthy();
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
        loader.providerDate = close;
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
                serviceIds: ["einschreiben"],
            }),
        ).toBe(wireService(dataPath, "grossbrief", "world", "einschreiben", close));
        loader.providerDate = next;
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
                serviceIds: ["einschreiben"],
            }),
        ).toBe(wireService(dataPath, "grossbrief", "world", "einschreiben", next));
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
