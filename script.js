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
const lineToolBtn = document.getElementById("lineTool");
const squareToolBtn = document.getElementById("squareTool");
const circleToolBtn = document.getElementById("circleTool");
const undoBtn = document.getElementById("undoBtn");
const redoBtn = document.getElementById("redoBtn");
const clearBtn = document.getElementById("clearBtn");
const invertBtn = document.getElementById("invertBtn");
const fillBtn = document.getElementById("fillBtn");
const copyBtn = document.getElementById("copyBtn");
const gridToggleBtn = document.getElementById("gridToggle");

const pixels = new Uint8Array(GRID_SIZE * GRID_SIZE);
const HISTORY_LIMIT = 25;
const history = [];
const redoHistory = [];

let currentTool = "draw";
let isPointerDown = false;
let showGrid = true;
let exportDirty = true;
let actionChanged = false;
let actionStartPoint = null;
let actionStartSnapshot = null;
let previewPixels = null;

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

function toExportY(y) {
  return GRID_SIZE - 1 - y;
}

function renderCanvas(sourcePixels = pixels) {
  const imageData = ctx.createImageData(GRID_SIZE, GRID_SIZE);

  for (let i = 0; i < sourcePixels.length; i += 1) {
    const isLit = sourcePixels[i] === 1;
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
        commands.push(`dac_xy(0x${toHex(x)},0x${toHex(toExportY(y))});`);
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
  const buttons = {
    draw: drawToolBtn,
    erase: eraseToolBtn,
    line: lineToolBtn,
    square: squareToolBtn,
    circle: circleToolBtn,
  };

  for (const [name, button] of Object.entries(buttons)) {
    button.classList.toggle("is-active", name === tool);
  }

  modeValueEl.textContent = tool[0].toUpperCase() + tool.slice(1);
}

function snapshotsMatch(a, b) {
  if (!a || !b || a.length !== b.length) {
    return false;
  }

  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }

  return true;
}

function pushHistory(snapshot) {
  if (!snapshot || snapshotsMatch(snapshot, pixels)) {
    return;
  }

  history.push(snapshot);

  if (history.length > HISTORY_LIMIT) {
    history.shift();
  }

  redoHistory.length = 0;
  updateHistoryButtons();
}

function restoreSnapshot(snapshot) {
  pixels.set(snapshot);
  previewPixels = null;
  updateEditor();
  updateHistoryButtons();
}

function updateHistoryButtons() {
  undoBtn.disabled = history.length === 0;
  redoBtn.disabled = redoHistory.length === 0;
}

function setPixel(targetPixels, x, y, value) {
  if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) {
    return false;
  }

  const pixelIndex = indexFor(x, y);

  if (targetPixels[pixelIndex] === value) {
    return false;
  }

  targetPixels[pixelIndex] = value;
  return true;
}

function plotLine(targetPixels, start, end, value) {
  let changed = false;
  let x0 = start.x;
  let y0 = start.y;
  const x1 = end.x;
  const y1 = end.y;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;

  while (true) {
    changed = setPixel(targetPixels, x0, y0, value) || changed;

    if (x0 === x1 && y0 === y1) {
      break;
    }

    const doubledError = 2 * error;

    if (doubledError >= dy) {
      error += dy;
      x0 += sx;
    }

    if (doubledError <= dx) {
      error += dx;
      y0 += sy;
    }
  }

  return changed;
}

function plotSquare(targetPixels, start, end, value) {
  let changed = false;
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);

  for (let x = minX; x <= maxX; x += 1) {
    changed = setPixel(targetPixels, x, minY, value) || changed;
    changed = setPixel(targetPixels, x, maxY, value) || changed;
  }

  for (let y = minY; y <= maxY; y += 1) {
    changed = setPixel(targetPixels, minX, y, value) || changed;
    changed = setPixel(targetPixels, maxX, y, value) || changed;
  }

  return changed;
}

