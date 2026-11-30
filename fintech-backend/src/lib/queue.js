const IORedis = require("ioredis");
const { Queue } = require("bullmq");
const { env } = require("../config/env");

const redisConnection = () =>
  new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

const connection = redisConnection();

const notificationQueue = new Queue("notifications", {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});

const emailPollQueue = new Queue("email-poll", {
  connection,
  defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
});

// BullMQ job ids may not contain ':'. First delivery uses the notification id so the
// same message can never be queued twice; reprocess gets a unique suffix.
async function enqueueNotification(id, reprocess = false) {
  await notificationQueue.add(
    "process",
    { id },
    { jobId: reprocess ? `${id}-${Date.now()}` : id },
  );
}

module.exports = {
  redisConnection,
  notificationQueue,
  emailPollQueue,
  enqueueNotification,
};
