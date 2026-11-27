/**
 * 霧ヶ峰 鹿被害対策フィールドマップ & ホワイトボードシステム
 */

// ツール種別定義
// ・「音」「におい」「光（または音）」のシンプルな名称
// ・鹿の目撃範囲（pin-damage および zone）を実装
// ・矢印（arrow-action）は文字なしの矢印のみ表示
const TOOL_META = {
  "select": { label: "移動・選択" },
  "pin-sound": { label: "音", icon: "🔊", color: "#2563eb", defaultRadius: 0 },
  "pin-smell": { label: "におい", icon: "🧪", color: "#9333ea", defaultRadius: 55 },
  "pin-light": { label: "超音波", icon: "📡", color: "#d97706", defaultRadius: 0 },
  "pin-damage": { label: "被害・目撃", icon: "🦌", color: "#dc2626", defaultRadius: 75 },
  "pin-camera": { label: "カメラ", icon: "📷", color: "#0d9488", defaultRadius: 0 },
  "arrow-deer": { label: "鹿の動線", icon: "↗️", color: "#e11d48" },
  "arrow-action": { label: "", icon: "➡️", color: "#2563eb" },
  "note": { label: "付箋メモ", icon: "📝", color: "#eab308" }
};

const MAP_WIDTH = 1400;
const MAP_HEIGHT = 1250;

// アプリ状態
const state = {
  currentTool: "select",
  zoom: 1,
  panX: 0,
  panY: 0,
  isPanning: false,
  panStartX: 0,
  panStartY: 0,
  draggingItemId: null,
  resizingItemId: null,
  dragOffsetX: 0,
  dragOffsetY: 0,
  drawingItem: null,
  selectedItemId: null,
  showRadius: true,
  showPlaceNames: true,
  cameraOnly: false,
  items: []
};

// サンプル初期データ
const INITIAL_SAMPLE_ITEMS = [
  {
    id: "sample-1",
    kind: "pin",
    tool: "pin-sound",
    title: "音 #1",
    x: 840,
    y: 350,
    radius: 0
  },
  {
    id: "sample-2",
    kind: "pin",
    tool: "pin-smell",
    title: "におい #1",
    x: 1030,
    y: 730,
    radius: 55
  },
  {
    id: "sample-3",
    kind: "pin",
    tool: "pin-damage",
    title: "被害・目撃 #1",
    x: 410,
    y: 890,
    radius: 80
  },
  {
    id: "sample-4",
    kind: "arrow",
    tool: "arrow-deer",
    title: "鹿の動線",
    x1: 1050,
    y1: 450,
    x2: 750,
    y2: 600
  }
];

// DOM参照
const svg = document.getElementById("fieldMapSvg");
const viewportGroup = document.getElementById("viewportGroup");
const mapContainer = document.getElementById("mapContainer");
const zonesLayer = document.getElementById("whiteboardZonesLayer");
const arrowsLayer = document.getElementById("whiteboardArrowsLayer");
const pinsLayer = document.getElementById("whiteboardPinsLayer");
const previewLayer = document.getElementById("interactionPreviewLayer");
const zoomLevelText = document.getElementById("zoomLevelText");
const btnDeleteSelected = document.getElementById("btnDeleteSelected");

// 初期化
function init() {
  loadFromStorage();
  setupToolbar();
  setupMapInteractions();
  setupHeaderActions();
  renderAllItems();
  clampPanAndZoom();
  updateViewportTransform();
}

// ローカルストレージ保存・復元
function saveToStorage() {
  try {
    localStorage.setItem("kirigamine_deer_map_items_v3", JSON.stringify(state.items));
  } catch (e) {
    console.warn("Storage save failed:", e);
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem("kirigamine_deer_map_items_v3");
    if (raw) {
      state.items = JSON.parse(raw).filter(i => i.kind !== "zone");
    } else {
      state.items = JSON.parse(JSON.stringify(INITIAL_SAMPLE_ITEMS));
    }
  } catch (e) {
    state.items = JSON.parse(JSON.stringify(INITIAL_SAMPLE_ITEMS));
  }
}

