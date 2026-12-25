import { describe, expect, it } from "vitest";

import { ServicesLoader } from "../../src/data/entities/services.js";

describe("ServicesLoader dates", () => {
    it("keeps missing service dates empty", () => {
        const loader = new ServicesLoader("/tmp", new Map());
        loader.load({
            services: [{ id: "einschreiben", kind: "registered" }],
        });
        expect(loader.getService("einschreiben")?.effective_from).toBeNull();
        expect(loader.getService("einschreiben")?.effective_to).toBeNull();
    });
});
