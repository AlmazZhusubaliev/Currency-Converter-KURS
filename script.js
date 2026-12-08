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

let rates = { ...FALLBACK_RATES };
let isLiveRates = false;

let historyList = JSON.parse(localStorage.getItem("kurs_history")) || [
  { from: "USD", to: "RUB", amount: 1000, result: 91250, timeLabel: "Сегодня, 12:30" },
  { from: "EUR", to: "RUB", amount: 250, result: 24750, timeLabel: "Сегодня, 11:42" },
  { from: "RUB", to: "USD", amount: 5000, result: 54.79, timeLabel: "Вчера, 18:15" },
  { from: "USD", to: "RUB", amount: 100, result: 9125, timeLabel: "Вчера, 16:08" }
];

document.addEventListener("DOMContentLoaded", async () => {
  updateCurrencySubnames();
  renderHistory();
  setupEvents();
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

  document.querySelectorAll(".quick-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".quick-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      amountInput.value = btn.dataset.amount;
      performConversion(false);
    });
  });

  amountInput.addEventListener("input", () => {
    const val = parseFloat(amountInput.value);
    document.querySelectorAll(".quick-btn").forEach(b => {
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
    updateCurrencySubnames();
    performConversion(false);
  });

  toSelect.addEventListener("change", () => {
    updateCurrencySubnames();
    performConversion(false);
  });

  swapBtn.addEventListener("click", () => {
    const temp = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = temp;
    updateCurrencySubnames();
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