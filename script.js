const GRID_SIZE = 252;

const canvas = document.getElementById("pixelCanvas");
const ctx = canvas.getContext("2d");
const output = document.getElementById("output");
const pixelCountEl = document.getElementById("pixelCount");
const hoveredValueEl = document.getElementById("hoveredValue");
const modeValueEl = document.getElementById("modeValue");
const outputPanel = document.getElementById("outputPanel");
const toggleOutputBtn = document.getElementById("toggleOutputBtn");
const canvasViewport = document.getElementById("canvasViewport");
const wrapToggle = document.getElementById("wrapToggle");
const functionNameInput = document.getElementById("functionNameInput");

const drawToolBtn = document.getElementById("drawTool");
const eraseToolBtn = document.getElementById("eraseTool");
const clearBtn = document.getElementById("clearBtn");
const invertBtn = document.getElementById("invertBtn");
const fillBtn = document.getElementById("fillBtn");
const copyBtn = document.getElementById("copyBtn");
const gridToggleBtn = document.getElementById("gridToggle");

const pixels = new Uint8Array(GRID_SIZE * GRID_SIZE);

let currentTool = "draw";
let isPointerDown = false;
let showGrid = true;
let exportDirty = true;

function getFunctionName() {
  return functionNameInput.value.trim().replace(/\s+/g, "_");
}

function normalizeFunctionNameInput() {
  const normalized = functionNameInput.value.trim().replace(/\s+/g, "_");

  if (functionNameInput.value !== normalized) {
    functionNameInput.value = normalized;
  }

  return normalized;
}

function flashFunctionNameInput() {
  functionNameInput.classList.remove("is-flashing");
  void functionNameInput.offsetWidth;
  functionNameInput.classList.add("is-flashing");
  functionNameInput.focus();
}

function validateExportOptions() {
  if (!wrapToggle.checked) {
    return true;
  }

  if (getFunctionName()) {
    return true;
  }

  flashFunctionNameInput();
  return false;
}

function indexFor(x, y) {
  return y * GRID_SIZE + x;
}

function toHex(value) {
  return value.toString(16).toUpperCase().padStart(2, "0");
}

function renderCanvas() {
  const imageData = ctx.createImageData(GRID_SIZE, GRID_SIZE);

  for (let i = 0; i < pixels.length; i += 1) {
    const isLit = pixels[i] === 1;
    const offset = i * 4;

    imageData.data[offset] = isLit ? 20 : 255;
    imageData.data[offset + 1] = isLit ? 20 : 255;
    imageData.data[offset + 2] = isLit ? 20 : 255;
    imageData.data[offset + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
}

function refreshStats() {
  let litPixels = 0;

  for (const value of pixels) {
    if (value === 1) {
      litPixels += 1;
    }
  }

  pixelCountEl.textContent = `${litPixels} px`;
  modeValueEl.textContent = currentTool === "draw" ? "Draw" : "Erase";
}

function exportCommands() {
  const commands = [];

  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      if (pixels[indexFor(x, y)] === 1) {
        commands.push(`dac_xy(0x${toHex(x)},0x${toHex(y)});`);
      }
    }
  }

  if (wrapToggle.checked) {
    const functionName = getFunctionName();
    const body = commands.map((line) => `  ${line}`).join("\n");
    output.value = `void ${functionName}() {\n${body}\n}`;
  } else {
    output.value = commands.join("\n");
  }

  exportDirty = false;
}

function updateEditor() {
  renderCanvas();
  refreshStats();
  exportDirty = true;
}

function setTool(tool) {
  currentTool = tool;
  drawToolBtn.classList.toggle("is-active", tool === "draw");
  eraseToolBtn.classList.toggle("is-active", tool === "erase");
  modeValueEl.textContent = tool === "draw" ? "Draw" : "Erase";
}

function getCanvasCoordinates(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = GRID_SIZE / rect.width;
  const scaleY = GRID_SIZE / rect.height;
  const x = Math.floor((event.clientX - rect.left) * scaleX);
  const y = Math.floor((event.clientY - rect.top) * scaleY);

  if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) {
    return null;
  }

  return { x, y };
}

function paintAt(event) {
  const point = getCanvasCoordinates(event);

  if (!point) {
    return;
  }

  const nextValue = currentTool === "erase" || event.buttons === 2 ? 0 : 1;
  const pixelIndex = indexFor(point.x, point.y);

  if (pixels[pixelIndex] === nextValue) {
    return;
  }

  pixels[pixelIndex] = nextValue;
  hoveredValueEl.textContent = `${point.x},${point.y}`;
  updateEditor();
}

canvas.addEventListener("pointerdown", (event) => {
  isPointerDown = true;
  canvas.setPointerCapture(event.pointerId);
  paintAt(event);
});

canvas.addEventListener("pointermove", (event) => {
  const point = getCanvasCoordinates(event);
  hoveredValueEl.textContent = point ? `${point.x},${point.y}` : "-";

  if (isPointerDown) {
    paintAt(event);
  }
});

canvas.addEventListener("pointerup", () => {
  isPointerDown = false;
});

canvas.addEventListener("pointerleave", () => {
  hoveredValueEl.textContent = "-";
});

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

drawToolBtn.addEventListener("click", () => setTool("draw"));
eraseToolBtn.addEventListener("click", () => setTool("erase"));

clearBtn.addEventListener("click", () => {
  pixels.fill(0);
  updateEditor();
});

invertBtn.addEventListener("click", () => {
  for (let i = 0; i < pixels.length; i += 1) {
    pixels[i] = pixels[i] === 1 ? 0 : 1;
  }

  updateEditor();
});

fillBtn.addEventListener("click", () => {
  pixels.fill(1);
  updateEditor();
});

gridToggleBtn.addEventListener("click", () => {
  showGrid = !showGrid;
  gridToggleBtn.classList.toggle("is-active", showGrid);
  canvasViewport.classList.toggle("grid-on", showGrid);
});

wrapToggle.addEventListener("change", () => {
  const enabled = wrapToggle.checked;
  functionNameInput.classList.toggle("is-hidden", !enabled);
  functionNameInput.classList.remove("is-flashing");

  if (enabled) {
    normalizeFunctionNameInput();
  }

  exportDirty = true;
});

functionNameInput.addEventListener("input", () => {
  functionNameInput.classList.remove("is-flashing");
  exportDirty = true;
});

functionNameInput.addEventListener("blur", () => {
  normalizeFunctionNameInput();
  exportDirty = true;
});

copyBtn.addEventListener("click", async () => {
  if (!validateExportOptions()) {
    return;
  }

  if (exportDirty) {
    exportCommands();
  }

  try {
    await navigator.clipboard.writeText(output.value);
    copyBtn.textContent = "Copied";
    window.setTimeout(() => {
      copyBtn.textContent = "Copy";
    }, 900);
  } catch {
    copyBtn.textContent = "Failed";
    window.setTimeout(() => {
      copyBtn.textContent = "Copy";
    }, 900);
  }
});

toggleOutputBtn.addEventListener("click", () => {
  const collapsed = outputPanel.classList.toggle("is-collapsed");

  if (!collapsed && !validateExportOptions()) {
    outputPanel.classList.add("is-collapsed");
    return;
  }

  if (!collapsed && exportDirty) {
    exportCommands();
  }

  toggleOutputBtn.textContent = collapsed ? "View Code" : "Hide Code";
  toggleOutputBtn.setAttribute("aria-expanded", String(!collapsed));
});

setTool("draw");
updateEditor();
