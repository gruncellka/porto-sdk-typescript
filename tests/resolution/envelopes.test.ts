import { describe, expect, it } from "vitest";

import { PortoClient } from "../../src/client.js";
import { PortoDataLoader } from "../../src/data/loader.js";
import { resolvePortoDataPathForTests, testLoaderOptions } from "../support/porto-data-path.js";

const dataPath = resolvePortoDataPathForTests();

function catalog() {
    return new PortoDataLoader(dataPath, { provider: "deutschepost", ...testLoaderOptions });
}

describe("EnvelopeResolverService", () => {
    it("identifies envelope format identity", async () => {
        const client = new PortoClient({ data: dataPath });
        const envelope = catalog().getEnvelope("C5");
        const result = await client.envelopes.identify({
            format: "C5",
            weight: 20,
        });

        expect(result.format).toBe("C5");
        expect(result.width).toBe(envelope?.width);
        expect(result.height).toBe(envelope?.height);
        expect(result.resolutionWeight).toBe(20);
    });

    it("uses face width and height when format is not provided", async () => {
        const client = new PortoClient({ data: dataPath });
        const result = await client.envelopes.identify({
            width: 120,
            height: 160,
            weight: 18,
        });

        expect(result.format).toBeNull();
        expect(result.resolutionWeight).toBe(18);
    });

    it("rejects mixed format and explicit face size", async () => {
        const client = new PortoClient({ data: dataPath });
        await expect(
            client.envelopes.identify({
                format: "DL",
                width: 220,
                height: 110,
                weight: 20,
            }),
        ).rejects.toThrow("Use either --format OR --width --height, not both.");
    });

    it("loads supported formats from envelope catalog", async () => {
        const client = new PortoClient({ data: dataPath });
        const envelope = catalog().getEnvelope("B4");
        const supported = client.envelopes.list().map((row) => row.id);
        expect(supported).toContain("B4");
        const result = await client.envelopes.identify({ format: "B4", weight: 200 });
        expect(result.width).toBe(envelope?.width);
        expect(result.height).toBe(envelope?.height);
    });
});
