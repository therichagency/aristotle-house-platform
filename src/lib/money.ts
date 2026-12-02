import Decimal from "decimal.js";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export type Num = string | number | Decimal;
export const D = (v: Num | null | undefined) => new Decimal(v == null || v === "" ? 0 : v);
/** Round half-up to 2 decimals. Every money value we store passes through here. */
export const r2 = (v: Num) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const toMoney = (v: Num) => r2(v).toFixed(2);

export type LineInput = {
  quantity: Num; days: Num; unitCost: Num; overtimeCost?: Num; markupPct: Num;
  isPassThrough?: boolean; isFee?: boolean; isTaxable?: boolean;
};

export function lineTotals(l: LineInput) {
  // agency fee lines are sell-only: unitCost is the fee, cost is zero
  const base = D(l.unitCost).mul(D(l.quantity)).mul(D(l.days)).add(D(l.overtimeCost ?? 0));
  if (l.isFee) {
    const sell = r2(base);
    return { cost: new Decimal(0), sell };
  }
  const cost = r2(base);
  const markup = l.isPassThrough ? D(0) : D(l.markupPct);
  const sell = r2(cost.mul(D(1).add(markup.div(100))));
  return { cost, sell };
}

export type OptionTotals = {
  cost: string; sellBeforeDiscount: string; discount: string; contingency: string; sell: string;
  tax: string; total: string; grossProfit: string; marginPct: string; markupPct: string;
  passThrough: string; fees: string; marginExPassThroughPct: string;
  byCategory: { category: string; cost: string; sell: string }[];
};

export function optionTotals(lines: LineInput[] & { category?: string }[], opts: {
  discountPct?: Num; contingencyPct?: Num; taxRatePct: Num;
}): OptionTotals {
  let cost = D(0), sell = D(0), taxableSell = D(0), passCost = D(0), passSell = D(0), fees = D(0);
  const cats = new Map<string, { cost: Decimal; sell: Decimal }>();
  for (const l of lines as (LineInput & { category?: string })[]) {
    const t = lineTotals(l);
    cost = cost.add(t.cost); sell = sell.add(t.sell);
    if (l.isTaxable !== false) taxableSell = taxableSell.add(t.sell);
    if (l.isPassThrough) { passCost = passCost.add(t.cost); passSell = passSell.add(t.sell); }
    if (l.isFee) fees = fees.add(t.sell);
    const k = l.category ?? "Other";
    const c = cats.get(k) ?? { cost: D(0), sell: D(0) };
    cats.set(k, { cost: c.cost.add(t.cost), sell: c.sell.add(t.sell) });
  }
  // contingency is a cost buffer, sold at cost (protects margin, not added as profit)
  const contingency = r2(cost.mul(D(opts.contingencyPct ?? 0).div(100)));
  const discount = r2(sell.mul(D(opts.discountPct ?? 0).div(100)));
  const finalSell = sell.sub(discount).add(contingency);
  const totalCost = cost.add(contingency);
  // taxable share keeps its proportion after discount
  const taxBase = sell.isZero() ? D(0) : taxableSell.sub(r2(taxableSell.mul(D(opts.discountPct ?? 0).div(100)))).add(contingency);
  const tax = r2(taxBase.mul(D(opts.taxRatePct).div(100)));
  const gp = finalSell.sub(totalCost);
  const pct = (a: Decimal, b: Decimal) => (b.isZero() ? "0.00" : a.div(b).mul(100).toDecimalPlaces(2).toFixed(2));
  const exPassSell = finalSell.sub(passSell);
  const exPassGp = exPassSell.sub(totalCost.sub(passCost));
  return {
    cost: toMoney(totalCost), sellBeforeDiscount: toMoney(sell), discount: toMoney(discount),
    contingency: toMoney(contingency), sell: toMoney(finalSell), tax: toMoney(tax),
    total: toMoney(finalSell.add(tax)), grossProfit: toMoney(gp), marginPct: pct(gp, finalSell),
    markupPct: pct(gp, totalCost), passThrough: toMoney(passSell), fees: toMoney(fees),
    marginExPassThroughPct: pct(exPassGp, exPassSell),
    byCategory: [...cats.entries()].map(([category, v]) => ({ category, cost: toMoney(v.cost), sell: toMoney(v.sell) })),
  };
}

export function formatMoney(v: Num, currency = "AED", decimals = 0) {
  const n = D(v).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const [i, f] = n.abs().toFixed(decimals).split(".");
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n.isNeg() ? "-" : ""}${currency} ${grouped}${f ? "." + f : ""}`;
}
