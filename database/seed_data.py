"""
ElectroMart seed data generator.
Builds electromart.db with 100 electronics products, 30 days of sales
history, footfall data and coupon codes. Runs once automatically the
first time app.py starts (or manually: python database/seed_data.py).
"""
import sqlite3
import random
import os
import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "electromart.db")

random.seed(42)

CATEGORIES = {
    "Smartphones": ["Pulse", "Nova", "Zen", "Edge", "Prime", "Orbit", "Flux"],
    "Laptops": ["AirBook", "ProBook", "UltraSlim", "WorkStation", "GameForce"],
    "Headphones": ["SoundWave", "BassPro", "AirBuds", "StudioMax", "EchoPods"],
    "Smartwatches": ["FitTrack", "PulseWatch", "TimeSync", "ActiveBand"],
    "Tablets": ["TabPro", "PadAir", "SlateX", "CanvasTab"],
    "Cameras": ["ShotPro", "LensMax", "CaptureX", "FrameOne"],
    "Televisions": ["VisionLED", "CrystalView", "UltraHD", "SmartFrame"],
    "Speakers": ["BoomBox", "SonicBlast", "EchoDome", "PartyBeat"],
    "Gaming": ["GameConsole", "PlayStation", "RaceWheel", "GameController"],
    "Accessories": ["PowerBank", "FastCharger", "CableMax", "MountPro", "CaseGuard"],
}

BRANDS = ["Samsung", "Apple", "Sony", "OnePlus", "boAt", "JBL", "Dell", "HP",
          "Lenovo", "Xiaomi", "Realme", "Noise", "Canon", "LG", "Bose", "Asus"]

ADJECTIVES = ["Turbo", "Max", "Lite", "Pro", "Plus", "Ultra", "Neo", "Air", "X", "2.0"]

# Real photo keyword per category (LoremFlickr serves real, keyword-matched
# photos pulled from Flickr — not abstract placeholders). "lock=<id>" pins
# each product to one specific real photo so it never changes on reload.
CATEGORY_IMAGE_TAGS = {
    "Smartphones": "smartphone",
    "Laptops": "laptop",
    "Headphones": "headphones",
    "Smartwatches": "smartwatch",
    "Tablets": "tablet",
    "Cameras": "camera",
    "Televisions": "television",
    "Speakers": "speaker",
    "Gaming": "gameconsole",
    "Accessories": "electronics",
}


def slugify(text):
    return "".join(c.lower() if c.isalnum() else "-" for c in text).strip("-")


def build_products():
    products = []
    pid = 1
    for category, lines in CATEGORIES.items():
        # ~10 products per category => 100 total
        for _ in range(10):
            brand = random.choice(BRANDS)
            line = random.choice(lines)
            adj = random.choice(ADJECTIVES)
            name = f"{brand} {line} {adj}"
            mrp = random.choice([999, 1499, 1999, 2999, 4999, 6999, 9999,
                                  14999, 19999, 24999, 34999, 49999, 69999, 99999])
            discount_percent = random.choice([10, 12, 15, 18, 20, 22, 25, 30, 35, 40, 45])
            offer_price = round(mrp * (1 - discount_percent / 100) / 1 ) 
            offer_price = int(offer_price - (offer_price % 10) + (9 if offer_price % 10 else 0))
            rating = round(random.uniform(3.4, 5.0), 1)
            stock = random.choice([0, 0, 3, 5, 8, 12, 20, 35, 50, 75, 100, 150])
            warranty = random.choice([6, 12, 12, 12, 24])
            is_flash = 1 if random.random() < 0.15 else 0
            is_trending = 1 if random.random() < 0.20 else 0
            cost_price = round(offer_price * random.uniform(0.55, 0.75))
            tag = CATEGORY_IMAGE_TAGS.get(category, "electronics")
            image_url = f"https://loremflickr.com/480/480/{tag}?lock={pid}"
            description = (
                f"{name} is a top-rated {category.lower()[:-1] if category.endswith('s') else category.lower()} "
                f"from {brand}, packed with premium features, {warranty} months warranty "
                f"and free doorstep delivery."
            )
            products.append((
                pid, name, category, brand, image_url, mrp, offer_price,
                discount_percent, rating, stock, warranty, description,
                is_flash, is_trending, cost_price
            ))
            pid += 1
    return products


def build_db():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()

    c.execute("""CREATE TABLE products (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        brand TEXT NOT NULL,
        image_url TEXT NOT NULL,
        mrp INTEGER NOT NULL,
        offer_price INTEGER NOT NULL,
        discount_percent INTEGER NOT NULL,
        rating REAL NOT NULL,
        stock INTEGER NOT NULL,
        warranty_months INTEGER NOT NULL,
        description TEXT,
        is_flash_sale INTEGER DEFAULT 0,
        is_trending INTEGER DEFAULT 0,
        cost_price INTEGER NOT NULL
    )""")

    c.execute("""CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        total_amount INTEGER NOT NULL,
        profit INTEGER NOT NULL,
        sale_date TEXT NOT NULL,
        FOREIGN KEY(product_id) REFERENCES products(id)
    )""")

    c.execute("""CREATE TABLE footfall (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL UNIQUE,
        visitor_count INTEGER NOT NULL
    )""")

    c.execute("""CREATE TABLE coupons (
        code TEXT PRIMARY KEY,
        discount_type TEXT NOT NULL,
        discount_value INTEGER NOT NULL,
        min_cart_value INTEGER NOT NULL,
        max_discount INTEGER,
        active INTEGER DEFAULT 1
    )""")

    c.execute("""CREATE TABLE business (
        id INTEGER PRIMARY KEY,
        total_budget INTEGER NOT NULL
    )""")

    products = build_products()
    c.executemany(
        """INSERT INTO products
        (id, name, category, brand, image_url, mrp, offer_price, discount_percent,
         rating, stock, warranty_months, description, is_flash_sale, is_trending, cost_price)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        products
    )

    # 30 days of sales history for analytics charts
    today = datetime.date.today()
    for day_offset in range(29, -1, -1):
        day = today - datetime.timedelta(days=day_offset)
        num_transactions = random.randint(25, 60)
        for _ in range(num_transactions):
            prod = random.choice(products)
            pid_, offer_price, cost_price = prod[0], prod[6], prod[14]
            qty = random.choice([1, 1, 1, 2, 2, 3, 5])
            total = offer_price * qty
            profit = (offer_price - cost_price) * qty
            c.execute(
                "INSERT INTO sales (product_id, quantity, total_amount, profit, sale_date) VALUES (?,?,?,?,?)",
                (pid_, qty, total, profit, day.isoformat())
            )
        footfall = random.randint(85000, 135000)
        c.execute("INSERT INTO footfall (date, visitor_count) VALUES (?,?)", (day.isoformat(), footfall))

    c.executemany(
        """INSERT INTO coupons (code, discount_type, discount_value, min_cart_value, max_discount, active)
        VALUES (?,?,?,?,?,1)""",
        [
            ("ELECTRO10", "percent", 10, 999, 500),
            ("SAVE500", "flat", 500, 4999, 500),
            ("WELCOME15", "percent", 15, 1499, 2000),
            ("FEST20", "percent", 20, 7999, 4000),
        ]
    )

    c.execute("INSERT INTO business (id, total_budget) VALUES (1, 2000000)")

    conn.commit()
    conn.close()
    print(f"Database created at {DB_PATH} with {len(products)} products.")


if __name__ == "__main__":
    build_db()
