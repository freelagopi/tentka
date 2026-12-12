# TentKart — Design System & UI/UX Architecture

**Brand Identity:** TentKart — Original Indian Event Infrastructure Marketplace  
**UX Inspiration:** Zomato-inspired local discovery clarity, fast search-first interaction, rich venue/vendor cards, and effortless filtering — without copying Zomato's red branding or trade dress.  
**Design Philosophy:** Clean, crisp, high-trust commerce. Zero excessive gradients, zero flashy animations, strong typographic hierarchy, scannable pricing, and generous whitespace.

---

## 1. Brand Identity & Color Tokens

### 1.1 Color Palette (Tailwind Semantic Tokens)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `brand-primary` | `#C2410C` (Terracotta / Saffron-Terracotta) | Primary CTAs (`Book Now`, `Check Availability`), active tabs, brand wordmark accent |
| `brand-primary-hover` | `#9A3412` | Hover states on primary buttons |
| `brand-primary-soft` | `#FFF7ED` | Subtle highlight badges, selected category chips |
| `brand-ink` | `#18181B` (Deep Charcoal) | Headings, primary copy, dark navbar accents |
| `brand-secondary` | `#0F766E` (Emerald Teal) | Verified vendor badges, live availability indicators, confirmed statuses |
| `brand-accent` | `#D97706` (Marigold Amber) | Star ratings, advance-payment badges, pending review statuses |
| `surface-canvas` | `#FAFAF9` (Warm Alabaster) | Page background |
| `surface-card` | `#FFFFFF` | Product cards, vendor cards, dashboard widgets |
| `border-subtle` | `#E4E4E7` | Clean 1px hairline card & table dividers |
| `status-success` | `#15803D` / `#DCFCE7` | `CONFIRMED`, `COMPLETED`, `APPROVED`, `AVAILABLE` |
| `status-warning` | `#B45309` / `#FEF3C7` | `PENDING_PAYMENT`, `AWAITING_VENDOR_APPROVAL`, `LOW_STOCK` |
| `status-danger` | `#B91C1C` / `#FEE2E2` | `CANCELLED`, `REJECTED`, `OUT_OF_STOCK`, validation errors |

### 1.2 Typography
- **Font Family:** `Plus Jakarta Sans` (display headings & wordmark) + `Inter` (body, tables, forms) + `JetBrains Mono` (booking IDs, UTR references, paise-formatted ledger figures with `tabular-nums`).
- **Scale:**
  - `H1`: `32px–40px` (`font-bold`, `-0.02em` tracking)
  - `H2`: `24px` (`font-semibold`)
  - `H3`: `18px` (`font-semibold`)
  - `Body`: `14px–16px` (`leading-relaxed`)
  - `Caption / Metadata`: `12px` (`text-zinc-500`)

---

## 2. Layout & Responsive Breakpoints

| Breakpoint | Width | Layout Behavior |
| :--- | :--- | :--- |
| **Mobile** | `< 768px` | Single-column vendor cards, sticky bottom cart bar (`View Cart • ₹X,XXX`), collapsible filter drawer, compact location/date bar. |
| **Tablet** | `768px – 1023px` | 2-column vendor & equipment grids, slide-over filter sheet, collapsible dashboard sidebar. |
| **Desktop** | `>= 1024px` | Sticky search header with Location + Date Range + Query pill, 280px sticky filter rail + 3-column vendor discovery grid; persistent left sidebar in Vendor & Admin dashboards. |

---

## 3. Core UI Patterns & Reusable Components (`client/src/components/ui`)

1. **Zomato-Style Integrated Discovery Search Pill:**
   - Single unified bar containing: `[ 📍 Location Picker ] | [ 📅 Event Dates ] | [ 🔍 Search tents, chairs, vendors... ]`.
   - Clicking Location opens geolocation auto-detect + Google Maps Places autocomplete.
   - Clicking Event Dates opens an intuitive dual-date calendar with rental duration summary (`3 Days`).
2. **Horizontal Category Ribbon:**
   - Scrollable icon + label cards (*Tents & Pandals*, *Shamianas*, *Chairs*, *Tables*, *Stages*, *Decorations*, *Lighting*, *Sound Systems*, *Generators*, *Cooking Utensils*).
3. **Vendor Discovery Card:**
   - 16:10 hero equipment/setup image with distance badge (`3.4 km away`) and Verified check.
   - Rating pill (`★ 4.7` in emerald/amber), business name, serviceable city/area, starting rate (`Starts ₹15/chair/day`), Advance Payment badge (`Book with 30% Advance`), and live availability chip (`Available for your dates`).
4. **Equipment Catalogue Row & Quantity Stepper:**
   - Thumbnail, specifications chips (`20x40 ft`, `Waterproof`), daily rate in formatted `₹`, setup/pickup buffer hint, real-time remaining quantity badge (`42 left`), and accessible `- [ qty ] +` stepper.
5. **Single-Vendor Cart Switch Guard:**
   - If customer has items from Vendor A and taps Add on Vendor B, a clean confirmation dialog explains: *"Your cart contains equipment from Vendor A. TentKart supports booking one vendor per checkout. Replace cart with Vendor B?"*
6. **Mandatory UI States Across Every Screen:**
   - **Loading Skeletons:** Shimmer placeholders matching exact card/table geometry (no generic full-screen spinners on browse views).
   - **Empty States:** Contextual icon, explanation, and 1-click recovery CTA (e.g., *"No vendors deliver to this location for Dec 20–22. Try expanding distance or changing dates."*).
   - **Error States:** Friendly retry card backed by TanStack Query `refetch()`.
   - **Toast Notifications:** Non-blocking top-right notifications for cart actions, hold timers, Socket.IO status alerts, and API errors.
   - **Accessibility:** Full keyboard navigation, `aria-label` on icon buttons, visible focus rings (`ring-2 ring-orange-600`), high-contrast text (`>= 4.5:1` WCAG AA).

---

## 4. Portal Navigation Architecture

- **Customer Portal (`/`):** Top sticky discovery header + optional bottom mobile cart bar. Routes: `/`, `/search`, `/vendors/:slug`, `/cart`, `/checkout`, `/bookings`, `/bookings/:id`, `/quotations`, `/profile`.
- **Vendor Portal (`/vendor/*`):** Fixed dark-charcoal/clean-white left sidebar (`Overview`, `Catalogue`, `Packages`, `Availability Calendar`, `Bookings`, `Quotations`, `Earnings & Settlements`, `Reviews`, `Business & KYC`).
- **Super Admin Portal (`/admin/*`):** Dedicated operations sidebar (`Analytics`, `Vendor Approvals`, `Vendors`, `Customers`, `Categories`, `Bookings`, `Payments & Webhooks`, `Commissions`, `Settlements`, `Refunds`, `Complaints`, `Audit Logs`).
