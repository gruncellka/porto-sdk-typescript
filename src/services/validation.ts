/**
 * Letter Validation Service
 *
 * Implements SOLID principles:
 * - Single Responsibility: Handles letter validation only
 * - Open/Closed: Extensible via interfaces/protocols
 * - Dependency Inversion: Depends on abstractions (PortoResolver, DomainIds)
 *
 * Uses Zod for runtime validation matching Pydantic in Python SDK
 */

import type { DomainIds } from "../data/validator";
import type { EnvelopeSize } from "../envelopes/types";
import { PortoError, PortoErrorCode } from "../errors";
import { AddressSchema } from "../schemas/index";
import type { Address, ValidationResult } from "../types/index";
import type { AddressResolver } from "./address.js";
import type { PortoResolver } from "./porto-resolver.js";

export class LetterValidationService {
    constructor(
        private resolver: PortoResolver,
        private validator: DomainIds,
        private addressService: AddressResolver,
    ) {}

    async validateAddress(address: Address): Promise<ValidationResult> {
        const errors: string[] = [];
        const warnings: string[] = [];

        const addressResult = AddressSchema.safeParse(address);
        if (!addressResult.success) {
            errors.push(
                ...addressResult.error.issues.map((issue) => {
                    const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
                    return `${path}${issue.message}`;
                }),
            );
            return { isValid: false, errors, warnings };
        }

        return this.addressService.validate(address);
    }

    async validateFace(face: EnvelopeSize): Promise<ValidationResult> {
        const errors: string[] = [];
        const warnings: string[] = [];

        if (face.width < 1 || face.height < 1) {
            errors.push("Width and height must be positive");
        }

        if (face.width > 0 && face.height > 0) {
            const aspectRatio =
                Math.max(face.width, face.height) / Math.min(face.width, face.height);
            if (aspectRatio < 1.0 || aspectRatio > 2.0) {
                warnings.push(
                    `Unusual aspect ratio (${aspectRatio.toFixed(2)}); ` +
                        `many letter formats are typically 1.0-2.0`,
                );
            }
        }

        return { isValid: errors.length === 0, errors, warnings };
    }

    identifyCandidateProducts(face: EnvelopeSize, weight: number): string[] {
        const maxWeight = this.maxWeight();
        if (weight > maxWeight) {
            throw new PortoError(
                `Weight ${weight}g exceeds maximum ${maxWeight}g`,
                PortoErrorCode.PORTO_TOO_HEAVY,
                400,
                { weight, max_weight: maxWeight },
            );
        }
        const dimensionProducts = this.findProductsByDimensions(face.width, face.height);
        const weightProducts = this.findProductsByWeight(weight);
        const dimIds = new Set(dimensionProducts.map((product) => product.id));
        if (dimIds.size > 0) {
            const both = weightProducts.filter((product) => dimIds.has(product.id));
            return (both.length > 0 ? both : dimensionProducts).map((product) => product.id);
        }
        return weightProducts.map((product) => product.id);
    }

    private findProductsByDimensions(length: number, width: number) {
        const matching: ReturnType<PortoResolver["listProducts"]> = [];
        const products = this.resolver.listProducts();
        const dimensions = this.resolver.listDimensions();
        for (const dim of dimensions) {
            const size = (dim.size ?? {}) as Record<string, number>;
            const dimLength = size.width ?? 0;
            const dimWidth = size.height ?? 0;
            if (length <= dimLength && width <= dimWidth) {
                const dimId = dim.id as string | undefined;
                for (const product of products) {
                    if (
                        dimId &&
                        (product.envelope_ids ?? []).includes(dimId) &&
                        !matching.includes(product)
                    ) {
                        matching.push(product);
                    }
                }
            }
        }
        return matching;
    }

    private findProductsByWeight(weight: number) {
        const weightTierId = this.resolver.weightTierResolver.resolve(weight);
        if (!weightTierId) {
            return [];
        }
        const zones = this.resolver.listZones();
        return this.resolver
            .listProducts()
            .filter((product) =>
                zones.some((zone) =>
                    this.resolver.productResolver.isValidCombination(
                        product.id,
                        zone.id,
                        weightTierId,
                    ),
                ),
            );
    }

    private maxWeight(): number {
        const tiers = this.resolver.listWeightTiers();
        if (tiers.length === 0) {
            return 1000;
        }
        return Math.max(...tiers.map((tier) => tier.max_weight));
    }
}
