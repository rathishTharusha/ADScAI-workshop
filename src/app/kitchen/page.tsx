import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { OrderService } from "@/lib/services/order";
import { KitchenClient } from "./_components/kitchen-client";

export const dynamic = "force-dynamic";

export default async function KitchenPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    redirect("/login");
  }

  const orders = await OrderService.listForKitchen();
  
  // Convert dates to ISO strings before passing to client component to avoid serialization errors
  const serializedOrders = orders.map((o) => ({
    ...o,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    pickupTime: o.pickupTime ? o.pickupTime.toISOString() : null,
  }));

  return (
    <section>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "2rem", margin: "0 0 0.4rem" }}>Kitchen Dashboard</h1>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "1rem" }}>
          Manage incoming Click & Collect orders.
        </p>
      </div>
      <KitchenClient initialOrders={serializedOrders} />
    </section>
  );
}
