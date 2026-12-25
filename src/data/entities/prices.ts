/**
 * Prices Entity Loader
 *
 * Handles loading and querying prices entity.
 */

import { type Period, pick } from "../../services/resolution/period.js";
import { BaseEntityLoader, type EntityData } from "./base";

export interface PortoPricing {
    product_id: string;
    zone: string;
    weight_tier: string;
    price: number; // cents - current active price
    /** ISO 4217 from price row or file unit; null → provider graph default */
    currency: string | null;
    effective_from: string | null;
    effective_to: string | null;
    periods: Period[];
}

export class PricesLoader extends BaseEntityLoader {
    private prices: PortoPricing[] = [];
    private servicePrices: Map<string, Period[]> = new Map();
    private zonedServiceIds = new Set<string>();

    private servicePriceKey(serviceId: string, zoneId: string | null): string {
        return `${serviceId}\0${zoneId ?? ""}`;
    }

    private ingestServicePriceRow(sp: Record<string, unknown>): void {
        const serviceId = sp.service_id as string | undefined;
        const priceEntries = (sp.price as Array<Record<string, unknown>>) ?? [];
        if (!serviceId || priceEntries.length === 0) return;
        const zone = typeof sp.zone === "string" && sp.zone ? sp.zone : null;
        this.servicePrices.set(this.servicePriceKey(serviceId, zone), readPeriods(priceEntries));
        if (zone) this.zonedServiceIds.add(serviceId);
    }

    load(data: EntityData): void {
        /**
         * Transform prices JSON to PortoPricing objects
         *
         * Extracts current active price from price array (first entry).
         * Currency: row override → file unit → null (caller uses provider default).
         */
        const productPricesData = data.prices?.product_prices || data.product_prices || [];
        const fileUnit = (data.unit ?? data.prices?.unit) as { currency?: string } | undefined;
        const fileCurrency =
            typeof fileUnit?.currency === "string" && fileUnit.currency.trim()
                ? fileUnit.currency.trim().toUpperCase()
                : null;
        this.prices = [];

        for (const pp of productPricesData) {
            const periods = readPeriods(pp.price || []);
            const first = periods[0] ?? { amount: 0, effective_from: null, effective_to: null };
            const rowCurrency =
                typeof pp.currency === "string" && pp.currency.trim()
                    ? String(pp.currency).trim().toUpperCase()
                    : null;

            this.prices.push({
                product_id: pp.product_id,
                zone: pp.zone,
                weight_tier: pp.weight_tier,
                price: first.amount,
                currency: rowCurrency ?? fileCurrency,
                effective_from: first.effective_from,
                effective_to: first.effective_to,
                periods,
            });
        }

        // Load service_prices keyed by catalog service id and optional zone
        const servicePricesData = data.prices?.service_prices || [];
        this.servicePrices.clear();
        this.zonedServiceIds.clear();
        for (const sp of servicePricesData) {
            this.ingestServicePriceRow(sp);
        }
    }

    getData(): PortoPricing[] {
        /** Get all prices */
        return this.prices;
    }

    /**
     * Get pricing for product, zone, and weight_tier combination
     *
     * Returns the current active price.
     */
    getPricing(
        productId: string,
        zoneId: string,
        weightTier: string,
        on?: string | null,
    ): PortoPricing | null {
        const found =
            this.prices.find(
                (p) =>
                    p.product_id === productId && p.zone === zoneId && p.weight_tier === weightTier,
            ) || null;
        if (!found) return null;
        if (!on) return found;
        const chosen = pick(found.periods, on);
        if (!chosen) return null;
        return {
            ...found,
            price: chosen.amount,
            effective_from: chosen.effective_from,
            effective_to: chosen.effective_to,
        };
    }

    getPricesForProduct(productId: string): PortoPricing[] {
        /** Get all prices for a product */
        return this.prices.filter((p) => p.product_id === productId);
    }

    getPricesForZone(zoneId: string): PortoPricing[] {
        /** Get all prices for a zone */
        return this.prices.filter((p) => p.zone === zoneId);
    }

    /**
     * Get price for a service by catalog id.
     * Zoned rows require zoneId. Unzoned rows apply regardless of zone.
     * Returns amount in cents, or null if not found.
     */
    getServicePrice(serviceId: string, zoneId?: string | null, on?: string | null): number | null {
        const periods = this.zonedServiceIds.has(serviceId)
            ? zoneId
                ? this.servicePrices.get(this.servicePriceKey(serviceId, zoneId))
                : undefined
            : this.servicePrices.get(this.servicePriceKey(serviceId, null));
        if (!periods) return null;
        if (!on) return periods[0]?.amount ?? null;
        const chosen = pick(periods, on);
        return chosen ? chosen.amount : null;
    }

    loadServicePrices(data: EntityData): void {
        for (const sp of (data.service_prices as Array<Record<string, unknown>>) ?? []) {
            this.ingestServicePriceRow(sp);
        }
    }
}

function readPeriods(entries: Array<Record<string, unknown>>): Period[] {
    return entries.map((item) => ({
        amount: typeof item.amount === "number" ? item.amount : Number(item.price || 0),
        effective_from: item.effective_from != null ? String(item.effective_from) : null,
        effective_to: item.effective_to != null ? String(item.effective_to) : null,
    }));
}
