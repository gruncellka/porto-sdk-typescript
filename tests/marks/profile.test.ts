import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MarksLoader } from "../../src/data/entities/marks.js";
import { PortoDataLoader } from "../../src/data/loader.js";
import { resolveMarkProfileId } from "../../src/services/mark-resolution.js";
import { resolvePortoDataPathForTests, testLoaderOptions } from "../support/porto-data-path.js";

const dataPath = resolvePortoDataPathForTests();

describe("mark resolution", () => {
    it("overrides profile when registered service selected", () => {
        const loader = new PortoDataLoader(dataPath, {
            provider: "deutschepost",
            ...testLoaderOptions,
        });
        const markEdges = loader.resolutionGraph.mark_edges;
        const domestic = markEdges.domestic;
        expect(
            resolveMarkProfileId({
                markEdges,
                zoneId: "domestic",
                serviceIds: ["einschreiben"],
                defaultProfileId: domestic.profile,
            }),
        ).toBe(domestic.services?.einschreiben);
    });
});

describe("MarksLoader calibrations", () => {
    it("loads installed mark_profile layout tokens and by_mark_profile sizes", () => {
        const raw = JSON.parse(
            readFileSync(join(dataPath, "providers", "deutschepost", "marks.json"), "utf8"),
        ) as {
            calibrations: Array<{
                wire: string;
                mark_profile: string;
                by_mark_profile?: Record<string, { width_mm: number }>;
                label_canvas?: { width_mm: number };
            }>;
        };
        const loader = new MarksLoader(dataPath, new Map());
        loader.load(raw);
        const franking = raw.calibrations.find((row) => row.mark_profile === "FRANKING_ZONE");
        const address = raw.calibrations.find((row) => row.mark_profile === "ADDRESS_ZONE");
        expect(
            loader.getCalibrationAssetSize({
                wire: "internetmarke",
                mark_profile: "FRANKING_ZONE",
                mark_profile_id: "domestic",
            })?.width_mm,
        ).toBe(franking?.by_mark_profile?.domestic.width_mm);
        expect(
            loader.getCalibrationAssetSize({
                wire: "internetmarke",
                mark_profile: "ADDRESS_ZONE",
            })?.width_mm,
        ).toBe(address?.label_canvas?.width_mm);
    });
});
