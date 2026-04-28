import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/wrappers";
import { OrderService } from "@/lib/services/order";

export const GET = withAuth(async (_req, _authCtx) => {
  const orders = await OrderService.listForKitchen();
  return NextResponse.json(orders);
});
