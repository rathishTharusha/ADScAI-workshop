import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/wrappers";
import { OrderService } from "@/lib/services/order";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth(async (req: NextRequest, authCtx, routeCtx: Ctx) => {
  const { id } = await routeCtx.params;

  try {
    const order = await OrderService.checkout(id, authCtx.userId);
    return NextResponse.json(order);
  } catch (e) {
    const message = e instanceof Error ? e.message : "checkout failed";
    const status =
      message === "order not found" ? 404
      : message === "order already paid" ? 409
      : 422; // sold out or other business error
    return NextResponse.json({ error: message }, { status });
  }
});
