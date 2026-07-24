const input = document.getElementById("valuesInput");
const totalValue = document.getElementById("totalValue");
const detailsText = document.getElementById("detailsText");
const resultsBody = document.getElementById("resultsBody");
const emptyMessage = document.getElementById("emptyMessage");
const calculateButton = document.getElementById("calculateButton");
const clearButton = document.getElementById("clearButton");
const copyButton = document.getElementById("copyButton");
const imageInput = document.getElementById("imageInput");
const imagePreview = document.getElementById("imagePreview");
const ocrStatus = document.getElementById("ocrStatus");
const adjustmentInput = document.getElementById("adjustmentInput");
const adjustClearButton = document.getElementById("adjustClearButton");
const finalValue = document.getElementById("finalValue");
const unitSelect = document.getElementById("unitSelect");
const apiKeyInput = document.getElementById("apiKeyInput");
const saveKeyButton = document.getElementById("saveKeyButton");
const keyStatus = document.getElementById("keyStatus");
const aiSettings = document.getElementById("aiSettings");

// Колко от избраните единици се съдържат в 1 метър (за преобразуване към м²).
const UNIT_PER_METER = { m: 1, cm: 100, mm: 1000 };

// Gemini модели, които се пробват последователно (при 404/429/5xx се минава към следващия).
const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash-lite",
];

const KEY_STORAGE = "calc_gemini_api_key";
const UNIT_STORAGE = "calc_unit";

// Последно изчисленият сбор (без корекция), пази се за полето "Корекция на сбора".
let currentTotal = 0;

function parseNumber(value) {
  return Number(String(value).replace(",", "."));
}

