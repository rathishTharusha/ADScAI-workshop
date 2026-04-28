"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/client";

type Tag = { id: string; name: string };

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  category: string;
  available: boolean;
  stockCount: number | null;
  tags: Tag[];
};

type Cart = Record<string, number>;

// Checkout steps: 0 = cart, 1 = slot picker, 2 = pay
type Step = 0 | 1 | 2;

type SlotInfo = {
  slot: string; // ISO string from API
  count: number;
  full: boolean;
};

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatSlot(isoSlot: string) {
  return new Date(isoSlot).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const categoryEmoji: Record<string, string> = {
  main: "🍛",
  drink: "🥤",
  snack: "🥟",
  dessert: "🍰",
};

const TAG_CLASSES: Record<string, string> = {
  veg: "badge-tag-veg",
  halal: "badge-tag-halal",
  nuts: "badge-tag-nuts",
  "dairy-free": "badge-tag-dairy-free",
  spicy: "badge-tag-spicy",
};

const TAG_ICONS: Record<string, string> = {
  veg: "🌿",
  halal: "☪",
  nuts: "⚠",
  "dairy-free": "🥛",
  spicy: "🌶",
};

function TagBadge({ name }: { name: string }) {
  const key = name.toLowerCase();
  const cls = TAG_CLASSES[key] ?? "badge-tag-default";
  const icon = TAG_ICONS[key] ?? "•";
  return (
    <span className={`badge-tag ${cls}`}>
      <span aria-hidden>{icon}</span> {name}
    </span>
  );
}

function isEffectivelySoldOut(item: MenuItem) {
  if (!item.available) return true;
  if (item.stockCount !== null && item.stockCount <= 0) return true;
  return false;
}

export function MenuClient({ items }: { items: MenuItem[] }) {
  const router = useRouter();
  const { data: session } = useSession();
  const [cart, setCart] = useState<Cart>({});
  const [step, setStep] = useState<Step>(0);
  const [slots, setSlots] = useState<SlotInfo[] | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  const byCategory = useMemo(() => {
    return items.reduce<Record<string, MenuItem[]>>((acc, item) => {
      (acc[item.category] ??= []).push(item);
      return acc;
    }, {});
  }, [items]);

  const totalCents = useMemo(() => {
    return items.reduce((sum, item) => sum + (cart[item.id] ?? 0) * item.priceCents, 0);
  }, [items, cart]);

  const totalCount = Object.values(cart).reduce((a, b) => a + b, 0);

  function setQty(id: string, qty: number) {
    setSuccessId(null);
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  }

  async function goToSlotPicker() {
    setSlotsLoading(true);
    setError(null);
    setStep(1);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch(`/api/orders/slots?date=${today}`);
      if (!res.ok) throw new Error("Could not load pickup slots");
      const data: SlotInfo[] = await res.json();
      setSlots(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load slots");
      setStep(0);
    } finally {
      setSlotsLoading(false);
    }
  }

  async function placeAndPay() {
    setSubmitting(true);
    setError(null);
    try {
      // Step 1: create the order
      const createRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: Object.entries(cart).map(([menuItemId, quantity]) => ({
            menuItemId,
            quantity,
          })),
          pickupTime: selectedSlot ?? undefined,
        }),
      });
      if (!createRes.ok) {
        const body = await createRes.json().catch(() => ({}));
        throw new Error(body.error || `Failed (${createRes.status})`);
      }
      const order = await createRes.json();

      // Step 2: simulate payment — call checkout endpoint
      const checkoutRes = await fetch(`/api/orders/${order.id}/checkout`, {
        method: "POST",
      });
      if (!checkoutRes.ok) {
        const body = await checkoutRes.json().catch(() => ({}));
        throw new Error(body.error || `Payment failed (${checkoutRes.status})`);
      }

      // Success — reset state
      setCart({});
      setStep(0);
      setSelectedSlot(null);
      setSlots(null);
      setSuccessId(order.id);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  const loggedIn = !!session?.user;

  return (
    <section>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "2rem", margin: "0 0 0.4rem" }}>Today's menu</h1>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "1rem" }}>
          Pre-order now — pick it up hot and skip the line.
        </p>
      </div>

      {successId && (
        <div
          style={{
            background: "var(--success-soft)",
            border: "1px solid var(--success)",
            color: "var(--success)",
            padding: "0.85rem 1rem",
            borderRadius: "var(--radius)",
            marginBottom: "1.25rem",
            fontSize: "0.9rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
          }}
        >
          <span>
            <strong>Order placed & paid.</strong> We'll have it ready by your pickup slot.
          </span>
          <a href="/orders" className="btn btn-secondary" style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}>
            Track order
          </a>
        </div>
      )}

      {error && (
        <div
          style={{
            background: "var(--danger-soft)",
            border: "1px solid var(--danger)",
            color: "var(--danger)",
            padding: "0.85rem 1rem",
            borderRadius: "var(--radius)",
            marginBottom: "1.25rem",
            fontSize: "0.9rem",
          }}
        >
          {error}
        </div>
      )}

      {Object.entries(byCategory).map(([category, list]) => (
        <div key={category} style={{ marginBottom: "2.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.85rem" }}>
            <span aria-hidden style={{ fontSize: "1.2rem" }}>
              {categoryEmoji[category] ?? "•"}
            </span>
            <h2
              style={{
                margin: 0,
                fontSize: "1.05rem",
                textTransform: "capitalize",
                fontWeight: 700,
              }}
            >
              {category}
            </h2>
            <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{list.length} items</span>
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.6rem" }}>
            {list.map((item) => {
              const qty = cart[item.id] ?? 0;
              const soldOut = isEffectivelySoldOut(item);
              const lowStock = item.stockCount !== null && item.stockCount > 0 && item.stockCount <= 5;
              return (
                <li
                  key={item.id}
                  className={!soldOut ? "card menu-item" : "card"}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    padding: "1rem 1.1rem",
                    background: !soldOut ? "var(--card)" : "var(--card-alt)",
                    opacity: !soldOut ? 1 : 0.7,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "1rem" }}>{item.name}</div>
                    {item.description && (
                      <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 3, lineHeight: 1.4 }}>
                        {item.description}
                      </div>
                    )}
                    {/* Dietary tag badges */}
                    {item.tags.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginTop: 6 }}>
                        {item.tags.map((tag) => (
                          <TagBadge key={tag.id} name={tag.name} />
                        ))}
                      </div>
                    )}
                    {/* Stock & availability indicators */}
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: 5, flexWrap: "wrap" }}>
                      {soldOut && (
                        <span className="badge badge-soldout">Sold out</span>
                      )}
                      {!soldOut && item.stockCount !== null && (
                        <span
                          style={{
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            color: lowStock ? "var(--danger)" : "var(--muted)",
                          }}
                        >
                          {lowStock ? `⚠ Only ${item.stockCount} left!` : `${item.stockCount} available`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexShrink: 0 }}>
                    <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600, fontSize: "0.95rem" }}>
                      {formatPrice(item.priceCents)}
                    </span>
                    {!soldOut && qty === 0 && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          if (!loggedIn) {
                            router.push("/login");
                            return;
                          }
                          setQty(item.id, 1);
                        }}
                      >
                        Add
                      </button>
                    )}
                    {!soldOut && loggedIn && qty > 0 && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                          background: "var(--card-alt)",
                          borderRadius: 8,
                          padding: "0.25rem 0.4rem",
                        }}
                      >
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => setQty(item.id, qty - 1)}
                          aria-label="Decrease"
                        >
                          −
                        </button>
                        <span style={{ minWidth: 18, textAlign: "center", fontWeight: 600, fontSize: "0.9rem" }}>
                          {qty}
                        </span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => {
                            // Don't exceed available stock
                            if (item.stockCount !== null && qty >= item.stockCount) return;
                            setQty(item.id, qty + 1);
                          }}
                          aria-label="Increase"
                          disabled={item.stockCount !== null && qty >= item.stockCount}
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {/* ── Sticky checkout bar (step 0: cart summary) ── */}
      {totalCount > 0 && step === 0 && (
        <div
          style={{
            position: "sticky",
            bottom: "1rem",
            background: "#0f172a",
            color: "white",
            padding: "0.85rem 1rem 0.85rem 1.25rem",
            borderRadius: 14,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            boxShadow: "var(--shadow-lg)",
            marginTop: "1.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <span
              aria-hidden
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: "var(--brand)",
                fontSize: "0.85rem",
                fontWeight: 700,
              }}
            >
              {totalCount}
            </span>
            <div style={{ fontSize: "0.95rem" }}>
              <div style={{ fontSize: "0.75rem", opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Your order
              </div>
              <strong style={{ fontVariantNumeric: "tabular-nums", fontSize: "1.05rem" }}>
                {formatPrice(totalCents)}
              </strong>
            </div>
          </div>
          <button type="button" onClick={goToSlotPicker} className="btn btn-light">
            Choose pickup time →
          </button>
        </div>
      )}

      {/* ── Step 1: Slot picker ── */}
      {step === 1 && (
        <div
          className="card"
          style={{
            position: "sticky",
            bottom: "1rem",
            padding: "1.25rem",
            marginTop: "1.5rem",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "1rem" }}>Pick a pickup time</div>
              <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>15-minute slots · {formatPrice(totalCents)} total</div>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setStep(0)} style={{ fontSize: "0.8rem" }}>
              ← Back
            </button>
          </div>
          {slotsLoading ? (
            <div style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Loading slots…</div>
          ) : slots ? (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1rem" }}>
                {slots.map((s) => (
                  <button
                    key={s.slot}
                    type="button"
                    className={`slot-btn${selectedSlot === s.slot ? " selected" : ""}`}
                    disabled={s.full}
                    onClick={() => setSelectedSlot(s.slot)}
                    title={s.full ? "Slot full" : `${s.count}/20 orders`}
                  >
                    {formatSlot(s.slot)}
                    {s.full && " (full)"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%" }}
                disabled={!selectedSlot}
                onClick={() => setStep(2)}
              >
                Continue to payment →
              </button>
            </>
          ) : null}
        </div>
      )}

      {/* ── Step 2: Payment ── */}
      {step === 2 && (
        <div
          className="card"
          style={{
            position: "sticky",
            bottom: "1rem",
            padding: "1.25rem",
            marginTop: "1.5rem",
            boxShadow: "var(--shadow-lg)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "1rem" }}>Confirm & pay</div>
              <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                Pickup at {selectedSlot ? formatSlot(selectedSlot) : "—"} · {formatPrice(totalCents)} total
              </div>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)} style={{ fontSize: "0.8rem" }}>
              ← Change slot
            </button>
          </div>
          <div
            style={{
              background: "var(--card-alt)",
              borderRadius: "var(--radius-sm)",
              padding: "0.75rem 1rem",
              marginBottom: "1rem",
              fontSize: "0.85rem",
              color: "var(--muted)",
            }}
          >
            💳 Simulated wallet payment — no real charges
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%", fontSize: "1rem", padding: "0.75rem" }}
            disabled={submitting}
            onClick={placeAndPay}
          >
            {submitting ? "Processing…" : `Pay ${formatPrice(totalCents)} →`}
          </button>
        </div>
      )}
    </section>
  );
}
