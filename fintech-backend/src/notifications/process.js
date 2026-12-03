const { randomBytes } = require("crypto");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../lib/prisma");
const { decrypt, sha256 } = require("../lib/crypto");
const { env } = require("../config/env");
const { audit } = require("../common/audit");
const { applyRules, safeTest } = require("./rules");
const { currentRoute } = require("../modules/routing");
const { claimQrUsage } = require("../lib/qrUsage");
const { pickRateForAmount } = require("../lib/rates");

const WEAK_WINDOW_MS = 5 * 60 * 1000;
const LINK_MATCH_WINDOW_MS = 30 * 60 * 1000;

function snapshotFee(rate, amount, status = "SUCCESS") {
  if (!rate || status !== "SUCCESS")
    return {
      appliedRateType: null,
      appliedRateValue: null,
      fees: new Prisma.Decimal(0),
    };
  const gross = new Prisma.Decimal(amount);
  const value = new Prisma.Decimal(rate.rateValue);
  const base =
    rate.rateType === "PERCENTAGE" ? gross.mul(value).div(100) : value;
  const tax = base.mul(new Prisma.Decimal(rate.taxRate ?? 0)).div(100);
  const fee = base.plus(tax).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    appliedRateType: rate.rateType,
    appliedRateValue: value,
    fees: fee,
  };
}

const publicId = () =>
  "TXN" +
  Date.now().toString(36).toUpperCase() +
  randomBytes(3).toString("hex").toUpperCase();

function finish(id, status, data = {}) {
  return prisma.paymentNotification.update({
    where: { id },
    data: { status, processedAt: new Date(), ...data },
  });
}

async function linkDuplicate(nid, existing, sourceId, x, reason, confidence) {
  const enrich = {};
  if (!existing.payerName && x.payerName) enrich.payerName = x.payerName;
  if (!existing.payerVpa && x.payerVpa)
    enrich.payerVpa = x.payerVpa.toLowerCase();
  if (Object.keys(enrich).length)
    await prisma.transaction.update({
      where: { id: existing.id },
      data: enrich,
    });
  await finish(nid, "DUPLICATE", {
    transaction: { connect: { id: existing.id } },
    paymentSource: { connect: { id: sourceId } },
    confidence,
    errorCode: null,
    errorMessage: null,
    matchDetail: { reason, transactionPublicId: existing.publicId },
  });
}