// 画面座標からSVG内部座標 (1400x1250基準) への変換
function clientToSvgPoint(clientX, clientY) {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = viewportGroup.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const transformed = pt.matrixTransform(ctm.inverse());
  return {
    x: Math.round(transformed.x),
    y: Math.round(transformed.y)
  };
}

// マップが画面外へ飛び出さないようにパン・ズーム範囲を制限（クランプ）
function clampPanAndZoom() {
  // ズーム最小値は1.0（全体表示）、最大値は5.0
  state.zoom = Math.min(5, Math.max(1, state.zoom));

  // zoom=1のときはpanX=0, panY=0でぴったり全体表示
  // zoom>1のときは地図の端(0,0)〜(1400,1250)から外へ出ないようにクランプ
  const minPanX = MAP_WIDTH * (1 - state.zoom);
  const maxPanX = 0;
  const minPanY = MAP_HEIGHT * (1 - state.zoom);
  const maxPanY = 0;

  state.panX = Math.min(maxPanX, Math.max(minPanX, state.panX));
  state.panY = Math.min(maxPanY, Math.max(minPanY, state.panY));
}

// ズーム＆パン変換の適用
function updateViewportTransform() {
  clampPanAndZoom();
  viewportGroup.setAttribute(
    "transform",
    `translate(${state.panX}, ${state.panY}) scale(${state.zoom})`
  );
  zoomLevelText.textContent = `${Math.round(state.zoom * 100)}%`;
}

// 任意のポイントを中心にズーム（範囲制限付き）
function zoomAtPoint(factor, clientX, clientY) {
  const newZoom = Math.min(5, Math.max(1, state.zoom * factor));
  const actualFactor = newZoom / state.zoom;

  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const svgCTM = svg.getScreenCTM();
  if (svgCTM) {
    const svgPt = pt.matrixTransform(svgCTM.inverse());
    state.panX = svgPt.x - (svgPt.x - state.panX) * actualFactor;
    state.panY = svgPt.y - (svgPt.y - state.panY) * actualFactor;
  }
  state.zoom = newZoom;
  updateViewportTransform();
}

// ツールバー設定
function setupToolbar() {
  const buttons = document.querySelectorAll(".tool-btn");
  buttons.forEach(btn => {
    btn.addEventListener("click", () => {
      setTool(btn.dataset.tool);
    });
  });
}

function setTool(toolName) {
  state.currentTool = toolName;
  document.querySelectorAll(".tool-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tool === toolName);
  });
  mapContainer.classList.toggle("crosshair", toolName !== "select");
}

