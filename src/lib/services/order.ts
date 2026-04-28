import { prisma } from "@/lib/prisma";

/** IST offset in minutes (+5:30) */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Slot capacity cap per the spec */
const SLOT_CAP = 20;

/** Kitchen opens 08:00 IST, closes 20:00 IST — slots every 15 minutes */
const SLOT_START_HOUR = 8;
const SLOT_END_HOUR = 20;

export class OrderService {
  static async listForUser(userId: string) {
    return prisma.order.findMany({
      where: { userId },
      include: { items: { include: { menuItem: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  static async create(args: {
    userId: string;
    items: Array<{ menuItemId: string; quantity: number }>;
    notes?: string;
    pickupTime?: string;
  }) {
    const { userId, items, notes, pickupTime } = args;

    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: items.map((i) => i.menuItemId) }, available: true },
    });

    const totalCents = items.reduce((sum, item) => {
      const m = menuItems.find((mi) => mi.id === item.menuItemId);
      if (!m) return sum;
      return sum + m.priceCents * item.quantity;
    }, 0);

    return prisma.order.create({
      data: {
        userId,
        notes,
        totalCents,
        pickupTime: pickupTime ? new Date(pickupTime) : undefined,
        items: {
          create: items.map((item) => {
            const m = menuItems.find((mi) => mi.id === item.menuItemId);
            return {
              menuItemId: item.menuItemId,
              quantity: item.quantity,
              unitPriceCents: m?.priceCents ?? 0,
            };
          }),
        },
      },
      include: { items: { include: { menuItem: true } } },
    });
  }

  static async byId(id: string, userId: string) {
    return prisma.order.findFirst({
      where: { id, userId },
      include: { items: { include: { menuItem: true } } },
    });
  }

  /** Update status for the order owner (customer-facing). */
  static async updateStatus(id: string, userId: string, status: string) {
    const allowed = new Set(["pending", "preparing", "ready", "picked_up", "abandoned"]);
    if (!allowed.has(status)) {
      throw new Error(`invalid status: ${status}`);
    }
    const order = await prisma.order.findFirst({ where: { id, userId } });
    if (!order) return null;
    return prisma.order.update({
      where: { id },
      data: { status },
      include: { items: { include: { menuItem: true } } },
    });
  }

  /**
   * Update status without userId ownership check — used by kitchen staff
   * who update orders belonging to other users (fixes gap #5).
   */
  static async updateStatusByStaff(id: string, status: string) {
    const allowed = new Set(["preparing", "ready", "picked_up", "abandoned"]);
    if (!allowed.has(status)) {
      throw new Error(`invalid status: ${status}`);
    }
    const order = await prisma.order.findFirst({ where: { id } });
    if (!order) return null;
    return prisma.order.update({
      where: { id },
      data: { status },
      include: { items: { include: { menuItem: true } }, user: true },
    });
  }

  /**
   * Atomic checkout flow:
   * 1. Verifies order is UNPAID and belongs to userId.
   * 2. Decrements stockCount only for items that have a finite stock,
   *    using a WHERE guard so that racing checkouts don't go below zero
   *    (fixes blocker #2).
   * 3. Marks paymentStatus = "PAID".
   */
  static async checkout(orderId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, userId },
        include: { items: true },
      });

      if (!order) throw new Error("order not found");
      if (order.paymentStatus === "PAID") throw new Error("order already paid");

      // Decrement stock for each item — guarded by WHERE stockCount >= quantity
      for (const item of order.items) {
        const menuItem = await tx.menuItem.findUnique({
          where: { id: item.menuItemId },
          select: { stockCount: true, name: true },
        });

        // null stockCount = unlimited; skip decrement
        if (menuItem?.stockCount == null) continue;

        const result = await tx.menuItem.updateMany({
          where: {
            id: item.menuItemId,
            stockCount: { gte: item.quantity },
          },
          data: { stockCount: { decrement: item.quantity } },
        });

        if (result.count === 0) {
          throw new Error(`sold out: ${menuItem.name}`);
        }
      }

      // Mark order as paid
      return tx.order.update({
        where: { id: orderId },
        data: { paymentStatus: "PAID" },
        include: { items: { include: { menuItem: true } } },
      });
    });
  }

  /**
   * Returns count of orders per pickup slot for a given date.
   * Date boundaries are computed in IST (+05:30) to avoid UTC midnight
   * mismatches (fixes gap #7).
   */
  static async listSlotCounts(date: string) {
    const startUtc = new Date(`${date}T00:00:00+05:30`);
    const endUtc = new Date(`${date}T23:59:59+05:30`);

    const orders = await prisma.order.findMany({
      where: {
        pickupTime: { gte: startUtc, lte: endUtc },
        paymentStatus: "PAID",
      },
      select: { pickupTime: true },
    });

    // Build full slot list for the day (08:00–20:00 IST, 15-min increments)
    const slots: { slot: Date; count: number; full: boolean }[] = [];
    const totalMinutes = (SLOT_END_HOUR - SLOT_START_HOUR) * 60;

    for (let m = 0; m < totalMinutes; m += 15) {
      const slotHour = SLOT_START_HOUR + Math.floor(m / 60);
      const slotMin = m % 60;
      // Store slot as UTC equivalent of IST time
      const slotUtc = new Date(
        `${date}T${String(slotHour).padStart(2, "0")}:${String(slotMin).padStart(2, "0")}:00+05:30`,
      );

      const count = orders.filter((o) => {
        if (!o.pickupTime) return false;
        return o.pickupTime.getTime() === slotUtc.getTime();
      }).length;

      slots.push({ slot: slotUtc, count, full: count >= SLOT_CAP });
    }

    return slots;
  }

  /**
   * Returns all paid, non-picked-up orders for the kitchen dashboard.
   * Includes user for customer name display (fixes blocker #3).
   */
  static async listForKitchen() {
    return prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
        status: { notIn: ["picked_up", "abandoned"] },
      },
      include: {
        items: { include: { menuItem: true } },
        user: true,
      },
      orderBy: { pickupTime: "asc" },
    });
  }

  static async remove(id: string, userId: string) {
    const order = await prisma.order.findFirst({ where: { id, userId } });
    if (!order) return null;
    return prisma.order.delete({ where: { id } });
  }
}
