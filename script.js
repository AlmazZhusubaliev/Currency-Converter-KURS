const API_KEY = "0cefbfb868f7240f421c5d6a";
const API_URL = `https://v6.exchangerate-api.com/v6/${API_KEY}/latest/USD`;

const CURRENCY_INFO = {
  USD: { name: "Доллар США", symbol: "$" },
  EUR: { name: "Евро", symbol: "€" },
  RUB: { name: "Российский рубль", symbol: "₽" },
  KGS: { name: "Кыргызский сом", symbol: "сом" },
  KZT: { name: "Казахстанский тенге", symbol: "₸" },
  GBP: { name: "Фунт стерлингов", symbol: "£" }
};

const FALLBACK_RATES = {
  USD: 1,
  EUR: 0.92,
  RUB: 91.25,
  KGS: 87.4,
  KZT: 455.0,
  GBP: 0.79
};

const HISTORY_API_URL = "https://api.frankfurter.dev/v2/rates";
const CODES = Object.keys(CURRENCY_INFO);

let favorites = loadCodes("kurs_favorites", []);
let compareCodes = loadCodes("kurs_compare", CODES);
let chartDays = 7;
let chartPoints = [];
let chartRequestId = 0;
const chartCache = new Map();

let rates = { ...FALLBACK_RATES };
let isLiveRates = false;

let historyList = JSON.parse(localStorage.getItem("kurs_history")) || [
  { from: "USD", to: "RUB", amount: 1000, result: 91250, timeLabel: "Сегодня, 12:30" },
  { from: "EUR", to: "RUB", amount: 250, result: 24750, timeLabel: "Сегодня, 11:42" },
  { from: "RUB", to: "USD", amount: 5000, result: 54.79, timeLabel: "Вчера, 18:15" },
  { from: "USD", to: "RUB", amount: 100, result: 9125, timeLabel: "Вчера, 16:08" }
];

document.addEventListener("DOMContentLoaded", async () => {
  renderSelectOptions();
  updateCurrencySubnames();
  renderFavorites();
  renderCompare();
  renderHistory();
  setupEvents();
  setupExtraEvents();
  loadChart();
  await loadExchangeRates();
  performConversion(false);
});

async function loadExchangeRates() {
  try {
    const response = await fetch(API_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    if (data && data.conversion_rates) {
      rates = { ...FALLBACK_RATES, ...data.conversion_rates };
      isLiveRates = true;

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");

      document.getElementById("live-badge-label").textContent = "Актуальные курсы";
      document.getElementById("status-text").textContent = "Онлайн-курсы";
      document.getElementById("last-updated-text").textContent = `Обновлено сегодня, ${hh}:${mm}`;
      document.getElementById("rate-source-note").textContent = "Пересчёт через курс USD по данным ExchangeRate-API";
      return;
    }
    throw new Error("Неверный формат ответа API");
  } catch (error) {
    console.warn("Используются резервные курсы:", error);
    isLiveRates = false;
    document.getElementById("live-badge-label").textContent = "Резервные курсы";
    document.getElementById("status-text").textContent = "Резерв";
    document.getElementById("rate-source-note").textContent = "Расчёт по резервному курсу (офлайн / лимит API)";
  }
}

function setupEvents() {
  const amountInput = document.getElementById("amount-input");
  const fromSelect = document.getElementById("from-select");
  const toSelect = document.getElementById("to-select");
  const convertBtn = document.getElementById("convert-btn");
  const swapBtn = document.getElementById("swap-btn");
  const clearHistoryBtn = document.getElementById("clear-history-btn");

  document.querySelectorAll(".quick-btn[data-amount]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".quick-btn[data-amount]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      amountInput.value = btn.dataset.amount;
      performConversion(false);
    });
  });

  amountInput.addEventListener("input", () => {
    const val = parseFloat(amountInput.value);
    document.querySelectorAll(".quick-btn[data-amount]").forEach(b => {
      b.classList.toggle("active", Number(b.dataset.amount) === val);
    });
    performConversion(false);
  });

  amountInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      performConversion(true);
    }
  });

  fromSelect.addEventListener("change", () => {
    onPairChange();
    performConversion(false);
  });

  toSelect.addEventListener("change", () => {
    onPairChange();
    performConversion(false);
  });

  swapBtn.addEventListener("click", () => {
    const temp = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = temp;
    onPairChange();
    performConversion(true);
  });

  convertBtn.addEventListener("click", () => {
    performConversion(true);
  });

  clearHistoryBtn.addEventListener("click", () => {
    historyList = [];
    localStorage.removeItem("kurs_history");
    renderHistory();
  });
}

