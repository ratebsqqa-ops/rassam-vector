/**
 * Rassam Vector Studio — Interactive Mobile Vector Graphics Editor
 */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORAGE_KEY = 'rassam_vector_autosave_v1';

  const SWATCHES = [
    '#0f172a', '#1e293b', '#475569', '#94a3b8', '#e2e8f0', '#ffffff', '#000000', 'none',
    '#1d8bf1', '#0ea5e9', '#06b6d4', '#14b8a6', '#10b981', '#22c55e', '#84cc16', '#eab308',
    '#f59e0b', '#f97316', '#ef4444', '#dc2626', '#f43f5e', '#ec4899', '#d946ef', '#8b5cf6',
    '#1e3a5f', '#0f4c5c', '#2b9348', '#b5651d', '#d4a373', '#e07a5f', '#f2cc8f', '#3d405b',
  ];

  const ARTBOARD_PRESETS = [
    { name: 'مربع شعار', w: 800, h: 800, desc: '800 × 800 pt' },
    { name: 'أيقونة', w: 512, h: 512, desc: '512 × 512 pt' },
    { name: 'انستغرام', w: 1080, h: 1080, desc: '1080 × 1080 pt' },
    { name: 'ستوري', w: 1080, h: 1920, desc: '1080 × 1920 pt' },
    { name: 'ورقة A4', w: 595, h: 842, desc: '595 × 842 pt' },
    { name: 'كرت شخصي', w: 255, h: 145, desc: '90 × 51 mm' },
  ];

  // ========== App State ==========
  let doc = createStarterDocument();
  let state = {
    tool: 'select', // select | node | pen | brush | shape | text | pan
    shapeType: 'rect', // rect | roundrect | ellipse | polygon | star | line
    selectedId: null,
    selectedNodeIdx: -1,
    activeLayerId: doc.layers[doc.layers.length - 1].id,
    activeSheet: null,
    colorTab: 'fill', // fill | stroke
    defaultStyle: {
      fill: '#1d8bf1',
      stroke: '#0f172a',
      strokeWidth: 3,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round',
      dash: 'solid',
    },
    zoom: 0.7,
    panX: 0,
    panY: 0,
    showGrid: false,
    snapGrid: false,
    gridSize: 20,
    exportFormat: 'ai',
    exportColorMode: 'rgb',
    exportBg: true,
    exportScale: 2,
    penDraft: null, // { nodes: [], layerId }
    brushDraft: null, // [{x,y}, ...]
    shapeDraft: null,
    drag: null,
    history: [],
    historyIdx: -1,
  };

  // Multi-touch pointer tracking
  const activePointers = new Map();
  let pinchStart = null;

  // DOM Elements
  const workspace = document.getElementById('workspace');
  const stage = document.getElementById('canvas-stage');
  const artboardWrap = document.getElementById('artboard-wrap');
  const sceneSvg = document.getElementById('scene-svg');
  const overlaySvg = document.getElementById('overlay-svg');
  const docTitleEl = document.getElementById('doc-title');
  const docDimsEl = document.getElementById('doc-dims');
  const zoomReadout = document.getElementById('zoom-readout');
  const toolHint = document.getElementById('tool-hint');
  const contextBar = document.getElementById('context-bar');
  const shapePopover = document.getElementById('shape-popover');
  const sheetBackdrop = document.getElementById('sheet-backdrop');
  const bottomSheet = document.getElementById('bottom-sheet');
  const sheetTitle = document.getElementById('sheet-title');
  const sheetBody = document.getElementById('sheet-body');
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');
  const miniFill = document.getElementById('mini-fill');
  const miniStroke = document.getElementById('mini-stroke');
  const toastEl = document.getElementById('toast');
  const fileImporter = document.getElementById('file-importer');

  let toastTimer = null;

  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function showToast(msg, type) {
    toastEl.textContent = msg;
    toastEl.className = 'toast' + (type ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2600);
  }

  // ========== Starter Vector Document (Editable Bezier Emblem) ==========
  function createStarterDocument() {
    return {
      name: 'شعار رَسّام',
      width: 800,
      height: 800,
      background: '#faf8f5',
      layers: [
        { id: 'layer_bg', name: 'الخلفية الهندسية', visible: true, locked: false },
        { id: 'layer_art', name: 'الشعار والمنحنيات', visible: true, locked: false },
        { id: 'layer_txt', name: 'النصوص', visible: true, locked: false },
      ],
      objects: [
        {
          id: 'bg_circle_1',
          layerId: 'layer_bg',
          type: 'ellipse',
          name: 'دائرة خلفية ناعمة',
          x: 130,
          y: 110,
          w: 540,
          h: 540,
          fill: '#eef2f6',
          stroke: '#d6dee8',
          strokeWidth: 2,
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'bg_frame',
          layerId: 'layer_bg',
          type: 'rect',
          name: 'إطار هندسي مدور',
          x: 205,
          y: 185,
          w: 390,
          h: 390,
          rx: 84,
          fill: '#0f2537',
          stroke: '#1d8bf1',
          strokeWidth: 0,
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'art_ring',
          layerId: 'layer_bg',
          type: 'rect',
          name: 'إطار ذهبي داخلي',
          x: 223,
          y: 203,
          w: 354,
          h: 354,
          rx: 70,
          fill: 'none',
          stroke: '#f59e0b',
          strokeWidth: 3.5,
          opacity: 0.75,
          dash: 'dashed',
          rotation: 0,
        },
        {
          id: 'art_wave',
          layerId: 'layer_art',
          type: 'path',
          name: 'منحنى بيزييه ذهبي',
          closed: false,
          nodes: [
            { x: 255, y: 455, hIn: null, hOut: { x: 315, y: 395 } },
            { x: 400, y: 450, hIn: { x: 355, y: 475 }, hOut: { x: 445, y: 425 } },
            { x: 545, y: 385, hIn: { x: 500, y: 455 }, hOut: null },
          ],
          fill: 'none',
          stroke: '#f59e0b',
          strokeWidth: 16,
          lineCap: 'round',
          lineJoin: 'round',
          dash: 'solid',
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'art_nib',
          layerId: 'layer_art',
          type: 'path',
          name: 'ريشة القلم المتجهة',
          closed: true,
          nodes: [
            { x: 400, y: 248, hIn: null, hOut: null },
            { x: 476, y: 365, hIn: { x: 456, y: 312 }, hOut: { x: 460, y: 395 } },
            { x: 428, y: 432, hIn: { x: 448, y: 420 }, hOut: null },
            { x: 372, y: 432, hIn: null, hOut: { x: 352, y: 420 } },
            { x: 324, y: 365, hIn: { x: 340, y: 395 }, hOut: { x: 344, y: 312 } },
          ],
          fill: '#1d8bf1',
          stroke: '#ffffff',
          strokeWidth: 6,
          lineCap: 'round',
          lineJoin: 'round',
          dash: 'solid',
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'art_nib_slot',
          layerId: 'layer_art',
          type: 'line',
          name: 'شق الريشة',
          x1: 400,
          y1: 256,
          x2: 400,
          y2: 352,
          fill: 'none',
          stroke: '#0f2537',
          strokeWidth: 7,
          lineCap: 'round',
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'art_dot',
          layerId: 'layer_art',
          type: 'ellipse',
          name: 'نقطة الارتكاز',
          x: 382,
          y: 342,
          w: 36,
          h: 36,
          fill: '#f59e0b',
          stroke: '#0f2537',
          strokeWidth: 6,
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'art_star',
          layerId: 'layer_art',
          type: 'star',
          name: 'نجمة إبداعية',
          cx: 515,
          cy: 268,
          r: 28,
          sides: 4,
          innerRatio: 0.35,
          fill: '#f59e0b',
          stroke: 'none',
          strokeWidth: 0,
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'txt_main',
          layerId: 'layer_txt',
          type: 'text',
          name: 'العنوان الرئيسي',
          text: 'رَسّام فيكتور',
          x: 400,
          y: 665,
          fontSize: 56,
          fontWeight: '800',
          fontFamily: 'Tajawal, Cairo, Arial, sans-serif',
          align: 'center',
          fill: '#0f2537',
          stroke: 'none',
          strokeWidth: 0,
          opacity: 1,
          rotation: 0,
        },
        {
          id: 'txt_sub',
          layerId: 'layer_txt',
          type: 'text',
          name: 'عنوان فرعي',
          text: 'Adobe Illustrator .AI Compatible',
          x: 400,
          y: 716,
          fontSize: 22,
          fontWeight: '600',
          fontFamily: 'Arial, sans-serif',
          align: 'center',
          fill: '#64748b',
          stroke: 'none',
          strokeWidth: 0,
          opacity: 1,
          rotation: 0,
        },
      ],
    };
  }

  // ========== History & Persistence ==========
  function pushHistory() {
    const snap = JSON.stringify(doc);
    if (state.historyIdx >= 0 && state.history[state.historyIdx] === snap) return;
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push(snap);
    if (state.history.length > 50) state.history.shift();
    state.historyIdx = state.history.length - 1;
    updateUndoRedo();
    saveAuto();
  }

  function undo() {
    if (state.historyIdx <= 0) return;
    state.historyIdx--;
    doc = JSON.parse(state.history[state.historyIdx]);
    if (state.selectedId && !getObj(state.selectedId)) state.selectedId = null;
    state.selectedNodeIdx = -1;
    state.penDraft = null;
    renderAll();
    updateUndoRedo();
    saveAuto();
  }

  function redo() {
    if (state.historyIdx >= state.history.length - 1) return;
    state.historyIdx++;
    doc = JSON.parse(state.history[state.historyIdx]);
    if (state.selectedId && !getObj(state.selectedId)) state.selectedId = null;
    state.selectedNodeIdx = -1;
    renderAll();
    updateUndoRedo();
    saveAuto();
  }

  function updateUndoRedo() {
    btnUndo.disabled = state.historyIdx <= 0;
    btnRedo.disabled = state.historyIdx >= state.history.length - 1;
  }

  function saveAuto() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function loadAuto() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.layers && parsed.objects && parsed.width) {
          doc = parsed;
          state.activeLayerId = doc.layers[doc.layers.length - 1]?.id || 'layer_1';
        }
      }
    } catch (_) {}
  }

  // ========== Helpers ==========
  function getObj(id) {
    return doc.objects.find((o) => o.id === id) || null;
  }

  function getLayer(id) {
    return doc.layers.find((l) => l.id === id) || null;
  }

  function getSelected() {
    return state.selectedId ? getObj(state.selectedId) : null;
  }

  function isObjEditable(obj) {
    if (!obj) return false;
    const layer = getLayer(obj.layerId);
    return layer ? layer.visible !== false && !layer.locked : true;
  }

  function snap(v) {
    if (!state.snapGrid) return v;
    const g = state.gridSize || 20;
    return Math.round(v / g) * g;
  }

  function clientToDoc(clientX, clientY) {
    const rect = workspace.getBoundingClientRect();
    const x = (clientX - rect.left - state.panX) / state.zoom;
    const y = (clientY - rect.top - state.panY) / state.zoom;
    return { x, y };
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) {
      if (attrs[k] !== undefined && attrs[k] !== null) el.setAttribute(k, attrs[k]);
    }
    return el;
  }

  function fitZoom() {
    const wr = workspace.getBoundingClientRect();
    const padX = 110; // extra space for right tool rail
    const padY = 100;
    const availW = Math.max(120, wr.width - padX);
    const availH = Math.max(120, wr.height - padY);
    const z = Math.min(availW / doc.width, availH / doc.height, 2.2);
    state.zoom = Math.max(0.15, z);
    // Center slightly left of middle in RTL so tool rail doesn't cover artwork
    state.panX = (wr.width - 42 - doc.width * state.zoom) / 2;
    state.panY = (wr.height - doc.height * state.zoom) / 2;
    applyViewport();
  }

  function applyViewport() {
    stage.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    zoomReadout.textContent = Math.round(state.zoom * 100) + '%';
    renderOverlay();
  }

  // ========== Rendering ==========
  function renderAll() {
    docTitleEl.textContent = doc.name || 'تصميم بدون عنوان';
    docDimsEl.textContent = `${doc.width} × ${doc.height} pt`;
    artboardWrap.style.width = doc.width + 'px';
    artboardWrap.style.height = doc.height + 'px';

    sceneSvg.setAttribute('viewBox', `0 0 ${doc.width} ${doc.height}`);
    sceneSvg.setAttribute('width', doc.width);
    sceneSvg.setAttribute('height', doc.height);
    overlaySvg.setAttribute('viewBox', `0 0 ${doc.width} ${doc.height}`);
    overlaySvg.setAttribute('width', doc.width);
    overlaySvg.setAttribute('height', doc.height);

    // Clear scene
    while (sceneSvg.firstChild) sceneSvg.removeChild(sceneSvg.firstChild);

    // Background checkerboard / solid
    const defs = svgEl('defs', {});
    const clip = svgEl('clipPath', { id: 'ab-clip' });
    clip.appendChild(svgEl('rect', { x: 0, y: 0, width: doc.width, height: doc.height }));
    defs.appendChild(clip);

    if (state.showGrid) {
      const pat = svgEl('pattern', {
        id: 'ab-grid',
        width: state.gridSize,
        height: state.gridSize,
        patternUnits: 'userSpaceOnUse',
      });
      pat.appendChild(svgEl('path', {
        d: `M ${state.gridSize} 0 L 0 0 0 ${state.gridSize}`,
        fill: 'none',
        stroke: 'rgba(29, 139, 241, 0.22)',
        'stroke-width': 1 / Math.max(0.4, state.zoom),
      }));
      defs.appendChild(pat);
    }
    sceneSvg.appendChild(defs);

    const bgRect = svgEl('rect', {
      x: 0, y: 0, width: doc.width, height: doc.height,
      fill: doc.background === 'none' ? '#ffffff' : (doc.background || '#ffffff'),
      'fill-opacity': doc.background === 'none' ? 0.08 : 1,
    });
    sceneSvg.appendChild(bgRect);

    const artGroup = svgEl('g', { 'clip-path': 'url(#ab-clip)' });

    for (const layer of doc.layers) {
      if (layer.visible === false) continue;
      const gLayer = svgEl('g', { 'data-layer-id': layer.id });
      const items = doc.objects.filter((o) => o.layerId === layer.id);
      for (const obj of items) {
        if (obj.hidden) continue;
        const el = createObjectElement(obj);
        if (el) gLayer.appendChild(el);
      }
      artGroup.appendChild(gLayer);
    }
    sceneSvg.appendChild(artGroup);

    if (state.showGrid) {
      sceneSvg.appendChild(svgEl('rect', {
        x: 0, y: 0, width: doc.width, height: doc.height,
        fill: 'url(#ab-grid)',
        'pointer-events': 'none',
      }));
    }

    updateQuickSwatches();
    renderOverlay();
    renderContextBar();
  }

  function createObjectElement(obj) {
    const c = RassamExporter.getObjectCenter(obj);
    const transforms = [];
    if (obj.rotation && Math.abs(obj.rotation) > 1e-4) {
      transforms.push(`rotate(${obj.rotation} ${c.x} ${c.y})`);
    }
    if (obj.flipX || obj.flipY) {
      transforms.push(`translate(${c.x} ${c.y}) scale(${obj.flipX ? -1 : 1} ${obj.flipY ? -1 : 1}) translate(${-c.x} ${-c.y})`);
    }

    if (obj.type === 'text') {
      const anchor = obj.align === 'right' ? 'end' : (obj.align === 'left' ? 'start' : 'middle');
      const el = svgEl('text', {
        'data-obj-id': obj.id,
        x: obj.x,
        y: obj.y,
        'font-size': obj.fontSize || 48,
        'font-weight': obj.fontWeight || '700',
        'font-family': obj.fontFamily || 'Tajawal, Cairo, Arial, sans-serif',
        'text-anchor': anchor,
        fill: obj.fill || '#0f172a',
        stroke: obj.stroke && obj.stroke !== 'none' && obj.strokeWidth > 0 ? obj.stroke : 'none',
        'stroke-width': obj.strokeWidth || 0,
        opacity: obj.opacity == null ? 1 : obj.opacity,
        transform: transforms.join(' ') || undefined,
      });
      const lines = String(obj.text || '').split('\n');
      if (lines.length === 1) {
        el.textContent = lines[0];
      } else {
        lines.forEach((ln, idx) => {
          const ts = svgEl('tspan', { x: obj.x, dy: idx === 0 ? 0 : (obj.fontSize || 48) * 1.3 });
          ts.textContent = ln;
          el.appendChild(ts);
        });
      }
      return el;
    }

    const d = RassamExporter.objectToPathD(obj);
    if (!d) return null;
    const sw = obj.stroke && obj.stroke !== 'none' ? (obj.strokeWidth || 0) : 0;
    let dashArray = undefined;
    if (sw > 0 && obj.dash === 'dashed') dashArray = `${sw * 4} ${sw * 2.5}`;
    if (sw > 0 && obj.dash === 'dotted') dashArray = `${sw * 0.5} ${sw * 2}`;

    return svgEl('path', {
      'data-obj-id': obj.id,
      d,
      fill: obj.type === 'line' ? 'none' : (obj.fill || 'none'),
      stroke: sw > 0 ? obj.stroke : 'none',
      'stroke-width': sw,
      'stroke-linecap': obj.lineCap || 'round',
      'stroke-linejoin': obj.lineJoin || 'round',
      'stroke-dasharray': dashArray,
      opacity: obj.opacity == null ? 1 : obj.opacity,
      transform: transforms.join(' ') || undefined,
    });
  }

  function renderOverlay() {
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    const inv = 1 / Math.max(0.15, state.zoom);

    // Shape drawing preview
    if (state.shapeDraft) {
      const el = createObjectElement(state.shapeDraft);
      if (el) {
        el.setAttribute('opacity', '0.8');
        overlaySvg.appendChild(el);
      }
    }

    // Freehand brush preview
    if (state.brushDraft && state.brushDraft.length > 1) {
      const d = state.brushDraft.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      overlaySvg.appendChild(svgEl('path', {
        d,
        fill: 'none',
        stroke: state.defaultStyle.stroke !== 'none' ? state.defaultStyle.stroke : '#1d8bf1',
        'stroke-width': state.defaultStyle.strokeWidth || 4,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: 0.75,
      }));
    }

    // Pen draft path & anchors
    if (state.penDraft && state.penDraft.nodes.length > 0) {
      const tempObj = { type: 'path', nodes: state.penDraft.nodes, closed: false };
      const d = RassamExporter.objectToPathD(tempObj);
      overlaySvg.appendChild(svgEl('path', {
        d,
        fill: 'none',
        stroke: '#1d8bf1',
        'stroke-width': 2.2 * inv,
      }));
      drawNodeHandles(state.penDraft.nodes, inv, true);
    }

    // Selected object handles
    const sel = getSelected();
    if (!sel) return;

    if (state.tool === 'node' && sel.type === 'path') {
      const c = RassamExporter.getObjectCenter(sel);
      const grp = svgEl('g', {
        transform: sel.rotation ? `rotate(${sel.rotation} ${c.x} ${c.y})` : undefined,
      });
      const d = RassamExporter.objectToPathD(sel);
      grp.appendChild(svgEl('path', {
        d,
        fill: 'none',
        stroke: '#1d8bf1',
        'stroke-width': 1.8 * inv,
      }));
      overlaySvg.appendChild(grp);
      drawNodeHandles(sel.nodes, inv, false, sel);
      return;
    }

    // Bounding box + resize/rotate handles
    const b = RassamExporter.getObjectBounds(sel);
    const c = RassamExporter.getObjectCenter(sel);
    const boxG = svgEl('g', {
      transform: sel.rotation ? `rotate(${sel.rotation} ${c.x} ${c.y})` : undefined,
    });
    const pad = 4 * inv;
    const x1 = b.x - pad, y1 = b.y - pad, bw = b.w + pad * 2, bh = b.h + pad * 2;
    boxG.appendChild(svgEl('rect', {
      x: x1, y: y1, width: bw, height: bh,
      fill: 'none',
      stroke: '#1d8bf1',
      'stroke-width': 1.6 * inv,
    }));

    if (state.tool === 'select' || state.tool === 'node') {
      const hs = 9 * inv;
      const corners = [
        { k: 'nw', x: x1, y: y1 },
        { k: 'ne', x: x1 + bw, y: y1 },
        { k: 'se', x: x1 + bw, y: y1 + bh },
        { k: 'sw', x: x1, y: y1 + bh },
      ];
      corners.forEach((cn) => {
        const h = svgEl('rect', {
          x: cn.x - hs / 2, y: cn.y - hs / 2, width: hs, height: hs,
          rx: 2 * inv,
          fill: '#ffffff',
          stroke: '#1d8bf1',
          'stroke-width': 1.8 * inv,
          class: 'handle-interactive',
          'data-handle': cn.k,
        });
        boxG.appendChild(h);
      });

      // Rotation handle above top center
      const rotY = y1 - 28 * inv;
      boxG.appendChild(svgEl('line', {
        x1: x1 + bw / 2, y1: y1, x2: x1 + bw / 2, y2: rotY,
        stroke: '#1d8bf1',
        'stroke-width': 1.4 * inv,
      }));
      boxG.appendChild(svgEl('circle', {
        cx: x1 + bw / 2, cy: rotY, r: 7 * inv,
        fill: '#f59e0b',
        stroke: '#ffffff',
        'stroke-width': 1.8 * inv,
        class: 'handle-interactive',
        'data-handle': 'rotate',
      }));
    }

    overlaySvg.appendChild(boxG);
  }

  function drawNodeHandles(nodes, inv, isDraft, parentObj) {
    const rAnchor = 6 * inv;
    const rHandle = 4.6 * inv;
    const c = parentObj ? RassamExporter.getObjectCenter(parentObj) : null;
    const grp = svgEl('g', {
      transform: parentObj && parentObj.rotation ? `rotate(${parentObj.rotation} ${c.x} ${c.y})` : undefined,
    });

    nodes.forEach((n, i) => {
      const isSelected = !isDraft && state.selectedNodeIdx === i;
      if (n.hIn) {
        grp.appendChild(svgEl('line', {
          x1: n.x, y1: n.y, x2: n.hIn.x, y2: n.hIn.y,
          stroke: '#60a5fa',
          'stroke-width': 1.3 * inv,
        }));
        grp.appendChild(svgEl('circle', {
          cx: n.hIn.x, cy: n.hIn.y, r: rHandle,
          fill: '#1d8bf1', stroke: '#fff', 'stroke-width': 1.4 * inv,
          class: isDraft ? '' : 'handle-interactive',
          'data-node-handle': isDraft ? undefined : `in:${i}`,
        }));
      }
      if (n.hOut) {
        grp.appendChild(svgEl('line', {
          x1: n.x, y1: n.y, x2: n.hOut.x, y2: n.hOut.y,
          stroke: '#60a5fa',
          'stroke-width': 1.3 * inv,
        }));
        grp.appendChild(svgEl('circle', {
          cx: n.hOut.x, cy: n.hOut.y, r: rHandle,
          fill: '#1d8bf1', stroke: '#fff', 'stroke-width': 1.4 * inv,
          class: isDraft ? '' : 'handle-interactive',
          'data-node-handle': isDraft ? undefined : `out:${i}`,
        }));
      }

      const isFirstDraft = isDraft && i === 0;
      grp.appendChild(svgEl('rect', {
        x: n.x - rAnchor, y: n.y - rAnchor,
        width: rAnchor * 2, height: rAnchor * 2,
        rx: isFirstDraft ? rAnchor : 1.5 * inv,
        fill: isSelected || isFirstDraft ? '#f59e0b' : '#ffffff',
        stroke: '#1d8bf1',
        'stroke-width': 2 * inv,
        class: isDraft ? '' : 'handle-interactive',
        'data-node-idx': isDraft ? undefined : String(i),
      }));
    });

    overlaySvg.appendChild(grp);
  }

  function updateQuickSwatches() {
    const sel = getSelected();
    const fill = sel ? sel.fill : state.defaultStyle.fill;
    const stroke = sel ? sel.stroke : state.defaultStyle.stroke;

    miniFill.classList.toggle('is-none', !fill || fill === 'none');
    miniFill.style.background = !fill || fill === 'none' ? '' : fill;

    miniStroke.classList.toggle('is-none', !stroke || stroke === 'none');
    miniStroke.style.borderColor = !stroke || stroke === 'none' ? '#ef4444' : stroke;
  }

  function renderContextBar() {
    const items = [];
    if (state.tool === 'pen' && state.penDraft && state.penDraft.nodes.length > 0) {
      items.push({ label: 'إغلاق المسار', primary: true, action: () => finishPenPath(true) });
      items.push({ label: 'إنهاء مفتوح', action: () => finishPenPath(false) });
      items.push({ label: 'تراجع نقطة', action: () => {
        state.penDraft.nodes.pop();
        if (state.penDraft.nodes.length === 0) state.penDraft = null;
        renderOverlay();
        renderContextBar();
      }});
      items.push({ label: 'إلغاء', danger: true, action: () => {
        state.penDraft = null;
        renderOverlay();
        renderContextBar();
      }});
    } else if (getSelected()) {
      const sel = getSelected();
      if (state.tool === 'node' && sel.type !== 'path' && sel.type !== 'text') {
        items.push({ label: 'تحويل لمسار بيزييه', primary: true, action: convertSelectedToPath });
      }
      if (state.tool === 'node' && sel.type === 'path' && state.selectedNodeIdx >= 0) {
        items.push({ label: 'ناعم/حاد', action: toggleSelectedNodeSmooth });
        items.push({ label: 'حذف نقطة', danger: true, action: deleteSelectedNode });
      }
      if (sel.type === 'text') {
        items.push({ label: 'تعديل النص', primary: true, action: () => openSheet('props') });
      }
      items.push({ label: 'تكرار', action: duplicateSelected });
      if (sel.type !== 'path' && sel.type !== 'text' && state.tool !== 'node') {
        items.push({ label: 'تحويل لمسار', action: convertSelectedToPath });
      }
      items.push({ label: 'أمام', action: () => reorderSelected(1) });
      items.push({ label: 'خلف', action: () => reorderSelected(-1) });
      items.push({ label: 'حذف', danger: true, action: deleteSelected });
    }

    if (items.length === 0) {
      contextBar.classList.add('hidden');
      return;
    }
    contextBar.innerHTML = '';
    items.forEach((it, idx) => {
      if (idx > 0 && it.danger) {
        const sep = document.createElement('div');
        sep.className = 'ctx-sep';
        contextBar.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.className = 'ctx-btn' + (it.primary ? ' primary' : '') + (it.danger ? ' danger' : '');
      btn.textContent = it.label;
      btn.addEventListener('click', it.action);
      contextBar.appendChild(btn);
    });
    contextBar.classList.remove('hidden');
  }

  // ========== Tool Selection ==========
  const TOOL_HINTS = {
    select: 'اضغط على أي عنصر لتحديده وتحريكه',
    node: 'اضغط على مسار لتحرير نقاط بيزييه والمقابض',
    pen: 'اضغط لوضع نقطة، أو اسحب لعمل منحنى ناعم',
    brush: 'ارسم بإصبعك وسيتم تنعيم المسار تلقائياً',
    shape: 'اسحب على اللوحة لرسم الشكل المحدد',
    text: 'اضغط في أي مكان على اللوحة لإضافة نص',
    pan: 'اسحب لتحريك اللوحة — استخدم إصبعين للتكبير',
  };

  function setTool(tool) {
    if (state.tool === 'pen' && tool !== 'pen' && state.penDraft) {
      finishPenPath(false);
    }
    state.tool = tool;
    document.querySelectorAll('.tool-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === tool);
    });
    if (tool !== 'shape') shapePopover.classList.add('hidden');
    toolHint.textContent = TOOL_HINTS[tool] || '';
    renderOverlay();
    renderContextBar();
  }

  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tool;
      if (t === 'shape') {
        if (state.tool === 'shape') shapePopover.classList.toggle('hidden');
        else {
          setTool('shape');
          shapePopover.classList.remove('hidden');
        }
      } else {
        setTool(t);
      }
    });
  });

  document.querySelectorAll('.shape-opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      state.shapeType = opt.dataset.shape;
      document.querySelectorAll('.shape-opt').forEach((o) => o.classList.toggle('active', o === opt));
      const activeSvg = document.getElementById('active-shape-icon');
      activeSvg.innerHTML = opt.querySelector('svg').innerHTML;
      shapePopover.classList.add('hidden');
      setTool('shape');
    });
  });

  document.getElementById('btn-quick-color').addEventListener('click', () => openSheet('color'));

  // ========== Object Operations ==========
  function finishPenPath(closed) {
    if (!state.penDraft) return;
    if (state.penDraft.nodes.length >= 2) {
      const newObj = {
        id: uid('path'),
        layerId: state.activeLayerId,
        type: 'path',
        name: closed ? 'مسار مغلق' : 'مسار بيزييه',
        nodes: state.penDraft.nodes,
        closed: !!closed,
        fill: closed ? state.defaultStyle.fill : 'none',
        stroke: state.defaultStyle.stroke !== 'none' ? state.defaultStyle.stroke : '#0f172a',
        strokeWidth: state.defaultStyle.strokeWidth || 3,
        opacity: state.defaultStyle.opacity,
        lineCap: state.defaultStyle.lineCap,
        lineJoin: state.defaultStyle.lineJoin,
        dash: state.defaultStyle.dash,
        rotation: 0,
      };
      doc.objects.push(newObj);
      state.selectedId = newObj.id;
      pushHistory();
      showToast(closed ? 'تم إغلاق المسار المتجه' : 'تم إنشاء مسار بيزييه');
    }
    state.penDraft = null;
    renderAll();
  }

  function convertSelectedToPath() {
    const sel = getSelected();
    if (!sel || sel.type === 'path' || sel.type === 'text') return;
    const idx = doc.objects.findIndex((o) => o.id === sel.id);
    if (idx < 0) return;
    doc.objects[idx] = RassamExporter.convertToPath(sel);
    state.selectedNodeIdx = 0;
    pushHistory();
    setTool('node');
    renderAll();
    showToast('تم التحويل لمسار بيزييه قابل للتحرير', 'success');
  }

  function toggleSelectedNodeSmooth() {
    const sel = getSelected();
    if (!sel || sel.type !== 'path' || state.selectedNodeIdx < 0) return;
    const i = state.selectedNodeIdx;
    const n = sel.nodes[i];
    if (n.hIn || n.hOut) {
      n.hIn = null;
      n.hOut = null;
    } else {
      const prev = sel.nodes[(i - 1 + sel.nodes.length) % sel.nodes.length];
      const next = sel.nodes[(i + 1) % sel.nodes.length];
      const dx = (next.x - prev.x) * 0.22;
      const dy = (next.y - prev.y) * 0.22;
      n.hIn = { x: n.x - dx, y: n.y - dy };
      n.hOut = { x: n.x + dx, y: n.y + dy };
    }
    pushHistory();
    renderAll();
  }

  function deleteSelectedNode() {
    const sel = getSelected();
    if (!sel || sel.type !== 'path' || state.selectedNodeIdx < 0) return;
    if (sel.nodes.length <= 2) {
      showToast('لا يمكن حذف المزيد من النقاط', 'error');
      return;
    }
    sel.nodes.splice(state.selectedNodeIdx, 1);
    state.selectedNodeIdx = Math.max(0, state.selectedNodeIdx - 1);
    pushHistory();
    renderAll();
  }

  function duplicateSelected() {
    const sel = getSelected();
    if (!sel) return;
    const copy = clone(sel);
    copy.id = uid(sel.type);
    copy.name = (sel.name || 'عنصر') + ' نسخة';
    shiftObject(copy, 24, 24);
    doc.objects.push(copy);
    state.selectedId = copy.id;
    pushHistory();
    renderAll();
    showToast('تم تكرار العنصر');
  }

  function deleteSelected() {
    if (!state.selectedId) return;
    doc.objects = doc.objects.filter((o) => o.id !== state.selectedId);
    state.selectedId = null;
    state.selectedNodeIdx = -1;
    pushHistory();
    renderAll();
    showToast('تم حذف العنصر');
  }

  function reorderSelected(dir) {
    const idx = doc.objects.findIndex((o) => o.id === state.selectedId);
    if (idx < 0) return;
    const obj = doc.objects[idx];
    const target = idx + dir;
    if (target < 0 || target >= doc.objects.length) return;
    doc.objects.splice(idx, 1);
    doc.objects.splice(target, 0, obj);
    pushHistory();
    renderAll();
  }

  function shiftObject(obj, dx, dy) {
    if (obj.type === 'rect' || obj.type === 'ellipse' || obj.type === 'text') {
      obj.x += dx; obj.y += dy;
    } else if (obj.type === 'line') {
      obj.x1 += dx; obj.y1 += dy; obj.x2 += dx; obj.y2 += dy;
    } else if (obj.type === 'polygon' || obj.type === 'star') {
      obj.cx += dx; obj.cy += dy;
    } else if (obj.type === 'path' && obj.nodes) {
      obj.nodes.forEach((n) => {
        n.x += dx; n.y += dy;
        if (n.hIn) { n.hIn.x += dx; n.hIn.y += dy; }
        if (n.hOut) { n.hOut.x += dx; n.hOut.y += dy; }
      });
    }
  }

  function scaleObjectFromBounds(obj, oldB, newB) {
    const sx = oldB.w > 1 ? newB.w / oldB.w : 1;
    const sy = oldB.h > 1 ? newB.h / oldB.h : 1;
    const mapX = (x) => newB.x + (x - oldB.x) * sx;
    const mapY = (y) => newB.y + (y - oldB.y) * sy;

    if (obj.type === 'rect' || obj.type === 'ellipse') {
      obj.x = newB.x; obj.y = newB.y;
      obj.w = Math.max(8, newB.w); obj.h = Math.max(8, newB.h);
    } else if (obj.type === 'line') {
      obj.x1 = mapX(obj.x1); obj.y1 = mapY(obj.y1);
      obj.x2 = mapX(obj.x2); obj.y2 = mapY(obj.y2);
    } else if (obj.type === 'polygon' || obj.type === 'star') {
      obj.cx = newB.x + newB.w / 2;
      obj.cy = newB.y + newB.h / 2;
      obj.r = Math.max(10, Math.max(newB.w, newB.h) / 2);
    } else if (obj.type === 'text') {
      obj.x = mapX(obj.x);
      obj.y = mapY(obj.y);
      obj.fontSize = Math.max(10, Math.round(obj.fontSize * Math.max(0.2, (Math.abs(sx) + Math.abs(sy)) / 2)));
    } else if (obj.type === 'path' && obj.nodes) {
      obj.nodes.forEach((n) => {
        n.x = mapX(n.x); n.y = mapY(n.y);
        if (n.hIn) { n.hIn.x = mapX(n.hIn.x); n.hIn.y = mapY(n.hIn.y); }
        if (n.hOut) { n.hOut.x = mapX(n.hOut.x); n.hOut.y = mapY(n.hOut.y); }
      });
    }
  }

  // ========== Freehand RDP Simplification + Smooth Bezier Fitting ==========
  function simplifyRDP(pts, tol) {
    if (pts.length <= 2) return pts;
    const first = pts[0], last = pts[pts.length - 1];
    let maxDist = -1, idx = 0;
    const dx = last.x - first.x, dy = last.y - first.y;
    const lenSq = dx * dx + dy * dy;
    for (let i = 1; i < pts.length - 1; i++) {
      let dist;
      if (lenSq < 1e-6) dist = Math.hypot(pts[i].x - first.x, pts[i].y - first.y);
      else {
        const t = Math.max(0, Math.min(1, ((pts[i].x - first.x) * dx + (pts[i].y - first.y) * dy) / lenSq));
        dist = Math.hypot(pts[i].x - (first.x + t * dx), pts[i].y - (first.y + t * dy));
      }
      if (dist > maxDist) { maxDist = dist; idx = i; }
    }
    if (maxDist > tol) {
      const left = simplifyRDP(pts.slice(0, idx + 1), tol);
      const right = simplifyRDP(pts.slice(idx), tol);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  function pointsToSmoothNodes(pts) {
    const nodes = pts.map((p) => ({ x: p.x, y: p.y, hIn: null, hOut: null }));
    for (let i = 0; i < nodes.length; i++) {
      if (i > 0 && i < nodes.length - 1) {
        const p0 = nodes[i - 1], p1 = nodes[i], p2 = nodes[i + 1];
        const tx = (p2.x - p0.x) / 6;
        const ty = (p2.y - p0.y) / 6;
        p1.hIn = { x: p1.x - tx, y: p1.y - ty };
        p1.hOut = { x: p1.x + tx, y: p1.y + ty };
      }
    }
    return nodes;
  }

  // ========== Pointer & Multi-Touch Gestures ==========
  workspace.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.tool-rail, .shape-popover, .context-bar, .zoom-pill')) return;
    shapePopover.classList.add('hidden');
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Start two-finger pinch zoom / pan
    if (activePointers.size === 2) {
      state.drag = null;
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const wr = workspace.getBoundingClientRect();
      pinchStart = {
        dist,
        zoom: state.zoom,
        panX: state.panX,
        panY: state.panY,
        docMidX: (midX - wr.left - state.panX) / state.zoom,
        docMidY: (midY - wr.top - state.panY) / state.zoom,
      };
      return;
    }

    if (activePointers.size > 2) return;
    const p = clientToDoc(e.clientX, e.clientY);

    // Pan tool
    if (state.tool === 'pan') {
      state.drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, panX: state.panX, panY: state.panY };
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Check resize / rotate handle hit
    const handleEl = e.target.closest('[data-handle]');
    if (handleEl && getSelected()) {
      const sel = getSelected();
      const orig = clone(sel);
      const origBounds = RassamExporter.getObjectBounds(orig);
      const center = RassamExporter.getObjectCenter(orig);
      state.drag = {
        mode: handleEl.dataset.handle === 'rotate' ? 'rotate' : 'resize',
        handle: handleEl.dataset.handle,
        orig,
        origBounds,
        center,
        startAngle: Math.atan2(p.y - center.y, p.x - center.x),
      };
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Check Bezier node or tangent handle hit
    const nodeHandleEl = e.target.closest('[data-node-handle]');
    if (nodeHandleEl && getSelected() && getSelected().type === 'path') {
      const [kind, idxStr] = nodeHandleEl.dataset.nodeHandle.split(':');
      const idx = parseInt(idxStr, 10);
      state.selectedNodeIdx = idx;
      state.drag = { mode: 'node-handle', kind, idx };
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    const nodeIdxEl = e.target.closest('[data-node-idx]');
    if (nodeIdxEl && getSelected() && getSelected().type === 'path') {
      const idx = parseInt(nodeIdxEl.dataset.nodeIdx, 10);
      state.selectedNodeIdx = idx;
      const node = getSelected().nodes[idx];
      state.drag = { mode: 'node-move', idx, origNode: clone(node), startDoc: p };
      renderOverlay();
      renderContextBar();
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Pen Tool
    if (state.tool === 'pen') {
      const sp = { x: snap(p.x), y: snap(p.y) };
      if (state.penDraft && state.penDraft.nodes.length >= 2) {
        const first = state.penDraft.nodes[0];
        if (Math.hypot(first.x - sp.x, first.y - sp.y) < 18 / state.zoom) {
          finishPenPath(true);
          return;
        }
      }
      if (!state.penDraft) state.penDraft = { nodes: [] };
      const newNode = { x: sp.x, y: sp.y, hIn: null, hOut: null };
      state.penDraft.nodes.push(newNode);
      state.drag = { mode: 'pen-pull', nodeIdx: state.penDraft.nodes.length - 1 };
      renderOverlay();
      renderContextBar();
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Brush Tool
    if (state.tool === 'brush') {
      state.brushDraft = [p];
      state.drag = { mode: 'brush' };
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Shape Tool
    if (state.tool === 'shape') {
      const sp = { x: snap(p.x), y: snap(p.y) };
      const base = {
        id: uid(state.shapeType),
        layerId: state.activeLayerId,
        fill: state.shapeType === 'line' ? 'none' : state.defaultStyle.fill,
        stroke: state.defaultStyle.stroke,
        strokeWidth: state.defaultStyle.strokeWidth,
        opacity: state.defaultStyle.opacity,
        lineCap: state.defaultStyle.lineCap,
        lineJoin: state.defaultStyle.lineJoin,
        dash: state.defaultStyle.dash,
        rotation: 0,
      };
      if (state.shapeType === 'rect') state.shapeDraft = { ...base, type: 'rect', name: 'مستطيل', x: sp.x, y: sp.y, w: 1, h: 1, rx: 0 };
      else if (state.shapeType === 'roundrect') state.shapeDraft = { ...base, type: 'rect', name: 'مستطيل مدور', x: sp.x, y: sp.y, w: 1, h: 1, rx: 28 };
      else if (state.shapeType === 'ellipse') state.shapeDraft = { ...base, type: 'ellipse', name: 'دائرة / بيضوي', x: sp.x, y: sp.y, w: 1, h: 1 };
      else if (state.shapeType === 'polygon') state.shapeDraft = { ...base, type: 'polygon', name: 'مضلع', cx: sp.x, cy: sp.y, r: 10, sides: 6 };
      else if (state.shapeType === 'star') state.shapeDraft = { ...base, type: 'star', name: 'نجمة', cx: sp.x, cy: sp.y, r: 10, sides: 5, innerRatio: 0.45 };
      else if (state.shapeType === 'line') state.shapeDraft = { ...base, type: 'line', name: 'خط مستقيم', x1: sp.x, y1: sp.y, x2: sp.x, y2: sp.y, stroke: state.defaultStyle.stroke !== 'none' ? state.defaultStyle.stroke : '#0f172a', strokeWidth: Math.max(2, state.defaultStyle.strokeWidth) };
      state.drag = { mode: 'shape', startDoc: sp };
      workspace.setPointerCapture?.(e.pointerId);
      return;
    }

    // Text Tool
    if (state.tool === 'text') {
      const sp = { x: snap(p.x), y: snap(p.y) };
      const txt = {
        id: uid('text'),
        layerId: state.activeLayerId,
        type: 'text',
        name: 'نص جديد',
        text: 'نص تجريبي',
        x: sp.x,
        y: sp.y,
        fontSize: 48,
        fontWeight: '700',
        fontFamily: 'Tajawal, Cairo, Arial, sans-serif',
        align: 'center',
        fill: state.defaultStyle.fill !== 'none' ? state.defaultStyle.fill : '#0f172a',
        stroke: 'none',
        strokeWidth: 0,
        opacity: 1,
        rotation: 0,
      };
      doc.objects.push(txt);
      state.selectedId = txt.id;
      pushHistory();
      setTool('select');
      renderAll();
      openSheet('props');
      return;
    }

    // Select or Node tool hit test
    const hitEl = e.target.closest('[data-obj-id]');
    if (hitEl) {
      const obj = getObj(hitEl.dataset.objId);
      if (obj && isObjEditable(obj)) {
        state.selectedId = obj.id;
        state.selectedNodeIdx = -1;
        state.activeLayerId = obj.layerId;
        state.drag = { mode: 'move', orig: clone(obj), startDoc: p };
        renderAll();
        workspace.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    // Tap empty canvas -> deselect
    state.selectedId = null;
    state.selectedNodeIdx = -1;
    renderAll();
  });

  workspace.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle pinch zoom
    if (activePointers.size === 2 && pinchStart) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const wr = workspace.getBoundingClientRect();
      const newZoom = Math.max(0.15, Math.min(6, pinchStart.zoom * (dist / Math.max(10, pinchStart.dist))));
      state.zoom = newZoom;
      state.panX = (midX - wr.left) - pinchStart.docMidX * newZoom;
      state.panY = (midY - wr.top) - pinchStart.docMidY * newZoom;
      applyViewport();
      return;
    }

    if (!state.drag) return;
    const p = clientToDoc(e.clientX, e.clientY);

    if (state.drag.mode === 'pan') {
      state.panX = state.drag.panX + (e.clientX - state.drag.startX);
      state.panY = state.drag.panY + (e.clientY - state.drag.startY);
      applyViewport();
    } else if (state.drag.mode === 'move') {
      const sel = getSelected();
      if (!sel) return;
      const dx = snap(p.x - state.drag.startDoc.x);
      const dy = snap(p.y - state.drag.startDoc.y);
      const moved = clone(state.drag.orig);
      shiftObject(moved, dx, dy);
      const idx = doc.objects.findIndex((o) => o.id === sel.id);
      if (idx >= 0) doc.objects[idx] = moved;
      renderAll();
    } else if (state.drag.mode === 'resize') {
      const sel = getSelected();
      if (!sel) return;
      const ob = state.drag.origBounds;
      const h = state.drag.handle;
      let x = ob.x, y = ob.y, w = ob.w, ht = ob.h;
      const spx = snap(p.x), spy = snap(p.y);
      if (h.includes('e')) w = Math.max(12, spx - ob.x);
      if (h.includes('s')) ht = Math.max(12, spy - ob.y);
      if (h.includes('w')) { x = Math.min(ob.x + ob.w - 12, spx); w = ob.x + ob.w - x; }
      if (h.includes('n')) { y = Math.min(ob.y + ob.h - 12, spy); ht = ob.y + ob.h - y; }
      const scaled = clone(state.drag.orig);
      scaleObjectFromBounds(scaled, ob, { x, y, w, h: ht });
      const idx = doc.objects.findIndex((o) => o.id === sel.id);
      if (idx >= 0) doc.objects[idx] = scaled;
      renderAll();
    } else if (state.drag.mode === 'rotate') {
      const sel = getSelected();
      if (!sel) return;
      const ang = Math.atan2(p.y - state.drag.center.y, p.x - state.drag.center.x);
      const deltaDeg = ((ang - state.drag.startAngle) * 180) / Math.PI;
      sel.rotation = Math.round((state.drag.orig.rotation || 0) + deltaDeg);
      renderAll();
    } else if (state.drag.mode === 'node-move') {
      const sel = getSelected();
      if (!sel || sel.type !== 'path') return;
      const dx = snap(p.x - state.drag.startDoc.x);
      const dy = snap(p.y - state.drag.startDoc.y);
      const o = state.drag.origNode;
      sel.nodes[state.drag.idx] = {
        x: o.x + dx,
        y: o.y + dy,
        hIn: o.hIn ? { x: o.hIn.x + dx, y: o.hIn.y + dy } : null,
        hOut: o.hOut ? { x: o.hOut.x + dx, y: o.hOut.y + dy } : null,
      };
      renderAll();
    } else if (state.drag.mode === 'node-handle') {
      const sel = getSelected();
      if (!sel || sel.type !== 'path') return;
      const n = sel.nodes[state.drag.idx];
      if (state.drag.kind === 'in') n.hIn = { x: p.x, y: p.y };
      else n.hOut = { x: p.x, y: p.y };
      renderAll();
    } else if (state.drag.mode === 'pen-pull' && state.penDraft) {
      const n = state.penDraft.nodes[state.drag.nodeIdx];
      const dx = p.x - n.x, dy = p.y - n.y;
      if (Math.hypot(dx, dy) > 4 / state.zoom) {
        n.hOut = { x: n.x + dx, y: n.y + dy };
        n.hIn = { x: n.x - dx, y: n.y - dy };
        renderOverlay();
      }
    } else if (state.drag.mode === 'brush' && state.brushDraft) {
      const last = state.brushDraft[state.brushDraft.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 3 / state.zoom) {
        state.brushDraft.push(p);
        renderOverlay();
      }
    } else if (state.drag.mode === 'shape' && state.shapeDraft) {
      const st = state.drag.startDoc;
      const sp = { x: snap(p.x), y: snap(p.y) };
      const s = state.shapeDraft;
      if (s.type === 'rect' || s.type === 'ellipse') {
        s.x = Math.min(st.x, sp.x);
        s.y = Math.min(st.y, sp.y);
        s.w = Math.max(2, Math.abs(sp.x - st.x));
        s.h = Math.max(2, Math.abs(sp.y - st.y));
      } else if (s.type === 'polygon' || s.type === 'star') {
        s.r = Math.max(8, Math.hypot(sp.x - st.x, sp.y - st.y));
      } else if (s.type === 'line') {
        s.x2 = sp.x; s.y2 = sp.y;
      }
      renderOverlay();
    }
  });

  function onPointerEnd(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchStart = null;
    if (!state.drag) return;
    const mode = state.drag.mode;

    if (mode === 'move' || mode === 'resize' || mode === 'rotate' || mode === 'node-move' || mode === 'node-handle') {
      pushHistory();
    } else if (mode === 'brush' && state.brushDraft) {
      if (state.brushDraft.length >= 3) {
        const simplified = simplifyRDP(state.brushDraft, Math.max(2.2, 4 / state.zoom));
        const nodes = pointsToSmoothNodes(simplified);
        const obj = {
          id: uid('brush'),
          layerId: state.activeLayerId,
          type: 'path',
          name: 'ضربة فرشاة',
          nodes,
          closed: false,
          fill: 'none',
          stroke: state.defaultStyle.stroke !== 'none' ? state.defaultStyle.stroke : '#0f172a',
          strokeWidth: Math.max(3, state.defaultStyle.strokeWidth || 4),
          opacity: state.defaultStyle.opacity,
          lineCap: 'round',
          lineJoin: 'round',
          dash: state.defaultStyle.dash,
          rotation: 0,
        };
        doc.objects.push(obj);
        state.selectedId = obj.id;
        pushHistory();
      }
      state.brushDraft = null;
      renderAll();
    } else if (mode === 'shape' && state.shapeDraft) {
      const s = state.shapeDraft;
      const valid = s.type === 'line'
        ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 10
        : s.type === 'polygon' || s.type === 'star'
          ? s.r > 12
          : s.w > 12 || s.h > 12;
      if (valid) {
        doc.objects.push(s);
        state.selectedId = s.id;
        pushHistory();
      }
      state.shapeDraft = null;
      renderAll();
    }

    state.drag = null;
  }

  workspace.addEventListener('pointerup', onPointerEnd);
  workspace.addEventListener('pointercancel', onPointerEnd);

  // Desktop mouse wheel zoom
  workspace.addEventListener('wheel', (e) => {
    e.preventDefault();
    const wr = workspace.getBoundingClientRect();
    const mx = e.clientX - wr.left;
    const my = e.clientY - wr.top;
    const docX = (mx - state.panX) / state.zoom;
    const docY = (my - state.panY) / state.zoom;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    state.zoom = Math.max(0.15, Math.min(6, state.zoom * factor));
    state.panX = mx - docX * state.zoom;
    state.panY = my - docY * state.zoom;
    applyViewport();
  }, { passive: false });

  // Top Bar actions
  btnUndo.addEventListener('click', undo);
  btnRedo.addEventListener('click', redo);
  document.getElementById('zoom-fit-btn').addEventListener('click', fitZoom);
  document.getElementById('doc-meta-btn').addEventListener('click', () => openSheet('artboard'));
  document.getElementById('btn-open-export').addEventListener('click', () => openSheet('export'));

  // Bottom Dock tabs
  document.querySelectorAll('.dock-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const sheetName = tab.dataset.sheet;
      if (state.activeSheet === sheetName) closeSheet();
      else openSheet(sheetName);
    });
  });

  sheetBackdrop.addEventListener('click', closeSheet);
  document.getElementById('sheet-close').addEventListener('click', closeSheet);

  function closeSheet() {
    state.activeSheet = null;
    sheetBackdrop.classList.add('hidden');
    bottomSheet.classList.add('hidden');
    document.querySelectorAll('.dock-tab').forEach((t) => t.classList.remove('active'));
  }

  function openSheet(name) {
    state.activeSheet = name;
    document.querySelectorAll('.dock-tab').forEach((t) => t.classList.toggle('active', t.dataset.sheet === name));
    sheetBackdrop.classList.remove('hidden');
    bottomSheet.classList.remove('hidden');
    renderSheet();
  }

  function renderSheet() {
    const n = state.activeSheet;
    if (!n) return;
    sheetBody.innerHTML = '';
    if (n === 'color') buildColorSheet();
    else if (n === 'layers') buildLayersSheet();
    else if (n === 'props') buildPropsSheet();
    else if (n === 'artboard') buildArtboardSheet();
    else if (n === 'file') buildFileSheet();
    else if (n === 'export') buildExportSheet();
  }

  // ========== Sheet 1: Color & Stroke ==========
  function buildColorSheet() {
    sheetTitle.textContent = 'الألوان والحدود';
    const sel = getSelected();
    const target = sel || state.defaultStyle;
    const isStroke = state.colorTab === 'stroke';
    const currentHex = isStroke ? (target.stroke || 'none') : (target.fill || 'none');

    // Fill / Stroke toggle
    const seg = document.createElement('div');
    seg.className = 'seg-group';
    ['fill', 'stroke'].forEach((k) => {
      const b = document.createElement('button');
      b.className = 'seg-btn' + (state.colorTab === k ? ' active' : '');
      b.textContent = k === 'fill' ? 'لون التعبئة (Fill)' : 'لون الحد (Stroke)';
      b.onclick = () => { state.colorTab = k; renderSheet(); };
      seg.appendChild(b);
    });
    sheetBody.appendChild(seg);

    // Picker + Hex
    const row = document.createElement('div');
    row.className = 'color-input-row';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = currentHex && currentHex.startsWith('#') && currentHex.length >= 7 ? currentHex.slice(0, 7) : '#1d8bf1';
    const hexIn = document.createElement('input');
    hexIn.type = 'text';
    hexIn.className = 'text-input';
    hexIn.style.direction = 'ltr';
    hexIn.value = currentHex;
    const noneBtn = document.createElement('button');
    noneBtn.className = 'btn';
    noneBtn.textContent = 'بدون';

    function applyColor(val) {
      if (isStroke) {
        target.stroke = val;
        if (val !== 'none' && (!target.strokeWidth || target.strokeWidth < 1)) target.strokeWidth = 3;
      } else {
        target.fill = val;
      }
      hexIn.value = val;
      renderAll();
      pushHistory();
      renderSheet();
    }

    picker.oninput = () => {
      if (isStroke) target.stroke = picker.value;
      else target.fill = picker.value;
      hexIn.value = picker.value;
      renderAll();
    };
    picker.onchange = () => pushHistory();
    hexIn.onchange = () => {
      const v = hexIn.value.trim();
      if (v === 'none' || /^#[0-9a-fA-F]{3,6}$/.test(v)) applyColor(v);
    };
    noneBtn.onclick = () => applyColor('none');

    row.appendChild(picker);
    row.appendChild(hexIn);
    row.appendChild(noneBtn);
    sheetBody.appendChild(row);

    // Swatches
    const grid = document.createElement('div');
    grid.className = 'color-swatches';
    SWATCHES.forEach((c) => {
      const chip = document.createElement('button');
      chip.className = 'swatch-chip' + (c === 'none' ? ' none-chip' : '') + (currentHex.toLowerCase() === c ? ' selected' : '');
      if (c !== 'none') chip.style.background = c;
      chip.onclick = () => applyColor(c);
      grid.appendChild(chip);
    });
    sheetBody.appendChild(grid);

    // Stroke Width
    const swWrap = makeSlider('سُمك الحد', target.strokeWidth || 0, 0, 48, 0.5, 'px', (v, done) => {
      target.strokeWidth = v;
      if (v > 0 && (!target.stroke || target.stroke === 'none')) target.stroke = '#0f172a';
      renderAll();
      if (done) pushHistory();
    });
    sheetBody.appendChild(swWrap);

    // Opacity
    const opWrap = makeSlider('الشفافية', Math.round((target.opacity == null ? 1 : target.opacity) * 100), 5, 100, 1, '%', (v, done) => {
      target.opacity = v / 100;
      renderAll();
      if (done) pushHistory();
    });
    sheetBody.appendChild(opWrap);

    // Dash style
    const dashLabel = document.createElement('div');
    dashLabel.className = 'field-label';
    dashLabel.textContent = 'نمط الحد';
    sheetBody.appendChild(dashLabel);
    const dashSeg = document.createElement('div');
    dashSeg.className = 'seg-group';
    [['solid', 'متصل'], ['dashed', 'متقطع'], ['dotted', 'منقط']].forEach(([k, lbl]) => {
      const b = document.createElement('button');
      b.className = 'seg-btn' + ((target.dash || 'solid') === k ? ' active' : '');
      b.textContent = lbl;
      b.onclick = () => {
        target.dash = k;
        renderAll();
        pushHistory();
        renderSheet();
      };
      dashSeg.appendChild(b);
    });
    sheetBody.appendChild(dashSeg);
  }

  function makeSlider(label, value, min, max, step, unit, onChange) {
    const wrap = document.createElement('div');
    const row = document.createElement('div');
    row.className = 'field-row';
    const l = document.createElement('span');
    l.className = 'field-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'field-val';
    v.textContent = `${value}${unit}`;
    row.appendChild(l);
    row.appendChild(v);
    const range = document.createElement('input');
    range.type = 'range';
    range.min = min; range.max = max; range.step = step; range.value = value;
    range.oninput = () => {
      const num = parseFloat(range.value);
      v.textContent = `${num}${unit}`;
      onChange(num, false);
    };
    range.onchange = () => onChange(parseFloat(range.value), true);
    wrap.appendChild(row);
    wrap.appendChild(range);
    return wrap;
  }

  // ========== Sheet 2: Layers ==========
  function buildLayersSheet() {
    sheetTitle.textContent = 'الطبقات (تُصدَّر داخل .AI)';
    const addBtn = document.createElement('button');
    addBtn.className = 'btn btn-primary';
    addBtn.textContent = '+ إضافة طبقة جديدة';
    addBtn.onclick = () => {
      const newLayer = {
        id: uid('layer'),
        name: `طبقة ${doc.layers.length + 1}`,
        visible: true,
        locked: false,
      };
      doc.layers.push(newLayer);
      state.activeLayerId = newLayer.id;
      pushHistory();
      renderAll();
      renderSheet();
    };
    sheetBody.appendChild(addBtn);

    // Display top-to-bottom like Illustrator
    [...doc.layers].reverse().forEach((layer) => {
      const card = document.createElement('div');
      card.className = 'layer-card' + (state.activeLayerId === layer.id ? ' active' : '');
      const head = document.createElement('div');
      head.className = 'layer-head';

      const visBtn = document.createElement('button');
      visBtn.className = 'icon-btn';
      visBtn.style.width = '30px'; visBtn.style.height = '30px';
      visBtn.textContent = layer.visible !== false ? '👁' : '🚫';
      visBtn.onclick = (ev) => {
        ev.stopPropagation();
        layer.visible = layer.visible === false;
        pushHistory();
        renderAll();
        renderSheet();
      };

      const lockBtn = document.createElement('button');
      lockBtn.className = 'icon-btn';
      lockBtn.style.width = '30px'; lockBtn.style.height = '30px';
      lockBtn.textContent = layer.locked ? '🔒' : '🔓';
      lockBtn.onclick = (ev) => {
        ev.stopPropagation();
        layer.locked = !layer.locked;
        pushHistory();
        renderSheet();
      };

      const name = document.createElement('div');
      name.className = 'layer-name';
      name.textContent = layer.name;
      name.ondblclick = () => {
        const nn = prompt('اسم الطبقة:', layer.name);
        if (nn && nn.trim()) {
          layer.name = nn.trim();
          pushHistory();
          renderSheet();
        }
      };

      const layerObjs = doc.objects.filter((o) => o.layerId === layer.id);
      const count = document.createElement('span');
      count.className = 'layer-count';
      count.textContent = `${layerObjs.length}`;

      const delBtn = document.createElement('button');
      delBtn.className = 'icon-btn';
      delBtn.style.width = '30px'; delBtn.style.height = '30px';
      delBtn.style.color = '#fca5a5';
      delBtn.textContent = '✕';
      delBtn.onclick = (ev) => {
        ev.stopPropagation();
        if (doc.layers.length <= 1) {
          showToast('يجب بقاء طبقة واحدة على الأقل', 'error');
          return;
        }
        doc.objects = doc.objects.filter((o) => o.layerId !== layer.id);
        doc.layers = doc.layers.filter((l) => l.id !== layer.id);
        state.activeLayerId = doc.layers[doc.layers.length - 1].id;
        if (state.selectedId && !getObj(state.selectedId)) state.selectedId = null;
        pushHistory();
        renderAll();
        renderSheet();
      };

      head.onclick = () => {
        state.activeLayerId = layer.id;
        renderSheet();
      };

      head.appendChild(visBtn);
      head.appendChild(lockBtn);
      head.appendChild(name);
      head.appendChild(count);
      head.appendChild(delBtn);
      card.appendChild(head);

      if (layerObjs.length > 0) {
        const list = document.createElement('div');
        list.className = 'layer-items';
        [...layerObjs].reverse().forEach((o) => {
          const row = document.createElement('div');
          row.className = 'obj-row' + (state.selectedId === o.id ? ' selected' : '');
          const dot = document.createElement('span');
          dot.className = 'obj-dot';
          dot.style.background = o.fill && o.fill !== 'none' ? o.fill : (o.stroke || 'transparent');
          const lbl = document.createElement('span');
          lbl.style.flex = '1';
          lbl.textContent = o.name || o.type;
          row.onclick = () => {
            state.selectedId = o.id;
            state.activeLayerId = layer.id;
            renderAll();
            renderSheet();
          };
          row.appendChild(dot);
          row.appendChild(lbl);
          list.appendChild(row);
        });
        card.appendChild(list);
      }

      sheetBody.appendChild(card);
    });
  }

  // ========== Sheet 3: Object Properties ==========
  function buildPropsSheet() {
    sheetTitle.textContent = 'خصائص العنصر';
    const sel = getSelected();
    if (!sel) {
      const p = document.createElement('div');
      p.className = 'note-box';
      p.textContent = 'اضغط على أي عنصر في اللوحة لتعديل أبعاده أو دورانه أو محاذاته أو نصه.';
      sheetBody.appendChild(p);
      return;
    }

    // Text properties
    if (sel.type === 'text') {
      const lbl = document.createElement('div');
      lbl.className = 'field-label';
      lbl.textContent = 'محتوى النص';
      const ta = document.createElement('textarea');
      ta.className = 'text-input';
      ta.value = sel.text || '';
      ta.oninput = () => { sel.text = ta.value; renderAll(); };
      ta.onchange = () => pushHistory();
      sheetBody.appendChild(lbl);
      sheetBody.appendChild(ta);

      sheetBody.appendChild(makeSlider('حجم الخط', sel.fontSize || 48, 10, 180, 1, 'pt', (v, done) => {
        sel.fontSize = v;
        renderAll();
        if (done) pushHistory();
      }));

      const alignSeg = document.createElement('div');
      alignSeg.className = 'seg-group';
      [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']].forEach(([k, text]) => {
        const b = document.createElement('button');
        b.className = 'seg-btn' + ((sel.align || 'center') === k ? ' active' : '');
        b.textContent = text;
        b.onclick = () => { sel.align = k; renderAll(); pushHistory(); renderSheet(); };
        alignSeg.appendChild(b);
      });
      sheetBody.appendChild(alignSeg);
    }

    // Shape-specific sliders
    if (sel.type === 'rect') {
      sheetBody.appendChild(makeSlider('تدوير الزوايا', sel.rx || 0, 0, Math.round(Math.min(sel.w, sel.h) / 2), 1, 'pt', (v, done) => {
        sel.rx = v; renderAll(); if (done) pushHistory();
      }));
    }
    if (sel.type === 'polygon' || sel.type === 'star') {
      sheetBody.appendChild(makeSlider('عدد الأضلاع / الرؤوس', sel.sides || 5, 3, 20, 1, '', (v, done) => {
        sel.sides = v; renderAll(); if (done) pushHistory();
      }));
    }
    if (sel.type === 'star') {
      sheetBody.appendChild(makeSlider('نسبة التجويف الداخلي', Math.round((sel.innerRatio || 0.45) * 100), 15, 90, 1, '%', (v, done) => {
        sel.innerRatio = v / 100; renderAll(); if (done) pushHistory();
      }));
    }

    // Rotation
    sheetBody.appendChild(makeSlider('زاوية الدوران', Math.round(sel.rotation || 0), -180, 180, 1, '°', (v, done) => {
      sel.rotation = v; renderAll(); if (done) pushHistory();
    }));

    // Flip & Align
    const flipRow = document.createElement('div');
    flipRow.className = 'grid-2';
    const fh = document.createElement('button');
    fh.className = 'btn'; fh.textContent = 'قلب أفقي ⇄';
    fh.onclick = () => { sel.flipX = !sel.flipX; pushHistory(); renderAll(); };
    const fv = document.createElement('button');
    fv.className = 'btn'; fv.textContent = 'قلب عمودي ⇅';
    fv.onclick = () => { sel.flipY = !sel.flipY; pushHistory(); renderAll(); };
    flipRow.appendChild(fh); flipRow.appendChild(fv);
    sheetBody.appendChild(flipRow);

    const alignLbl = document.createElement('div');
    alignLbl.className = 'field-label';
    alignLbl.textContent = 'محاذاة إلى اللوحة';
    sheetBody.appendChild(alignLbl);

    const alignGrid = document.createElement('div');
    alignGrid.className = 'grid-3';
    [
      ['توسيط أفقي', () => {
        const b = RassamExporter.getObjectBounds(sel);
        shiftObject(sel, doc.width / 2 - (b.x + b.w / 2), 0);
      }],
      ['توسيط كامل', () => {
        const b = RassamExporter.getObjectBounds(sel);
        shiftObject(sel, doc.width / 2 - (b.x + b.w / 2), doc.height / 2 - (b.y + b.h / 2));
      }],
      ['توسيط عمودي', () => {
        const b = RassamExporter.getObjectBounds(sel);
        shiftObject(sel, 0, doc.height / 2 - (b.y + b.h / 2));
      }],
    ].forEach(([txt, fn]) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.style.fontSize = '12px';
      b.textContent = txt;
      b.onclick = () => { fn(); pushHistory(); renderAll(); };
      alignGrid.appendChild(b);
    });
    sheetBody.appendChild(alignGrid);

    // Actions row
    const actRow = document.createElement('div');
    actRow.className = 'grid-2';
    if (sel.type !== 'path' && sel.type !== 'text') {
      const conv = document.createElement('button');
      conv.className = 'btn btn-primary';
      conv.textContent = 'تحويل لمسار بيزييه';
      conv.onclick = () => { closeSheet(); convertSelectedToPath(); };
      actRow.appendChild(conv);
    } else {
      const dup = document.createElement('button');
      dup.className = 'btn';
      dup.textContent = 'تكرار العنصر';
      dup.onclick = duplicateSelected;
      actRow.appendChild(dup);
    }
    const del = document.createElement('button');
    del.className = 'btn btn-danger';
    del.textContent = 'حذف العنصر';
    del.onclick = () => { deleteSelected(); closeSheet(); };
    actRow.appendChild(del);
    sheetBody.appendChild(actRow);
  }

  // ========== Sheet 4: Artboard Settings ==========
  function buildArtboardSheet() {
    sheetTitle.textContent = 'إعدادات اللوحة (Artboard)';

    const nameInput = document.createElement('input');
    nameInput.className = 'text-input';
    nameInput.value = doc.name || '';
    nameInput.placeholder = 'اسم المشروع';
    nameInput.onchange = () => { doc.name = nameInput.value.trim() || 'تصميم جديد'; renderAll(); pushHistory(); };
    sheetBody.appendChild(nameInput);

    const pGrid = document.createElement('div');
    pGrid.className = 'preset-grid';
    ARTBOARD_PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.className = 'preset-btn' + (doc.width === p.w && doc.height === p.h ? ' active' : '');
      btn.innerHTML = `<strong>${p.name}</strong><small>${p.desc}</small>`;
      btn.onclick = () => {
        doc.width = p.w; doc.height = p.h;
        pushHistory(); renderAll(); fitZoom(); renderSheet();
      };
      pGrid.appendChild(btn);
    });
    sheetBody.appendChild(pGrid);

    const dimRow = document.createElement('div');
    dimRow.className = 'grid-2';
    const wIn = document.createElement('input');
    wIn.type = 'number'; wIn.className = 'num-input'; wIn.value = doc.width;
    const hIn = document.createElement('input');
    hIn.type = 'number'; hIn.className = 'num-input'; hIn.value = doc.height;
    wIn.onchange = () => { doc.width = Math.max(64, Math.min(4000, parseInt(wIn.value, 10) || 800)); pushHistory(); renderAll(); fitZoom(); };
    hIn.onchange = () => { doc.height = Math.max(64, Math.min(4000, parseInt(hIn.value, 10) || 800)); pushHistory(); renderAll(); fitZoom(); };
    dimRow.appendChild(wIn); dimRow.appendChild(hIn);
    sheetBody.appendChild(dimRow);

    // Background color
    const bgRow = document.createElement('div');
    bgRow.className = 'color-input-row';
    const bgLabel = document.createElement('span');
    bgLabel.className = 'field-label';
    bgLabel.style.flex = '1';
    bgLabel.textContent = 'خلفية اللوحة';
    const bgPick = document.createElement('input');
    bgPick.type = 'color';
    bgPick.value = doc.background && doc.background.startsWith('#') ? doc.background : '#ffffff';
    bgPick.oninput = () => { doc.background = bgPick.value; renderAll(); };
    bgPick.onchange = () => pushHistory();
    const bgTrans = document.createElement('button');
    bgTrans.className = 'btn'; bgTrans.textContent = 'شفافة';
    bgTrans.onclick = () => { doc.background = 'none'; pushHistory(); renderAll(); };
    bgRow.appendChild(bgLabel); bgRow.appendChild(bgPick); bgRow.appendChild(bgTrans);
    sheetBody.appendChild(bgRow);

    // Grid toggles
    sheetBody.appendChild(makeToggle('إظهار الشبكة الإرشادية', state.showGrid, (v) => { state.showGrid = v; renderAll(); }));
    sheetBody.appendChild(makeToggle('المحاذاة التلقائية للشبكة (Snap)', state.snapGrid, (v) => { state.snapGrid = v; }));
  }

  function makeToggle(text, checked, onChange) {
    const lbl = document.createElement('label');
    lbl.className = 'toggle-switch';
    const sp = document.createElement('span');
    sp.textContent = text;
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = checked;
    cb.onchange = () => onChange(cb.checked);
    lbl.appendChild(sp); lbl.appendChild(cb);
    return lbl;
  }

  // ========== Sheet 5: File & Import ==========
  function buildFileSheet() {
    sheetTitle.textContent = 'إدارة الملفات';

    const newBtn = document.createElement('button');
    newBtn.className = 'btn btn-primary';
    newBtn.textContent = 'لوحة فارغة جديدة';
    newBtn.onclick = () => {
      doc = {
        name: 'تصميم جديد',
        width: 800,
        height: 800,
        background: '#ffffff',
        layers: [{ id: 'layer_1', name: 'الطبقة الأولى', visible: true, locked: false }],
        objects: [],
      };
      state.activeLayerId = 'layer_1';
      state.selectedId = null;
      state.penDraft = null;
      pushHistory(); renderAll(); fitZoom(); closeSheet();
      showToast('تم إنشاء لوحة فارغة جديدة');
    };
    sheetBody.appendChild(newBtn);

    const demoBtn = document.createElement('button');
    demoBtn.className = 'btn';
    demoBtn.textContent = 'استعادة الشعار النموذجي';
    demoBtn.onclick = () => {
      doc = createStarterDocument();
      state.activeLayerId = doc.layers[doc.layers.length - 1].id;
      state.selectedId = null;
      pushHistory(); renderAll(); fitZoom(); closeSheet();
    };
    sheetBody.appendChild(demoBtn);

    const impBtn = document.createElement('button');
    impBtn.className = 'btn';
    impBtn.textContent = 'استيراد ملف SVG أو مشروع (.rassam)';
    impBtn.onclick = () => fileImporter.click();
    sheetBody.appendChild(impBtn);

    const saveProjBtn = document.createElement('button');
    saveProjBtn.className = 'btn';
    saveProjBtn.textContent = 'حفظ نسخة مشروع (.rassam)';
    saveProjBtn.onclick = () => {
      const jsonStr = JSON.stringify(doc, null, 2);
      const b64 = RassamExporter.bytesToBase64(new TextEncoder().encode(jsonStr));
      deliverFile(b64, safeFileName(doc.name) + '.rassam', 'application/json', false);
    };
    sheetBody.appendChild(saveProjBtn);
  }

  fileImporter.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      if (file.name.toLowerCase().endsWith('.svg') || text.includes('<svg')) {
        const parsed = RassamExporter.parseSimpleSvg(text);
        if (parsed && parsed.objects.length > 0) {
          const newLayerId = uid('layer');
          doc.layers.push({ id: newLayerId, name: file.name.replace(/\.svg$/i, ''), visible: true, locked: false });
          parsed.objects.forEach((o) => { o.layerId = newLayerId; doc.objects.push(o); });
          state.activeLayerId = newLayerId;
          pushHistory(); renderAll(); closeSheet();
          showToast(`تم استيراد ${parsed.objects.length} عنصر من SVG`, 'success');
        } else {
          showToast('تعذر قراءة عناصر SVG من الملف', 'error');
        }
      } else {
        try {
          const parsed = JSON.parse(text);
          if (parsed && parsed.layers && parsed.objects) {
            doc = parsed;
            state.activeLayerId = doc.layers[doc.layers.length - 1]?.id || 'layer_1';
            state.selectedId = null;
            pushHistory(); renderAll(); fitZoom(); closeSheet();
            showToast('تم فتح المشروع بنجاح', 'success');
          }
        } catch (_) {
          showToast('ملف المشروع غير صالح', 'error');
        }
      }
      fileImporter.value = '';
    };
    reader.readAsText(file);
  });

  // ========== Sheet 6: Export (.AI / .SVG / .PDF / .PNG) ==========
  function buildExportSheet() {
    sheetTitle.textContent = 'تصدير التصميم لـ Illustrator';

    const fmts = [
      { id: 'ai', ext: '.AI', desc: 'متجه + طبقات Illustrator' },
      { id: 'svg', ext: '.SVG', desc: 'فيكتور عالمي مفتوح المصدر' },
      { id: 'pdf', ext: '.PDF', desc: 'ملف فيكتور جاهز للطباعة' },
      { id: 'png', ext: '.PNG', desc: 'صورة عالية الدقة 2×' },
    ];
    const grid = document.createElement('div');
    grid.className = 'fmt-grid';
    fmts.forEach((f) => {
      const card = document.createElement('button');
      card.className = 'fmt-card' + (state.exportFormat === f.id ? ' selected' : '');
      card.innerHTML = `<span class="fmt-ext">${f.ext}</span><span class="fmt-desc">${f.desc}</span>`;
      card.onclick = () => { state.exportFormat = f.id; renderSheet(); };
      grid.appendChild(card);
    });
    sheetBody.appendChild(grid);

    // File name
    const fnLbl = document.createElement('div');
    fnLbl.className = 'field-label';
    fnLbl.textContent = 'اسم الملف';
    const fnIn = document.createElement('input');
    fnIn.className = 'text-input';
    fnIn.value = doc.name || 'design';
    fnIn.oninput = () => { doc.name = fnIn.value; };
    sheetBody.appendChild(fnLbl);
    sheetBody.appendChild(fnIn);

    // Color mode for AI/PDF
    if (state.exportFormat === 'ai' || state.exportFormat === 'pdf') {
      const cmSeg = document.createElement('div');
      cmSeg.className = 'seg-group';
      [['rgb', 'RGB (شاشات)'], ['cmyk', 'CMYK (طباعة)']].forEach(([k, lbl]) => {
        const b = document.createElement('button');
        b.className = 'seg-btn' + (state.exportColorMode === k ? ' active' : '');
        b.textContent = lbl;
        b.onclick = () => { state.exportColorMode = k; renderSheet(); };
        cmSeg.appendChild(b);
      });
      sheetBody.appendChild(cmSeg);
    }

    sheetBody.appendChild(makeToggle('تضمين خلفية اللوحة', state.exportBg, (v) => { state.exportBg = v; }));

    const note = document.createElement('div');
    note.className = 'note-box';
    note.textContent = 'الأشكال والمنحنيات تُصدَّر كمسارات فيكتور حقيقية 100% مع الطبقات لتفتح مباشرة داخل Adobe Illustrator. النصوص العربية في .AI/.PDF تُضمَّن بدقة عالية لضمان ترابط الحروف.';
    sheetBody.appendChild(note);

    const actions = document.createElement('div');
    actions.className = 'grid-2';

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-amber';
    saveBtn.textContent = 'حفظ في الهاتف';
    saveBtn.onclick = () => runExport(false);

    const shareBtn = document.createElement('button');
    shareBtn.className = 'btn btn-primary';
    shareBtn.textContent = 'مشاركة / إرسال للكمبيوتر';
    shareBtn.onclick = () => runExport(true);

    actions.appendChild(saveBtn);
    actions.appendChild(shareBtn);
    sheetBody.appendChild(actions);
  }

  function safeFileName(name) {
    return String(name || 'rassam_design')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_') || 'rassam_design';
  }

  async function runExport(share) {
    const baseName = safeFileName(doc.name);
    const fmt = state.exportFormat;
    try {
      if (fmt === 'ai' || fmt === 'pdf') {
        const bytes = RassamExporter.exportAI(doc, {
          colorMode: state.exportColorMode,
          includeBackground: state.exportBg,
          embedArabicAsImage: true,
          title: doc.name || 'Rassam Design',
        });
        const b64 = RassamExporter.bytesToBase64(bytes);
        const mime = fmt === 'ai' ? 'application/postscript' : 'application/pdf';
        deliverFile(b64, `${baseName}.${fmt}`, mime, share);
      } else if (fmt === 'svg') {
        const svgStr = RassamExporter.exportSVG(doc, { includeBackground: state.exportBg });
        const b64 = RassamExporter.bytesToBase64(new TextEncoder().encode(svgStr));
        deliverFile(b64, `${baseName}.svg`, 'image/svg+xml', share);
      } else if (fmt === 'png') {
        const b64 = await RassamExporter.exportPNG(doc, {
          scale: state.exportScale,
          includeBackground: state.exportBg,
        });
        deliverFile(b64, `${baseName}.png`, 'image/png', share);
      }
    } catch (err) {
      showToast('حدث خطأ أثناء التصدير: ' + (err?.message || err), 'error');
    }
  }

  function deliverFile(base64Data, fileName, mimeType, share) {
    // Native Android WebView bridge
    if (window.RassamBridge) {
      if (share && typeof window.RassamBridge.shareFile === 'function') {
        window.RassamBridge.shareFile(base64Data, fileName, mimeType);
      } else if (typeof window.RassamBridge.saveFile === 'function') {
        window.RassamBridge.saveFile(base64Data, fileName, mimeType);
      }
      return;
    }

    // Standard Browser / PWA fallback
    const bytes = RassamExporter.base64ToBytes(base64Data);
    const blob = new Blob([bytes], { type: mimeType });

    if (share && navigator.share && navigator.canShare) {
      const f = new File([blob], fileName, { type: mimeType });
      if (navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: fileName }).catch(() => {});
        return;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`تم تنزيل ${fileName}`, 'success');
  }

  // Android back button handler
  window.rassamHandleBack = function () {
    if (!shapePopover.classList.contains('hidden')) {
      shapePopover.classList.add('hidden');
      return true;
    }
    if (state.activeSheet) {
      closeSheet();
      return true;
    }
    if (state.penDraft) {
      finishPenPath(false);
      return true;
    }
    if (state.selectedId) {
      state.selectedId = null;
      state.selectedNodeIdx = -1;
      renderAll();
      return true;
    }
    return false;
  };

  window.addEventListener('resize', () => fitZoom());

  // Initialize
  loadAuto();
  renderAll();
  pushHistory();
  requestAnimationFrame(() => fitZoom());
})();
