const { Worker } = require("bullmq");
const { env, imapConfigured } = require("./config/env");
const { logger } = require("./lib/logger");
const { prisma } = require("./lib/prisma");
const { emailPollQueue, redisConnection } = require("./lib/queue");
const { processNotification } = require("./notifications/process");
const { pollMailbox } = require("./notifications/emailPoller");
const { resetExpiredQrUsageWindows } = require('./lib/qrUsage');

async function main() {
  const connection = redisConnection();

  const notif = new Worker(
    "notifications",
    async (job) => processNotification(job.data.id),
    {
      connection,
      concurrency: 5,
    },
  );
  notif.on("failed", async (job, err) => {
    logger.error(
      { jobId: job?.id, err: err.message },
      "notification job failed",
    );
    // After the last retry, surface it in Notification Monitoring instead of leaving it "processing".
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      await prisma.paymentNotification
        .update({
          where: { id: job.data.id },
          data: {
            status: "PARSE_FAILED",
            errorCode: "PROCESSING_ERROR",
            errorMessage: err.message.slice(0, 300),
            processedAt: new Date(),
          },
        })
        .catch(() => undefined);
    }
  });

  if (imapConfigured) {
    new Worker("email-poll", async () => pollMailbox(), {
      connection,
      concurrency: 1,
    }).on("failed", (_j, err) =>
      logger.error({ err: err.message }, "mailbox poll failed"),
    );
    await emailPollQueue.upsertJobScheduler(
      "mailbox-poll",
      { every: env.EMAIL_POLL_SECONDS * 1000 },
      { name: "poll" },
    );
    logger.info(`Mailbox polling every ${env.EMAIL_POLL_SECONDS}s`);
  } else {
    logger.warn(
      "IMAP_* not set: mailbox polling is OFF (no notifications will be fetched)",
    );
  }
  logger.info("Worker started");
  await resetExpiredQrUsageWindows();
  setInterval(() => resetExpiredQrUsageWindows().catch((err) => logger.error(err, 'QR usage-window reset failed')), 30_000).unref();
}

main().catch((e) => {
  logger.error(e);
  process.exit(1);
});
