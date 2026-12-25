/** Dated product format periods. */

import type { FormatPeriod, PortoProduct } from "../../data/entities/products.js";
import { PortoError, PortoErrorCode } from "../../errors.js";
import { raiseDataInvalid } from "../../errors/domains/data.js";
import { raiseTooHeavy } from "../../errors/domains/resolution.js";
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

export function formatMaxWeight(period: FormatPeriod | null): number | null {
    return period?.weight?.max ?? null;
}

export function fitsFormat(
    period: FormatPeriod | null,
    weight: number,
    dimensions?: Dimensions | null,
): boolean {
    if (!period) return true;
    if (period.weight?.max != null && weight > period.weight.max) return false;
    if (!dimensions) return true;
    const length = dimensions.length;
    const width = dimensions.width;
    const thickness = dimensions.thickness ?? dimensions.height;
    const facesFit =
        within(period.length, length) && within(period.width, width)
            ? true
            : within(period.length, width) && within(period.width, length);
    if (!facesFit) return false;
    if (!within(period.thickness, thickness)) return false;
    if (period.length_ratio && width > 0 && length / width < period.length_ratio) {
        if (!(length > 0 && width / length >= period.length_ratio)) return false;
    }
    return true;
}

export function rejectOutsideFormat(
    period: FormatPeriod | null,
    productId: string,
    weight: number,
    dimensions?: Dimensions | null,
): void {
    if (fitsFormat(period, weight, dimensions)) return;
    const limit = formatMaxWeight(period);
    if (limit != null && weight > limit) {
        raiseTooHeavy(`Weight ${weight}g exceeds format for ${productId}`, {
            weight,
            maxWeight: limit,
            statusCode: 422,
        });
    }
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