async function tryClaimPaymentLink(
  nid,
  source,
  x,
  amount,
  ts,
  reportedStatus,
  parser,
  base,
) {
  const candidates = await prisma.paymentLink.findMany({
    where: {
      paymentSourceId: source.id,
      amount,
      status: "PENDING",
      createdAt: {
        gte: new Date(ts.getTime() - LINK_MATCH_WINDOW_MS),
        lte: ts,
      },
      expiresAt: { gt: ts },
    },
    orderBy: { createdAt: "asc" },
    take: 5,
  });

  if (candidates.length === 0) return false;

  if (candidates.length > 1) {
    await finish(nid, "NEEDS_REVIEW", {
      ...base,
      amount,
      upiRef: x.upiRef,
      payerVpa: x.payerVpa?.toLowerCase(),
      payerName: x.payerName,
      txnTimestamp: ts,
      reportedStatus,
      paymentSource: { connect: { id: source.id } },
      errorCode: "AMBIGUOUS_PAYMENT_LINK",
      errorMessage:
        "Multiple open orders match this amount; cannot tell which order was paid",
      matchDetail: {
        candidateOrders: candidates.map((c) => c.orderId),
      },
    });
    return true;
  }

  const link = candidates[0];
  const dedupKey = sha256(
    `${source.id}|${x.upiRef?.toUpperCase() ?? link.orderId}`,
  );

  try {
    const txn = await prisma.$transaction(async (tx) => {
      const merchantRates = await tx.merchantRate.findMany({
        where: { merchantId: link.merchantId },
        orderBy: { minimumAmount: "asc" },
      });
      const merchantRate = pickRateForAmount(merchantRates, amount);
      const feeSnapshot = snapshotFee(merchantRate, amount, reportedStatus);
      const t = await tx.transaction.create({
        data: {
          publicId: publicId(),
          merchantId: link.merchantId,
          paymentSourceId: source.id,
          merchantQrId: link.merchantQrId,
          amount,
          status: reportedStatus,
          upiRef: x.upiRef,
          payerName: x.payerName,
          payerVpa: x.payerVpa?.toLowerCase(),
          paidAt: ts,
          firstChannel: parser.channel,
          ...feeSnapshot,
          dedupKey,
          dedupStrength: x.upiRef ? "HIGH" : "MEDIUM",
          attributionMethod: "SOURCE_EXCLUSIVE",
          attributionConfidence: "HIGH",
        },
      });
      if (reportedStatus === "SUCCESS") {
        await tx.paymentLink.update({
          where: { id: link.id },
          data: { status: "PAID", paidAt: ts, transactionId: t.id },
        });
      } else {
        await tx.transaction.update({
          where: { id: t.id },
          data: { paymentLinkId: null },
        });
      }
      if (reportedStatus === "SUCCESS") {
        await claimQrUsage(tx, link.merchantQrId, ts);
        const allocation = await tx.qRAllocation.findFirst({
          where: { merchantQrId: link.merchantQrId, status: "ACTIVE" },
        });
        if (allocation) {
          await tx.qRAllocation.update({
            where: { id: allocation.id },
            data: { txnCount: { increment: 1 } },
          });
          const fresh = await tx.qRAllocation.findUnique({
            where: { id: allocation.id },
          });
          if (fresh && fresh.txnCount >= fresh.maxTransactions) {
            await tx.qRAllocation.update({
              where: { id: fresh.id },
              data: { status: "EXHAUSTED" },
            });
          }
        }
      }
      await tx.paymentNotification.update({
        where: { id: nid },
        data: {
          ...base,
          amount,
          upiRef: x.upiRef,
          payerVpa: x.payerVpa?.toLowerCase(),
          payerName: x.payerName,
          txnTimestamp: ts,
          reportedStatus,
          receivingVpa: x.receivingVpa?.toLowerCase(),
          status: "MATCHED",
          transaction: { connect: { id: t.id } },
          paymentSource: { connect: { id: source.id } },
          confidence: "HIGH",
          matchDetail: {
            method: "PAYMENT_LINK",
            orderId: link.orderId,
          },
          processedAt: new Date(),
        },
      });
      return t;
    });
    await audit(null, {
      action: "TRANSACTION_CREATED",
      entityType: "Transaction",
      entityId: txn.id,
      merchantId: txn.merchantId,
      after: {
        publicId: txn.publicId,
        orderId: link.orderId,
        matchedVia: "PAYMENT_LINK",
        channel: parser.channel,
      },
    });
    return true;
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      const existing = await prisma.transaction.findUnique({
        where: { dedupKey },
      });
      if (existing) {
        await linkDuplicate(
          nid,
          existing,
          source.id,
          x,
          "Concurrent duplicate (payment link)",
          "HIGH",
        );
        return true;
      }

      const claimed = await prisma.paymentLink.findUnique({
        where: { id: link.id },
      });
      if (claimed && claimed.transactionId) {
        const t = await prisma.transaction.findUnique({
          where: { id: claimed.transactionId },
        });
        if (t) {
          await linkDuplicate(
            nid,
            t,
            source.id,
            x,
            "Payment link already paid by earlier message",
            "HIGH",
          );
          return true;
        }
      }
    }
    throw e;
  }
}

