import { PortoError, PortoErrorCode } from "../errors.js";
import { raiseTooHeavy } from "../errors/domains/resolution.js";
import type { PortoResolver } from "./porto-resolver.js";
import type { Estimate, EstimateForProductInput } from "./product-estimates.js";
import type {
    FormatLimit,
    ListProductOptionsInput,
    ListProductsInput,
    ProductIndemnityOption,
    ProductOption,
} from "./product-option-types.js";
import { fitsFormat, pickFormat, rejectOutsideFormat } from "./resolution/format.js";
import { contains } from "./resolution/period.js";

function productAllowedForEnvelope(
    allowedEnvelopeIds: string[],
    envelopeId: string | null | undefined,
): boolean {
    if (!envelopeId) return true;
    const formatKey = envelopeId.trim().toUpperCase();
    if (!allowedEnvelopeIds.length) return true;
    return allowedEnvelopeIds.some((id) => id.toUpperCase() === formatKey);
}

function providerCurrency(resolver: PortoResolver): string {
    const graph = resolver.getGraph();
    const unit = graph.unit as { currency?: string } | undefined;
    return unit?.currency ?? "EUR";
}

function quoteCurrency(
    resolver: PortoResolver,
    pricing: { currency?: string | null } | null | undefined,
): string {
    const fromRow = pricing?.currency?.trim();
    if (fromRow) return fromRow.toUpperCase();
    return providerCurrency(resolver);
}

function indemnityFromFacts(
    indemnity: { tier: string; max_amount: number } | null | undefined,
): ProductIndemnityOption | null {
    if (!indemnity) return null;
    return { tier: indemnity.tier, maxAmount: indemnity.max_amount };
}

export function listProductOptions(
    resolver: PortoResolver,
    input: ListProductOptionsInput,
): ProductOption[] {
    return resolver.using(input.asOf, () => listProductOptionsAt(resolver, input));
}

function listProductOptionsAt(
    resolver: PortoResolver,
    input: ListProductOptionsInput,
): ProductOption[] {
    const zone = resolver.resolveZone(input.countryCode.trim().toUpperCase());
    const weightTierId = resolver.weightTierResolver.resolve(input.weight);
    if (!weightTierId) return [];

    const productResolver = resolver.productResolver;
    const providerId = resolver.providerId;
    const options: ProductOption[] = [];

    for (const product of resolver.listProducts()) {
        const constraints = resolver.getProductConstraints(product.id, zone.id);
        const allowed = (constraints.allowed_envelope_ids as string[]) ?? [];
        if (!productAllowedForEnvelope(allowed, input.envelopeId)) continue;
        if (!productResolver.isValidCombination(product.id, zone.id, weightTierId)) continue;
        if (!contains(resolver.providerDate, product.effective_from, product.effective_to)) {
            continue;
        }
        const period = pickFormat(product, zone.id, resolver.priceDate());
        if (!fitsFormat(period, input.weight)) continue;

        const pricing = resolver.getPriceByProductZoneWeightTier(product.id, zone.id, weightTierId);
        if (!pricing) continue;
        const facts = productResolver.candidateFacts(product, zone.id);
        const maxWeight = constraints.max_weight as number | null | undefined;

        options.push({
            id: product.id,
            providerId: providerId,
            name: product.name,
            allowedEnvelopeIds: allowed,
            markType: product.mark_type ?? null,
            tracking: product.tracking ?? null,
            maxWeight: maxWeight ?? null,
            format: publicFormat(period),
            indemnity: indemnityFromFacts(facts.indemnity),
            amount: pricing?.price ?? null,
            currency: quoteCurrency(resolver, pricing),
            deliveryHint: facts.delivery_hint ?? null,
            services: resolver.listServiceOptionsForProductZone(product.id, zone.id),
        });
    }

    return options;
}

export function listProviderProducts(
    resolver: PortoResolver,
    input: ListProductsInput = {},
): ProductOption[] {
    return resolver.using(input.asOf, () => listProviderProductsAt(resolver, input));
}

function listProviderProductsAt(
    resolver: PortoResolver,
    input: ListProductsInput,
): ProductOption[] {
    const zone = input.countryCode
        ? resolver.resolveZone(input.countryCode.trim().toUpperCase())
        : null;
    const on = resolver.priceDate();
    const rows: ProductOption[] = [];
    for (const product of resolver.listProducts()) {
        if (!contains(on, product.effective_from, product.effective_to)) continue;
        if (zone && !product.zones.includes(zone.id)) continue;
        const constraints = resolver.getProductConstraints(product.id, zone?.id);
        const period = zone ? pickFormat(product, zone.id, on) : null;
        rows.push({
            id: product.id,
            providerId: resolver.providerId,
            name: product.name,
            allowedEnvelopeIds: (constraints.allowed_envelope_ids as string[]) ?? [],
            markType: product.mark_type ?? null,
            tracking: product.tracking ?? null,
            maxWeight: (constraints.max_weight as number | null | undefined) ?? null,
            format: publicFormat(period),
            currency: providerCurrency(resolver),
            services: zone ? resolver.listServiceOptionsForProductZone(product.id, zone.id) : [],
        });
    }
    return rows;
}

function publicFormat(period: ReturnType<typeof pickFormat>): FormatLimit | null {
    if (!period) return null;
    return {
        length: period.length ?? null,
        width: period.width ?? null,
        thickness: period.thickness ?? null,
        weight: period.weight ?? null,
        lengthRatio: period.length_ratio ?? null,
    };
}

export function estimateForProduct(
    resolver: PortoResolver,
    input: EstimateForProductInput,
): Estimate {
    return resolver.using(input.asOf, () => estimateForProductAt(resolver, input));
}

function estimateForProductAt(resolver: PortoResolver, input: EstimateForProductInput): Estimate {
    const zone = resolver.resolveZone(input.countryCode.trim().toUpperCase());
    const weightTierId = resolver.weightTierResolver.resolve(input.weight);
    if (!weightTierId) {
        raiseTooHeavy(`Weight ${input.weight} does not match any weight tier`, {
            weight: input.weight,
            statusCode: 400,
        });
    }

    const product = resolver.getProduct(input.productId);
    if (!product) {
        throw new PortoError(
            `Unknown product: ${input.productId}`,
            PortoErrorCode.PORTO_DATA_NOT_FOUND,
            404,
        );
    }

    if (!resolver.productResolver.isValidCombination(product.id, zone.id, weightTierId)) {
        throw new PortoError(
            `Product ${input.productId} not valid for zone ${zone.id} and weight tier ${weightTierId}`,
            PortoErrorCode.PORTO_PRODUCT_NOT_FOUND,
            422,
        );
    }
    rejectOutsideFormat(
        pickFormat(product, zone.id, resolver.priceDate()),
        product.id,
        input.weight,
    );

    const pricing = resolver.getPriceByProductZoneWeightTier(product.id, zone.id, weightTierId);
    if (!pricing) {
        throw new PortoError(
            `No tariff for ${input.productId} / ${zone.id} / ${weightTierId}`,
            PortoErrorCode.PORTO_PRICE_NOT_FOUND,
            404,
        );
    }

    const facts = resolver.productResolver.candidateFacts(product, zone.id);
    return {
        productId: product.id,
        zoneId: zone.id,
        weightTierId: weightTierId,
        weight: input.weight,
        amount: pricing.price,
        currency: quoteCurrency(resolver, pricing),
        deliveryHint: facts.delivery_hint ?? null,
    };
}
