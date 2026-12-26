import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ServicesLoader } from "../../src/data/entities/services.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

describe("ServicesLoader dates", () => {
    it("reads installed catalog service dates", () => {
        const dataPath = resolvePortoDataPathForTests();
        const raw = JSON.parse(
            readFileSync(join(dataPath, "providers", "deutschepost", "services.json"), "utf8"),
        ) as {
            services: Array<{
                id: string;
                effective_from?: string;
                effective_to?: string;
                product_ids?: string[];
            }>;
        };
        const loader = new ServicesLoader(dataPath, new Map());
        loader.load({});
        expect(loader.getData()).toHaveLength(0);
        loader.load(raw);
        expect(loader.getData()).toHaveLength(raw.services.length);
        for (const item of raw.services) {
            expect(loader.getService(item.id)?.effective_from).toBe(item.effective_from ?? null);
            expect(loader.getService(item.id)?.effective_to).toBe(item.effective_to ?? null);
        }
        expect(loader.getService("missing")).toBeNull();
        expect(
            loader
                .getServicesForProduct("standardbrief")
                .map((row) => row.id)
                .sort(),
        ).toEqual(
            loader
                .getAllServices()
                .filter(
                    (row) =>
                        row.product_ids.length === 0 || row.product_ids.includes("standardbrief"),
                )
                .map((row) => row.id)
                .sort(),
        );
        expect(loader.getServicesForZone("world").some((row) => row.id === "einschreiben")).toBe(
            true,
        );
        expect(
            loader.getServicesForZone("world").some((row) => row.id === "einschreiben_einwurf"),
        ).toBe(false);
    });
});
