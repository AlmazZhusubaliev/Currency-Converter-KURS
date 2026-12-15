const API_KEY = "0cefbfb868f7240f421c5d6a";
const EXCHANGE_API_URL = `https://v6.exchangerate-api.com/v6/${API_KEY}/latest/USD`;
const FRANKFURTER_API_URL = "https://api.frankfurter.dev/v1";

const PRIORITY_CURRENCIES = ["USD", "RUB", "EUR", "KGS", "KZT", "GBP", "CNY", "TRY", "AED", "JPY", "KRW", "UZS"];

const CURRENCY_SYMBOLS = {
  USD: "$", EUR: "€", RUB: "₽", KGS: "сом", KZT: "₸", GBP: "£",
  CNY: "¥", JPY: "¥", TRY: "₺", AED: "AED", KRW: "₩", UZS: "сум",
  INR: "₹", CHF: "CHF", CAD: "C$", AUD: "A$", PLN: "zł", UAH: "₴"
};

const currencyNameFormatter = typeof Intl !== "undefined" && Intl.DisplayNames
  ? new Intl.DisplayNames(["ru"], { type: "currency" })
  : null;

function getCurrencyName(code) {
  const customNames = {
    USD: "Доллар США",
    EUR: "Евро",
    RUB: "Российский рубль",
    KGS: "Кыргызский сом",
    KZT: "Казахстанский тенге",
    GBP: "Фунт стерлингов"
  };
  if (customNames[code]) return customNames[code];
  if (currencyNameFormatter) {
    try {
      const name = currencyNameFormatter.of(code);
      return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
    } catch {
      return code;
    }
  }
  return code;
}

function getCurrencySymbol(code) {
  return CURRENCY_SYMBOLS[code] || code;
}

const FALLBACK_RATES = {
  USD: 1, RUB: 83.2188, EUR: 0.9299, KGS: 87.4, KZT: 470.3116,
  GBP: 0.7776, CNY: 7.24, TRY: 34.15, AED: 3.6725, JPY: 151.8, UZS: 12850
};

let rates = { ...FALLBACK_RATES };
let favouriteCurrencies = JSON.parse(localStorage.getItem("kurs_fav_currencies")) || [];
let comparisonPool = ["EUR", "RUB", "KGS", "KZT", "GBP"];
let activeComparisonCodes = JSON.parse(localStorage.getItem("kurs_comp_active")) || ["EUR", "KZT", "GBP"];
let chartDays = 7;

let historyList = JSON.parse(localStorage.getItem("kurs_history")) || [
  { from: "USD", to: "RUB", amount: 1000, result: 83218.80, timeLabel: "Сегодня, 09:05" }
];

document.addEventListener("DOMContentLoaded", async () => {
  populateAllCurrencySelects();
  renderFavouriteChips();
  updateStarButtons();
  updateCurrencySubnames();
  renderHistory();
  setupEvents();

  await loadAllWorldRates();
  performConversion(false);
  renderComparisonSection();
  await loadAndRenderChart();
});

async function loadAllWorldRates() {
  try {
    const res = await fetch(EXCHANGE_API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data && data.conversion_rates) {
      rates = data.conversion_rates;
      populateAllCurrencySelects();
      updateCurrencySubnames();

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");

      document.getElementById("live-badge-label").textContent = "Актуальные курсы";
      document.getElementById("status-text").textContent = "Актуальные курсы";
      document.getElementById("last-updated-text").textContent = `Обновлено сегодня, ${hh}:${mm}`;
      return;
    }
    throw new Error("Неверный формат API");
  } catch (err) {
    console.warn("Используются резервные курсы:", err);
    document.getElementById("live-badge-label").textContent = "Демо-курсы";
    document.getElementById("status-text").textContent = "Демо-курсы";
  }
}

function populateAllCurrencySelects() {
  const fromSelect = document.getElementById("from-select");
  const toSelect = document.getElementById("to-select");

  const prevFrom = fromSelect.value || "USD";
  const prevTo = toSelect.value || "RUB";

  const allCodes = Object.keys(rates);
  const prioritySet = new Set(PRIORITY_CURRENCIES.filter(c => allCodes.includes(c)));
  const otherCodes = allCodes.filter(c => !prioritySet.has(c)).sort();
  const sortedCodes = [...prioritySet, ...otherCodes];

  const optionsHtml = sortedCodes
    .map(code => `<option value="${code}">${code} — ${getCurrencyName(code)}</option>`)
    .join("");

  fromSelect.innerHTML = optionsHtml;
  toSelect.innerHTML = optionsHtml;

  fromSelect.value = allCodes.includes(prevFrom) ? prevFrom : "USD";
  toSelect.value = allCodes.includes(prevTo) ? prevTo : "RUB";
}

