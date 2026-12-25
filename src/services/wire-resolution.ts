import { PortoError, PortoErrorCode } from "../errors.js";

export type WireCode = number | string;

export function resolveWireCode(input: {
    wireEdges: Record<
        string,
        Record<
            string,
            Record<
                string,
                {
                    base?: WireCode | null | Array<Record<string, unknown>>;
                    services?: Record<string, WireCode | Array<Record<string, unknown>>>;
                }
            >
        >
    >;
    strategy?: string | null;
    wire: string;
    productId: string;
    zoneId: string;
    serviceIds?: string[] | null;
    on?: string | null;
}): WireCode {
    const { wireEdges, strategy, wire, productId, zoneId, serviceIds, on } = input;

    const wireEntry = wireEdges[wire];
    if (!wireEntry) {
        throw new PortoError(
            `No wire edges for wire '${wire}'`,
            PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
            422,
            { wire, productId, zoneId },
            false,
        );
    }

    const productWire = wireEntry[productId];
    if (!productWire) {
        throw new PortoError(
            `No wire edge for product '${productId}' on wire '${wire}'`,
            PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
            422,
            { wire, productId, zoneId },
            false,
        );
    }

    const zoneEntry = productWire[zoneId];
    if (!zoneEntry || typeof zoneEntry !== "object") {
        throw new PortoError(
            `No wire edge for product '${productId}' in zone '${zoneId}'`,
            PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
            422,
            { wire, productId, zoneId },
            false,
        );
    }

    let wireCode: WireCode | null | undefined = undefined;
    if (strategy === "service" && serviceIds?.length) {
        const serviceMap = zoneEntry.services ?? {};
        for (const serviceId of serviceIds) {
            const candidate = wireOn(serviceMap[serviceId], on);
            if (candidate != null) {
                wireCode = candidate;
            }
        }
    }

    if (wireCode == null) {
        wireCode = wireOn(zoneEntry.base, on);
    }

    if (wireCode == null) {
        throw new PortoError(
            "Wire code missing for valid product/zone combination",
            PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
            422,
            {
                wire,
                productId,
                zoneId,
                serviceIds: serviceIds ?? [],
                strategy,
            },
            false,
        );
    }

    return wireCode;
}

function wireOn(raw: unknown, on?: string | null): WireCode | null {
    if (raw == null) return null;
    if (!Array.isArray(raw)) return raw as WireCode;
    for (const period of raw) {
        if (!period || typeof period !== "object") continue;
        const row = period as Record<string, unknown>;
        const start = (row.effective_from as string | null) ?? null;
        const end = (row.effective_to as string | null) ?? null;
        if (on) {
            if (start && on < start) continue;
            if (end && on >= end) continue;
        }
        const code = row.code;
        if (typeof code === "number" || typeof code === "string") return code;
    }
    return null;
}
