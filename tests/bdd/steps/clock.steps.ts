import { Given, Then, When } from "@cucumber/cucumber";
import { expect } from "expect";
import {
    type Period,
    contains,
    pick,
    providerDate,
} from "../../../src/services/resolution/period.js";
import { bddContext as context } from "./bdd-context.js";

When("the provider date of {string} in {string} is read", (instant: string, zone: string) => {
    context.providerDate = providerDate(new Date(instant), zone);
});

Then("the provider date is {string}", (expected: string) => {
    expect(context.providerDate).toBe(expected);
});

Given("the reference instant is {string}", (instant: string) => {
    context.asOf = new Date(instant);
});

Given("the system timezone is {string}", (timezone: string) => {
    process.env.TZ = timezone;
});

Then("the resolved amount is {int}", (amount: number) => {
    expect(context.porto?.amount).toBe(amount);
});

Then("the resolution is rejected", () => {
    expect(context.resolutionError).toBeTruthy();
});

Given("a service is open from {string}", (start: string) => {
    context.serviceFrom = start;
    context.serviceTo = undefined;
    context.servicePrices = [];
});

Given("a service is available from {string} until {string}", (start: string, end: string) => {
    context.serviceFrom = start;
    context.serviceTo = end;
    context.servicePrices = [];
});

Given(
    "a service price of {int} runs from {string} until {string}",
    (amount: number, start: string, end: string) => {
        context.servicePrices = context.servicePrices ?? [];
        context.servicePrices.push({ amount, effective_from: start, effective_to: end });
    },
);

Given("a service price of {int} runs from {string}", (amount: number, start: string) => {
    context.servicePrices = context.servicePrices ?? [];
    context.servicePrices.push({ amount, effective_from: start, effective_to: null });
});

When("the service is read on {string}", (day: string) => {
    context.serviceOpen = contains(day, context.serviceFrom, context.serviceTo);
    const chosen = pick((context.servicePrices ?? []) as Period[], day);
    context.serviceAmount = chosen ? chosen.amount : undefined;
});

Then("the service is available", () => {
    expect(context.serviceOpen).toBe(true);
});

Then("the service is not available", () => {
    expect(context.serviceOpen).toBe(false);
});

Then("the service amount is {int}", (amount: number) => {
    expect(context.serviceAmount).toBe(amount);
});
