/** Dated product format periods. */

import type { FormatPeriod, PortoProduct } from "../../data/entities/products.js";
import { PortoError, PortoErrorCode } from "../../errors.js";
import { raiseDataInvalid } from "../../errors/domains/data.js";
import type { Dimensions } from "../../types/index.js";
import { contains } from "./period.js";

export function pickFormat(
    product: PortoProduct,
    zoneId: string,
    on: string | null | undefined,
): FormatPeriod | null {
    const hits = product.format.filter(
        (period) =>
            period.zones.includes(zoneId) &&
            contains(on, period.effective_from, period.effective_to),
    );
    if (hits.length > 1) {
        raiseDataInvalid(`Overlapping format periods for ${product.id}`, {
            details: { productId: product.id, zoneId },
        });
    }
    return hits[0] ?? null;
}

export function fitsFormat(
    period: FormatPeriod | null,
    weight: number,
    dimensions?: Dimensions | null,
): boolean {
    void weight;
    if (!period || !dimensions || dimensions.thickness == null) return true;
    return within(period.thickness, dimensions.thickness);
}

export function rejectOutsideFormat(
    period: FormatPeriod | null,
    productId: string,
    weight: number,
    dimensions?: Dimensions | null,
): void {
    if (fitsFormat(period, weight, dimensions)) return;
    throw new PortoError(
        `Pack exceeds format for ${productId}`,
        PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
        422,
        { productId, weight },
        false,
    );
}

function within(bound: { min?: number; max?: number } | undefined, value: number): boolean {
    if (bound?.min != null && value < bound.min) return false;
    return !(bound?.max != null && value > bound.max);
}
