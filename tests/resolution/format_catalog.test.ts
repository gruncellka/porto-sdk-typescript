import { describe, expect, it } from "vitest";

import { PortoClient } from "../../src/client.js";
import { PortoDataLoader } from "../../src/data/loader.js";
import { ExecutionBinding } from "../../src/services/execution-binding.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

function provider() {
    const client = new PortoClient({
        data: resolvePortoDataPathForTests(),
        providers: { deutschepost: {} },
    });
    return { client, bound: client.provider("deutschepost") };
}

describe("dated format catalog", () => {
    it("follows the live format period for maxWeight", () => {
        const { bound } = provider();
        const before = Object.fromEntries(
            bound
                .options({
                    countryCode: "DE",
                    weight: 500,
                    asOf: new Date("2026-12-31T12:00:00Z"),
                })
                .map((row) => [row.id, row]),
        );
        const after = Object.fromEntries(
            bound
                .options({
                    countryCode: "DE",
                    weight: 500,
                    asOf: new Date("2027-01-01T12:00:00Z"),
                })
                .map((row) => [row.id, row]),
        );
        expect(before.grossbrief?.maxWeight).toBe(500);
        expect(after.grossbrief?.maxWeight).toBe(1000);
        expect(before.grossbrief?.format?.weight?.max).toBe(500);
    });

    it("lists products without a weight ladder", () => {
        const { bound } = provider();
        const before = bound
            .products({ asOf: new Date("2026-12-31T12:00:00Z") })
            .map((row) => row.id);
        const after = bound.products({
            countryCode: "FR",
            asOf: new Date("2027-01-01T12:00:00Z"),
        });
        expect(before).not.toContain("midibrief");
        expect(after.map((row) => row.id)).toContain("midibrief");
        expect(after.find((row) => row.id === "midibrief")?.format?.length?.max).toBe(381);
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

    it("returns structured candidates for 501 g after 2027", async () => {
        const { bound } = provider();
        await expect(
            bound.resolve({
                countryCode: "DE",
                weight: 501,
                asOf: new Date("2027-01-01T12:00:00Z"),
            }),
        ).rejects.toMatchObject({ code: "PORTO_PRODUCT_AMBIGUOUS" });
        try {
            await bound.resolve({
                countryCode: "DE",
                weight: 501,
                asOf: new Date("2027-01-01T12:00:00Z"),
            });
        } catch (error) {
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
        await expect(
            bound.resolve({
                countryCode: "CH",
                weight: 20,
                productId: "a_post_standardbrief",
                dimensions,
                asOf: new Date("2027-01-01T12:00:00Z"),
            }),
        ).rejects.toBeTruthy();
    });

    it("picks dated international wire codes", () => {
        const loader = new PortoDataLoader(resolvePortoDataPathForTests(), {
            provider: "deutschepost",
        });
        const binding = new ExecutionBinding(loader);
        loader.providerDate = "2026-12-31";
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
            }),
        ).toBe(10051);
        loader.providerDate = "2027-01-01";
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "grossbrief",
                zoneId: "world",
            }),
        ).toBe(10071);
        expect(
            binding.resolveWireCode({
                wire: "internetmarke",
                productId: "midibrief",
                zoneId: "world",
            }),
        ).toBe(10051);
    });
});
