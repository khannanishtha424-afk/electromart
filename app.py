"""
ElectroMart - Flask backend
Minimal, modular Python: pages are server-rendered shells, all interactivity
(cart, discounts, filters, charts) is driven by JavaScript calling these
lightweight JSON APIs.
Run with: python app.py
"""
import os
import sqlite3
import datetime
from flask import Flask, g, jsonify, render_template, request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "database", "electromart.db")

app = Flask(__name__)

# ---------------------------------------------------------------- database
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def ensure_db():
    if not os.path.exists(DB_PATH):
        from database.seed_data import build_db
        build_db()


# ------------------------------------------------------------- discount rules
# Business rules kept as plain config so the frontend JS can apply them
# instantly on every quantity/cart change without a round trip.
QUANTITY_DISCOUNT_RULES = [
    {"min_qty": 10, "extra_percent": 12},
    {"min_qty": 5, "extra_percent": 7},
    {"min_qty": 2, "extra_percent": 3},
]
CART_VALUE_DISCOUNT_RULES = [
    {"min_value": 9999, "percent": 20},
    {"min_value": 4999, "percent": 15},
    {"min_value": 2999, "percent": 10},
    {"min_value": 999, "percent": 5},
]
FLASH_SALE_DURATION_HOURS = 6


# --------------------------------------------------------------------- pages
@app.route("/")
def index():
    db = get_db()
    categories = [r["category"] for r in db.execute(
        "SELECT DISTINCT category FROM products ORDER BY category")]
    flash_end = (datetime.datetime.now() + datetime.timedelta(hours=FLASH_SALE_DURATION_HOURS)).isoformat()
    return render_template("index.html", categories=categories, flash_end=flash_end)


@app.route("/admin")
def admin():
    return render_template("admin.html")


# ---------------------------------------------------------------- product API
@app.route("/api/products")
def api_products():
    db = get_db()
    q = request.args
    sql = "SELECT * FROM products WHERE 1=1"
    params = []

    if q.get("search"):
        sql += " AND (name LIKE ? OR brand LIKE ? OR category LIKE ?)"
        term = f"%{q['search']}%"
        params += [term, term, term]
    if q.get("category") and q["category"] != "All":
        sql += " AND category = ?"
        params.append(q["category"])
    if q.get("flash_sale") == "1":
        sql += " AND is_flash_sale = 1"
    if q.get("trending") == "1":
        sql += " AND is_trending = 1"
    if q.get("min_price"):
        sql += " AND offer_price >= ?"
        params.append(q["min_price"])
    if q.get("max_price"):
        sql += " AND offer_price <= ?"
        params.append(q["max_price"])
    if q.get("in_stock") == "1":
        sql += " AND stock > 0"

    sort = q.get("sort", "relevance")
    sort_map = {
        "price_low": "offer_price ASC",
        "price_high": "offer_price DESC",
        "rating": "rating DESC",
        "discount": "discount_percent DESC",
        "relevance": "is_trending DESC, rating DESC",
    }
    sql += f" ORDER BY {sort_map.get(sort, sort_map['relevance'])}"

    rows = db.execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/products/<int:pid>")
def api_product_detail(pid):
    db = get_db()
    row = db.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
    if not row:
        return jsonify({"error": "not found"}), 404
    return jsonify(dict(row))


@app.route("/api/meta")
def api_meta():
    """Static config the frontend needs: discount rules, coupons, flash timer."""
    db = get_db()
    coupons = db.execute("SELECT * FROM coupons WHERE active = 1").fetchall()
    flash_end = (datetime.datetime.now() + datetime.timedelta(hours=FLASH_SALE_DURATION_HOURS)).isoformat()
    return jsonify({
        "quantity_rules": QUANTITY_DISCOUNT_RULES,
        "cart_rules": CART_VALUE_DISCOUNT_RULES,
        "coupons": [dict(c) for c in coupons],
        "flash_sale_end": flash_end,
    })


