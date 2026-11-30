const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { ah, emptyToUndef, pageSchema, parse } = require("../common/http");

const adminAuditRouter = Router();

adminAuditRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(
      pageSchema.extend({
        entityType: z.preprocess(emptyToUndef, z.string().optional()),
        merchantId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
      }),
      req.query,
    );
    const where = { entityType: q.entityType, merchantId: q.merchantId };
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

module.exports = { adminAuditRouter };
