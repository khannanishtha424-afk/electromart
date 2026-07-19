# ⚡ ElectroMart
LIVE APP - https://electromart-2-pmx8.onrender.com/#flash-sale

A fast, lightweight electronics retail storefront — built like a real e-commerce
platform (Myntra / Zepto / Apple Store / Reliance Digital / Croma energy), not a
corporate site.

**Stack:** Python (Flask) · SQLite · HTML · CSS · Bootstrap 5 · Vanilla JavaScript
Python stays intentionally thin — it serves pages and small JSON APIs. All cart
math, discount calculation, filtering and charts run in the browser via JS.

---

## Features

### Storefront (`/`)
- **70 / 30 layout** — products on the left, a sticky live-offers + cart panel on the right
- Hero banner, Flash Sale rail with countdown timer, Trending Now rail
- Search + category/sort/in-stock filters (instant, client-side rendered)
- Product cards: image, MRP, offer price, discount %, rating, warranty, stock
- **Add to Cart** / **Buy Now** with a quantity stepper right on the card
- **Live discount engine** (recalculates on every quantity change):
  - Quantity discounts (2+, 5+, 10+ units → extra % off)
  - Cart-value discount tiers (₹999 / ₹2,999 / ₹4,999 / ₹9,999 thresholds)
  - Coupon codes (percent or flat, with min-cart rules & max caps)
  - Live savings calculator (MRP total, product discount, quantity discount,
    cart/coupon discount, final payable, total saved)
- Simulated checkout that decrements real inventory and logs a sale

### Admin Dashboard (`/admin`)
- KPI cards: revenue, profit, footfall, budget utilisation, inventory units, low-stock count
- Interactive charts (Chart.js): 30-day revenue & profit trend, footfall trend,
  revenue-by-category donut, top-selling products table
- Low stock alerts grid
- Inventory management table — edit MRP / offer price / discount % / stock inline and save

### ✨ New in this update
- **Versatile split dashboard** — the Offers/Admin half-and-half panel on the
  homepage now has a draggable divider (grab the thin bar between the two
  columns) plus a toolbar to instantly switch to **Offers full**, **Admin
  full**, or **Stacked** layout. Your chosen ratio is remembered per browser.
- **Colour themes** — a "Colours" picker in the navbar (works on every page)
  lets you switch the whole storefront between 5 palettes: Electric (default),
  Sunset, Ocean, Berry, and Midnight (dark mode). Choice is saved locally.
- **Cracker / firework celebration** — adding a discounted product to the cart
  or hitting Buy Now now bursts colourful sparks from the button, and placing
  an order triggers a bigger multi-burst firework + balloon celebration.
- **Functional "Notify Me"** — out-of-stock products show a working Notify Me
  button; clicking it saves your interest locally and confirms with a toast,
  swapping to a "We'll notify you" state.

### Sample data
Seeding generates **100 electronics products** across 10 categories (Smartphones,
Laptops, Headphones, Smartwatches, Tablets, Cameras, Televisions, Speakers, Gaming,
Accessories), each with an image, brand, MRP, offer price, discount %, rating, stock,
warranty and cost price — plus 30 days of realistic sales history and footfall data,
and 4 ready-to-use coupon codes.

---

## Project Structure

```
electromart/
├── app.py                  # Flask app: pages + JSON APIs (minimal, modular)
├── requirements.txt
├── README.md
├── .gitignore
├── database/
│   ├── seed_data.py        # generates database/electromart.db with sample data
│   └── electromart.db      # created automatically on first run
├── templates/
│   ├── base.html
│   ├── index.html          # storefront
│   └── admin.html          # admin dashboard
└── static/
    ├── css/
    │   ├── style.css       # storefront design system
    │   └── admin.css       # admin dashboard styles
    └── js/
        ├── main.js         # storefront logic: cart, discounts, filters, checkout
        └── admin.js         # dashboard charts + inventory management
```

---

## Getting Started (VS Code / local)

1. **Clone / open the folder in VS Code**

2. **Create a virtual environment (recommended)**
   ```bash
   python -m venv venv
   venv\Scripts\activate        # Windows
   source venv/bin/activate     # macOS / Linux
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Run the app**
   ```bash
   python app.py
   ```
   The database (`database/electromart.db`) is created automatically the first
   time you run the app, seeded with 100 products, 30 days of sales/footfall
   history and 4 coupon codes.

5. **Open in your browser**
   - Storefront: http://127.0.0.1:5000/
   - Admin dashboard: http://127.0.0.1:5000/admin

To regenerate fresh sample data at any time:
```bash
python database/seed_data.py
```

---

## Coupon Codes (seeded)

| Code       | Type    | Value | Minimum Cart |
|------------|---------|-------|--------------|
| ELECTRO10  | Percent | 10%   | ₹999         |
| WELCOME15  | Percent | 15%   | ₹1,499       |
| FEST20     | Percent | 20%   | ₹7,999       |
| SAVE500    | Flat    | ₹500  | ₹4,999       |

---

## Notes

- Product images are served via placeholder URLs (picsum.photos) so the repo
  stays lightweight — swap in real product photography for production.
- Checkout is simulated (no payment gateway) — it decrements real stock and
  logs a sale so the admin dashboard reflects live activity.
- Business config (budget, discount tiers, flash-sale window) lives as plain
  constants at the top of `app.py` for easy tuning.