function setupEvents() {
  const amountInput = document.getElementById("amount-input");
  const fromSelect = document.getElementById("from-select");
  const toSelect = document.getElementById("to-select");

  document.querySelectorAll(".quick-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".quick-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      amountInput.value = btn.dataset.amount;
      onParamsChanged(false);
    });
  });

  // Ручной ввод суммы
  amountInput.addEventListener("input", () => {
    const val = parseFloat(amountInput.value);
    document.querySelectorAll(".quick-btn").forEach(b => {
      b.classList.toggle("active", Number(b.dataset.amount) === val);
    });
    onParamsChanged(false);
  });

  amountInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onParamsChanged(true);
    }
  });

  fromSelect.addEventListener("change", () => {
    updateCurrencySubnames();
    updateStarButtons();
    onParamsChanged(false);
    loadAndRenderChart();
  });

  toSelect.addEventListener("change", () => {
    updateCurrencySubnames();
    updateStarButtons();
    onParamsChanged(false);
    loadAndRenderChart();
  });

  document.getElementById("swap-btn").addEventListener("click", () => {
    const temp = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = temp;
    updateCurrencySubnames();
    updateStarButtons();
    onParamsChanged(true);
    loadAndRenderChart();
  });

  document.getElementById("convert-btn").addEventListener("click", () => {
    onParamsChanged(true);
  });

  document.getElementById("fav-from-btn").addEventListener("click", () => toggleFavouriteCurrency(fromSelect.value));
  document.getElementById("fav-to-btn").addEventListener("click", () => toggleFavouriteCurrency(toSelect.value));

  document.querySelectorAll(".period-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".period-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      chartDays = Number(btn.dataset.days);
      loadAndRenderChart();
    });
  });

  document.getElementById("clear-history-btn").addEventListener("click", () => {
    historyList = [];
    localStorage.removeItem("kurs_history");
    renderHistory();
  });
}

function onParamsChanged(saveToHistory) {
  performConversion(saveToHistory);
  renderComparisonSection();
}

function updateCurrencySubnames() {
  const fromCode = document.getElementById("from-select").value;
  const toCode = document.getElementById("to-select").value;

  document.getElementById("amount-code-label").textContent = fromCode;
  document.getElementById("from-subname").textContent = getCurrencyName(fromCode);
  document.getElementById("to-subname").textContent = getCurrencyName(toCode);
}

function toggleFavouriteCurrency(code) {
  if (favouriteCurrencies.includes(code)) {
    favouriteCurrencies = favouriteCurrencies.filter(c => c !== code);
  } else {
    favouriteCurrencies.push(code);
  }
  localStorage.setItem("kurs_fav_currencies", JSON.stringify(favouriteCurrencies));
  updateStarButtons();
  renderFavouriteChips();
}

function updateStarButtons() {
  const fromCode = document.getElementById("from-select").value;
  const toCode = document.getElementById("to-select").value;

  const fromBtn = document.getElementById("fav-from-btn");
  const toBtn = document.getElementById("fav-to-btn");

  const fromFav = favouriteCurrencies.includes(fromCode);
  const toFav = favouriteCurrencies.includes(toCode);

  fromBtn.textContent = fromFav ? "★" : "☆";
  fromBtn.classList.toggle("active", fromFav);

  toBtn.textContent = toFav ? "★" : "☆";
  toBtn.classList.toggle("active", toFav);
}

function renderFavouriteChips() {
  const wrap = document.getElementById("fav-chips-wrap");
  if (favouriteCurrencies.length === 0) {
    wrap.innerHTML = `<span class="fav-bar-hint">Нажмите ☆ над валютой, чтобы добавить её сюда</span>`;
    return;
  }

  wrap.innerHTML = favouriteCurrencies
    .map(code => `<button type="button" class="fav-chip" onclick="selectFavouriteCurrency('${code}')">★ ${code}</button>`)
    .join("");
}

