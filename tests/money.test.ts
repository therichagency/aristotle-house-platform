import { test } from "node:test";
import assert from "node:assert/strict";
import { lineTotals, optionTotals } from "../src/lib/money";

test("spec example: AED 100,000 cost sold for 125,000 gives 25k GP, 25% markup, 20% margin", () => {
  const t = optionTotals([{ quantity: 1, days: 1, unitCost: "100000", markupPct: "25" }], { taxRatePct: 5 });
  assert.equal(t.cost, "100000.00");
  assert.equal(t.sell, "125000.00");
  assert.equal(t.grossProfit, "25000.00");
  assert.equal(t.markupPct, "25.00");
  assert.equal(t.marginPct, "20.00");
  assert.equal(t.tax, "6250.00");
  assert.equal(t.total, "131250.00");
});

test("no float drift: 0.1 + 0.2 style values", () => {
  const t = optionTotals([
    { quantity: "3", days: "1", unitCost: "0.10", markupPct: "0" },
    { quantity: "1", days: "1", unitCost: "0.20", markupPct: "0" },
  ], { taxRatePct: 0 });
  assert.equal(t.cost, "0.50");
});

test("rounding is half-up per line", () => {
  const l = lineTotals({ quantity: "1", days: "1", unitCost: "10.005", markupPct: "0" });
  assert.equal(l.cost.toFixed(2), "10.01");
  const m = lineTotals({ quantity: "1", days: "1", unitCost: "33.33", markupPct: "15" });
  assert.equal(m.sell.toFixed(2), "38.33"); // 38.3295 -> 38.33
});

test("pass-through carries no markup, fees carry no cost", () => {
  const t = optionTotals([
    { quantity: 1, days: 1, unitCost: "10000", markupPct: "30", isPassThrough: true },
    { quantity: 1, days: 1, unitCost: "5000", markupPct: "0", isFee: true },
  ], { taxRatePct: 5 });
  assert.equal(t.cost, "10000.00");
  assert.equal(t.sell, "15000.00");
  assert.equal(t.grossProfit, "5000.00");
  assert.equal(t.passThrough, "10000.00");
  assert.equal(t.marginExPassThroughPct, "100.00");
});

test("discount reduces sell and margin; tax follows discounted sell", () => {
  const t = optionTotals([{ quantity: 1, days: 1, unitCost: "100000", markupPct: "25" }], { taxRatePct: 5, discountPct: 10 });
  assert.equal(t.discount, "12500.00");
  assert.equal(t.sell, "112500.00");
  assert.equal(t.grossProfit, "12500.00");
  assert.equal(t.tax, "5625.00");
});