// マップ操作（パン・ズーム・クリック配置・ドラッグ描画）
function setupMapInteractions() {
  // ホイールで無劣化ベクターズーム
  mapContainer.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
    zoomAtPoint(factor, e.clientX, e.clientY);
  }, { passive: false });

  // ズームボタン
  document.getElementById("btnZoomIn").addEventListener("click", () => {
    const rect = mapContainer.getBoundingClientRect();
    zoomAtPoint(1.25, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  document.getElementById("btnZoomOut").addEventListener("click", () => {
    const rect = mapContainer.getBoundingClientRect();
    zoomAtPoint(0.8, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  document.getElementById("btnZoomReset").addEventListener("click", () => {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    updateViewportTransform();
  });

  // マウスダウン
  mapContainer.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);

    // 1. におい・被害目撃ツール（クリックで標準範囲、ドラッグで任意の広さの範囲を設定可能）
    if (state.currentTool === "pin-damage" || state.currentTool === "pin-smell") {
      const meta = TOOL_META[state.currentTool];
      const count = state.items.filter(i => i.tool === state.currentTool).length + 1;
      state.drawingItem = {
        kind: "pin-radius-drag",
        tool: state.currentTool,
        title: `${meta.label} #${count}`,
        x: pt.x,
        y: pt.y,
        radius: meta.defaultRadius
      };
      return;
    }

    // 2. その他のピン追加モード
    if (state.currentTool.startsWith("pin-")) {
      const meta = TOOL_META[state.currentTool];
      const count = state.items.filter(i => i.tool === state.currentTool).length + 1;
      const newItem = {
        id: "item-" + Date.now(),
        kind: "pin",
        tool: state.currentTool,
        title: `${meta.label} #${count}`,
        x: pt.x,
        y: pt.y,
        radius: meta.defaultRadius || 0
      };
      state.items.push(newItem);
      saveToStorage();
      selectItem(newItem.id);
      setTool("select");
      return;
    }

    // 3. 付箋メモ追加モード
    if (state.currentTool === "note") {
      const noteText = prompt("付箋メモの内容を入力してください:", "議論メモ");
      if (noteText !== null && noteText.trim() !== "") {
        const newItem = {
          id: "item-" + Date.now(),
          kind: "note",
          tool: "note",
          title: noteText.trim(),
          x: pt.x,
          y: pt.y
        };
        state.items.push(newItem);
        saveToStorage();
        selectItem(newItem.id);
      }
      setTool("select");
      return;
    }

    // 4. 矢印ドラッグ描画モード
    if (state.currentTool.startsWith("arrow-")) {
      state.drawingItem = {
        kind: "arrow",
        tool: state.currentTool,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y
      };
      return;
    }

    // 5. 選択モードで背景クリック・ドラッグなら選択解除＆パン移動開始
    if (state.currentTool === "select") {
      selectItem(null);
      state.isPanning = true;
      mapContainer.classList.add("dragging");
      const svgCTM = svg.getScreenCTM();
      const sPt = svg.createSVGPoint();
      sPt.x = e.clientX;
      sPt.y = e.clientY;
      const rootPt = svgCTM ? sPt.matrixTransform(svgCTM.inverse()) : { x: e.clientX, y: e.clientY };
      state.panStartX = rootPt.x - state.panX;
      state.panStartY = rootPt.y - state.panY;
    }
  });

  // マウス移動
  window.addEventListener("mousemove", (e) => {
    const pt = clientToSvgPoint(e.clientX, e.clientY);

    // 範囲サークルの半径リサイズハンドルドラッグ中
    if (state.resizingItemId) {
      const item = state.items.find(i => i.id === state.resizingItemId);
      if (item) {
        const dist = Math.round(Math.hypot(pt.x - item.x, pt.y - item.y));
        item.radius = Math.max(20, Math.min(400, dist));
        renderAllItems();
      }
      return;
    }

    // アイテムのドラッグ移動中（マップ範囲内に収める）
    if (state.draggingItemId) {
      const item = state.items.find(i => i.id === state.draggingItemId);
      if (item) {
        if (item.kind === "pin" || item.kind === "note" || item.kind === "zone") {
          item.x = Math.min(MAP_WIDTH, Math.max(0, pt.x - state.dragOffsetX));
          item.y = Math.min(MAP_HEIGHT, Math.max(0, pt.y - state.dragOffsetY));
        } else if (item.kind === "arrow") {
          const dx = pt.x - state.dragOffsetX - item.x1;
          const dy = pt.y - state.dragOffsetY - item.y1;
          item.x1 += dx;
          item.y1 += dy;
          item.x2 += dx;
          item.y2 += dy;
        }
        renderAllItems();
      }
      return;
    }

    // 矢印または範囲のドラッグ描画プレビュー中
    if (state.drawingItem) {
      if (state.drawingItem.kind === "arrow") {
        state.drawingItem.x2 = pt.x;
        state.drawingItem.y2 = pt.y;
      } else if (state.drawingItem.kind === "zone" || state.drawingItem.kind === "pin-radius-drag") {
        const dx = pt.x - state.drawingItem.x;
        const dy = pt.y - state.drawingItem.y;
        const dist = Math.round(Math.hypot(dx, dy));
        if (dist > 15) {
          state.drawingItem.radius = Math.max(25, dist);
        }
      }
      renderDrawingPreview();
      return;
    }

    // マップのパン移動中（updateViewportTransform内で範囲クランプされる）
    if (state.isPanning) {
      const svgCTM = svg.getScreenCTM();
      const sPt = svg.createSVGPoint();
      sPt.x = e.clientX;
      sPt.y = e.clientY;
      const rootPt = svgCTM ? sPt.matrixTransform(svgCTM.inverse()) : { x: e.clientX, y: e.clientY };
      state.panX = rootPt.x - state.panStartX;
      state.panY = rootPt.y - state.panStartY;
      updateViewportTransform();
    }
  });

  // マウスアップ
  window.addEventListener("mouseup", () => {
    if (state.resizingItemId) {
      state.resizingItemId = null;
      saveToStorage();
    }

    if (state.draggingItemId) {
      state.draggingItemId = null;
      saveToStorage();
    }

    if (state.drawingItem) {
      const d = state.drawingItem;
      state.drawingItem = null;
      previewLayer.innerHTML = "";

      if (d.kind === "arrow") {
        const dist = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
        if (dist > 20) {
          const meta = TOOL_META[d.tool];
          const newItem = {
            id: "item-" + Date.now(),
            kind: "arrow",
            tool: d.tool,
            title: d.tool === "arrow-action" ? "" : meta.label,
            x1: d.x1,
            y1: d.y1,
            x2: d.x2,
            y2: d.y2
          };
          state.items.push(newItem);
          saveToStorage();
          selectItem(newItem.id);
          setTool("select");
        }
      } else if (d.kind === "pin-radius-drag") {
        const newItem = {
          id: "item-" + Date.now(),
          kind: "pin",
          tool: d.tool,
          title: d.title,
          x: d.x,
          y: d.y,
          radius: d.radius
        };
        state.items.push(newItem);
        saveToStorage();
        selectItem(newItem.id);
        setTool("select");
      }
    }

    if (state.isPanning) {
      state.isPanning = false;
      mapContainer.classList.remove("dragging");
    }
  });

  // Delete / Backspace キーで選択アイテムを削除
  window.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && state.selectedItemId) {
      deleteSelectedItem();
    }
  });
}