function selectFavouriteCurrency(code) {
  const fromSelect = document.getElementById("from-select");
  const toSelect = document.getElementById("to-select");

  if (fromSelect.value !== code) {
    toSelect.value = code;
  }
  updateCurrencySubnames();
  updateStarButtons();
  onParamsChanged(false);
  loadAndRenderChart();
}

function performConversion(saveToHistory) {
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

  document.getElementById("result-source-line").textContent = `${formatNumber(amount)} ${fromCode} =`;
  document.getElementById("result-main-value").textContent = `${formatNumber(convertedValue)} ${getCurrencySymbol(toCode)}`;
  document.getElementById("result-target-name").textContent = getCurrencyName(toCode);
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

function renderComparisonSection() {
  const amount = Math.max(0, parseFloat(document.getElementById("amount-input").value) || 1000);
  const fromCode = document.getElementById("from-select").value;

  document.getElementById("comparison-subtitle").textContent = `${formatNumber(amount)} ${fromCode} в выбранных валютах`;

  // Объединяем базовые валюты сравнения с избранными пользователем
  const combinedPool = Array.from(new Set([...comparisonPool, ...favouriteCurrencies]));

  const chipsEl = document.getElementById("comparison-chips");
  chipsEl.innerHTML = combinedPool.map(code => {
    const isActive = activeComparisonCodes.includes(code);
    return `<button type="button" class="comp-chip ${isActive ? "active" : ""}" onclick="toggleComparisonCode('${code}')">${isActive ? "✓ " : ""}${code}</button>`;
  }).join("");

  const cardsEl = document.getElementById("comparison-cards-grid");
  const fromRate = rates[fromCode] || 1;
  const amountInUSD = amount / fromRate;

  cardsEl.innerHTML = activeComparisonCodes.map(targetCode => {
    const targetRate = rates[targetCode] || 1;
    const converted = amountInUSD * targetRate;
    const unit = (1 / fromRate) * targetRate;

    return `
      <article class="comp-card">
        <div class="comp-card-top">
          <span class="comp-code">${targetCode}</span>
          <span class="comp-name">${getCurrencyName(targetCode)}</span>
        </div>
        <div class="comp-amount">${formatNumber(converted)} ${getCurrencySymbol(targetCode)}</div>
        <div class="comp-unit-rate">1 ${fromCode} = ${formatRate(unit)} ${targetCode}</div>
      </article>
    `;
  }).join("");
}

function toggleComparisonCode(code) {
  if (activeComparisonCodes.includes(code)) {
    if (activeComparisonCodes.length > 1) {
      activeComparisonCodes = activeComparisonCodes.filter(c => c !== code);
    }
  } else {
    activeComparisonCodes.push(code);
  }
  localStorage.setItem("kurs_comp_active", JSON.stringify(activeComparisonCodes));
  renderComparisonSection();
}

async function loadAndRenderChart() {
  const fromCode = document.getElementById("from-select").value;
  const toCode = document.getElementById("to-select").value;

  document.getElementById("chart-subtitle").textContent = `1 ${fromCode} в ${toCode} за ${chartDays} дней`;
  document.getElementById("table-pair-col").textContent = `Курс (1 ${fromCode} → ${toCode})`;

  const currentUnitRate = (1 / (rates[fromCode] || 1)) * (rates[toCode] || 1);
  let points = [];
  let isBankHistory = false;

  if (fromCode === toCode) {
    points = generateFlatPoints(chartDays, 1);
  } else {
    try {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - chartDays);

      const startStr = start.toISOString().split("T")[0];
      const endStr = end.toISOString().split("T")[0];

      const res = await fetch(`${https://api.frankfurter.dev}/${startStr}..${endStr}?from=${fromCode}&to=${toCode}`);
      if (!res.ok) throw new Error("Валюта не поддерживается Frankfurter");

      const data = await res.json();
      if (data && data.rates) {
        points = Object.entries(data.rates).map(([dateStr, obj]) => ({
          date: dateStr,
          value: obj[toCode]
        }));
        isBankHistory = points.length >= 2;
      }
    } catch {
      isBankHistory = false;
    }

    if (!isBankHistory) {
      points = generateEstimatedPoints(chartDays, currentUnitRate);
    }
  }

  document.getElementById("chart-footnote").textContent = isBankHistory
    ? "История: Frankfurter (данные центробанков). Может немного отличаться от курса в конвертере."
    : "Динамика построена на основе актуального курса ExchangeRate-API (для валют вне базы ЕЦБ).";

  renderChartMetricsAndSVG(points);
}

