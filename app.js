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

// Последно изчисленият сбор (без корекция), пази се за полето "Корекция на сбора".
let currentTotal = 0;

function parseNumber(value) {
  return Number(value.replace(",", "."));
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

function parseLine(line) {
  const cleaned = line
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[×Хх]/g, "x");

  if (!cleaned) {
    return null;
  }

  const match = cleaned.match(/(\d+(?:[,.]\d+)?)\s*(?:x|\*)\s*(\d+(?:[,.]\d+)?)/i);

  if (!match) {
    return {
      original: line,
      invalid: true,
    };
  }

  const width = parseNumber(match[1]);
  const height = parseNumber(match[2]);
  const area = width * height;

  return {
    original: line,
    width,
    height,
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
      sizeCell.textContent = `${formatExact(row.width)} x ${formatExact(row.height)} м`;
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
  const { result, valid, empty } = applyAdjustment(currentTotal, expression);

  adjustmentInput.classList.toggle("adjust-invalid", !valid && expression.trim() !== "");

  if (!valid) {
    finalValue.textContent = formatNumber(currentTotal);
    return;
  }

  finalValue.textContent = formatNumber(result);
  return empty;
}

// --- Разпознаване на размери от снимка (OCR) -----------------------------
function extractDimensions(text) {
  const normalized = text
    .replace(/[×хХ·*]/g, "x")
    .replace(/[Xх]/g, "x");

  const regex = /(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*(?:м|m|М)?/gi;
  const found = [];
  let match;

  while ((match = regex.exec(normalized)) !== null) {
    const width = match[1].replace(".", ",");
    const height = match[2].replace(".", ",");
    found.push(`${width} х ${height}м`);
  }

  return found;
}

async function handleImage(file) {
  if (!file) {
    return;
  }

  imagePreview.src = URL.createObjectURL(file);
  imagePreview.hidden = false;

  ocrStatus.hidden = false;
  ocrStatus.className = "ocr-status working";

  if (typeof Tesseract === "undefined") {
    ocrStatus.className = "ocr-status error";
    ocrStatus.textContent =
      "OCR библиотеката не е заредена. За разчитане на снимки е нужна интернет връзка.";
    return;
  }

  ocrStatus.textContent = "Разчитане на снимката…";

  try {
    const { data } = await Tesseract.recognize(file, "eng", {
      logger: (message) => {
        if (message.status === "recognizing text") {
          ocrStatus.textContent = `Разчитане на снимката… ${Math.round(
            message.progress * 100
          )}%`;
        }
      },
    });

    const dimensions = extractDimensions(data.text || "");

    if (dimensions.length === 0) {
      ocrStatus.className = "ocr-status error";
      ocrStatus.textContent =
        "Не са разпознати размери в снимката. Опитай с по-ясна снимка или ги въведи ръчно.";
      return;
    }

    const existing = input.value.trim();
    input.value = existing
      ? `${existing}\n${dimensions.join("\n")}`
      : dimensions.join("\n");

    calculate();

    ocrStatus.className = "ocr-status success";
    ocrStatus.textContent = `Добавени ${dimensions.length} ${
      dimensions.length === 1 ? "размер" : "размера"
    } от снимката. Провери ги преди изчисление.`;
  } catch (error) {
    ocrStatus.className = "ocr-status error";
    ocrStatus.textContent = "Грешка при разчитане на снимката. Опитай отново.";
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

calculateButton.addEventListener("click", calculate);
input.addEventListener("input", calculate);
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

calculate();
