import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/wrappers";
import { OrderService } from "@/lib/services/order";

type Ctx = { params: Promise<{ id: string }> };

// Uses updateStatusByStaff — no userId ownership filter, so staff can update
// orders belonging to any customer (fixes gap #5).
export const PATCH = withAuth(async (req: NextRequest, _authCtx, routeCtx: Ctx) => {
  const { id } = await routeCtx.params;
  const body = await req.json();

  if (typeof body.status !== "string") {
    return NextResponse.json({ error: "status required" }, { status: 400 });
  }

  try {
    const order = await OrderService.updateStatusByStaff(id, body.status);
    if (!order) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    return NextResponse.json(order);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "invalid request" },
      { status: 400 },
    );
  }
});