function plotOval(targetPixels, start, end, value) {
  let changed = false;
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);
  const width = maxX - minX;
  const height = maxY - minY;

  if (width === 0 && height === 0) {
    return setPixel(targetPixels, start.x, start.y, value);
  }

  if (width === 0 || height === 0) {
    return plotLine(targetPixels, { x: minX, y: minY }, { x: maxX, y: maxY }, value);
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const radiusX = width / 2;
  const radiusY = height / 2;
  const steps = Math.max(16, Math.ceil(Math.PI * Math.max(width, height) * 2));
  let previousPoint = null;

  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const point = {
      x: Math.round(centerX + Math.cos(angle) * radiusX),
      y: Math.round(centerY + Math.sin(angle) * radiusY),
    };

    if (previousPoint) {
      changed = plotLine(targetPixels, previousPoint, point, value) || changed;
    } else {
      changed = setPixel(targetPixels, point.x, point.y, value) || changed;
    }

    previousPoint = point;
  }

  return changed;
}

function applyShape(targetPixels, tool, start, end, value) {
  if (tool === "line") {
    return plotLine(targetPixels, start, end, value);
  }

  if (tool === "square") {
    return plotSquare(targetPixels, start, end, value);
  }

  if (tool === "circle") {
    return plotOval(targetPixels, start, end, value);
  }

  return false;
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
  if (!setPixel(pixels, point.x, point.y, nextValue)) {
    return;
  }

  actionChanged = true;
  hoveredValueEl.textContent = `${point.x},${point.y}`;
  updateEditor();
}

canvas.addEventListener("pointerdown", (event) => {
  const point = getCanvasCoordinates(event);

  if (!point) {
    return;
  }

  isPointerDown = true;
  actionChanged = false;
  actionStartPoint = point;
  actionStartSnapshot = pixels.slice();
  canvas.setPointerCapture(event.pointerId);

  if (currentTool === "draw" || currentTool === "erase") {
    paintAt(event);
  }
});

canvas.addEventListener("pointermove", (event) => {
  const point = getCanvasCoordinates(event);
  hoveredValueEl.textContent = point ? `${point.x},${point.y}` : "-";

  if (isPointerDown) {
    if (currentTool === "draw" || currentTool === "erase") {
      paintAt(event);
      return;
    }

    if (!point) {
      return;
    }

    previewPixels = actionStartSnapshot.slice();
    actionChanged = applyShape(previewPixels, currentTool, actionStartPoint, point, 1);
    renderCanvas(previewPixels);
  }
});

canvas.addEventListener("pointerup", (event) => {
  if (isPointerDown && actionStartSnapshot) {
    const endPoint = getCanvasCoordinates(event) || actionStartPoint;

    if (!previewPixels && currentTool !== "draw" && currentTool !== "erase") {
      previewPixels = actionStartSnapshot.slice();
      actionChanged = applyShape(previewPixels, currentTool, actionStartPoint, endPoint, 1);
    }

    if (previewPixels) {
      pixels.set(previewPixels);
      previewPixels = null;
      updateEditor();
    }

    if (actionChanged) {
      pushHistory(actionStartSnapshot);
    }
  }

  isPointerDown = false;
  actionChanged = false;
  actionStartPoint = null;
  actionStartSnapshot = null;
});

canvas.addEventListener("pointerleave", () => {
  hoveredValueEl.textContent = "-";
});

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

drawToolBtn.addEventListener("click", () => setTool("draw"));
eraseToolBtn.addEventListener("click", () => setTool("erase"));
lineToolBtn.addEventListener("click", () => setTool("line"));
squareToolBtn.addEventListener("click", () => setTool("square"));
circleToolBtn.addEventListener("click", () => setTool("circle"));

undoBtn.addEventListener("click", () => {
  if (history.length === 0) {
    return;
  }

  redoHistory.push(pixels.slice());
  restoreSnapshot(history.pop());
});

redoBtn.addEventListener("click", () => {
  if (redoHistory.length === 0) {
    return;
  }

  history.push(pixels.slice());

  if (history.length > HISTORY_LIMIT) {
    history.shift();
  }

  restoreSnapshot(redoHistory.pop());
});

clearBtn.addEventListener("click", () => {
  const snapshot = pixels.slice();
  pixels.fill(0);
  pushHistory(snapshot);
  updateEditor();
});

invertBtn.addEventListener("click", () => {
  const snapshot = pixels.slice();

  for (let i = 0; i < pixels.length; i += 1) {
    pixels[i] = pixels[i] === 1 ? 0 : 1;
  }

  pushHistory(snapshot);
  updateEditor();
});

fillBtn.addEventListener("click", () => {
  const snapshot = pixels.slice();
  pixels.fill(1);
  pushHistory(snapshot);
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
updateHistoryButtons();
