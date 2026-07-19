(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

  let inventoryCache = [];

  function showToast(text, isWarn) {
    const toast = $("#adminToast");
    toast.innerHTML = `<i class="bi bi-${isWarn ? "exclamation-triangle-fill" : "check-circle-fill"}" style="color:${isWarn ? "#FF3D57" : "var(--accent)"}"></i> ${text}`;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3000);
  }

  async function loadStats() {
    const res = await fetch("/api/admin/stats");
    const s = await res.json();
    renderKpis(s);
    renderLowStock(s.low_stock);
    renderTopProducts(s.top_products);
    renderCategoryChart(s.category_split);
  }

  function renderKpis(s) {
    const budgetUsedPct = Math.round((s.inventory_value / s.total_budget) * 100);
    const cards = [
      { icon: "bi-cash-stack", label: "Total Revenue", value: rupee(s.revenue_all_time), sub: `+${rupee(s.revenue_today)} today`, accent: true },
      { icon: "bi-graph-up-arrow", label: "Total Profit", value: rupee(s.profit_all_time), sub: "All-time" },
      { icon: "bi-people-fill", label: "Footfall Today", value: s.footfall_today.toLocaleString("en-IN"), sub: "Visitors" },
      { icon: "bi-wallet2", label: "Inventory Value vs Budget", value: rupee(s.inventory_value), sub: budgetUsedPct > 100 ? `Over ₹${(s.total_budget/100000).toFixed(0)}L budget by ${budgetUsedPct - 100}%` : `${budgetUsedPct}% of ₹${(s.total_budget/100000).toFixed(0)}L budget used`, warn: budgetUsedPct > 80 },
      { icon: "bi-box-seam", label: "Inventory Units", value: s.total_stock_units.toLocaleString("en-IN"), sub: `${s.total_products} SKUs` },
      { icon: "bi-exclamation-triangle-fill", label: "Low Stock Alerts", value: s.low_stock.length, sub: "Products ≤ 10 units", warn: s.low_stock.length > 0 },
    ];
    $("#kpiGrid").innerHTML = cards
      .map(
        (c) => `
      <div class="em-kpi-card ${c.accent ? "accent" : ""}">
        <div class="em-kpi-icon"><i class="bi ${c.icon}"></i></div>
        <div class="em-kpi-label">${c.label}</div>
        <div class="em-kpi-value">${c.value}</div>
        <div class="em-kpi-sub ${c.warn ? "warn" : ""}">${c.sub}</div>
      </div>`
      )
      .join("");
  }

  function renderLowStock(items) {
    $("#lowStockCount").textContent = items.length;
    $("#lowStockGrid").innerHTML = items.length
      ? items
          .map(
            (p) => `
      <div class="em-low-stock-item">
        <img src="${p.image_url}" alt="${p.name}">
        <div>
          <div class="name">${p.name}</div>
          <div class="cat">${p.category}</div>
        </div>
        <div class="stock">${p.stock === 0 ? "OUT" : p.stock + " left"}</div>
      </div>`
          )
          .join("")
      : `<p class="text-muted small">All products are well stocked.</p>`;
  }

  function renderTopProducts(list) {
    $("#topProductsTable tbody").innerHTML = list
      .map(
        (p) => `<tr><td>${p.name}</td><td>${p.category}</td><td>${p.units_sold}</td><td>${rupee(p.revenue)}</td></tr>`
      )
      .join("");
  }

  // ------------------------------------------------------------- charts
  let salesChartInstance, footfallChartInstance, categoryChartInstance;

  async function renderSalesChart() {
    const res = await fetch("/api/admin/sales");
    const data = await res.json();
    const labels = data.map((d) => d.sale_date.slice(5));
    const ctx = $("#salesChart").getContext("2d");
    if (salesChartInstance) salesChartInstance.destroy();
    salesChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "Revenue", data: data.map((d) => d.revenue), borderColor: "#5B2EFF", backgroundColor: "rgba(91,46,255,0.08)", fill: true, tension: 0.35, pointRadius: 0 },
          { label: "Profit", data: data.map((d) => d.profit), borderColor: "#1CA672", backgroundColor: "rgba(28,166,114,0.08)", fill: true, tension: 0.35, pointRadius: 0 },
        ],
      },
      options: { responsive: true, plugins: { legend: { position: "bottom" } }, scales: { y: { beginAtZero: true } } },
    });
  }

  async function renderFootfallChart() {
    const res = await fetch("/api/admin/footfall");
    const data = await res.json();
    const labels = data.map((d) => d.date.slice(5));
    const ctx = $("#footfallChart").getContext("2d");
    if (footfallChartInstance) footfallChartInstance.destroy();
    footfallChartInstance = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets: [{ label: "Visitors", data: data.map((d) => d.visitor_count), backgroundColor: "#C6FF3D" }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
    });
  }

  function renderCategoryChart(list) {
    const ctx = $("#categoryChart").getContext("2d");
    if (categoryChartInstance) categoryChartInstance.destroy();
    const palette = ["#5B2EFF", "#C6FF3D", "#FF3D57", "#1CA672", "#FF7A3D", "#2A1868", "#8FCC00", "#4a22e0", "#E8730A", "#160B33"];
    categoryChartInstance = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: list.map((c) => c.category),
        datasets: [{ data: list.map((c) => c.revenue), backgroundColor: palette }],
      },
      options: { responsive: true, plugins: { legend: { position: "right", labels: { boxWidth: 12, font: { size: 11 } } } } },
    });
  }

  // --------------------------------------------------------- inventory mgmt
  async function loadInventory() {
    const res = await fetch("/api/admin/products");
    inventoryCache = await res.json();
    renderInventory(inventoryCache);
  }

  function stockPill(stock) {
    if (stock === 0) return `<span class="em-stock-pill em-stock-out">OUT</span>`;
    if (stock <= 10) return `<span class="em-stock-pill em-stock-low">${stock} left</span>`;
    return `<span class="em-stock-pill em-stock-ok">${stock} in stock</span>`;
  }

  function renderInventory(list) {
    $("#inventoryTable tbody").innerHTML = list
      .map(
        (p) => `
      <tr data-row="${p.id}">
        <td><span class="em-inv-name"><img class="em-inv-thumb" src="${p.image_url}">${p.name}</span></td>
        <td>${p.category}</td>
        <td><input class="em-inv-input" type="number" data-field="mrp" data-id="${p.id}" value="${p.mrp}"></td>
        <td><input class="em-inv-input" type="number" data-field="offer_price" data-id="${p.id}" value="${p.offer_price}"></td>
        <td><input class="em-inv-input" type="number" data-field="discount_percent" data-id="${p.id}" value="${p.discount_percent}"></td>
        <td><input class="em-inv-input" type="number" data-field="stock" data-id="${p.id}" value="${p.stock}"></td>
        <td>${stockPill(p.stock)}</td>
        <td><button class="em-save-btn" data-save="${p.id}">Save</button></td>
      </tr>`
      )
      .join("");

    document.querySelectorAll("[data-save]").forEach((btn) =>
      btn.addEventListener("click", () => saveInventoryRow(btn.dataset.save))
    );
  }

  async function saveInventoryRow(id) {
    const row = document.querySelector(`tr[data-row="${id}"]`);
    const payload = {};
    row.querySelectorAll("[data-field]").forEach((inp) => (payload[inp.dataset.field] = Number(inp.value)));
    const res = await fetch(`/api/admin/products/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast("Inventory updated.");
      loadStats();
      loadInventory();
    } else {
      showToast("Update failed.", true);
    }
  }

  $("#inventorySearch") &&
    $("#inventorySearch").addEventListener("input", (e) => {
      const term = e.target.value.toLowerCase();
      renderInventory(inventoryCache.filter((p) => p.name.toLowerCase().includes(term) || p.category.toLowerCase().includes(term)));
    });

  async function init() {
    await loadStats();
    await renderSalesChart();
    await renderFootfallChart();
    await loadInventory();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