// 描画中のプレビュー表示
function renderDrawingPreview() {
  previewLayer.innerHTML = "";
  const d = state.drawingItem;
  if (!d) return;

  if (d.kind === "arrow") {
    const isDeer = d.tool === "arrow-deer";
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", d.x1);
    line.setAttribute("y1", d.y1);
    line.setAttribute("x2", d.x2);
    line.setAttribute("y2", d.y2);
    line.setAttribute("stroke", isDeer ? "#e11d48" : "#2563eb");
    line.setAttribute("stroke-width", "6");
    line.setAttribute("stroke-dasharray", isDeer ? "10,6" : "none");
    line.setAttribute("marker-end", isDeer ? "url(#arrowDeerHead)" : "url(#arrowActionHead)");
    previewLayer.appendChild(line);
  } else if (d.kind === "zone" || d.kind === "pin-radius-drag") {
    const isSmell = d.tool === "pin-smell";
    const strokeColor = isSmell ? "#9333ea" : "#dc2626";
    const fillColor = isSmell ? "rgba(147, 51, 234, 0.22)" : "rgba(220, 38, 38, 0.22)";
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", d.x);
    circle.setAttribute("cy", d.y);
    circle.setAttribute("r", d.radius);
    circle.setAttribute("fill", fillColor);
    circle.setAttribute("stroke", strokeColor);
    circle.setAttribute("stroke-width", "3");
    circle.setAttribute("stroke-dasharray", "8,5");
    previewLayer.appendChild(circle);
  }
}