function updateCurrencySubnames() {
  const fromVal = document.getElementById("from-select").value;
  const toVal = document.getElementById("to-select").value;

  document.getElementById("amount-code-label").textContent = fromVal;
  document.getElementById("from-subname").textContent = CURRENCY_INFO[fromVal]?.name || fromVal;
  document.getElementById("to-subname").textContent = CURRENCY_INFO[toVal]?.name || toVal;
}

function performConversion(saveToHistory) {
  renderCompare();

  const amountInput = document.getElementById("amount-input");
  const amountBox = document.getElementById("amount-box");
  const errorEl = document.getElementById("amount-error");
  const fromCode = document.getElementById("from-select").value;
  const toCode = document.getElementById("to-select").value;

  const amount = parseFloat(amountInput.value);

  if (!amount || amount <= 0 || Number.isNaN(amount)) {
    amountBox.classList.add("invalid");
    errorEl.classList.add("visible");
    return;
  }

  amountBox.classList.remove("invalid");
  errorEl.classList.remove("visible");

  const fromRate = rates[fromCode] || 1;
  const toRate = rates[toCode] || 1;

  const amountInUSD = amount / fromRate;
  const convertedValue = amountInUSD * toRate;
  const unitRate = (1 / fromRate) * toRate;

  const toInfo = CURRENCY_INFO[toCode] || { name: toCode, symbol: toCode };

  document.getElementById("result-source-line").textContent = `${formatNumber(amount)} ${fromCode} =`;
  document.getElementById("result-main-value").textContent = `${formatNumber(convertedValue)} ${toInfo.symbol}`;
  document.getElementById("result-target-name").textContent = toInfo.name;
  document.getElementById("rate-pair-text").textContent = `1 ${fromCode} = ${formatRate(unitRate)} ${toCode}`;

  if (saveToHistory) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");

    historyList.unshift({
      from: fromCode,
      to: toCode,
      amount,
      result: convertedValue,
      timeLabel: `Сегодня, ${hh}:${mm}`
    });

    historyList = historyList.slice(0, 6);
    localStorage.setItem("kurs_history", JSON.stringify(historyList));
    renderHistory();
  }
}

function renderHistory() {
  const grid = document.getElementById("history-grid");

  if (!historyList || historyList.length === 0) {
    grid.innerHTML = `<div class="history-empty">История переводов пуста. Нажмите «Конвертировать», чтобы сохранить расчёт.</div>`;
    return;
  }

  grid.innerHTML = historyList.map(item => `
    <article class="history-item-card">
      <div class="history-item-top">
        <span class="history-pair">${item.from} → ${item.to}</span>
        <span class="history-time">${item.timeLabel}</span>
      </div>
      <div class="history-item-bottom">
        <span class="history-from">${formatNumber(item.amount)} ${item.from}</span>
        <span class="history-arrow">→</span>
        <span class="history-to">${formatNumber(item.result)} ${item.to}</span>
      </div>
    </article>
  `).join("");
}

function formatNumber(num) {
  return Number(num).toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatRate(rate) {
  return Number(rate).toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  });
}
/* ===== Общее ===== */

function loadCodes(key, fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) return saved.filter(code => code in CURRENCY_INFO);
  } catch (error) {
    console.warn("Не удалось прочитать настройки:", error);
  }
  return [...fallback];
}

function favoritesFirst(codes) {
  return [...codes].sort((a, b) => favorites.includes(b) - favorites.includes(a));
}

function onPairChange() {
  updateCurrencySubnames();
  renderFavorites();
  loadChart();
}