async function processNotification(id) {
  const n = await prisma.paymentNotification.findUnique({ where: { id } });
  if (!n || ["MATCHED", "DUPLICATE", "IGNORED"].includes(n.status)) return;
  await prisma.paymentNotification.update({
    where: { id },
    data: { status: "PROCESSING", attempts: { increment: 1 } },
  });

  let subject = "";
  let body = "";
  try {
    const p = JSON.parse(decrypt(n.rawPayload));
    subject = p.subject ?? "";
    body = p.body ?? "";
  } catch {
    await finish(id, "PARSE_FAILED", {
      errorCode: "DECRYPT_FAILED",
      errorMessage: "Stored message could not be read",
    });
    return;
  }

  const parsers = await prisma.notificationParser.findMany({
    where: { isActive: true, channel: n.channel },
    orderBy: [{ priority: "asc" }],
  });
  const parser = parsers.find(
    (p) =>
      safeTest(p.senderPattern, n.sender ?? "") &&
      (!p.subjectPattern || safeTest(p.subjectPattern, subject)),
  );
  if (!parser) {
    await finish(id, "PARSE_FAILED", {
      errorCode: "NO_PARSER",
      errorMessage: "No active parser matches this sender",
    });
    return;
  }
  const x = applyRules(parser.rules, `${subject}\n${body}`, n.receivedAt);
  const base = {
    parser: { connect: { id: parser.id } },
    bankProvider: parser.bankProvider,
    channel: parser.channel,
  };

  if (!x.isCredit) {
    await finish(id, "IGNORED", {
      ...base,
      matchDetail: { reason: "Not a credit alert" },
    });
    return;
  }
  if (!x.amount) {
    await finish(id, "PARSE_FAILED", {
      ...base,
      errorCode: "NO_AMOUNT",
      errorMessage: "Could not read an amount from this message",
    });
    return;
  }

  const ts = x.txnTimestamp ?? n.receivedAt;
  const reportedStatus = x.isFailure ? "FAILED" : "SUCCESS";
  const payerVpa = x.payerVpa?.toLowerCase();
  const amount = new Prisma.Decimal(x.amount);
  await prisma.paymentNotification.update({
    where: { id },
    data: {
      ...base,
      amount,
      upiRef: x.upiRef,
      payerVpa,
      payerName: x.payerName,
      txnTimestamp: ts,
      reportedStatus,
      receivingVpa: x.receivingVpa?.toLowerCase(),
    },
  });

  let source = x.receivingVpa
    ? await prisma.paymentSource.findUnique({
        where: { vpa: x.receivingVpa.toLowerCase() },
      })
    : null;
  if (!x.receivingVpa && x.receivingAccountLast4) {
    const accounts = await prisma.bankAccount.findMany({
      where: { status: "ACTIVE" },
      include: { sources: { where: { status: "ACTIVE" } } },
    });
    const accountsMatching = accounts.filter((a) =>
      a.accountLast4.endsWith(x.receivingAccountLast4),
    );
    const cands = accountsMatching.flatMap((a) => a.sources);
    if (cands.length > 1) {
      await finish(id, "NEEDS_REVIEW", {
        errorCode: "AMBIGUOUS_ACCOUNT",
        errorMessage:
          "More than one UPI ID exists on this account; the alert does not say which",
        matchDetail: { accountLast4: x.receivingAccountLast4 },
      });
      return;
    }
    source = cands[0] ?? null;
  }
  if (!source || source.status !== "ACTIVE") {
    await finish(id, "UNMATCHED", {
      errorCode: "SOURCE_NOT_FOUND",
      errorMessage:
        "The receiving account or UPI ID in this alert is not registered",
    });
    return;
  }

  const claimed = await tryClaimPaymentLink(
    id,
    source,
    x,
    amount,
    ts,
    reportedStatus,
    parser,
    base,
  );
  if (claimed) return;
  const payerKey = (payerVpa ?? x.payerName ?? "").toLowerCase();
  let dedupKey;
  let strength;
  if (x.upiRef) {
    dedupKey = sha256(`${source.id}|${x.upiRef.toUpperCase()}`);
    strength = "HIGH";
  } else {
    dedupKey = sha256(
      `${source.id}|${amount.toFixed(2)}|${payerKey}|${ts.toISOString().slice(0, 16)}`,
    );
    strength = "LOW";
  }
  const sameKey = await prisma.transaction.findUnique({ where: { dedupKey } });
  if (sameKey) {
    await linkDuplicate(
      id,
      sameKey,
      source.id,
      x,
      x.upiRef ? "Same UPI reference" : "Same amount, payer and minute",
      x.upiRef ? "HIGH" : "MEDIUM",
    );
    return;
  }
  if (!x.upiRef) {
    const near = await prisma.transaction.findMany({
      where: {
        paymentSourceId: source.id,
        amount,
        paidAt: {
          gte: new Date(ts.getTime() - WEAK_WINDOW_MS),
          lte: new Date(ts.getTime() + WEAK_WINDOW_MS),
        },
      },
    });
    if (near.length) {
      const same = near.filter(
        (c) =>
          payerKey &&
          [c.payerVpa, c.payerName].some((v) => v?.toLowerCase() === payerKey),
      );
      if (same.length === 1) {
        await linkDuplicate(
          id,
          same[0],
          source.id,
          x,
          "Same amount and payer within 5 minutes",
          "MEDIUM",
        );
        return;
      }
      if (!payerKey || near.some((c) => !c.payerVpa && !c.payerName)) {
        await finish(id, "NEEDS_REVIEW", {
          errorCode: "POSSIBLE_DUPLICATE",
          errorMessage:
            "No UPI reference and a similar payment already exists; cannot tell if this is the same payment",
          matchDetail: {
            similarTransactions: near.map((c) => c.publicId),
          },
        });
        return;
      }
    }
  }

  const links = await prisma.merchantPaymentSource.findMany({
    where: {
      paymentSourceId: source.id,
      validFrom: { lte: ts },
      OR: [{ validTo: null }, { validTo: { gte: ts } }],
    },
    select: { merchantId: true },
  });
  const merchantIds = [...new Set(links.map((l) => l.merchantId))];
  let merchantId;
  let method = "SOURCE_EXCLUSIVE";
  let conf = "HIGH";
  let qrId;
  let allocationId;

  if (merchantIds.length === 0) {
    await finish(id, "UNMATCHED", {
      paymentSource: { connect: { id: source.id } },
      errorCode: "NO_MERCHANT_LINK",
      errorMessage:
        "This UPI ID is not linked to any merchant for the payment time",
    });
    return;
  }
  if (merchantIds.length === 1) {
    merchantId = merchantIds[0];
    const route = await prisma.$transaction((tx) =>
      currentRoute(tx, merchantId, source.id, ts),
    );
    if (route) {
      allocationId = route.id;
      qrId = route.merchantQrId;
      method = "ALLOCATION_WINDOW";
    }
  } else {
    const grace = env.ALLOCATION_GRACE_SECONDS * 1000;
    const allocs = await prisma.qRAllocation.findMany({
      where: {
        merchantId: { in: merchantIds },
        allocatedAt: { lte: ts },
        expiresAt: { gte: new Date(ts.getTime() - grace) },
      },
    });
    const ms = [...new Set(allocs.map((a) => a.merchantId))];
    if (ms.length !== 1) {
      await finish(id, "NEEDS_REVIEW", {
        paymentSource: { connect: { id: source.id } },
        errorCode: "AMBIGUOUS_MERCHANT",
        errorMessage:
          "Several merchants share this UPI ID and the payment time does not point to one",
        matchDetail: { candidateMerchantIds: merchantIds },
      });
      return;
    }
    merchantId = ms[0];
    method = "ALLOCATION_WINDOW";
    conf = "MEDIUM";
    if (allocs.length === 1) {
      allocationId = allocs[0].id;
      qrId = allocs[0].merchantQrId;
    }
  }

  const detail = {
    method,
    qrAttributed: Boolean(qrId),
    merchantCandidates: merchantIds.length,
  };
  try {
    const txn = await prisma.$transaction(async (tx) => {
      const merchantRates = await tx.merchantRate.findMany({
        where: { merchantId },
        orderBy: { minimumAmount: "asc" },
      });
      const merchantRate = pickRateForAmount(merchantRates, amount);
      const feeSnapshot = snapshotFee(merchantRate, amount, reportedStatus);
      const t = await tx.transaction.create({
        data: {
          publicId: publicId(),
          merchantId,
          paymentSourceId: source.id,
          merchantQrId: qrId,
          qrAllocationId: allocationId,
          amount,
          status: reportedStatus,
          upiRef: x.upiRef,
          payerName: x.payerName,
          payerVpa,
          paidAt: ts,
          firstChannel: parser.channel,
          ...feeSnapshot,
          dedupKey,
          dedupStrength: strength,
          attributionMethod: method,
          attributionConfidence: conf,
        },
      });
      if (qrId && reportedStatus === "SUCCESS")
        await claimQrUsage(tx, qrId, ts);
      if (allocationId)
        await tx.qRAllocation.update({
          where: { id: allocationId },
          data: { txnCount: { increment: 1 } },
        });
      if (allocationId) {
        const allocation = await tx.qRAllocation.findUnique({
          where: { id: allocationId },
        });
        if (allocation && allocation.txnCount >= allocation.maxTransactions)
          await tx.qRAllocation.update({
            where: { id: allocationId },
            data: { status: "EXHAUSTED" },
          });
      }
      await tx.paymentNotification.update({
        where: { id },
        data: {
          status: "MATCHED",
          transaction: { connect: { id: t.id } },
          paymentSource: { connect: { id: source.id } },
          confidence: conf,
          matchDetail: detail,
          processedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      });
      return t;
    });
    await audit(null, {
      action: "TRANSACTION_CREATED",
      entityType: "Transaction",
      entityId: txn.id,
      merchantId: txn.merchantId,
      after: { publicId: txn.publicId, amount: x.amount, method, conf },
    });
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      const existing = await prisma.transaction.findUnique({
        where: { dedupKey },
      });
      if (existing) {
        await linkDuplicate(
          id,
          existing,
          source.id,
          x,
          "Concurrent duplicate",
          "HIGH",
        );
        return;
      }
    }
    throw e;
  }
}

module.exports = { processNotification };
