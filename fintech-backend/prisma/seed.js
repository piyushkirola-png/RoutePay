require("dotenv/config");
const argon2 = require("argon2");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const hash = (p) => argon2.hash(p, { type: argon2.argon2id });

async function main() {
  const email = (
    process.env.SEED_ADMIN_EMAIL ?? "admin@RoutePay.local"
  ).toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe-Admin-123";
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash: await hash(password), role: "ADMIN" },
  });
  console.log(`Admin ready: ${email}`);

  if (
    !(await prisma.notificationSource.findFirst({
      where: { channel: "EMAIL" },
    }))
  ) {
    await prisma.notificationSource.create({
      data: { channel: "EMAIL", name: "Primary mailbox" },
    });
  }

  // SAMPLE parser: inactive on purpose. Edit it against a REAL alert from your bank,
  // use "Test parser" in the admin panel, then activate it.
  if (!(await prisma.notificationParser.findFirst())) {
    await prisma.notificationParser.create({
      data: {
        name: "Sample bank credit alert (edit me)",
        bankProvider: "Sample Bank",
        channel: "EMAIL",
        senderPattern: "alerts@yourbank\\.example",
        isActive: false,
        priority: 100,
        rules: {
          creditPattern: "credited|received",
          amountPattern: "(?:Rs\\.?|INR|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)",
          upiRefPattern:
            "(?:UPI\\s*Ref(?:erence)?\\s*(?:No\\.?|Number)?|RRN|UTR)\\s*[:\\-]?\\s*(\\d{9,18})",
          payerVpaPattern:
            "(?:from|by)\\s+(?:VPA\\s+)?([a-z0-9._-]+@[a-z0-9]+)",
          receivingAccountLast4Pattern:
            "(?:A/c|account)\\s*(?:no\\.?\\s*)?[xX*]+(\\d{4})",
        },
      },
    });
  }

  if (process.env.SEED_DEMO_MERCHANT === "true") {
    const demo = "demo@merchant.local";
    if (!(await prisma.user.findUnique({ where: { email: demo } }))) {
      await prisma.merchant.create({
        data: {
          code: "DEMO",
          name: "Demo Merchant",
          user: {
            create: {
              email: demo,
              passwordHash: await hash("Demo-Merchant-123"),
              role: "MERCHANT",
            },
          },
          profile: { create: { businessName: "Demo Merchant" } },
        },
      });
      console.log(
        "Demo merchant: demo@merchant.local / Demo-Merchant-123  (development only, delete before production)",
      );
    }
  }
}

main().finally(() => prisma.$disconnect());
