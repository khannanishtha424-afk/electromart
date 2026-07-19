/* ==========================================================================
   ElectroMart storefront logic
   All discount math runs client-side against rules fetched from /api/meta
   so totals update instantly on every quantity/cart change.
   ========================================================================== */
(function () {
  "use strict";

  const state = {
    products: [],
    meta: { quantity_rules: [], cart_rules: [], coupons: [], flash_sale_end: null },
    cart: JSON.parse(localStorage.getItem("em_cart") || "{}"), // { productId: qty }
    appliedCoupon: null,
    notifyList: JSON.parse(localStorage.getItem("em_notify") || "[]"), // out-of-stock alerts
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

  // ------------------------------------------------------------------ fetch
  async function loadMeta() {
    const res = await fetch("/api/meta");
    state.meta = await res.json();
    renderCoupons();
    startFlashTimer();
  }

  async function loadProducts(params) {
    const qs = new URLSearchParams(params || {}).toString();
    const res = await fetch("/api/products" + (qs ? "?" + qs : ""));
    return res.json();
  }

  async function loadInitialSections() {
    const [flash, trending, all] = await Promise.all([
      loadProducts({ flash_sale: "1" }),
      loadProducts({ trending: "1" }),
      loadProducts({}),
    ]);
    state.products = all;
    renderRow("flashSaleRow", flash, true);
    renderRow("trendingRow", trending, false);
    renderGrid(all);
  }

  // -------------------------------------------------------------- rendering
  function starRow(rating) {
    return `<span class="em-star">${rating.toFixed(1)} ★</span>`;
  }

  function productCard(p) {
    const outOfStock = p.stock <= 0;
    const qty = state.cart[p.id] || 0;
    return `
    <div class="em-card" data-id="${p.id}">
      <div class="em-card-media">
        <img src="${p.image_url}" alt="${p.name}" loading="lazy">
        ${p.discount_percent > 0 ? `<span class="em-badge">${p.discount_percent}% OFF</span>` : ""}
        ${p.is_flash_sale ? `<span class="em-badge em-badge-trend"><i class="bi bi-lightning-charge-fill"></i></span>` : ""}
        ${outOfStock ? `<span class="em-badge-oos">Out of Stock</span>` : ""}
      </div>
      <div class="em-card-body">
        <div class="em-card-cat">${p.category} · ${p.brand}</div>
        <div class="em-card-name">${p.name}</div>
        <div class="em-card-rating">${starRow(p.rating)} <span>${p.warranty_months}mo warranty</span></div>
        <div class="em-card-price-row">
          <span class="em-price-offer">${rupee(p.offer_price)}</span>
          <span class="em-price-mrp">${rupee(p.mrp)}</span>
          <span class="em-price-discount">${p.discount_percent}% off</span>
        </div>
        ${p.stock > 0 && p.stock <= 10 ? `<div class="em-card-stock">Only ${p.stock} left!</div>` : ""}
        <div class="em-card-actions" data-actions>
          ${cardActionsHtml(p, qty, outOfStock)}
        </div>
      </div>
    </div>`;
  }

  function cardActionsHtml(p, qty, outOfStock) {
    if (outOfStock) {
      const notified = state.notifyList.includes(String(p.id));
      return notified
        ? `<button class="em-btn em-btn-outline em-btn-notified" disabled style="flex:1;justify-content:center;"><i class="bi bi-bell-fill"></i> We'll notify you</button>`
        : `<button class="em-btn em-btn-outline" data-notify="${p.id}" style="flex:1;justify-content:center;"><i class="bi bi-bell"></i> Notify Me</button>`;
    }
    if (qty > 0) {
      return `
        <div class="em-qty-stepper">
          <button data-dec="${p.id}">−</button>
          <span>${qty}</span>
          <button data-inc="${p.id}">+</button>
        </div>
        <button class="em-btn em-btn-accent" data-buynow="${p.id}">Buy Now</button>`;
    }
    return `
      <button class="em-btn em-btn-outline" data-add="${p.id}"><i class="bi bi-cart-plus"></i> Add</button>
      <button class="em-btn em-btn-accent" data-buynow="${p.id}">Buy Now</button>`;
  }

  function refreshCardActions(id) {
    const card = document.querySelector(`.em-card[data-id="${id}"]`);
    if (!card) return;
    const p = state.products.find((x) => x.id == id);
    if (!p) return;
    const qty = state.cart[id] || 0;
    card.querySelector("[data-actions]").innerHTML = cardActionsHtml(p, qty, p.stock <= 0);
  }

  function renderRow(elId, list, isFlash) {
    const el = document.getElementById(elId);
    if (!list.length) {
      el.innerHTML = `<p class="text-muted small">No items right now.</p>`;
      return;
    }
    el.innerHTML = list.map(productCard).join("");
  }

  function renderGrid(list) {
    const el = document.getElementById("productGrid-inner");
    const empty = document.getElementById("emptyState");
    if (!list.length) {
      el.innerHTML = "";
      empty.classList.remove("d-none");
      return;
    }
    empty.classList.add("d-none");
    el.innerHTML = list.map(productCard).join("");
  }

  function renderCoupons() {
    const el = document.getElementById("couponSuggestions");
    el.innerHTML = state.meta.coupons
      .map(
        (c) => `
      <div class="em-coupon-chip" data-code="${c.code}">
        <span>${c.discount_type === "percent" ? c.discount_value + "% OFF" : rupee(c.discount_value) + " OFF"} on ₹${c.min_cart_value}+</span>
        <strong>${c.code}</strong>
      </div>`
      )
      .join("");
    $$(".em-coupon-chip").forEach((chip) =>
      chip.addEventListener("click", () => {
        $("#couponInput").value = chip.dataset.code;
        applyCoupon();
      })
    );
  }

  // ------------------------------------------------------------ flash timer
  function startFlashTimer() {
    const end = new Date(state.meta.flash_sale_end).getTime();
    function tick() {
      const diff = Math.max(0, end - Date.now());
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      $("#tHours").textContent = String(h).padStart(2, "0");
      $("#tMinutes").textContent = String(m).padStart(2, "0");
      $("#tSeconds").textContent = String(s).padStart(2, "0");
    }
    tick();
    setInterval(tick, 1000);
  }

  // ------------------------------------------------------------------ cart
  function saveCart() {
    localStorage.setItem("em_cart", JSON.stringify(state.cart));
  }

  function findProduct(id) {
    return state.products.find((p) => p.id == id);
  }

  function changeQty(id, delta) {
    const p = findProduct(id);
    if (!p) return;
    const current = state.cart[id] || 0;
    let next = current + delta;
    if (next < 0) next = 0;
    if (next > p.stock) next = p.stock;
    if (next === 0) delete state.cart[id];
    else state.cart[id] = next;
    saveCart();
    refreshCardActions(id);
    renderCartSummary();
  }

  function removeFromCart(id) {
    delete state.cart[id];
    saveCart();
    refreshCardActions(id);
    renderCartSummary();
  }

  // ------------------------------------------------------ out-of-stock alerts
  function notifyMe(id, btnEl) {
    const key = String(id);
    if (!state.notifyList.includes(key)) {
      state.notifyList.push(key);
      localStorage.setItem("em_notify", JSON.stringify(state.notifyList));
    }
    const p = findProduct(id);
    if (btnEl) {
      btnEl.outerHTML = `<button class="em-btn em-btn-outline em-btn-notified" disabled style="flex:1;justify-content:center;"><i class="bi bi-bell-fill"></i> We'll notify you</button>`;
    }
    showToast(`We'll email you the moment "${p ? p.name : "this item"}" is back in stock.`);
  }

  // -------------------------------------------------------- discount engine
  function bestQuantityDiscountPercent(qty) {
    const rule = state.meta.quantity_rules
      .filter((r) => qty >= r.min_qty)
      .sort((a, b) => b.extra_percent - a.extra_percent)[0];
    return rule ? rule.extra_percent : 0;
  }

  function bestCartTierPercent(subtotal) {
    const rule = state.meta.cart_rules
      .filter((r) => subtotal >= r.min_value)
      .sort((a, b) => b.percent - a.percent)[0];
    return rule || null;
  }

  function couponDiscountAmount(subtotal) {
    if (!state.appliedCoupon) return 0;
    const c = state.appliedCoupon;
    if (subtotal < c.min_cart_value) return 0;
    if (c.discount_type === "percent") {
      let amt = (subtotal * c.discount_value) / 100;
      if (c.max_discount) amt = Math.min(amt, c.max_discount);
      return amt;
    }
    return Math.min(c.discount_value, subtotal);
  }

  function computeCartTotals() {
    const items = Object.entries(state.cart).map(([id, qty]) => {
      const p = findProduct(id);
      return { p, qty };
    }).filter((x) => x.p);

    let totalMrp = 0, totalBase = 0, totalQtyDiscount = 0;
    items.forEach(({ p, qty }) => {
      totalMrp += p.mrp * qty;
      const lineBase = p.offer_price * qty;
      totalBase += lineBase;
      const pct = bestQuantityDiscountPercent(qty);
      totalQtyDiscount += (lineBase * pct) / 100;
    });

    const subtotalAfterQty = totalBase - totalQtyDiscount;
    const tier = bestCartTierPercent(subtotalAfterQty);
    const tierDiscount = tier ? (subtotalAfterQty * tier.percent) / 100 : 0;
    const couponAmt = couponDiscountAmount(subtotalAfterQty);
    const cartDiscount = Math.max(tierDiscount, couponAmt);
    const usedCoupon = couponAmt > tierDiscount && state.appliedCoupon;

    const payable = Math.max(0, subtotalAfterQty - cartDiscount);
    const productDiscount = totalMrp - totalBase;
    const totalSaved = totalMrp - payable;

    return { items, totalMrp, totalBase, productDiscount, totalQtyDiscount, cartDiscount, payable, totalSaved, subtotalAfterQty, tier, usedCoupon };
  }

  function renderCartSummary() {
    const totals = computeCartTotals();
    const count = Object.values(state.cart).reduce((a, b) => a + b, 0);
    $("#navCartCount").textContent = count;

    // cart items list
    const itemsEl = $("#cartItems");
    if (!totals.items.length) {
      itemsEl.innerHTML = `<div class="em-cart-empty">Your cart is empty. Add products to see live savings.</div>`;
      $("#savingsBox").style.display = "none";
      $("#checkoutBtn").disabled = true;
    } else {
      itemsEl.innerHTML = totals.items
        .map(
          ({ p, qty }) => `
        <div class="em-cart-item" data-cart-id="${p.id}">
          <img src="${p.image_url}" alt="${p.name}">
          <div class="em-cart-item-info">
            <div class="em-cart-item-name">${p.name}</div>
            <div class="em-cart-item-price">${rupee(p.offer_price)} × ${qty}</div>
          </div>
          <div class="em-cart-item-controls">
            <button data-cart-dec="${p.id}">−</button>
            <span>${qty}</span>
            <button data-cart-inc="${p.id}">+</button>
          </div>
          <button class="em-cart-remove" data-cart-remove="${p.id}"><i class="bi bi-trash3"></i></button>
        </div>`
        )
        .join("");
      $("#savingsBox").style.display = "block";
      $("#checkoutBtn").disabled = false;
    }

    $("#sumMrp").textContent = rupee(totals.totalMrp);
    $("#sumProductDiscount").textContent = "-" + rupee(totals.productDiscount);
    $("#sumQtyDiscount").textContent = "-" + rupee(totals.totalQtyDiscount);
    $("#sumCartDiscount").textContent = "-" + rupee(totals.cartDiscount);
    $("#sumPayable").textContent = rupee(totals.payable);
    $("#sumTotalSaved").textContent = rupee(totals.totalSaved);

    // cart value progress + tier list
    const rules = [...state.meta.cart_rules].sort((a, b) => a.min_value - b.min_value);
    const maxTier = rules[rules.length - 1];
    const pct = maxTier ? Math.min(100, (totals.subtotalAfterQty / maxTier.min_value) * 100) : 0;
    $("#cartValueFill").style.width = pct + "%";
    $("#cartTierList").innerHTML = rules
      .map((r) => {
        const reached = totals.subtotalAfterQty >= r.min_value;
        const isCurrentBest = totals.tier && totals.tier.min_value === r.min_value && !totals.usedCoupon;
        const cls = isCurrentBest ? "em-tier-active" : reached ? "em-tier-done" : "";
        return `<li class="${cls}"><span>Spend ₹${r.min_value.toLocaleString("en-IN")}+</span><span>${r.percent}% off ${reached ? "✓" : ""}</span></li>`;
      })
      .join("");

    // mobile offcanvas mirror
    $("#mobileCartBody").innerHTML = itemsEl.innerHTML || `<div class="em-cart-empty">Cart is empty.</div>`;

    bindCartItemControls();
  }

  function bindCartItemControls() {
    $$("[data-cart-inc]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.cartInc, 1)));
    $$("[data-cart-dec]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.cartDec, -1)));
    $$("[data-cart-remove]").forEach((b) => b.addEventListener("click", () => removeFromCart(b.dataset.cartRemove)));
  }

  // -------------------------------------------------------------- coupons
  function applyCoupon() {
    const code = $("#couponInput").value.trim().toUpperCase();
    const msg = $("#couponMsg");
    if (!code) return;
    const coupon = state.meta.coupons.find((c) => c.code === code);
    if (!coupon) {
      msg.textContent = "Invalid coupon code.";
      msg.className = "em-coupon-msg err";
      return;
    }
    const totals = computeCartTotals();
    if (totals.subtotalAfterQty < coupon.min_cart_value) {
      msg.textContent = `Add items worth ₹${coupon.min_cart_value - Math.round(totals.subtotalAfterQty)} more to use ${code}.`;
      msg.className = "em-coupon-msg err";
      return;
    }
    state.appliedCoupon = coupon;
    msg.textContent = `${code} applied successfully!`;
    msg.className = "em-coupon-msg ok";
    renderCartSummary();
  }

  // ------------------------------------------------------------- checkout
  async function performCheckout() {
    const totals = computeCartTotals();
    if (!totals.items.length) return;
    const items = totals.items.map(({ p, qty }) => ({ id: p.id, qty }));
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    const data = await res.json();
    if (data.order_id) {
      showToast(`Order ${data.order_id} placed! You saved ${rupee(totals.totalSaved)}.`);
      spawnCheckoutFireworks();
      state.cart = {};
      state.appliedCoupon = null;
      saveCart();
      $("#couponInput").value = "";
      $("#couponMsg").textContent = "";
      await loadInitialSections();
      renderCartSummary();
      const oc = bootstrap.Offcanvas.getInstance($("#cartOffcanvas"));
      if (oc) oc.hide();
    }
  }

  function showToast(text) {
    const toast = $("#orderToast");
    toast.innerHTML = `<i class="bi bi-check-circle-fill" style="color:var(--accent)"></i> ${text}`;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3800);
  }

  // --------------------------------------------------------- offers modal
  function openOffersModal(id) {
    const p = findProduct(id);
    if (!p) return;
    renderOffersModal(p);
    $("#offersModalOverlay").classList.add("show");
    if (p.discount_percent > 0) spawnBalloons();
  }

  function closeOffersModal() {
    $("#offersModalOverlay").classList.remove("show");
  }

  function renderOffersModal(p) {
    const qtyRows = [...state.meta.quantity_rules]
      .sort((a, b) => a.min_qty - b.min_qty)
      .map((r) => `<div class="em-offer-row"><i class="bi bi-check-circle-fill"></i> Buy ${r.min_qty}+ units → extra ${r.extra_percent}% off</div>`)
      .join("");

    const cartRows = [...state.meta.cart_rules]
      .sort((a, b) => a.min_value - b.min_value)
      .map((r) => `<div class="em-offer-row"><i class="bi bi-check-circle-fill"></i> Cart worth ₹${r.min_value.toLocaleString("en-IN")}+ → ${r.percent}% off</div>`)
      .join("");

    const applicableCoupons = state.meta.coupons.filter((c) => c.min_cart_value <= p.offer_price * 3);
    const couponChips = state.meta.coupons
      .map((c) => `<span class="em-offer-coupon-chip">${c.code}</span>`)
      .join("");

    const flashRow = p.is_flash_sale
      ? `<div class="em-offer-row em-offer-flash"><i class="bi bi-lightning-charge-fill"></i> Part of today's Flash Sale — limited time price</div>`
      : "";

    const productDiscountRow = p.discount_percent > 0
      ? `<div class="em-offer-row"><i class="bi bi-tag-fill"></i> ${p.discount_percent}% off MRP — you save ${rupee(p.mrp - p.offer_price)} right now</div>`
      : `<div class="em-offer-row"><i class="bi bi-info-circle-fill"></i> No direct discount on this item currently, but quantity/cart offers below still apply.</div>`;

    $("#offersModalBody").innerHTML = `
      <div class="em-offer-product">
        <img src="${p.image_url}" alt="${p.name}">
        <div>
          <h3>${p.name}</h3>
          <div class="em-offer-price">${rupee(p.offer_price)} <span class="em-price-mrp">${rupee(p.mrp)}</span></div>
        </div>
      </div>
      ${flashRow}
      ${productDiscountRow}
      <div class="em-offer-section-title">Quantity Discounts</div>
      ${qtyRows}
      <div class="em-offer-section-title">Cart-Value Discounts</div>
      ${cartRows}
      <div class="em-offer-section-title">Coupons You Can Apply</div>
      ${applicableCoupons.length ? couponChips : `<div class="em-offer-row"><i class="bi bi-info-circle-fill"></i> Add more items to unlock coupon codes.</div>`}
    `;
  }

  // ------------------------------------------------------ balloon celebration
  function spawnBalloons() {
    const layer = $("#balloonLayer");
    const colors = ["#5B2EFF", "#C6FF3D", "#FF3D57", "#1CA672", "#FF7A3D", "#2A1868"];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const b = document.createElement("div");
      b.className = "em-balloon";
      const left = Math.random() * 100;
      const drift = (Math.random() * 160 - 80) + "px";
      const rot = (Math.random() * 30 - 15) + "deg";
      const delay = Math.random() * 0.5;
      const duration = 2.6 + Math.random() * 1.2;
      b.style.left = left + "%";
      b.style.background = colors[Math.floor(Math.random() * colors.length)];
      b.style.setProperty("--drift", drift);
      b.style.setProperty("--rot", rot);
      b.style.animationDelay = delay + "s";
      b.style.animationDuration = duration + "s";
      layer.appendChild(b);
      setTimeout(() => b.remove(), (delay + duration) * 1000 + 200);
    }
  }

  // ------------------------------------------------------ cracker celebration
  // Fires a firework-style spark burst from (x, y). Used on add-to-cart /
  // buy-now for discounted items, and in a multi-burst "big" mode on checkout.
  const CRACKER_COLORS = ["#5B2EFF", "#C6FF3D", "#FF3D57", "#1CA672", "#FF7A3D", "#FFD23D", "#2FE0C4"];

  function spawnCrackers(x, y, big) {
    const layer = $("#crackerLayer");
    const sparkCount = big ? 34 : 18;
    for (let i = 0; i < sparkCount; i++) {
      const spark = document.createElement("div");
      spark.className = "em-spark" + (Math.random() > 0.6 ? " em-spark-square" : "");
      const angle = Math.random() * Math.PI * 2;
      const dist = (big ? 140 : 80) + Math.random() * (big ? 120 : 60);
      const tx = Math.cos(angle) * dist + "px";
      const ty = Math.sin(angle) * dist + "px";
      const size = 5 + Math.random() * 6;
      const dur = (0.7 + Math.random() * 0.6).toFixed(2) + "s";
      spark.style.left = x + "px";
      spark.style.top = y + "px";
      spark.style.width = size + "px";
      spark.style.height = size + "px";
      spark.style.background = CRACKER_COLORS[Math.floor(Math.random() * CRACKER_COLORS.length)];
      spark.style.setProperty("--tx", tx);
      spark.style.setProperty("--ty", ty);
      spark.style.setProperty("--dur", dur);
      layer.appendChild(spark);
      setTimeout(() => spark.remove(), 1100);
    }
  }

  function spawnCrackersAtElement(el, big) {
    const rect = el.getBoundingClientRect();
    spawnCrackers(rect.left + rect.width / 2, rect.top + rect.height / 2, big);
  }

  function spawnCheckoutFireworks() {
    // several bursts across the top of the viewport for a fuller celebration
    const w = window.innerWidth;
    const positions = [w * 0.2, w * 0.5, w * 0.8];
    positions.forEach((x, i) => {
      setTimeout(() => spawnCrackers(x, window.innerHeight * 0.3, true), i * 180);
    });
    spawnBalloons();
  }

  // -------------------------------------------------------------- filters
  let searchDebounce;
  function applyFilters() {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(async () => {
      const params = {
        search: $("#navSearchInput").value.trim(),
        category: $("#categoryFilter").value,
        sort: $("#sortFilter").value,
        in_stock: $("#inStockOnly").checked ? "1" : "",
      };
      Object.keys(params).forEach((k) => !params[k] && delete params[k]);
      const list = await loadProducts(params);
      state.products = mergeProducts(list);
      renderGrid(list);
    }, 250);
  }

  function mergeProducts(list) {
    // keep full catalog reference for cart math even while grid is filtered
    const map = new Map(state.products.map((p) => [p.id, p]));
    list.forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }

  // ------------------------------------------------- versatile split screen
  function initSplitDashboard() {
    const split = $("#emSplit");
    const handle = $("#splitHandle");
    if (!split || !handle) return;

    // restore any previously saved custom ratio
    const savedRatio = localStorage.getItem("em_split_ratio");
    if (savedRatio) split.style.setProperty("--em-split-ratio", savedRatio);

    let dragging = false;
    const startDrag = () => { dragging = true; handle.classList.add("dragging"); document.body.style.userSelect = "none"; };
    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove("dragging");
      document.body.style.userSelect = "";
    };
    const onMove = (clientX) => {
      if (!dragging || split.classList.contains("em-split-stacked")) return;
      const rect = split.getBoundingClientRect();
      let pct = ((clientX - rect.left) / rect.width) * 100;
      pct = Math.min(78, Math.max(22, pct));
      const ratio = `${pct}% ${100 - pct}%`;
      split.style.setProperty("--em-split-ratio", ratio);
      localStorage.setItem("em_split_ratio", ratio);
    };

    handle.addEventListener("mousedown", startDrag);
    document.addEventListener("mousemove", (e) => onMove(e.clientX));
    document.addEventListener("mouseup", stopDrag);
    handle.addEventListener("touchstart", startDrag, { passive: true });
    document.addEventListener("touchmove", (e) => e.touches[0] && onMove(e.touches[0].clientX), { passive: true });
    document.addEventListener("touchend", stopDrag);

    // preset layout buttons
    $$(".em-layout-btn").forEach((b) =>
      b.addEventListener("click", () => {
        $$(".em-layout-btn").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        applyLayout(b.dataset.layout);
      })
    );
  }

  function applyLayout(mode) {
    const split = $("#emSplit");
    const offers = document.querySelector(".em-offers-col");
    const admin = document.querySelector(".em-admin-col");
    split.classList.remove("em-split-stacked");
    offers.classList.remove("em-split-hidden");
    admin.classList.remove("em-split-hidden");
    split.style.setProperty("--em-split-ratio", localStorage.getItem("em_split_ratio") || "1fr 1fr");

    if (mode === "offers") {
      admin.classList.add("em-split-hidden");
      split.style.setProperty("--em-split-ratio", "1fr 0fr");
    } else if (mode === "admin") {
      offers.classList.add("em-split-hidden");
      split.style.setProperty("--em-split-ratio", "0fr 1fr");
    } else if (mode === "stacked") {
      split.classList.add("em-split-stacked");
    }
    // "split" mode: defaults above already restore the normal two-column view
  }

  // ---------------------------------------------------------------- events
  function bindGlobalEvents() {
    document.body.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]");
      const inc = e.target.closest("[data-inc]");
      const dec = e.target.closest("[data-dec]");
      const buy = e.target.closest("[data-buynow]");
      const notify = e.target.closest("[data-notify]");
      if (add) {
        changeQty(add.dataset.add, 1);
        const p = findProduct(add.dataset.add);
        if (p && p.discount_percent > 0) spawnCrackersAtElement(add);
      }
      if (inc) changeQty(inc.dataset.inc, 1);
      if (dec) changeQty(dec.dataset.dec, -1);
      if (buy) {
        const id = buy.dataset.buynow;
        const p = findProduct(id);
        if (!state.cart[id]) changeQty(id, 1);
        if (p && p.discount_percent > 0) spawnCrackersAtElement(buy);
        performCheckout();
      }
      if (notify) notifyMe(notify.dataset.notify, notify);

      // Clicking the card itself (not a button inside it) opens the offers modal
      const card = e.target.closest(".em-card");
      const actionHit = add || inc || dec || buy || notify;
      if (card && !actionHit) {
        openOffersModal(card.dataset.id);
      }
    });

    $("#offersModalClose").addEventListener("click", closeOffersModal);
    $("#offersModalOverlay").addEventListener("click", (e) => {
      if (e.target.id === "offersModalOverlay") closeOffersModal();
    });

    $("#navSearchInput").addEventListener("input", applyFilters);
    $("#categoryFilter").addEventListener("change", applyFilters);
    $("#sortFilter").addEventListener("change", applyFilters);
    $("#inStockOnly").addEventListener("change", applyFilters);
    $("#applyCouponBtn").addEventListener("click", applyCoupon);
    $("#couponInput").addEventListener("keydown", (e) => e.key === "Enter" && applyCoupon());
    $("#checkoutBtn").addEventListener("click", performCheckout);
    $("#openCartBtn").addEventListener("click", () => {
      new bootstrap.Offcanvas($("#cartOffcanvas")).show();
    });
  }

  // ------------------------------------------------------------------ init
  async function init() {
    bindGlobalEvents();
    initSplitDashboard();
    await loadMeta();
    await loadInitialSections();
    renderCartSummary();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