// ホワイトボード上の全アイテムをSVG描画
function renderAllItems() {
  zonesLayer.innerHTML = "";
  arrowsLayer.innerHTML = "";
  pinsLayer.innerHTML = "";

  state.items.forEach(item => {
    // 「カメラのみ表示」がONのときはカメラ以外のアイテムを非表示にする
    if (state.cameraOnly && item.tool !== "pin-camera") {
      return;
    }

    const isSelected = item.id === state.selectedItemId;

    // 1. 鹿の目撃範囲ゾーン
    if (item.kind === "zone") {
      if (!state.showRadius) return;
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", `wb-item ${isSelected ? "selected" : ""}`);
      const r = item.radius || 80;

      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", item.x);
      circle.setAttribute("cy", item.y);
      circle.setAttribute("r", r);
      circle.setAttribute("fill", "rgba(220, 38, 38, 0.2)");
      circle.setAttribute("stroke", isSelected ? "#fef08a" : "#dc2626");
      circle.setAttribute("stroke-width", isSelected ? "4" : "3");
      circle.setAttribute("stroke-dasharray", "10,6");

      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", item.x);
      text.setAttribute("y", item.y - r - 8);
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("class", "wb-pin-label");
      text.textContent = "🦌 " + (item.title || "鹿の目撃範囲");

      g.appendChild(circle);
      g.appendChild(text);

      // 選択中は円周の右端に範囲サイズ変更ハンドルを表示
      if (isSelected) {
        const handle = createResizeHandle(item, item.x + r, item.y, "#dc2626");
        g.appendChild(handle);
      }

      attachItemDragAndSelect(g, item);
      zonesLayer.appendChild(g);
    }

    // 2. 矢印（arrow-action は文字を表示せず矢印のみ）
    else if (item.kind === "arrow") {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", `wb-item ${isSelected ? "selected" : ""}`);
      const isDeer = item.tool === "arrow-deer";
      const color = isDeer ? "#e11d48" : "#2563eb";

      const hitLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
      hitLine.setAttribute("x1", item.x1);
      hitLine.setAttribute("y1", item.y1);
      hitLine.setAttribute("x2", item.x2);
      hitLine.setAttribute("y2", item.y2);
      hitLine.setAttribute("stroke", "transparent");
      hitLine.setAttribute("stroke-width", "24");

      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("class", "wb-arrow-line");
      line.setAttribute("x1", item.x1);
      line.setAttribute("y1", item.y1);
      line.setAttribute("x2", item.x2);
      line.setAttribute("y2", item.y2);
      line.setAttribute("stroke", color);
      line.setAttribute("stroke-width", isSelected ? "8" : "6");
      if (isDeer) line.setAttribute("stroke-dasharray", "12,6");
      line.setAttribute("marker-end", isDeer ? "url(#arrowDeerHead)" : "url(#arrowActionHead)");

      g.appendChild(hitLine);
      g.appendChild(line);

      // 鹿の動線のみラベルを表示し、通常の青矢印(arrow-action)は矢印のみ表示
      if (isDeer && item.title) {
        const midX = (item.x1 + item.x2) / 2;
        const midY = (item.y1 + item.y2) / 2 - 12;
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", midX);
        label.setAttribute("y", midY);
        label.setAttribute("text-anchor", "middle");
        label.setAttribute("class", "wb-pin-label");
        label.textContent = item.title;
        g.appendChild(label);
      }

      attachItemDragAndSelect(g, item);
      arrowsLayer.appendChild(g);
    }

    // 3. 付箋メモ
    else if (item.kind === "note") {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", `wb-item wb-note-box ${isSelected ? "selected" : ""}`);
      g.setAttribute("transform", `translate(${item.x}, ${item.y})`);

      const textStr = item.title || "メモ";
      const boxWidth = Math.max(130, textStr.length * 16 + 28);

      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", -boxWidth / 2);
      rect.setAttribute("y", -22);
      rect.setAttribute("width", boxWidth);
      rect.setAttribute("height", 44);
      rect.setAttribute("rx", 8);
      rect.setAttribute("fill", "#fef08a");
      rect.setAttribute("stroke", isSelected ? "#ef4444" : "#ca8a04");
      rect.setAttribute("stroke-width", isSelected ? "3.5" : "2");
      rect.setAttribute("filter", "url(#dropShadow)");

      const title = document.createElementNS("http://www.w3.org/2000/svg", "text");
      title.setAttribute("x", 0);
      title.setAttribute("y", 5);
      title.setAttribute("text-anchor", "middle");
      title.setAttribute("fill", "#713f12");
      title.setAttribute("font-size", "15");
      title.setAttribute("font-weight", "bold");
      title.textContent = "📝 " + textStr;

      g.appendChild(rect);
      g.appendChild(title);
      attachItemDragAndSelect(g, item);
      pinsLayer.appendChild(g);
    }

    // 4. ピン（におい、および鹿の被害・目撃は範囲サークルを表示。音・光・カメラはピン単体）
    else if (item.kind === "pin") {
      const meta = TOOL_META[item.tool] || TOOL_META["pin-sound"];
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", `wb-item ${isSelected ? "selected" : ""}`);

      // におい効果範囲 または 鹿の目撃範囲サークル
      const itemRadius = (item.tool === "pin-smell" || item.tool === "pin-damage")
        ? (item.radius || meta.defaultRadius || 0)
        : 0;

      if (state.showRadius && itemRadius > 0) {
        const radCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        radCircle.setAttribute("class", "wb-radius-circle");
        radCircle.setAttribute("cx", item.x);
        radCircle.setAttribute("cy", item.y);
        radCircle.setAttribute("r", itemRadius);
        radCircle.setAttribute("fill", meta.color);
        radCircle.setAttribute("fill-opacity", "0.2");
        radCircle.setAttribute("stroke", meta.color);
        radCircle.setAttribute("stroke-width", "2.5");
        g.appendChild(radCircle);

        // 選択中は円周の右端にドラッグで範囲変更できるハンドルを表示
        if (isSelected) {
          const handle = createResizeHandle(item, item.x + itemRadius, item.y, meta.color);
          g.appendChild(handle);
        }
      }

      // ピン本体グループ
      const pinGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      pinGroup.setAttribute("transform", `translate(${item.x}, ${item.y})`);
      pinGroup.setAttribute("filter", "url(#dropShadow)");

      // ピンのティアドロップ形状
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("class", "pin-body");
      path.setAttribute("d", "M 0,0 C -14,-16 -22,-28 -22,-40 A 22,22 0 1,1 22,-40 C 22,-28 14,-16 0,0 Z");
      path.setAttribute("fill", meta.color);
      path.setAttribute("stroke", isSelected ? "#fef08a" : "#ffffff");
      path.setAttribute("stroke-width", isSelected ? "4" : "2.5");

      // アイコン絵文字
      const iconText = document.createElementNS("http://www.w3.org/2000/svg", "text");
      iconText.setAttribute("x", 0);
      iconText.setAttribute("y", -33);
      iconText.setAttribute("text-anchor", "middle");
      iconText.setAttribute("font-size", "20");
      iconText.textContent = meta.icon;

      // ラベル
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", 0);
      label.setAttribute("y", 20);
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("class", "wb-pin-label");
      label.textContent = item.title;

      pinGroup.appendChild(path);
      pinGroup.appendChild(iconText);
      pinGroup.appendChild(label);
      g.appendChild(pinGroup);

      attachItemDragAndSelect(g, item);
      pinsLayer.appendChild(g);
    }
  });
}