function selectTarget(code) {
  const fromSelect = document.getElementById("from-select");
  const toSelect = document.getElementById("to-select");
  // если выбрали исходную валюту, меняем пару местами
  if (code === fromSelect.value) fromSelect.value = toSelect.value;
  toSelect.value = code;
  onPairChange();
  performConversion(false);
}

function setupExtraEvents() {
  document.querySelectorAll(".fav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      toggleFavorite(document.getElementById(`${btn.dataset.side}-select`).value);
    });
  });

  document.getElementById("favorites-list").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-code]");
    if (chip) selectTarget(chip.dataset.code);
  });

  document.getElementById("compare-toggles").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-code]");
    if (!chip) return;
    const code = chip.dataset.code;
    compareCodes = compareCodes.includes(code)
      ? compareCodes.filter(c => c !== code)
      : [...compareCodes, code];
    localStorage.setItem("kurs_compare", JSON.stringify(compareCodes));
    renderCompare();
    document.querySelector(`#compare-toggles [data-code="${code}"]`)?.focus();
  });

  document.getElementById("compare-grid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-code]");
    if (!card) return;
    selectTarget(card.dataset.code);
    document.getElementById("converter-section").scrollIntoView();
  });

  document.querySelectorAll(".period-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      chartDays = Number(btn.dataset.days);
      document.querySelectorAll(".period-btn").forEach(b => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-pressed", String(b === btn));
      });
      loadChart();
    });
  });

  document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", () => {
      document.querySelectorAll(".nav-link").forEach(l => l.classList.toggle("active", l === link));
    });
  });

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (chartPoints.length) drawChart(); }, 150);
  });
}

/* ===== Избранные валюты ===== */

function toggleFavorite(code) {
  favorites = favorites.includes(code)
    ? favorites.filter(c => c !== code)
    : [...favorites, code];
  localStorage.setItem("kurs_favorites", JSON.stringify(favorites));
  renderSelectOptions();
  renderFavorites();
  renderCompare();
}

// избранные валюты показываются первыми в обоих списках
function renderSelectOptions() {
  ["from-select", "to-select"].forEach(id => {
    const select = document.getElementById(id);
    const current = select.value;
    select.innerHTML = favoritesFirst(CODES)
      .map(code => `<option value="${code}">${code}${favorites.includes(code) ? " ★" : ""}</option>`)
      .join("");
    select.value = current;
  });
}

function renderFavorites() {
  ["from", "to"].forEach(side => {
    const code = document.getElementById(`${side}-select`).value;
    const btn = document.getElementById(`${side}-fav-btn`);
    const active = favorites.includes(code);
    const label = active ? `Убрать ${code} из избранного` : `Добавить ${code} в избранное`;
    btn.textContent = active ? "★" : "☆";
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
    btn.setAttribute("aria-label", label);
    btn.title = label;
  });

  const toCode = document.getElementById("to-select").value;
  document.getElementById("favorites-list").innerHTML = favorites.length
    ? favorites.map(code => `<button type="button" class="chip${code === toCode ? " active" : ""}" data-code="${code}" title="Перевести в ${CURRENCY_INFO[code].name}">★ ${code}</button>`).join("")
    : `<span class="favorites-empty">Нажмите ☆ над валютой, чтобы добавить её сюда</span>`;
}

/* ===== Сравнение валют ===== */

