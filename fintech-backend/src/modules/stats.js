const { Router } = require("express");
const { z } = require("zod");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../lib/prisma");
const {
  ah,
  dateRange,
  emptyToUndef,
  merchantIdOf,
  parse,
} = require("../common/http");

async function daily(from, to, merchantId) {
  const rows = await prisma.$queryRaw(Prisma.sql`
    SELECT date_trunc('day', "paidAt") AS day,
           COUNT(*) AS count,
           COUNT(*) FILTER (WHERE status = 'SUCCESS') AS success,
           COUNT(*) FILTER (WHERE status = 'FAILED') AS failed,
           COALESCE(SUM(amount) FILTER (WHERE status = 'SUCCESS'), 0) AS amount
    FROM "Transaction"
    WHERE "paidAt" >= ${from} AND "paidAt" <= ${to}
    ${merchantId ? Prisma.sql`AND "merchantId" = ${merchantId}` : Prisma.empty}
    GROUP BY 1 ORDER BY 1`);
  return rows.map((r) => ({
    date: r.day.toISOString().slice(0, 10),
    count: Number(r.count),
    success: Number(r.success),
    failed: Number(r.failed),
    amount: r.amount.toString(),
  }));
}

async function totals(merchantId, paidAt) {
  const where = { merchantId, paidAt };
  const [total, success, failed, sum] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.count({ where: { ...where, status: "SUCCESS" } }),
    prisma.transaction.count({ where: { ...where, status: "FAILED" } }),
    prisma.transaction.aggregate({
      where: { ...where, status: "SUCCESS" },
      _sum: { amount: true },
    }),
  ]);
  return {
    total,
    success,
    failed,
    collected: (sum._sum.amount ?? 0).toString(),
  };
}

function pickRate(rates, amount) {
  if (!Array.isArray(rates) || rates.length === 0) return null;
  const a = Number(amount);
  const applicable = rates
    .filter(
      (r) =>
        a >= Number(r.minimumAmount) &&
        (r.maximumAmount === null || a <= Number(r.maximumAmount)),
    )
    .sort((x, y) => new Date(y.activeFrom) - new Date(x.activeFrom));
  return applicable[0] ?? null;
}

function feeForRow(row) {
  if (row.fees !== null && row.fees !== undefined) {
    const f = Number(row.fees);
    if (f > 0) return f;
  }

  if (row.appliedRateType && row.appliedRateValue != null) {
    const baseFee =
      row.appliedRateType === "PERCENTAGE"
        ? (Number(row.amount) * Number(row.appliedRateValue)) / 100
        : Number(row.appliedRateValue);
    return baseFee;
  }

  const rate = pickRate(row.merchant?.rates, row.amount);
  if (!rate) return 0;
  const baseFee =
    rate.rateType === "PERCENTAGE"
      ? (Number(row.amount) * Number(rate.rateValue)) / 100
      : Number(rate.rateValue);
  return baseFee + (baseFee * Number(rate.taxRate ?? 0)) / 100;
}

const RATE_SELECT = {
  rateType: true,
  rateValue: true,
  minimumAmount: true,
  maximumAmount: true,
  taxRate: true,
  activeFrom: true,
};

const last30 = () => ({
  from: new Date(Date.now() - 29 * 864e5),
  to: new Date(),
});

const merchantDashboardRouter = Router();
merchantDashboardRouter.get(
  "/",
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const now = new Date();
    const todayFrom = new Date(now);
    todayFrom.setHours(0, 0, 0, 0);
    const r = last30();
    const [t, collectedAgg, todayAgg, recent, series, activity] =
      await Promise.all([
        totals(merchantId),
        prisma.transaction.aggregate({
          where: { merchantId, status: "SUCCESS" },
          _sum: { amount: true, fees: true },
        }),
        prisma.transaction.aggregate({
          where: {
            merchantId,
            status: "SUCCESS",
            paidAt: { gte: todayFrom, lte: now },
          },
          _sum: { amount: true },
        }),
        prisma.transaction.findMany({
          where: { merchantId },
          orderBy: { paidAt: "desc" },
          take: 10,
          select: {
            id: true,
            publicId: true,
            amount: true,
            status: true,
            payerName: true,
            payerVpa: true,
            upiRef: true,
            paidAt: true,
            fees: true,
            merchantQr: { select: { name: true } },
          },
        }),
        daily(r.from, r.to, merchantId),
        twoHourActivity(todayFrom, now, merchantId),
      ]);
    const collected = Number(collectedAgg._sum.amount ?? 0);
    const netCharges = Number(collectedAgg._sum.fees ?? 0);
    res.json({
      totals: {
        ...t,
        currentBalance: collected.toFixed(2),
        allTimeCollected: collected.toString(),
        todayCollected: (todayAgg._sum.amount ?? 0).toString(),
        averageCollected: t.success
          ? (collected / t.success).toFixed(2)
          : "0.00",
        netCharges: netCharges.toFixed(2),
        successRate: t.total ? ((t.success / t.total) * 100).toFixed(1) : "0.0",
      },
      recent,
      daily: series,
      activity,
    });
  }),
);

const adminDashboardRouter = Router();
const todayRange = () => {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  return { from, to: new Date() };
};