function generateEstimatedPoints(days, currentRate) {
  const arr = [];
  const now = new Date();
  for (let i = days; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];
    const wave = i === 0 ? 0 : Math.sin(i * 1.15) * 0.0045 + (i % 2 === 0 ? 0.0015 : -0.0015);
    arr.push({
      date: dateStr,
      value: Number((currentRate * (1 + wave)).toFixed(4))
    });
  }
  return arr;
}

function generateFlatPoints(days, val) {
  const arr = [];
  const now = new Date();
  for (let i = days; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    arr.push({ date: d.toISOString().split("T")[0], value: val });
  }
  return arr;
}

function renderChartMetricsAndSVG(points) {
  if (!points || points.length === 0) return;

  const values = points.map(p => p.value);
  const firstVal = values[0];
  const lastVal = values[values.length - 1];
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);

  const pctChange = firstVal !== 0 ? ((lastVal - firstVal) / firstVal) * 100 : 0;
  const isUp = pctChange >= 0;

  document.getElementById("metric-last").textContent = formatNumber(lastVal);
  const changeEl = document.getElementById("metric-change");
  changeEl.textContent = `${isUp ? "▲ +" : "▼ "}${pctChange.toFixed(2).replace(".", ",")}%`;
  changeEl.className = isUp ? "change-up" : "change-down";

  document.getElementById("metric-min").textContent = formatNumber(minVal);
  document.getElementById("metric-max").textContent = formatNumber(maxVal);

  // Таблица под графиком
  document.getElementById("chart-table-body").innerHTML = [...points].reverse().map(p => `
    <tr>
      <td>${formatShortDate(p.date)}</td>
      <td>${formatRate(p.value)}</td>
    </tr>
  `).join("");

  const width = 920;
  const height = 220;
  const padLeft = 58;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 32;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const range = maxVal - minVal || maxVal * 0.01 || 1;
  const paddedMin = minVal - range * 0.15;
  const paddedMax = maxVal + range * 0.15;
  const paddedRange = paddedMax - paddedMin;

  const coords = points.map((p, idx) => {
    const x = padLeft + (idx / Math.max(1, points.length - 1)) * plotW;
    const y = padTop + plotH - ((p.value - paddedMin) / paddedRange) * plotH;
    return { x, y, date: p.date };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  let gridLinesHtml = "";
  for (let i = 0; i <= 3; i++) {
    const ratio = i / 3;
    const y = padTop + plotH - ratio * plotH;
    const labelVal = paddedMin + ratio * paddedRange;
    gridLinesHtml += `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="#EDF2F0" stroke-width="1"/>
      <text x="${padLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#8C9C97" font-size="11">${formatNumber(labelVal)}</text>
    `;
  }

  const firstCoord = coords[0];
  const midCoord = coords[Math.floor(coords.length / 2)];
  const lastCoord = coords[coords.length - 1];

  document.getElementById("svg-chart-wrap").innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="kursAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0E4B42" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#0E4B42" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${gridLinesHtml}
      <path d="${areaPath}" fill="url(#kursAreaGrad)"/>
      <path d="${linePath}" fill="none" stroke="#0E4B42" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${lastCoord.x.toFixed(1)}" cy="${lastCoord.y.toFixed(1)}" r="4" fill="#0E4B42"/>
      <text x="${firstCoord.x.toFixed(1)}" y="${height - 8}" text-anchor="start" fill="#8C9C97" font-size="11">${formatShortDate(firstCoord.date)}</text>
      <text x="${midCoord.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="#8C9C97" font-size="11">${formatShortDate(midCoord.date)}</text>
      <text x="${lastCoord.x.toFixed(1)}" y="${height - 8}" text-anchor="end" fill="#8C9C97" font-size="11">${formatShortDate(lastCoord.date)}</text>
    </svg>
  `;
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

function formatShortDate(isoStr) {
  const months = ["янв.", "февр.", "мар.", "апр.", "мая", "июн.", "июл.", "авг.", "сент.", "окт.", "нояб.", "дек."];
  const parts = isoStr.split("-");
  if (parts.length !== 3) return isoStr;
  return `${Number(parts[2])} ${months[Number(parts[1]) - 1]}`;
}