function renderCompare() {
  const fromCode = document.getElementById("from-select").value;
  const amount = parseFloat(document.getElementById("amount-input").value);
  const valid = amount > 0;
  const available = favoritesFirst(CODES.filter(code => code !== fromCode));

  document.getElementById("compare-sub").textContent = valid
    ? `${formatNumber(amount)} ${fromCode} в выбранных валютах`
    : "Введите сумму больше 0";

  document.getElementById("compare-toggles").innerHTML = available.map(code => {
    const on = compareCodes.includes(code);
    return `<button type="button" class="chip${on ? " active" : ""}" data-code="${code}" aria-pressed="${on}">${on ? "✓ " : ""}${code}</button>`;
  }).join("");

  const selected = available.filter(code => compareCodes.includes(code));
  document.getElementById("compare-grid").innerHTML = selected.length
    ? selected.map(code => {
        const unitRate = rates[code] / rates[fromCode];
        return `
          <button type="button" class="compare-card" data-code="${code}" title="Открыть в конвертере">
            <span class="compare-top">
              <span class="history-pair">${favorites.includes(code) ? "★ " : ""}${code}</span>
              <span class="history-time">${CURRENCY_INFO[code].name}</span>
            </span>
            <span class="compare-value">${valid ? `${formatNumber(amount * unitRate)} ${CURRENCY_INFO[code].symbol}` : "—"}</span>
            <span class="compare-rate">1 ${fromCode} = ${formatRate(unitRate)} ${code}</span>
          </button>`;
      }).join("")
    : `<div class="history-empty">Выберите хотя бы одну валюту для сравнения.</div>`;
}

/* ===== График курса ===== */

async function loadChart() {
  const fromCode = document.getElementById("from-select").value;
  const toCode = document.getElementById("to-select").value;
  const days = chartDays;
  const requestId = ++chartRequestId;

  document.getElementById("chart-sub").textContent = `1 ${fromCode} в ${toCode} за ${days} дней`;
  chartPoints = [];
  document.getElementById("chart-stats").innerHTML = "";
  document.getElementById("chart-table-body").innerHTML = "";

  if (fromCode === toCode) {
    showChartMessage("Выберите две разные валюты, чтобы увидеть график.");
    return;
  }
  showChartMessage("Загружаем историю курса…");

  const start = new Date();
  start.setDate(start.getDate() - days);
  const fromDate = start.toISOString().slice(0, 10);
  const url = `${HISTORY_API_URL}?base=${fromCode}&quotes=${toCode}&from=${fromDate}`;

  try {
    let points = chartCache.get(url);
    if (!points) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      points = data
        .filter(row => row.quote === toCode && row.rate > 0)
        .map(row => ({ date: row.date, rate: row.rate }))
        .sort((a, b) => a.date.localeCompare(b.date));
      if (points.length < 2) throw new Error("Недостаточно данных");
      chartCache.set(url, points);
    }
    if (requestId !== chartRequestId) return; // пользователь уже выбрал другое
    chartPoints = points;
    renderChartStats();
    renderChartTable();
    drawChart();
  } catch (error) {
    if (requestId !== chartRequestId) return;
    console.warn("История курса недоступна:", error);
    showChartMessage("Не удалось загрузить историю курса. Проверьте интернет и попробуйте снова.", true);
  }
}

function showChartMessage(text, canRetry = false) {
  const area = document.getElementById("chart-area");
  area.innerHTML = `<div class="chart-message"><span>${text}</span>${canRetry ? `<button type="button" class="quick-btn">Повторить</button>` : ""}</div>`;
  area.querySelector("button")?.addEventListener("click", loadChart);
}

function formatDate(iso, options = { day: "numeric", month: "short" }) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", options);
}

function renderChartStats() {
  const values = chartPoints.map(p => p.rate);
  const change = (values[values.length - 1] / values[0] - 1) * 100;
  const sign = change > 0 ? "▲ +" : change < 0 ? "▼ −" : "";
  const stats = [
    ["Последний", formatRate(values[values.length - 1])],
    ["Изменение", `${sign}${formatNumber(Math.abs(change))}%`],
    ["Минимум", formatRate(Math.min(...values))],
    ["Максимум", formatRate(Math.max(...values))]
  ];
  document.getElementById("chart-stats").innerHTML = stats
    .map(([label, value]) => `<div><span class="stat-label">${label}</span><strong class="stat-value">${value}</strong></div>`)
    .join("");
}

function renderChartTable() {
  document.getElementById("chart-table-body").innerHTML = `<table><thead><tr><th>Дата</th><th>Курс</th></tr></thead><tbody>${
    [...chartPoints].reverse().map(p => `<tr><td>${formatDate(p.date)}</td><td>${formatRate(p.rate)}</td></tr>`).join("")
  }</tbody></table>`;
}

