# Canteen "Click & Collect" Feature Specification

## 1. Overview and Problem Statement
Based on student feedback, the current canteen experience is hindered by a single bottleneck: an entirely physical, "in-person only" ordering and payment process. This root cause leads to:
- Unpredictable and long wait times.
- Frustration over sold-out items after queuing.
- Inefficiencies for users with dietary restrictions.
- Payment friction and lack of order visibility.

**Solution:** Build an asynchronous "Click & Collect" digital pre-ordering layer. By shifting browsing, ordering, and paying to a web app, the physical canteen counter transitions from a processing bottleneck to a fast-moving pickup point.

## 2. Features for the MVP
1. **Digital Menu & Live Inventory:** A menu that displays real-time stock counts. If an item hits 0, it becomes unavailable. Checkout includes concurrency protection.
2. **Dietary Tagging:** Clear visual badges (Veg, Halal, Nuts, etc.) powered by a robust tagging database architecture.
3. **Time-Slotted Pre-Ordering:** Users select a 15-minute pickup window when placing an order. Slots have a soft cap (e.g., ~20 orders) to genuinely pace the kitchen workload.
4. **Digital Pre-payment:** A checkout flow to capture payment (simulated for MVP) before the order is confirmed.
5. **Active Order Notifications:** Live updates via short-polling (e.g., React Query / SWR) so users receive alerts when food is ready without hitting serverless timeout limits.

## 3. Technical Implementation (Database)
The existing Next.js + Prisma (SQLite) database already handles `User` and `OrderItem` relations. We will extend the current architecture:

### `MenuItem` and `Tag` Models
- **`MenuItem` Updates:** Add `stockCount Int?`. When `null`, assume unlimited. When `0`, item is sold out.
- **New `Tag` Model:** Create a `Tag` model (`id`, `name`) and establish a many-to-many relationship with `MenuItem` (e.g., `tags Tag[]`). This prevents the comma-separated anti-pattern and enables fast filtering.

### `Order` Model Updates
*(Note: `status`, `userId`, and `items` relations already exist in the codebase)*
- Add `pickupTime DateTime?`: Stores the user's selected 15-minute window for collection.
- Add `paymentStatus String`: Supports `"UNPAID"`, `"PAID"`, `"FAILED"`, and `"REFUNDED"`. Defaults to `"UNPAID"`. Updates to `"PAID"` after checkout.
- **Updated Statuses:** Expand existing `status` to handle edge cases: `"pending"`, `"preparing"`, `"ready"`, `"picked_up"`, `"abandoned"`.

### Data Integrity & Checkout Lifecycle
- **Checkout Flow Timing:** To prevent dead stock, `stockCount` is only decremented *after* a successful payment.
- **Concurrency (Race Conditions):** After payment succeeds, use Prisma database transactions and atomic decrements (`decrement: { stockCount: quantity }`) to claim the inventory. If the decrement fails (because stock hit 0 during checkout), automatically trigger a refund and display an error to the user.
- **Time-Slot Overflow (Pragmatic Approach):** For the MVP, we query `COUNT(id)` to check if a slot is full. We accept the minor TOCTOU (Time-of-check to time-of-use) race condition. If two users check out simultaneously at 19/20, the slot might hit 21. This slight overflow is acceptable for a canteen environment and avoids overly complex locking models.

## 4. UI/UX Requirements
### Customer Facing (Student App)
- **Menu Page:** Display items with `stockCount` and tags. Disable items where `stockCount == 0`.
- **Checkout Flow:** 
  1. Select a valid `pickupTime` slot (slots exceeding capacity are disabled).
  2. Complete payment (simulated wallet/gateway).
- **Active Order Tracker:** A status page using short-polling (every 5-10s) to alert the user immediately when status hits `"ready"`.

### Staff Facing (Kitchen Dashboard)
- A queue view showing incoming paid orders, strictly sorted by `pickupTime`.
- Ability to update order `status` to `"preparing"`, `"ready"`, `"picked_up"`, or mark as `"abandoned"` if unclaimed after 1 hour.

## 5. V2 / Future Scope
*These items are documented from user feedback but deferred until post-MVP:*
- **"Same as last time" button:** A 1-click reorder feature for regulars.
- **Expense Tracking:** A monthly dashboard showing the student how much they've spent.
- **Group Orders:** Shared cart links to allow multiple users to combine order items.
