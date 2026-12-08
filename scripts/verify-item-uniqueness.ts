import assert from "node:assert/strict";
import { PrismaClient, Prisma, SiteType, StockGrade, MovementType } from "../src/generated/prisma/client";

const prisma = new PrismaClient();

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

async function main() {
  const companyA = await prisma.company.create({ data: { name: "Test Company A" } });
  const companyB = await prisma.company.create({ data: { name: "Test Company B" } });

  try {
    // 1. ItemVariant uniqueness: [companyId, code] (R3, R40)
    const itemA = await prisma.itemVariant.create({
      data: {
        companyId: companyA.id,
        code: "TMT-12MM-FE500D",
        name: "TMT 12mm Fe500D",
        category: "STEEL",
        baseUnit: "KG",
        hsnCode: "72142000",
        trackPiecesAndWeight: true,
        standardLengthM: new Prisma.Decimal("12.000"),
        minOffcutLengthM: new Prisma.Decimal("1.000"),
      },
    });

    await assert.rejects(
      () =>
        prisma.itemVariant.create({
          data: {
            companyId: companyA.id,
            code: "TMT-12MM-FE500D",
            name: "TMT 12mm Fe500D Duplicate",
            baseUnit: "KG",
          },
        }),
      isUniqueConstraintError,
      "Expected P2002 for duplicate item code in the same company"
    );

    const itemB = await prisma.itemVariant.create({
      data: {
        companyId: companyB.id,
        code: "TMT-12MM-FE500D",
        name: "TMT 12mm Fe500D (Company B)",
        baseUnit: "KG",
      },
    });
    assert.equal(itemB.code, "TMT-12MM-FE500D");

    // 2. ItemUnitConversion uniqueness: [companyId, itemId, unit] (R6)
    await prisma.itemUnitConversion.create({
      data: {
        companyId: companyA.id,
        itemId: itemA.id,
        unit: "NOS",
        factorToBase: new Prisma.Decimal("10.660000"),
      },
    });

    await assert.rejects(
      () =>
        prisma.itemUnitConversion.create({
          data: {
            companyId: companyA.id,
            itemId: itemA.id,
            unit: "NOS",
            factorToBase: new Prisma.Decimal("10.660000"),
          },
        }),
      isUniqueConstraintError,
      "Expected P2002 for duplicate unit conversion on the same item"
    );

    // 3. Site code uniqueness: [companyId, code]
    const siteA = await prisma.site.create({
      data: {
        companyId: companyA.id,
        code: "UK",
        name: "Ukkadam Yard",
        type: SiteType.YARD,
      },
    });

    await assert.rejects(
      () =>
        prisma.site.create({
          data: {
            companyId: companyA.id,
            code: "UK",
            name: "Ukkadam Yard Duplicate",
            type: SiteType.YARD,
          },
        }),
      isUniqueConstraintError,
      "Expected P2002 for duplicate site code in the same company"
    );

    // 4. StockBalance uniqueness: [companyId, itemId, siteId, grade] (R11, R35)
    await prisma.stockBalance.create({
      data: {
        companyId: companyA.id,
        itemId: itemA.id,
        siteId: siteA.id,
        grade: StockGrade.GOOD,
        quantity: new Prisma.Decimal("2132.000"),
        pieceCount: 200,
      },
    });

    await assert.rejects(
      () =>
        prisma.stockBalance.create({
          data: {
            companyId: companyA.id,
            itemId: itemA.id,
            siteId: siteA.id,
            grade: StockGrade.GOOD,
            quantity: new Prisma.Decimal("100.000"),
          },
        }),
      isUniqueConstraintError,
      "Expected P2002 for duplicate StockBalance per item/site/grade"
    );

    // 5. StockMovement idempotency: [companyId, sourceMovementRef] (R40)
    const roleA = await prisma.staffRole.create({
      data: { companyId: companyA.id, name: "YARD_SUPERVISOR" },
    });
    const userA = await prisma.user.create({
      data: {
        companyId: companyA.id,
        roleId: roleA.id,
        email: "murugan@kovaibuildmart.example",
        fullName: "Murugan Palanisamy",
        passwordHash: "hashed_secret",
      },
    });

    await prisma.stockMovement.create({
      data: {
        companyId: companyA.id,
        sourceMovementRef: "IMPORT-2026-ROW-1",
        itemId: itemA.id,
        siteId: siteA.id,
        grade: StockGrade.GOOD,
        movementType: MovementType.OPENING_STOCK,
        quantity: new Prisma.Decimal("2132.000"),
        pieceCount: 200,
        actorId: userA.id,
      },
    });

    await assert.rejects(
      () =>
        prisma.stockMovement.create({
          data: {
            companyId: companyA.id,
            sourceMovementRef: "IMPORT-2026-ROW-1",
            itemId: itemA.id,
            siteId: siteA.id,
            grade: StockGrade.GOOD,
            movementType: MovementType.OPENING_STOCK,
            quantity: new Prisma.Decimal("2132.000"),
            actorId: userA.id,
          },
        }),
      isUniqueConstraintError,
      "Expected P2002 for duplicate sourceMovementRef in the same company"
    );

    console.log("All tenant-scoped uniqueness checks passed.");
  } finally {
    await prisma.company.deleteMany({
      where: { id: { in: [companyA.id, companyB.id] } },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});