// простой SVG-график без сторонних библиотек
function drawChart() {
  const area = document.getElementById("chart-area");
  const width = area.clientWidth;
  const height = area.clientHeight;
  const pad = { top: 14, right: 12, bottom: 28, left: 64 };

  const values = chartPoints.map(p => p.rate);
  let min = Math.min(...values);
  let max = Math.max(...values);
  const margin = (max - min) * 0.12 || max * 0.01;
  min -= margin;
  max += margin;

  const times = chartPoints.map(p => Date.parse(p.date));
  const x = i => pad.left + (times[i] - times[0]) / (times[times.length - 1] - times[0]) * (width - pad.left - pad.right);
  const y = v => pad.top + (max - v) / (max - min) * (height - pad.top - pad.bottom);

  const digits = Math.min(6, Math.max(2, 1 - Math.floor(Math.log10((max - min) / 3))));
  const tick = v => v.toLocaleString("ru-RU", { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const grid = [0, 1, 2, 3].map(i => {
    const v = min + (max - min) * i / 3;
    return `<line class="chart-gridline" x1="${pad.left}" x2="${width - pad.right}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="chart-axis" x="${pad.left - 10}" y="${y(v) + 4}" text-anchor="end">${tick(v)}</text>`;
  }).join("");

  const last = chartPoints.length - 1;
  const middle = Math.round(last / 2);
  const xLabels = [[0, "start"], [middle, "middle"], [last, "end"]]
    .map(([i, anchor]) => `<text class="chart-axis" x="${x(i)}" y="${height - 6}" text-anchor="${anchor}">${formatDate(chartPoints[i].date)}</text>`)
    .join("");

  const line = chartPoints.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.rate).toFixed(1)}`).join("");
  const bottom = height - pad.bottom;

  area.innerHTML = `
    <svg width="${width}" height="${height}" tabindex="0" role="img" aria-label="График курса. Стрелки влево и вправо переключают даты.">
      ${grid}${xLabels}
      <path class="chart-fill" d="${line}L${x(last)},${bottom}L${x(0)},${bottom}Z"/>
      <path class="chart-line" d="${line}"/>
      <line class="chart-cursor" y1="${pad.top}" y2="${bottom}" visibility="hidden"/>
      <circle class="chart-dot" r="5" cx="${x(last)}" cy="${y(values[last])}"/>
    </svg>
    <div class="chart-tooltip" hidden></div>`;

  const svg = area.querySelector("svg");
  const cursor = area.querySelector(".chart-cursor");
  const dot = area.querySelector(".chart-dot");
  const tooltip = area.querySelector(".chart-tooltip");
  let active = last;

  const show = i => {
    active = i;
    cursor.setAttribute("x1", x(i));
    cursor.setAttribute("x2", x(i));
    cursor.setAttribute("visibility", "visible");
    dot.setAttribute("cx", x(i));
    dot.setAttribute("cy", y(values[i]));
    tooltip.hidden = false;
    tooltip.innerHTML = `<strong>${formatRate(values[i])}</strong><span>${formatDate(chartPoints[i].date, { day: "numeric", month: "long" })}</span>`;
    const half = tooltip.offsetWidth / 2;
    tooltip.style.left = `${Math.min(width - half, Math.max(half, x(i)))}px`;
    tooltip.style.top = `${Math.max(0, y(values[i]) - tooltip.offsetHeight - 12)}px`;
  };
  const hide = () => {
    tooltip.hidden = true;
    cursor.setAttribute("visibility", "hidden");
    dot.setAttribute("cx", x(last));
    dot.setAttribute("cy", y(values[last]));
  };
  const onPointer = e => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let nearest = 0;
    chartPoints.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(nearest) - px)) nearest = i; });
    show(nearest);
  };

  svg.addEventListener("pointermove", onPointer);
  svg.addEventListener("pointerdown", onPointer);
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("focus", () => show(active));
  svg.addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    show(Math.min(last, Math.max(0, active + (e.key === "ArrowLeft" ? -1 : 1))));
  });
}
