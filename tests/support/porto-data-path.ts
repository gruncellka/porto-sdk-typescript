import { resolvePortoDataRoot } from "../../scripts/lib/resolve-porto-data-root.mjs";

/** Installed `@gruncellka/porto-data`, or explicit `PORTO_DATA_PATH`. */
export function resolvePortoDataPathForTests(): string {
    return resolvePortoDataRoot({
        marker: "metadata.json",
        label: "porto-data-path",
    });
}

/** Local catalog identity work can leave checksums stale; tests load data, not integrity. */
export const testLoaderOptions = {
    verifyChecksums: false,
    strictMode: false,
} as const;