// 範囲サークル（におい・被害目撃・目撃範囲）のサイズ変更用ドラッグハンドルを作成
function createResizeHandle(item, hx, hy, color) {
  const handleGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  handleGroup.setAttribute("transform", `translate(${hx}, ${hy})`);
  handleGroup.style.cursor = "ew-resize";

  const knob = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  knob.setAttribute("r", "10");
  knob.setAttribute("fill", "#fef08a");
  knob.setAttribute("stroke", color);
  knob.setAttribute("stroke-width", "3");

  const arrows = document.createElementNS("http://www.w3.org/2000/svg", "text");
  arrows.setAttribute("x", "0");
  arrows.setAttribute("y", "4");
  arrows.setAttribute("text-anchor", "middle");
  arrows.setAttribute("font-size", "11");
  arrows.setAttribute("font-weight", "bold");
  arrows.setAttribute("fill", "#0f172a");
  arrows.textContent = "↔";

  handleGroup.appendChild(knob);
  handleGroup.appendChild(arrows);

  handleGroup.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    state.resizingItemId = item.id;
  });

  return handleGroup;
}

// アイテムの選択、ドラッグ移動、ダブルクリックでのラベル編集イベント付与
function attachItemDragAndSelect(element, item) {
  element.addEventListener("mousedown", (e) => {
    if (state.currentTool !== "select") return;
    e.stopPropagation();
    selectItem(item.id);

    const pt = clientToSvgPoint(e.clientX, e.clientY);
    state.draggingItemId = item.id;
    if (item.kind === "pin" || item.kind === "note" || item.kind === "zone") {
      state.dragOffsetX = pt.x - item.x;
      state.dragOffsetY = pt.y - item.y;
    } else if (item.kind === "arrow") {
      state.dragOffsetX = pt.x - item.x1;
      state.dragOffsetY = pt.y - item.y1;
    }
  });

  // ダブルクリックで名称変更（通常の青矢印以外）
  element.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    if (item.tool === "arrow-action") return;
    const updated = prompt("ラベル（名称・メモ）を変更:", item.title || "");
    if (updated !== null && updated.trim() !== "") {
      item.title = updated.trim();
      saveToStorage();
      renderAllItems();
    }
  });
}

