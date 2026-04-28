"use client";

import { useEffect, useRef, useState } from "react";

type OrderStatus = "pending" | "preparing" | "ready" | "picked_up" | "abandoned";

type Order = {
  id: string;
  status: string;
};

const TERMINAL_STATUSES = new Set<string>(["picked_up", "abandoned"]);
const POLL_INTERVAL_MS = 5000;

const STATUS_CONFIG: Record<
  OrderStatus,
  { icon: string; label: string; color: string; bg: string; pulse: boolean }
> = {
  pending: {
    icon: "⏳",
    label: "Your order is pending",
    color: "var(--warning)",
    bg: "var(--warning-soft)",
    pulse: false,
  },
  preparing: {
    icon: "👨‍🍳",
    label: "Being prepared…",
    color: "#1d4ed8",
    bg: "#eff6ff",
    pulse: false,
  },
  ready: {
    icon: "🔔",
    label: "Ready for pickup!",
    color: "var(--success)",
    bg: "var(--success-soft)",
    pulse: true,
  },
  picked_up: {
    icon: "✅",
    label: "Collected — enjoy!",
    color: "#334155",
    bg: "#f1f5f9",
    pulse: false,
  },
  abandoned: {
    icon: "🚫",
    label: "Order was not collected",
    color: "var(--muted)",
    bg: "var(--card-alt)",
    pulse: false,
  },
};

/**
 * Short-polls GET /api/orders/:id every 5 seconds and renders a live
 * status bar. Polling stops once the order reaches a terminal status.
 *
 * The `id` prop must be passed from the parent server component — the
 * component does not attempt to fetch the order ID from the client side
 * (fixes gap #9).
 */
export function OrderTracker({ id, initialStatus }: { id: string; initialStatus: string }) {
  const [status, setStatus] = useState(initialStatus);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (TERMINAL_STATUSES.has(status)) return;

    async function poll() {
      try {
        const res = await fetch(`/api/orders/${id}`);
        if (!res.ok) return;
        const order: Order = await res.json();
        setStatus(order.status);
        if (TERMINAL_STATUSES.has(order.status)) {
          clearInterval(intervalRef.current!);
        }
      } catch {
        // silently ignore network errors during polling
      }
    }

    intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);
    return () => clearInterval(intervalRef.current!);
  }, [id, status]);

  const cfg = STATUS_CONFIG[status as OrderStatus] ?? STATUS_CONFIG.pending;

  return (
    <div
      className={cfg.pulse ? "pulse" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "0.65rem",
        padding: "0.6rem 0.85rem",
        borderRadius: "var(--radius-sm)",
        background: cfg.bg,
        color: cfg.color,
        fontSize: "0.85rem",
        fontWeight: 600,
        marginTop: "0.85rem",
        border: `1px solid ${cfg.color}33`,
      }}
    >
      <span style={{ fontSize: "1rem" }}>{cfg.icon}</span>
      <span>{cfg.label}</span>
    </div>
  );
}
