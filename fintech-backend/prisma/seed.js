require("dotenv/config");
const argon2 = require("argon2");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const hash = (p) => argon2.hash(p, { type: argon2.argon2id });

async function main() {
  // 1. Create or update Admin
  const email = (
    process.env.SEED_ADMIN_EMAIL ?? "admin@routepay.com"
  ).toLowerCase();

  const password = process.env.SEED_ADMIN_PASSWORD ?? "Admin@123";

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      passwordHash: await hash(password),
      role: "ADMIN",
    },
  });

  console.log(`Admin ready: ${email}`);

  // 2. Create notification source if it doesn't exist
  if (
    !(await prisma.notificationSource.findFirst({
      where: { channel: "EMAIL" },
    }))
  ) {
    await prisma.notificationSource.create({
      data: {
        channel: "EMAIL",
        name: "Primary mailbox",
      },
    });

    console.log("Notification source created.");
  }

  // 3. Create notification parser if it doesn't exist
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

    console.log("Notification parser created.");
  }

  // 4. Create demo merchant if enabled
  if (process.env.SEED_DEMO_MERCHANT === "true") {
    const demo = "demo@merchant.in";

    const existingUser = await prisma.user.findUnique({
      where: { email: demo },
    });

    const existingMerchant = await prisma.merchant.findUnique({
      where: { code: "DEMO" },
    });

    if (existingMerchant) {
      console.log("Demo merchant already exists. Skipping creation.");
    } else if (existingUser) {
      console.log(
        "Demo user already exists but is not linked to a DEMO merchant. Skipping creation.",
      );
    } else {
      await prisma.merchant.create({
        data: {
          code: "DEMO",
          name: "Demo Merchant",

          user: {
            create: {
              email: demo,
              passwordHash: await hash("12345678"),
              role: "MERCHANT",
            },
          },

          profile: {
            create: {
              businessName: "Demo Merchant",
            },
          },
        },
      });

      console.log("Demo merchant created: demo@merchant.in / 12345678");
    }
  }
}

// Run seed
main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
