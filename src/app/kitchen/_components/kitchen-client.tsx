"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Order = {
  id: string;
  status: string;
  paymentStatus: string;
  pickupTime: string | null;
  notes: string | null;
  createdAt: string;
  user: {
    name: string;
    email: string;
  };
  items: Array<{
    id: string;
    quantity: number;
    menuItem: {
      name: string;
    };
  }>;
};

function formatTime(isoString: string) {
  return new Date(isoString).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function badgeClass(status: string) {
  const s = status.toLowerCase();
  if (s === "pending") return "badge badge-pending";
  if (s === "preparing") return "badge badge-preparing";
  if (s === "ready") return "badge badge-ready";
  return "badge";
}

export function KitchenClient({ initialOrders }: { initialOrders: Order[] }) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function updateStatus(id: string, status: string) {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/kitchen/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const updated = await res.json();
        setOrders((prev) =>
          prev
            .map((o) => (o.id === id ? { ...o, status: updated.status } : o))
            .filter((o) => o.status !== "picked_up" && o.status !== "abandoned")
        );
        router.refresh();
      } else {
        const body = await res.json().catch(() => ({}));
        alert(body.error || "Failed to update status");
      }
    } catch (e) {
      alert("Something went wrong");
    } finally {
      setUpdatingId(null);
    }
  }

  // Group by pickupTime slot
  const bySlot = useMemo(() => {
    const groups: Record<string, Order[]> = {};
    for (const order of orders) {
      const slotLabel = order.pickupTime ? formatTime(order.pickupTime) : "ASAP (No slot)";
      if (!groups[slotLabel]) groups[slotLabel] = [];
      groups[slotLabel].push(order);
    }
    return groups;
  }, [orders]);

  if (orders.length === 0) {
    return (
      <div className="card" style={{ padding: "3rem", textAlign: "center" }}>
        <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }} aria-hidden>🎉</div>
        <h3 style={{ margin: "0 0 0.4rem" }}>Queue is empty</h3>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.95rem" }}>
          All paid orders have been fulfilled.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "2rem" }}>
      {Object.entries(bySlot).map(([slot, slotOrders]) => (
        <div key={slot}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
            marginBottom: "1rem",
            paddingBottom: "0.5rem",
            borderBottom: "2px solid var(--border-strong)"
          }}>
            <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700 }}>{slot}</h2>
            <span className="badge" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}>
              {slotOrders.length} orders
            </span>
          </div>

          <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}>
            {slotOrders.map((order) => (
              <article key={order.id} className="card" style={{ padding: "1.25rem", display: "flex", flexDirection: "column" }}>
                <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.75rem" }}>
                  <div>
                    <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>#{order.id.slice(-6).toUpperCase()}</div>
                    <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 2 }}>{order.user.name}</div>
                  </div>
                  <span className={badgeClass(order.status)}>{order.status}</span>
                </header>

                <ul style={{ margin: "0 0 1rem 0", padding: 0, listStyle: "none", display: "grid", gap: "0.4rem", flex: 1 }}>
                  {order.items.map((it) => (
                    <li key={it.id} style={{ display: "flex", gap: "0.5rem", fontSize: "0.95rem" }}>
                      <span style={{ fontWeight: 600, color: "var(--brand)" }}>{it.quantity}×</span>
                      <span>{it.menuItem.name}</span>
                    </li>
                  ))}
                </ul>

                {order.notes && (
                  <div style={{
                    fontSize: "0.85rem",
                    padding: "0.6rem 0.75rem",
                    background: "var(--warning-soft)",
                    color: "var(--warning)",
                    borderRadius: "var(--radius-sm)",
                    marginBottom: "1rem",
                    fontWeight: 500
                  }}>
                    📝 {order.notes}
                  </div>
                )}

                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "auto" }}>
                  {order.status === "pending" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, borderColor: "#1d4ed8", color: "#1d4ed8" }}
                      disabled={updatingId === order.id}
                      onClick={() => updateStatus(order.id, "preparing")}
                    >
                      Start Prep
                    </button>
                  )}
                  {order.status === "preparing" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={updatingId === order.id}
                      onClick={() => updateStatus(order.id, "ready")}
                    >
                      Mark Ready 🔔
                    </button>
                  )}
                  {order.status === "ready" && (
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1, background: "var(--success)", color: "white" }}
                      disabled={updatingId === order.id}
                      onClick={() => updateStatus(order.id, "picked_up")}
                    >
                      Handed Over ✅
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "0.45rem", color: "var(--muted)", fontSize: "0.8rem" }}
                    disabled={updatingId === order.id}
                    title="Mark Abandoned"
                    onClick={() => {
                      if (confirm("Mark order as abandoned?")) {
                        updateStatus(order.id, "abandoned");
                      }
                    }}
                  >
                    🚫
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
