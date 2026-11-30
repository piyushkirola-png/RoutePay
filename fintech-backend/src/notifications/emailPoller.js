const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const { prisma } = require("../lib/prisma");
const { env, imapConfigured } = require("../config/env");
const { logger } = require("../lib/logger");
const { ingestRaw } = require("./ingest");

const htmlToText = (h) =>
  h
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ");

function mailboxFor(source) {
  // EMAIL channel → default IMAP_* credentials
  if (source.channel === "EMAIL") {
    if (!imapConfigured) return null;
    return {
      host: env.IMAP_HOST,
      port: env.IMAP_PORT,
      secure: env.IMAP_SECURE,
      user: env.IMAP_USER,
      pass: env.IMAP_PASS,
    };
  }
  // SMS channel → SMS_IMAP_* credentials (second mailbox)
  if (!env.SMS_IMAP_HOST || !env.SMS_IMAP_USER || !env.SMS_IMAP_PASS)
    return null;
  return {
    host: env.SMS_IMAP_HOST,
    port: env.SMS_IMAP_PORT,
    secure: env.SMS_IMAP_SECURE,
    user: env.SMS_IMAP_USER,
    pass: env.SMS_IMAP_PASS,
  };
}

async function pollSource(source) {
  const cfg = mailboxFor(source);
  if (!cfg) {
    logger.debug(
      { source: source.name, channel: source.channel },
      "mailbox not configured, skipping",
    );
    return;
  }

  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const last = source.syncCursor ? Number(source.syncCursor) : 0;
      const found =
        last > 0
          ? await client.search({ uid: `${last + 1}:*` }, { uid: true })
          : await client.search(
              { since: new Date(Date.now() - env.EMAIL_BACKFILL_DAYS * 864e5) },
              { uid: true },
            );
      const uids = (found || []).filter((u) => u > last).sort((a, b) => a - b);

      let max = last;
      let created = 0;
      for (const uid of uids) {
        const msg = await client.fetchOne(
          String(uid),
          { source: true },
          { uid: true },
        );
        if (msg && msg.source) {
          const mail = await simpleParser(msg.source);
          const body =
            mail.text ||
            (typeof mail.html === "string" ? htmlToText(mail.html) : "");
          const r = await ingestRaw({
            sourceId: source.id,
            channel: source.channel,
            externalMessageId: mail.messageId ?? `uid-${uid}`,
            sender: mail.from?.text,
            subject: mail.subject,
            body,
            receivedAt: mail.date ?? new Date(),
          });
          if (r === "created") created++;
        }
        max = uid;
      }
      await prisma.notificationSource.update({
        where: { id: source.id },
        data: {
          syncCursor: String(max),
          lastSyncAt: new Date(),
          lastError: null,
        },
      });
      if (created)
        logger.info(
          { created, source: source.name, channel: source.channel },
          "mailbox poll ingested messages",
        );
    } finally {
      lock.release();
    }
  } catch (e) {
    await prisma.notificationSource.update({
      where: { id: source.id },
      data: { lastError: String(e.message).slice(0, 300) },
    });
    throw e;
  } finally {
    await client.logout().catch(() => undefined);
  }
}

// Polls every active NotificationSource (EMAIL and SMS channels).
async function pollMailbox() {
  const sources = await prisma.notificationSource.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });

  if (sources.length === 0) return;

  // Run polls sequentially to keep logs readable; volume is low.
  for (const s of sources) {
    try {
      await pollSource({
        id: s.id,
        channel: s.channel,
        name: s.name,
        syncCursor: s.syncCursor,
      });
    } catch (e) {
      logger.error(
        { err: e.message, source: s.name, channel: s.channel },
        "source poll failed (continuing with next source)",
      );
    }
  }
}

module.exports = { pollMailbox };