function formatNumber(value, digits = 2) {
  return value.toLocaleString("bg-BG", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatExact(value) {
  return value.toLocaleString("bg-BG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

function unitLabel() {
  const map = { m: "м", cm: "см", mm: "мм" };
  return map[unitSelect.value] || "см";
}

// Преобразува размер (в избраните единици) към метри.
function toMeters(value) {
  const perMeter = UNIT_PER_METER[unitSelect.value] || 100;
  return value / perMeter;
}

function parseLine(line) {
  const cleaned = line
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[×Хх]/g, "x");

  if (!cleaned) {
    return null;
  }

  // Формат: ШИРИНА x ВИСОЧИНА [ - БРОЙ ].
  // Разделителят за размер е x или *; броят е след "-", "x" или "*".
  const match = cleaned.match(
    /(\d+(?:[,.]\d+)?)\s*(?:x|\*)\s*(\d+(?:[,.]\d+)?)(?:\s*(?:-|x|\*)\s*(\d+(?:[,.]\d+)?))?/i
  );

  if (!match) {
    return {
      original: line,
      invalid: true,
    };
  }

  const width = parseNumber(match[1]);
  const height = parseNumber(match[2]);
  const count = match[3] ? parseNumber(match[3]) : 1;
  // Площта се смята в м²: размерите се преобразуват към метри, после × брой.
  const area = toMeters(width) * toMeters(height) * count;

  return {
    original: line,
    width,
    height,
    count,
    area,
  };
}

function calculate() {
  const rows = input.value
    .split(/\r?\n/)
    .map(parseLine)
    .filter(Boolean);

  const validRows = rows.filter((row) => !row.invalid);
  const total = validRows.reduce((sum, row) => sum + row.area, 0);
  currentTotal = total;

  const unit = unitLabel();

  resultsBody.innerHTML = "";
  rows.forEach((row) => {
    const tr = document.createElement("tr");
    const sizeCell = document.createElement("td");
    const areaCell = document.createElement("td");

    if (row.invalid) {
      sizeCell.textContent = row.original;
      areaCell.textContent = "не е разпознато";
      areaCell.className = "invalid";
    } else {
      const countText = row.count && row.count !== 1 ? ` × ${formatExact(row.count)} бр.` : "";
      sizeCell.textContent = `${formatExact(row.width)} x ${formatExact(row.height)} ${unit}${countText}`;
      areaCell.textContent = `${formatExact(row.area)} м²`;
    }

    tr.append(sizeCell, areaCell);
    resultsBody.appendChild(tr);
  });

  totalValue.textContent = formatNumber(total);
  detailsText.textContent = `${validRows.length} реда, ${formatExact(total)} м² точно`;
  emptyMessage.hidden = rows.length > 0;

  updateAdjustment();
}

// --- Корекция на сбора ---------------------------------------------------
// Взима общия сбор и прилага въведените операции последователно.
// Пример: сбор 200, въведено "+20" -> 220. Поддържа + - * / (× ÷),
// а също и няколко операции наведнъж, напр. "+20 -5".
function applyAdjustment(base, expression) {
  const cleaned = expression
    .replace(/[×хХ]/g, "*")
    .replace(/[÷:]/g, "/")
    .replace(/\s+/g, "");

  if (!cleaned) {
    return { result: base, valid: true, empty: true };
  }

  const tokenRegex = /([+\-*/])?(\d+(?:[.,]\d+)?)/g;
  let result = base;
  let matched = false;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    // Ако между токените има неразпознати символи, изразът е невалиден.
    if (match.index !== lastIndex) {
      return { result: base, valid: false };
    }
    lastIndex = tokenRegex.lastIndex;
    matched = true;

    const operator = match[1] || "+";
    const value = parseNumber(match[2]);

    switch (operator) {
      case "+":
        result += value;
        break;
      case "-":
        result -= value;
        break;
      case "*":
        result *= value;
        break;
      case "/":
        result = value === 0 ? result : result / value;
        break;
      default:
        return { result: base, valid: false };
    }
  }

  if (!matched || lastIndex !== cleaned.length) {
    return { result: base, valid: false };
  }

  return { result, valid: true };
}

function updateAdjustment() {
  const expression = adjustmentInput.value;
  const { result, valid } = applyAdjustment(currentTotal, expression);

  adjustmentInput.classList.toggle("adjust-invalid", !valid && expression.trim() !== "");

  finalValue.textContent = formatNumber(valid ? result : currentTotal);
}

// --- Gemini API ключ -----------------------------------------------------
function getApiKey() {
  try {
    return localStorage.getItem(KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function refreshKeyStatus() {
  const key = getApiKey();
  if (key) {
    keyStatus.textContent = `Ключът е запазен (…${key.slice(-4)}).`;
    keyStatus.className = "key-status ok";
  } else {
    keyStatus.textContent = "Още няма запазен ключ.";
    keyStatus.className = "key-status";
  }
}

function saveApiKey() {
  const key = apiKeyInput.value.trim();
  try {
    if (key) {
      localStorage.setItem(KEY_STORAGE, key);
    } else {
      localStorage.removeItem(KEY_STORAGE);
    }
  } catch {
    /* localStorage може да е недостъпен */
  }
  apiKeyInput.value = "";
  refreshKeyStatus();
}

// --- Разчитане на снимка чрез Gemini vision ------------------------------
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const GEMINI_PROMPT = [
  "Разчети ръкописната или печатна бележка със размери на правоъгълници.",
  "Всеки ред е във формат: ШИРИНА x ВИСОЧИНА - БРОЙ.",
  "Разделителят между ширина и височина може да е x, х, ×, * или подобен.",
  "След тире (или знак минус) е броят (количеството). Ако липсва брой, използвай 1.",
  "Върни числата точно както са написани (само цифри, десетичните с точка), без мерни единици.",
  "Извлечи ВСИЧКИ редове. Ако няма размери, върни празен списък.",
].join(" ");

const GEMINI_SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          width: { type: "number" },
          height: { type: "number" },
          count: { type: "number" },
        },
        required: ["width", "height", "count"],
      },
    },
  },
  required: ["rows"],
};

async function requestGemini(model, apiKey, base64, mimeType) {
  // Ключът се подава като параметър в URL-а (?key=), а НЕ като header.
  // Браузърът (CORS) разрешава само header "content-type" за този endpoint,
  // затова header "x-goog-api-key" би бил блокиран.
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: GEMINI_PROMPT },
              { inline_data: { mime_type: mimeType || "image/jpeg", data: base64 } },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: GEMINI_SCHEMA,
          maxOutputTokens: 4000,
        },
      }),
    }
  );

  const payload = await response.json().catch(() => null);
  return { response, payload };
}

function extractGeminiRows(payload) {
  const text = (payload?.candidates ?? [])
    .flatMap((candidate) => candidate.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed?.rows) ? parsed.rows : [];
  } catch {
    return [];
  }
}

async function readWithGemini(file, apiKey) {
  const base64 = await fileToBase64(file);
  const failures = [];

  for (const model of GEMINI_MODELS) {
    const { response, payload } = await requestGemini(model, apiKey, base64, file.type);

    if (response.ok && !payload?.error) {
      return extractGeminiRows(payload);
    }

    const status = response.status;
    const reason = payload?.error?.details?.find?.((d) => d.reason)?.reason;
    const message = payload?.error?.message || `HTTP ${status}`;
    failures.push(message);

    // Невалиден ключ или отказан достъп -> няма смисъл да се пробват други модели.
    if (status === 401 || reason === "API_KEY_INVALID") {
      throw new Error(
        "Gemini API ключът е невалиден или изтекъл. Провери го в секцията „Gemini API ключ“."
      );
    }
    if (status === 403) {
      throw new Error(
        "Gemini API ключът няма достъп. Провери дали ключът е активен в Google AI Studio."
      );
    }
    if (status === 400 && reason !== "API_KEY_INVALID") {
      throw new Error(`Gemini отхвърли заявката: ${message}`);
    }
    // 404 (моделът липсва), 429 (лимит), 5xx -> пробвай следващия модел.
  }

  throw new Error(`Gemini не успя да разчете снимката. Последна грешка: ${failures.at(-1) || "неизвестна"}`);
}

