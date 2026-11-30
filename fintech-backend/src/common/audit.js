const { prisma } = require("../lib/prisma");

const j = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

async function audit(req, e) {
  await prisma.auditLog.create({
    data: {
      actorType: req?.auth ? "USER" : "SYSTEM",
      actorId: req?.auth?.userId,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      merchantId: e.merchantId ?? undefined,
      before: j(e.before),
      after: j(e.after),
      ip: req?.ip,
      userAgent: req?.headers["user-agent"]?.slice(0, 250),
    },
  });
}

module.exports = { audit };