async function twoHourActivity(from, to, merchantId) {
  const rows = await prisma.$queryRaw(Prisma.sql`
    SELECT date_trunc('hour', "paidAt") - ((extract(hour FROM "paidAt")::int % 2) * interval '1 hour') AS bucket, COUNT(*) AS count
    FROM "Transaction" WHERE "paidAt" >= ${from} AND "paidAt" <= ${to}
    ${merchantId ? Prisma.sql`AND "merchantId" = ${merchantId}` : Prisma.empty}
    GROUP BY 1 ORDER BY 1`);
  return rows.map((r) => ({
    time: r.bucket.toISOString(),
    count: Number(r.count),
  }));
}

adminDashboardRouter.get(
  "/",
  ah(async (_req, res) => {
    const r = todayRange();
    const [t, allTime, recent, activity, chargeRows] = await Promise.all([
      totals(undefined, { gte: r.from, lte: r.to }),
      totals(),
      prisma.transaction.findMany({
        where: { paidAt: { gte: r.from, lte: r.to } },
        orderBy: { paidAt: "desc" },
        take: 10,
        select: {
          id: true,
          publicId: true,
          amount: true,
          status: true,
          paidAt: true,
          merchant: { select: { name: true } },
        },
      }),
      twoHourActivity(r.from, r.to),
      prisma.transaction.findMany({
        where: { paidAt: { gte: r.from, lte: r.to }, status: "SUCCESS" },
        select: {
          amount: true,
          fees: true,
          appliedRateType: true,
          appliedRateValue: true,
          merchant: {
            select: {
              rates: { select: RATE_SELECT },
            },
          },
        },
      }),
    ]);
    const average = t.success ? Number(t.collected) / t.success : 0;
    const netCharges = chargeRows.reduce((sum, row) => sum + feeForRow(row), 0);
    res.json({
      totals: {
        ...t,
        currentBalance: allTime.collected,
        allTimeCollected: allTime.collected,
        averageCollected: average.toFixed(2),
        netCharges: netCharges.toFixed(2),
        successRate: t.total ? ((t.success / t.total) * 100).toFixed(1) : "0.0",
      },
      recent,
      activity,
    });
  }),
);

const reportQuery = z.object({
  from: z.preprocess(emptyToUndef, z.string().optional()),
  to: z.preprocess(emptyToUndef, z.string().optional()),
  merchantId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
});

function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function reportRouter(scope) {
  const router = Router();
  const resolve = (req, q) =>
    scope === "merchant" ? merchantIdOf(req) : q.merchantId;

  router.get(
    "/summary",
    ah(async (req, res) => {
      const q = parse(reportQuery, req.query);
      const merchantId = resolve(req, q);
      const range = dateRange(q.from, q.to);
      const from = range?.gte ?? new Date(Date.now() - 29 * 864e5);
      const to = range?.lte ?? new Date();
      const [t, series] = await Promise.all([
        totals(merchantId, { gte: from, lte: to }),
        daily(from, to, merchantId),
      ]);
      let byMerchant;
      if (scope === "admin") {
        const g = await prisma.transaction.groupBy({
          by: ["merchantId"],
          where: { merchantId, paidAt: { gte: from, lte: to } },
          _count: { _all: true },
          _sum: { amount: true },
        });
        const names = await prisma.merchant.findMany({
          where: { id: { in: g.map((x) => x.merchantId) } },
          select: { id: true, name: true },
        });
        byMerchant = g.map((x) => ({
          merchantId: x.merchantId,
          name: names.find((n) => n.id === x.merchantId)?.name,
          count: x._count._all,
          amount: (x._sum.amount ?? 0).toString(),
        }));
      }
      res.json({ totals: t, daily: series, byMerchant });
    }),
  );

  router.get(
    "/export",
    ah(async (req, res) => {
      const q = parse(
        reportQuery.extend({
          status: z.preprocess(
            emptyToUndef,
            z.enum(["SUCCESS", "FAILED"]).optional(),
          ),
        }),
        req.query,
      );
      const rows = await prisma.transaction.findMany({
        where: {
          merchantId: resolve(req, q),
          status: q.status,
          paidAt: dateRange(q.from, q.to),
        },
        orderBy: { paidAt: "desc" },
        take: 50000,
        include: {
          merchant: {
            select: {
              name: true,
              rates: { select: RATE_SELECT },
            },
          },
          merchantQr: { select: { name: true } },
        },
      });
      const head = [
        "Transaction ID",
        "Merchant",
        "Amount",
        "Fees",
        "Final amount",
        "Status",
        "Payer name",
        "Payer UPI ID",
        "UPI reference",
        "QR",
        "Paid at (UTC)",
        "Source",
      ];
      const lines = rows.map((r) => {
        const gross = Number(r.amount);
        const fee = feeForRow(r);
        const final = Math.max(0, gross - fee).toFixed(2);
        return [
          r.publicId,
          r.merchant.name,
          r.amount.toString(),
          fee.toFixed(2),
          final,
          r.status,
          r.payerName,
          r.payerVpa,
          r.upiRef,
          r.merchantQr?.name,
          r.paidAt.toISOString(),
          r.firstChannel,
        ]
          .map(csvCell)
          .join(",");
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="transactions.csv"',
      );
      res.send([head.map(csvCell).join(","), ...lines].join("\r\n"));
    }),
  );
  return router;
}

const merchantReportsRouter = reportRouter("merchant");
const adminReportsRouter = reportRouter("admin");

module.exports = {
  merchantDashboardRouter,
  adminDashboardRouter,
  merchantReportsRouter,
  adminReportsRouter,
};