// ホワイトボードアイテムを選択
function selectItem(itemId) {
  state.selectedItemId = itemId;
  if (btnDeleteSelected) {
    btnDeleteSelected.style.display = itemId ? "inline-block" : "none";
  }
  renderAllItems();
}

function deleteSelectedItem() {
  if (!state.selectedItemId) return;
  state.items = state.items.filter(i => i.id !== state.selectedItemId);
  state.selectedItemId = null;
  saveToStorage();
  selectItem(null);
}

// SVG内の外部画像を白背景透過済みのDataURLに変換してインライン化し、高解像度PNG画像を出力する
async function exportMapAsPng() {
  const btn = document.getElementById("btnExportPng");
  const originalText = btn.textContent;
  btn.textContent = "⏳ PNG生成中...";
  btn.disabled = true;

  try {
    const clonedSvg = svg.cloneNode(true);
    clonedSvg.setAttribute("width", "1400");
    clonedSvg.setAttribute("height", "1250");
    const clonedViewport = clonedSvg.querySelector("#viewportGroup");
    if (clonedViewport) {
      clonedViewport.setAttribute("transform", "translate(0, 0) scale(1)");
    }

    const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
    styleEl.textContent = `
      .facility-shape { fill: #ef2317; stroke: #ffffff; stroke-width: 2.5px; }
      .map-label {
        font-family: "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif;
        font-size: 27px;
        font-weight: 800;
        fill: #111827;
        paint-order: stroke;
        stroke: rgba(255, 255, 255, 0.9);
        stroke-width: 5px;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .wb-pin-label {
        font-family: "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif;
        font-size: 16px;
        font-weight: 700;
        fill: #ffffff;
        paint-order: stroke;
        stroke: #0f172a;
        stroke-width: 4px;
      }
      .wb-radius-circle { stroke-dasharray: 6, 4; }
    `;
    clonedSvg.insertBefore(styleEl, clonedSvg.firstChild);

    const imageNodes = Array.from(clonedSvg.querySelectorAll("image"));
    const liveImages = Array.from(svg.querySelectorAll("image"));

    for (let i = 0; i < imageNodes.length; i++) {
      const cloneImg = imageNodes[i];
      const href = cloneImg.getAttribute("href");
      if (!href) continue;

      const dataUrl = await convertImageToTransparentDataUrl(href, liveImages[i]);
      if (dataUrl) {
        cloneImg.setAttribute("href", dataUrl);
        cloneImg.removeAttribute("filter");
      }
    }

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clonedSvg);
    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1400;
        canvas.height = 1250;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, 1400, 1250);
        URL.revokeObjectURL(url);

        canvas.toBlob((pngBlob) => {
          if (!pngBlob) {
            reject(new Error("PNG Blob生成に失敗しました"));
            return;
          }
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement("a");
          a.href = pngUrl;
          a.download = `霧ヶ峰_鹿対策マップ_${new Date().toISOString().slice(0, 10)}.png`;
          a.click();
          URL.revokeObjectURL(pngUrl);
          resolve();
        }, "image/png");
      };
      img.onerror = reject;
      img.src = url;
    });
  } catch (err) {
    console.error("PNG保存エラー:", err);
    alert("PNG画像の保存中にエラーが発生しました。");
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }
}

