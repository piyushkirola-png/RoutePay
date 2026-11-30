const { Prisma } = require("@prisma/client");
const { prisma } = require("../lib/prisma");
const { encrypt, sha256 } = require("../lib/crypto");
const { enqueueNotification } = require("../lib/queue");

// Stage 1-2: store the raw message (encrypted) and queue it. Idempotent per
// (source, external message id), so polling the same mailbox twice is harmless.
async function ingestRaw(i) {
  const body = i.body.slice(0, 50000);
  const rawHash = sha256(
    `${i.sender ?? ""}|${i.subject ?? ""}|${body.replace(/\s+/g, " ").trim()}`,
  );
  try {
    const n = await prisma.paymentNotification.create({
      data: {
        sourceId: i.sourceId,
        channel: i.channel,
        externalMessageId: i.externalMessageId,
        rawHash,
        rawPayload: encrypt(JSON.stringify({ subject: i.subject ?? "", body })),
        sender: i.sender?.slice(0, 250),
        receivedAt: i.receivedAt,
      },
    });
    await enqueueNotification(n.id);
    return "created";
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return "exists";
    throw e;
  }
}

module.exports = { ingestRaw };
