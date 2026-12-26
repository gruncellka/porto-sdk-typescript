import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { normalizeResolutionGraph } from "../../src/data/graph-normalize.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

describe("normalizeResolutionGraph", () => {
    it("maps installed graph edges to links, marks, and wire", () => {
        const dataPath = resolvePortoDataPathForTests();
        const raw = JSON.parse(
            readFileSync(join(dataPath, "providers", "deutschepost", "graph.json"), "utf8"),
        ) as {
            edges: {
                products: Record<string, unknown>;
                marks: Record<string, unknown>;
                wire: Record<string, unknown>;
            };
            services?: string[];
            strategy?: string;
        };
        const graph = normalizeResolutionGraph(raw);
        expect(graph.links).toEqual(raw.edges.products);
        expect(graph.mark_edges).toEqual(raw.edges.marks);
        expect(graph.wire_edges).toEqual(raw.edges.wire);
        expect(graph.services).toEqual(raw.services ?? []);
        expect(graph.strategy).toBe(raw.strategy ?? null);
    });
});
