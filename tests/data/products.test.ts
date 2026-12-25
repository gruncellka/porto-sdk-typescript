import { describe, expect, it } from "vitest";

import { ProductsLoader } from "../../src/data/entities/products.js";

describe("ProductsLoader", () => {
    it("reads catalog rows", () => {
        const loader = new ProductsLoader("/tmp", new Map());
        loader.load({
            products: [
                {
                    id: "grossbrief",
                    name: "Grossbrief",
                    zones: ["domestic"],
                    envelope_ids: ["C5"],
                },
                { id: "plain", name: "Plain" },
            ],
        });
        expect(loader.getData()).toHaveLength(2);
        const gross = loader.getProduct("grossbrief");
        expect(gross?.envelope_ids).toEqual(["C5"]);
        expect(loader.getProduct("plain")?.id).toBe("plain");
        expect(loader.getAllProducts()).toHaveLength(2);
    });
});