async function handleImage(file) {
  if (!file) {
    return;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    aiSettings.open = true;
    ocrStatus.hidden = false;
    ocrStatus.className = "ocr-status error";
    ocrStatus.textContent =
      "Липсва Gemini API ключ. Отвори секцията Gemini API ключ по-долу, въведи го и опитай пак.";
    imageInput.value = "";
    apiKeyInput.focus();
    return;
  }

  imagePreview.src = URL.createObjectURL(file);
  imagePreview.hidden = false;

  ocrStatus.hidden = false;
  ocrStatus.className = "ocr-status working";
  ocrStatus.textContent = "Разчитане на снимката с Gemini…";

  try {
    const rows = await readWithGemini(file, apiKey);
    const lines = rows
      .filter((row) => Number.isFinite(row.width) && Number.isFinite(row.height))
      .map((row) => {
        // Без разделител за хиляди (за да не се счупи повторното парсване на реда).
        const width = String(row.width).replace(".", ",");
        const height = String(row.height).replace(".", ",");
        const count = Number.isFinite(row.count) && row.count > 0 ? Math.round(row.count) : 1;
        return `${width} х ${height} - ${count}`;
      });

    if (lines.length === 0) {
      ocrStatus.className = "ocr-status error";
      ocrStatus.textContent =
        "Не са разпознати размери в снимката. Опитай с по-ясна снимка или ги въведи ръчно.";
      return;
    }

    const existing = input.value.trim();
    input.value = existing ? `${existing}\n${lines.join("\n")}` : lines.join("\n");

    calculate();

    ocrStatus.className = "ocr-status success";
    ocrStatus.textContent = `Добавени ${lines.length} ${
      lines.length === 1 ? "ред" : "реда"
    } от снимката. Провери ги преди изчисление.`;
  } catch (error) {
    ocrStatus.className = "ocr-status error";
    ocrStatus.textContent = error?.message || "Грешка при разчитане на снимката. Опитай отново.";
    console.error(error);
  } finally {
    // Позволява повторно качване на същия файл.
    imageInput.value = "";
  }
}

async function copyResult() {
  const finalText = finalValue.textContent;
  const totalText = totalValue.textContent;
  const hasAdjustment = adjustmentInput.value.trim() !== "" && finalText !== totalText;

  const text = hasAdjustment
    ? `Обща площ: ${totalText} м²\nКраен резултат: ${finalText} м²`
    : `Обща площ: ${totalText} м²`;

  try {
    await navigator.clipboard.writeText(text);
    copyButton.textContent = "Копирано";
    setTimeout(() => {
      copyButton.textContent = "Копирай резултата";
    }, 1400);
  } catch {
    copyButton.textContent = "Неуспешно копиране";
    setTimeout(() => {
      copyButton.textContent = "Копирай резултата";
    }, 1400);
  }
}

// --- Инициализация и събития ---------------------------------------------
function restoreUnit() {
  try {
    const saved = localStorage.getItem(UNIT_STORAGE);
    if (saved && UNIT_PER_METER[saved]) {
      unitSelect.value = saved;
    }
  } catch {
    /* localStorage може да е недостъпен */
  }
}

calculateButton.addEventListener("click", calculate);
input.addEventListener("input", calculate);
unitSelect.addEventListener("change", () => {
  try {
    localStorage.setItem(UNIT_STORAGE, unitSelect.value);
  } catch {
    /* игнорирай */
  }
  calculate();
});
clearButton.addEventListener("click", () => {
  input.value = "";
  input.focus();
  calculate();
});
copyButton.addEventListener("click", copyResult);
imageInput.addEventListener("change", (event) => {
  handleImage(event.target.files[0]);
});
adjustmentInput.addEventListener("input", updateAdjustment);
adjustClearButton.addEventListener("click", () => {
  adjustmentInput.value = "";
  adjustmentInput.focus();
  updateAdjustment();
});
saveKeyButton.addEventListener("click", saveApiKey);

restoreUnit();
refreshKeyStatus();
calculate();
