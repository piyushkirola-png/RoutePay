const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { ah, emptyToUndef, merchantIdOf, parse } = require("../common/http");
const { audit } = require("../common/audit");

const merchantProfileRouter = Router();

merchantProfileRouter.get(
  "/",
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const m = await prisma.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      select: { code: true, name: true, profile: true },
    });
    res.json(m);
  }),
);

merchantProfileRouter.put(
  "/",
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const opt = (s) => z.preprocess(emptyToUndef, s.optional());
    const b = parse(
      z.object({
        businessName: z.string().min(2).max(120),
        businessEmail: opt(z.string().email()),
        contactNumber: opt(z.string().max(30)),
        address: opt(z.string().max(300)),
      }),
      req.body,
    );
    const row = await prisma.businessProfile.update({
      where: { merchantId },
      data: b,
    });
    await audit(req, {
      action: "BUSINESS_PROFILE_UPDATED",
      entityType: "BusinessProfile",
      entityId: row.id,
      merchantId,
      after: b,
    });
    res.json(row);
  }),
);

module.exports = { merchantProfileRouter };
