const { Worker } = require("bullmq");
const { env, imapConfigured } = require("./config/env");
const { logger } = require("./lib/logger");
const { prisma } = require("./lib/prisma");
const { emailPollQueue, redisConnection } = require("./lib/queue");
const { processNotification } = require("./notifications/process");
const { pollMailbox } = require("./notifications/emailPoller");
const { resetExpiredQrUsageWindows } = require("./lib/qrUsage");
const { sweepStuckNotifications } = require("./notifications/sweeper");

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
  const workers = [notif];
  notif.on("error", (err) =>
    logger.error({ err: err.message }, "notification worker error"),
  );
  notif.on("failed", async (job, err) => {
    logger.error(
      { jobId: job?.id, err: err.message },
      "notification job failed",
    );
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
    const pollWorker = new Worker("email-poll", async () => pollMailbox(), {
      connection,
      concurrency: 1,
    });
    pollWorker.on("failed", (_j, err) =>
      logger.error({ err: err.message }, "mailbox poll failed"),
    );
    pollWorker.on("error", (err) =>
      logger.error({ err: err.message }, "mailbox poll worker error"),
    );
    workers.push(pollWorker);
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
  setInterval(
    () =>
      resetExpiredQrUsageWindows().catch((err) =>
        logger.error(err, "QR usage-window reset failed"),
      ),
    30_000,
  ).unref();

  const sweep = () =>
    sweepStuckNotifications().catch((err) =>
      logger.error(err, "stuck notification sweep failed"),
    );
  await sweep();
  setInterval(sweep, 60_000).unref();

  const shutdown = async () => {
    logger.info("Worker shutting down");
    await Promise.allSettled(workers.map((w) => w.close()));
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((e) => {
  logger.error(e);
  process.exit(1);
});
