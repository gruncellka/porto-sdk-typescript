import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { FEATURE_KINDS, SERVICE_KINDS } from "../../src/kinds.js";
import { resolvePortoDataPathForTests } from "../support/porto-data-path.js";

describe("kind literals match kinds.schema.json", () => {
    it("locks service and feature enums to the schema", () => {
        const schemaPath = join(resolvePortoDataPathForTests(), "schemas", "kinds.schema.json");
        const schema = JSON.parse(readFileSync(schemaPath, "utf-8")) as {
            definitions: {
                service_kind: { enum: string[] };
                feature_kind: { enum: string[] };
            };
        };
        const service = schema.definitions.service_kind.enum;
        const feature = schema.definitions.feature_kind.enum;
        expect(service.every((kind) => (SERVICE_KINDS as readonly string[]).includes(kind))).toBe(
            true,
        );
        expect(feature.every((kind) => (FEATURE_KINDS as readonly string[]).includes(kind))).toBe(
            true,
        );
        expect(SERVICE_KINDS.filter((kind) => !service.includes(kind))).toEqual(
            service.includes("thickness") ? [] : ["thickness"],
        );
        expect(FEATURE_KINDS.filter((kind) => !feature.includes(kind))).toEqual(
            feature.includes("thickness") ? [] : ["thickness"],
        );
        expect(SERVICE_KINDS.filter((kind) => service.includes(kind))).toEqual(service);
        expect(FEATURE_KINDS.filter((kind) => feature.includes(kind))).toEqual(feature);
    });
});