# ------------------------------------------------------------------ checkout
@app.route("/api/checkout", methods=["POST"])
def api_checkout():
    """Simulate an order: decrement stock and log a sale for analytics."""
    db = get_db()
    items = request.get_json(force=True).get("items", [])
    if not items:
        return jsonify({"error": "cart is empty"}), 400

    today = datetime.date.today().isoformat()
    receipt = []
    for item in items:
        pid, qty = item["id"], item["qty"]
        product = db.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
        if not product:
            continue
        qty = min(qty, product["stock"])
        if qty <= 0:
            continue
        total = product["offer_price"] * qty
        profit = (product["offer_price"] - product["cost_price"]) * qty
        db.execute("UPDATE products SET stock = stock - ? WHERE id = ?", (qty, pid))
        db.execute(
            "INSERT INTO sales (product_id, quantity, total_amount, profit, sale_date) VALUES (?,?,?,?,?)",
            (pid, qty, total, profit, today)
        )
        receipt.append({"id": pid, "name": product["name"], "qty": qty, "total": total})
    db.commit()
    order_id = f"EM{datetime.datetime.now().strftime('%y%m%d%H%M%S')}"
    return jsonify({"order_id": order_id, "items": receipt})


# --------------------------------------------------------------------- admin
@app.route("/api/admin/stats")
def api_admin_stats():
    db = get_db()
    total_products = db.execute("SELECT COUNT(*) c FROM products").fetchone()["c"]
    total_stock_units = db.execute("SELECT SUM(stock) c FROM products").fetchone()["c"] or 0
    inventory_value = db.execute("SELECT SUM(stock * cost_price) c FROM products").fetchone()["c"] or 0
    low_stock = db.execute(
        "SELECT id, name, category, stock, image_url FROM products WHERE stock <= 10 ORDER BY stock ASC"
    ).fetchall()
    revenue_all = db.execute("SELECT SUM(total_amount) c FROM sales").fetchone()["c"] or 0
    profit_all = db.execute("SELECT SUM(profit) c FROM sales").fetchone()["c"] or 0

    today = datetime.date.today().isoformat()
    revenue_today = db.execute(
        "SELECT SUM(total_amount) c FROM sales WHERE sale_date = ?", (today,)
    ).fetchone()["c"] or 0
    footfall_today = db.execute(
        "SELECT visitor_count c FROM footfall WHERE date = ?", (today,)
    ).fetchone()
    footfall_today = footfall_today["c"] if footfall_today else 0

    budget_row = db.execute("SELECT total_budget FROM business WHERE id = 1").fetchone()
    total_budget = budget_row["total_budget"] if budget_row else 2000000

    top_products = db.execute("""
        SELECT p.name, p.category, SUM(s.quantity) units_sold, SUM(s.total_amount) revenue
        FROM sales s JOIN products p ON p.id = s.product_id
        GROUP BY p.id ORDER BY revenue DESC LIMIT 5
    """).fetchall()

    category_split = db.execute("""
        SELECT p.category, SUM(s.total_amount) revenue
        FROM sales s JOIN products p ON p.id = s.product_id
        GROUP BY p.category ORDER BY revenue DESC
    """).fetchall()

    return jsonify({
        "total_products": total_products,
        "total_stock_units": total_stock_units,
        "inventory_value": inventory_value,
        "low_stock": [dict(r) for r in low_stock],
        "revenue_all_time": revenue_all,
        "profit_all_time": profit_all,
        "revenue_today": revenue_today,
        "footfall_today": footfall_today,
        "total_budget": total_budget,
        "budget_remaining": total_budget - inventory_value,
        "top_products": [dict(r) for r in top_products],
        "category_split": [dict(r) for r in category_split],
    })


@app.route("/api/admin/sales")
def api_admin_sales():
    db = get_db()
    rows = db.execute("""
        SELECT sale_date, SUM(total_amount) revenue, SUM(profit) profit, SUM(quantity) units
        FROM sales GROUP BY sale_date ORDER BY sale_date ASC
    """).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/admin/footfall")
def api_admin_footfall():
    db = get_db()
    rows = db.execute("SELECT date, visitor_count FROM footfall ORDER BY date ASC").fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/admin/products", methods=["GET"])
def api_admin_products():
    db = get_db()
    rows = db.execute("SELECT * FROM products ORDER BY stock ASC").fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/admin/products/<int:pid>", methods=["PUT"])
def api_admin_update_product(pid):
    db = get_db()
    data = request.get_json(force=True)
    fields, params = [], []
    for key in ("stock", "offer_price", "mrp", "discount_percent"):
        if key in data:
            fields.append(f"{key} = ?")
            params.append(data[key])
    if not fields:
        return jsonify({"error": "no fields to update"}), 400
    params.append(pid)
    db.execute(f"UPDATE products SET {', '.join(fields)} WHERE id = ?", params)
    db.commit()
    row = db.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
    return jsonify(dict(row))


ensure_db()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