// ピクトグラム画像の白背景を透明化したDataURLを生成
function convertImageToTransparentDataUrl(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || 400;
        c.height = img.naturalHeight || 400;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let j = 0; j < d.length; j += 4) {
          const r = d[j], g = d[j + 1], b = d[j + 2];
          const brightness = (r + g + b) / 3;
          if (brightness > 210) {
            d[j + 3] = 0;
          } else if (brightness > 160) {
            d[j + 3] = Math.round(((210 - brightness) / 50) * 255);
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(c.toDataURL("image/png"));
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// ヘッダーの表示切替＆PNG/JSON保存・読込
function setupHeaderActions() {
  // 「📷 カメラのみ表示」ON/OFF切替
  document.getElementById("toggleCameraOnly").addEventListener("change", (e) => {
    state.cameraOnly = e.target.checked;
    if (state.cameraOnly && state.selectedItemId) {
      const sel = state.items.find(i => i.id === state.selectedItemId);
      if (sel && sel.tool !== "pin-camera") {
        selectItem(null);
      }
    }
    renderAllItems();
  });

  // 「リフト乗り場」などの場所名表示ON/OFF切替
  document.getElementById("togglePlaceNames").addEventListener("change", (e) => {
    state.showPlaceNames = e.target.checked;
    document.querySelectorAll(".place-label").forEach(el => {
      el.style.display = state.showPlaceNames ? "" : "none";
    });
  });

  // 範囲サークル（におい・鹿の目撃範囲）の表示切替
  document.getElementById("toggleRadius").addEventListener("change", (e) => {
    state.showRadius = e.target.checked;
    renderAllItems();
  });

  // PNG保存
  document.getElementById("btnExportPng").addEventListener("click", exportMapAsPng);

  // JSON保存
  document.getElementById("btnExport").addEventListener("click", () => {
    const dataStr = JSON.stringify({
      exportedAt: new Date().toISOString(),
      items: state.items
    }, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `霧ヶ峰_鹿対策マップ_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // JSON読込
  const fileInput = document.getElementById("fileImport");
  document.getElementById("btnImport").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (Array.isArray(parsed.items)) {
          state.items = parsed.items;
          saveToStorage();
          selectItem(null);
        }
      } catch (err) {
        alert("JSONファイルの読み込みに失敗しました。");
      }
    };
    reader.readAsText(file);
  });

  // 選択中のアイテム削除
  btnDeleteSelected.addEventListener("click", deleteSelectedItem);

  // 全クリア
  document.getElementById("btnClearItems").addEventListener("click", () => {
    if (confirm("追加したピンや矢印をすべてクリアしますか？")) {
      state.items = [];
      state.selectedItemId = null;
      saveToStorage();
      selectItem(null);
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
