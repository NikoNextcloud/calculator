const input = document.getElementById("valuesInput");
const totalValue = document.getElementById("totalValue");
const detailsText = document.getElementById("detailsText");
const resultsBody = document.getElementById("resultsBody");
const emptyMessage = document.getElementById("emptyMessage");
const calculateButton = document.getElementById("calculateButton");
const clearButton = document.getElementById("clearButton");
const copyButton = document.getElementById("copyButton");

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
}

async function copyResult() {
  const text = `Обща площ: ${formatNumber(
    Number(totalValue.textContent.replace(",", "."))
  )} м²`;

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

calculate();
