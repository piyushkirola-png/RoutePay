const { Router } = require('express');
const { z } = require('zod');
const { Prisma } = require('@prisma/client');
const { prisma } = require('../lib/prisma');
const { ah, dateRange, emptyToUndef, merchantIdOf, parse } = require('../common/http');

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
    prisma.transaction.count({ where: { ...where, status: 'SUCCESS' } }),
    prisma.transaction.count({ where: { ...where, status: 'FAILED' } }),
    prisma.transaction.aggregate({ where: { ...where, status: 'SUCCESS' }, _sum: { amount: true } }),
  ]);
  return { total, success, failed, collected: (sum._sum.amount ?? 0).toString() };
}

const last30 = () => ({ from: new Date(Date.now() - 29 * 864e5), to: new Date() });

const merchantDashboardRouter = Router();
merchantDashboardRouter.get(
  '/',
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const r = last30();
    const [t, recent, series] = await Promise.all([
      totals(merchantId),
      prisma.transaction.findMany({
        where: { merchantId },
        orderBy: { paidAt: 'desc' },
        take: 8,
        select: { id: true, publicId: true, amount: true, status: true, payerName: true, payerVpa: true, paidAt: true },
      }),
      daily(r.from, r.to, merchantId),
    ]);
    res.json({ totals: t, recent, daily: series });
  }),
);

const adminDashboardRouter = Router();
adminDashboardRouter.get(
  '/',
  ah(async (_req, res) => {
    const r = last30();
    const [merchants, t, recent, series, qrTotal, qrActive, review] = await Promise.all([
      prisma.merchant.count(),
      totals(),
      prisma.transaction.findMany({
        orderBy: { paidAt: 'desc' },
        take: 8,
        select: { id: true, publicId: true, amount: true, status: true, paidAt: true, merchant: { select: { name: true } } },
      }),
      daily(r.from, r.to),
      prisma.merchantQR.count(),
      prisma.merchantQR.count({ where: { status: 'ACTIVE' } }),
      prisma.paymentNotification.count({ where: { status: { in: ['NEEDS_REVIEW', 'UNMATCHED', 'PARSE_FAILED'] } } }),
    ]);
    res.json({ merchants, totals: t, recent, daily: series, qr: { total: qrTotal, active: qrActive, inactive: qrTotal - qrActive }, notificationsNeedingAttention: review });
  }),
);

// ---- Reports (shared by both panels; merchant is always scoped from the token) ----
const reportQuery = z.object({
  from: z.preprocess(emptyToUndef, z.string().optional()),
  to: z.preprocess(emptyToUndef, z.string().optional()),
  merchantId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
});

function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // block spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}

function reportRouter(scope) {
  const router = Router();
  const resolve = (req, q) => (scope === 'merchant' ? merchantIdOf(req) : q.merchantId);

  router.get(
    '/summary',
    ah(async (req, res) => {
      const q = parse(reportQuery, req.query);
      const merchantId = resolve(req, q);
      const range = dateRange(q.from, q.to);
      const from = range?.gte ?? new Date(Date.now() - 29 * 864e5);
      const to = range?.lte ?? new Date();
      const [t, series] = await Promise.all([totals(merchantId, { gte: from, lte: to }), daily(from, to, merchantId)]);
      let byMerchant;
      if (scope === 'admin') {
        const g = await prisma.transaction.groupBy({
          by: ['merchantId'],
          where: { merchantId, paidAt: { gte: from, lte: to } },
          _count: { _all: true },
          _sum: { amount: true },
        });
        const names = await prisma.merchant.findMany({ where: { id: { in: g.map((x) => x.merchantId) } }, select: { id: true, name: true } });
        byMerchant = g.map((x) => ({ merchantId: x.merchantId, name: names.find((n) => n.id === x.merchantId)?.name, count: x._count._all, amount: (x._sum.amount ?? 0).toString() }));
      }
      res.json({ totals: t, daily: series, byMerchant });
    }),
  );

  router.get(
    '/export',
    ah(async (req, res) => {
      const q = parse(reportQuery.extend({ status: z.preprocess(emptyToUndef, z.enum(['SUCCESS', 'FAILED']).optional()) }), req.query);
      const rows = await prisma.transaction.findMany({
        where: { merchantId: resolve(req, q), status: q.status, paidAt: dateRange(q.from, q.to) },
        orderBy: { paidAt: 'desc' },
        take: 50000,
        include: { merchant: { select: { name: true } }, merchantQr: { select: { name: true } } },
      });
      const head = ['Transaction ID', 'Merchant', 'Amount', 'Status', 'Payer name', 'Payer UPI ID', 'UPI reference', 'QR', 'Paid at (UTC)', 'Source'];
      const lines = rows.map((r) =>
        [r.publicId, r.merchant.name, r.amount.toString(), r.status, r.payerName, r.payerVpa, r.upiRef, r.merchantQr?.name, r.paidAt.toISOString(), r.firstChannel].map(csvCell).join(','),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
      res.send([head.map(csvCell).join(','), ...lines].join('\r\n'));
    }),
  );
  return router;
}

const merchantReportsRouter = reportRouter('merchant');
const adminReportsRouter = reportRouter('admin');

module.exports = { merchantDashboardRouter, adminDashboardRouter, merchantReportsRouter, adminReportsRouter };