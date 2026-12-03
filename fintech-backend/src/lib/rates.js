const { AppError } = require("../common/errors");

const DEC = (v) => Number(v);

function rangesOverlap(aMin, aMax, bMin, bMax) {
  const aHi = aMax === null || aMax === undefined ? Infinity : DEC(aMax);
  const bHi = bMax === null || bMax === undefined ? Infinity : DEC(bMax);
  return DEC(aMin) <= bHi && DEC(bMin) <= aHi;
}

function assertNoOverlap(existingRates, candidate, excludeId) {
  for (const r of existingRates) {
    if (excludeId && r.id === excludeId) continue;
    if (
      rangesOverlap(
        candidate.minimumAmount,
        candidate.maximumAmount,
        r.minimumAmount,
        r.maximumAmount,
      )
    ) {
      const fmt = (lo, hi) =>
        `₹${Number(lo).toFixed(2)} – ${hi == null ? "∞" : `₹${Number(hi).toFixed(2)}`}`;
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `Rate slab ${fmt(candidate.minimumAmount, candidate.maximumAmount)} overlaps existing slab ${fmt(r.minimumAmount, r.maximumAmount)}`,
        { minimumAmount: ["Overlaps an existing slab"] },
      );
    }
  }
}

function pickRateForAmount(rates, amount) {
  const a = DEC(amount);
  return (
    (rates ?? []).find((r) => {
      const lo = DEC(r.minimumAmount);
      const hi = r.maximumAmount == null ? Infinity : DEC(r.maximumAmount);
      return a >= lo && a <= hi;
    }) ?? null
  );
}

function assertRateCoverage(rates, amount, merchantName) {
  if (!rates || rates.length === 0) {
    throw new AppError(
      409,
      "RATE_NOT_CONFIGURED",
      `A merchant rate must be configured before payment links can be created. Ask an administrator to set a rate for ${merchantName ?? "this merchant"}.`,
    );
  }
  const hit = pickRateForAmount(rates, amount);
  if (!hit) {
    throw new AppError(
      400,
      "RATE_NOT_CONFIGURED",
      `No rate slab is configured for ₹${DEC(amount).toFixed(2)} for this merchant. Ask an administrator to add a covering slab.`,
      { amount: ["No matching rate slab"] },
    );
  }
  return hit;
}

function computeFees(slab, amount) {
  const gross = DEC(amount);
  const base =
    slab.rateType === "PERCENTAGE"
      ? (gross * DEC(slab.rateValue)) / 100
      : DEC(slab.rateValue);
  const tax = (base * DEC(slab.taxRate ?? 0)) / 100;
  const total = base + tax;
  return {
    base: Number(base.toFixed(2)),
    tax: Number(tax.toFixed(2)),
    total: Number(total.toFixed(2)),
  };
}

module.exports = {
  rangesOverlap,
  assertNoOverlap,
  pickRateForAmount,
  assertRateCoverage,
  computeFees,
};
