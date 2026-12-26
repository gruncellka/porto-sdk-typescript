import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ProductsLoader } from "../../src/data/entities/products.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

describe("ProductsLoader", () => {
    it("reads installed catalog rows", () => {
        const dataPath = resolvePortoDataPathForTests();
        const raw = JSON.parse(
            readFileSync(join(dataPath, "providers", "deutschepost", "products.json"), "utf8"),
        ) as { products: Array<{ id: string; envelope_ids?: string[] }> };
        const loader = new ProductsLoader(dataPath, new Map());
        loader.load(raw);
        expect(loader.getData()).toHaveLength(raw.products.length);
        const catalog = raw.products.find((row) => row.id === "standardbrief");
        expect(loader.getProduct("standardbrief")?.envelope_ids).toEqual(
            catalog?.envelope_ids ?? [],
        );
        expect(loader.getProduct("missing")).toBeUndefined();
        expect(loader.getAllProducts()).toHaveLength(raw.products.length);
    });
});
