/**
 * Rassam Vector — Pure-JS Vector Exporter
 * Generates genuine PDF 1.5 compatible Adobe Illustrator (.ai) files,
 * standard .pdf, editable .svg, and high-res .png exports with zero dependencies.
 */
(function (global) {
  'use strict';

  const KAPPA = 0.5522847498307936; // Cubic Bezier constant for circular arcs

  function fmt(n) {
    if (!Number.isFinite(n)) return '0';
    const r = Math.round(n * 10000) / 10000;
    if (Object.is(r, -0) || r === 0) return '0';
    return r.toString();
  }

  function hexToRgb(hex) {
    if (!hex || hex === 'none' || hex === 'transparent') return null;
    let h = String(hex).trim().replace(/^#/, '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length < 6) return null;
    const n = parseInt(h.slice(0, 6), 16);
    if (Number.isNaN(n)) return null;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function rgbToCmyk(r, g, b) {
    const k = 1 - Math.max(r, g, b);
    if (k >= 0.9999) return [0, 0, 0, 1];
    const c = (1 - r - k) / (1 - k);
    const m = (1 - g - k) / (1 - k);
    const y = (1 - b - k) / (1 - k);
    return [c, m, y, k];
  }

  function colorOp(hex, isStroke, colorMode) {
    const rgb = hexToRgb(hex);
    if (!rgb) return '';
    if (colorMode === 'cmyk') {
      const [c, m, y, k] = rgbToCmyk(rgb[0], rgb[1], rgb[2]);
      return `${fmt(c)} ${fmt(m)} ${fmt(y)} ${fmt(k)} ${isStroke ? 'K' : 'k'}\n`;
    }
    return `${fmt(rgb[0])} ${fmt(rgb[1])} ${fmt(rgb[2])} ${isStroke ? 'RG' : 'rg'}\n`;
  }

  function pdfStr(str) {
    // Encode PDF literal string safely in UTF-16BE with BOM if non-ASCII, else ASCII
    const s = String(str || '');
    let isAscii = true;
    for (let i = 0; i < s.length; i++) {
      if (s.charCodeAt(i) > 126 || s.charCodeAt(i) < 32) {
        isAscii = false;
        break;
      }
    }
    if (isAscii) {
      return '(' + s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
    }
    // UTF-16BE hex string with BOM FEFF
    let hex = 'FEFF';
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      hex += code.toString(16).toUpperCase().padStart(4, '0');
    }
    return '<' + hex + '>';
  }

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function stringToBytes(str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function concatBytes(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], off);
      off += chunks[i].length;
    }
    return out;
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /**
   * 2D affine matrix multiplication (column-vector style: [a b c d e f])
   */
  function mulMat(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
    ];
  }

  /**
   * Convert SVG object transform around (cx, cy) into a PDF cm matrix (Y-up page H).
   */
  function objectPdfMatrix(obj, pageH) {
    const rot = ((obj.rotation || 0) * Math.PI) / 180;
    const sx = obj.flipX ? -1 : 1;
    const sy = obj.flipY ? -1 : 1;
    const hasRot = Math.abs(rot) > 1e-6;
    if (!hasRot && sx === 1 && sy === 1) return null;

    const c = getObjectCenter(obj);
    const T1 = [1, 0, 0, 1, c.x, c.y];
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const R = [cos, sin, -sin, cos, 0, 0];
    const S = [sx, 0, 0, sy, 0, 0];
    const T2 = [1, 0, 0, 1, -c.x, -c.y];
    const svgM = mulMat(mulMat(T1, R), mulMat(S, T2));

    // Convert SVG matrix [a b c d e f] to PDF Y-up matrix: F * M * F
    const [a, b, cc, d, e, f] = svgM;
    return [a, -b, -cc, d, cc * pageH + e, pageH - d * pageH - f];
  }

  /**
   * Compute geometric bounding box / center of a shape object in SVG coordinates.
   */
  function getObjectBounds(obj) {
    if (obj.type === 'rect' || obj.type === 'ellipse') {
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    }
    if (obj.type === 'line') {
      const minX = Math.min(obj.x1, obj.x2);
      const minY = Math.min(obj.y1, obj.y2);
      return { x: minX, y: minY, w: Math.abs(obj.x2 - obj.x1) || 1, h: Math.abs(obj.y2 - obj.y1) || 1 };
    }
    if (obj.type === 'polygon' || obj.type === 'star') {
      const r = obj.r || 60;
      return { x: obj.cx - r, y: obj.cy - r, w: r * 2, h: r * 2 };
    }
    if (obj.type === 'path' && obj.nodes && obj.nodes.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of obj.nodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x);
        maxY = Math.max(maxY, n.y);
        if (n.hIn) {
          minX = Math.min(minX, n.hIn.x);
          minY = Math.min(minY, n.hIn.y);
          maxX = Math.max(maxX, n.hIn.x);
          maxY = Math.max(maxY, n.hIn.y);
        }
        if (n.hOut) {
          minX = Math.min(minX, n.hOut.x);
          minY = Math.min(minY, n.hOut.y);
          maxX = Math.max(maxX, n.hOut.x);
          maxY = Math.max(maxY, n.hOut.y);
        }
      }
      return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
    }
    if (obj.type === 'text') {
      const fs = obj.fontSize || 48;
      const lines = String(obj.text || '').split('\n');
      const maxLen = Math.max(1, ...lines.map((l) => l.length));
      const estW = Math.max(fs * 1.2, maxLen * fs * 0.56);
      const estH = lines.length * fs * 1.35;
      let left = obj.x;
      if (obj.align === 'middle' || obj.align === 'center') left = obj.x - estW / 2;
      else if (obj.align === 'end' || obj.align === 'right') left = obj.x - estW;
      return { x: left, y: obj.y - fs * 0.9, w: estW, h: estH };
    }
    return { x: 0, y: 0, w: 100, h: 100 };
  }

  function getObjectCenter(obj) {
    const b = getObjectBounds(obj);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }

  /**
   * Generate polygon/star vertex list in SVG coordinates.
   */
  function getPolyPoints(obj) {
    const pts = [];
    const cx = obj.cx;
    const cy = obj.cy;
    const outerR = obj.r || 60;
    const sides = Math.max(3, Math.round(obj.sides || (obj.type === 'star' ? 5 : 6)));
    const startAngle = -Math.PI / 2;

    if (obj.type === 'star') {
      const innerR = outerR * Math.max(0.1, Math.min(0.95, obj.innerRatio || 0.45));
      for (let i = 0; i < sides * 2; i++) {
        const ang = startAngle + (i * Math.PI) / sides;
        const rad = i % 2 === 0 ? outerR : innerR;
        pts.push({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad });
      }
    } else {
      for (let i = 0; i < sides; i++) {
        const ang = startAngle + (i * 2 * Math.PI) / sides;
        pts.push({ x: cx + Math.cos(ang) * outerR, y: cy + Math.sin(ang) * outerR });
      }
    }
    return pts;
  }

  /**
   * Convert any vector object into normalized SVG path `d` string.
   */
  function objectToPathD(obj) {
    if (obj.type === 'path') {
      const nodes = obj.nodes || [];
      if (nodes.length === 0) return '';
      let d = `M ${fmt(nodes[0].x)} ${fmt(nodes[0].y)}`;
      for (let i = 1; i < nodes.length; i++) {
        const prev = nodes[i - 1];
        const curr = nodes[i];
        if (prev.hOut || curr.hIn) {
          const c1 = prev.hOut || { x: prev.x, y: prev.y };
          const c2 = curr.hIn || { x: curr.x, y: curr.y };
          d += ` C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(curr.x)} ${fmt(curr.y)}`;
        } else {
          d += ` L ${fmt(curr.x)} ${fmt(curr.y)}`;
        }
      }
      if (obj.closed && nodes.length > 1) {
        const last = nodes[nodes.length - 1];
        const first = nodes[0];
        if (last.hOut || first.hIn) {
          const c1 = last.hOut || { x: last.x, y: last.y };
          const c2 = first.hIn || { x: first.x, y: first.y };
          d += ` C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(first.x)} ${fmt(first.y)}`;
        }
        d += ' Z';
      }
      return d;
    }

    if (obj.type === 'rect') {
      const { x, y, w, h } = obj;
      const rx = Math.max(0, Math.min(obj.rx || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      if (rx < 0.01) {
        return `M ${fmt(x)} ${fmt(y)} L ${fmt(x + w)} ${fmt(y)} L ${fmt(x + w)} ${fmt(y + h)} L ${fmt(x)} ${fmt(y + h)} Z`;
      }
      const k = rx * KAPPA;
      return [
        `M ${fmt(x + rx)} ${fmt(y)}`,
        `L ${fmt(x + w - rx)} ${fmt(y)}`,
        `C ${fmt(x + w - rx + k)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + rx - k)} ${fmt(x + w)} ${fmt(y + rx)}`,
        `L ${fmt(x + w)} ${fmt(y + h - rx)}`,
        `C ${fmt(x + w)} ${fmt(y + h - rx + k)} ${fmt(x + w - rx + k)} ${fmt(y + h)} ${fmt(x + w - rx)} ${fmt(y + h)}`,
        `L ${fmt(x + rx)} ${fmt(y + h)}`,
        `C ${fmt(x + rx - k)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - rx + k)} ${fmt(x)} ${fmt(y + h - rx)}`,
        `L ${fmt(x)} ${fmt(y + rx)}`,
        `C ${fmt(x)} ${fmt(y + rx - k)} ${fmt(x + rx - k)} ${fmt(y)} ${fmt(x + rx)} ${fmt(y)}`,
        'Z',
      ].join(' ');
    }

    if (obj.type === 'ellipse') {
      const rx = obj.w / 2;
      const ry = obj.h / 2;
      const cx = obj.x + rx;
      const cy = obj.y + ry;
      const kx = rx * KAPPA;
      const ky = ry * KAPPA;
      return [
        `M ${fmt(cx)} ${fmt(cy - ry)}`,
        `C ${fmt(cx + kx)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - ky)} ${fmt(cx + rx)} ${fmt(cy)}`,
        `C ${fmt(cx + rx)} ${fmt(cy + ky)} ${fmt(cx + kx)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)}`,
        `C ${fmt(cx - kx)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + ky)} ${fmt(cx - rx)} ${fmt(cy)}`,
        `C ${fmt(cx - rx)} ${fmt(cy - ky)} ${fmt(cx - kx)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)}`,
        'Z',
      ].join(' ');
    }

    if (obj.type === 'polygon' || obj.type === 'star') {
      const pts = getPolyPoints(obj);
      if (pts.length < 2) return '';
      return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`).join(' ') + ' Z';
    }

    if (obj.type === 'line') {
      return `M ${fmt(obj.x1)} ${fmt(obj.y1)} L ${fmt(obj.x2)} ${fmt(obj.y2)}`;
    }

    return '';
  }

  /**
   * Convert a normalized SVG path string (M/L/C/Z) to PDF path operators (m/l/c/h).
   */
  function objectToPdfPathOps(obj, pageH) {
    const py = (y) => pageH - y;
    let ops = '';

    if (obj.type === 'path') {
      const nodes = obj.nodes || [];
      if (nodes.length === 0) return '';
      ops += `${fmt(nodes[0].x)} ${fmt(py(nodes[0].y))} m\n`;
      for (let i = 1; i < nodes.length; i++) {
        const prev = nodes[i - 1];
        const curr = nodes[i];
        if (prev.hOut || curr.hIn) {
          const c1 = prev.hOut || { x: prev.x, y: prev.y };
          const c2 = curr.hIn || { x: curr.x, y: curr.y };
          ops += `${fmt(c1.x)} ${fmt(py(c1.y))} ${fmt(c2.x)} ${fmt(py(c2.y))} ${fmt(curr.x)} ${fmt(py(curr.y))} c\n`;
        } else {
          ops += `${fmt(curr.x)} ${fmt(py(curr.y))} l\n`;
        }
      }
      if (obj.closed && nodes.length > 1) {
        const last = nodes[nodes.length - 1];
        const first = nodes[0];
        if (last.hOut || first.hIn) {
          const c1 = last.hOut || { x: last.x, y: last.y };
          const c2 = first.hIn || { x: first.x, y: first.y };
          ops += `${fmt(c1.x)} ${fmt(py(c1.y))} ${fmt(c2.x)} ${fmt(py(c2.y))} ${fmt(first.x)} ${fmt(py(first.y))} c\n`;
        }
        ops += 'h\n';
      }
      return ops;
    }

    if (obj.type === 'rect') {
      const { x, y, w, h } = obj;
      const rx = Math.max(0, Math.min(obj.rx || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      if (rx < 0.01) {
        ops += `${fmt(x)} ${fmt(py(y))} m\n`;
        ops += `${fmt(x + w)} ${fmt(py(y))} l\n`;
        ops += `${fmt(x + w)} ${fmt(py(y + h))} l\n`;
        ops += `${fmt(x)} ${fmt(py(y + h))} l\n`;
        ops += 'h\n';
        return ops;
      }
      const k = rx * KAPPA;
      ops += `${fmt(x + rx)} ${fmt(py(y))} m\n`;
      ops += `${fmt(x + w - rx)} ${fmt(py(y))} l\n`;
      ops += `${fmt(x + w - rx + k)} ${fmt(py(y))} ${fmt(x + w)} ${fmt(py(y + rx - k))} ${fmt(x + w)} ${fmt(py(y + rx))} c\n`;
      ops += `${fmt(x + w)} ${fmt(py(y + h - rx))} l\n`;
      ops += `${fmt(x + w)} ${fmt(py(y + h - rx + k))} ${fmt(x + w - rx + k)} ${fmt(py(y + h))} ${fmt(x + w - rx)} ${fmt(py(y + h))} c\n`;
      ops += `${fmt(x + rx)} ${fmt(py(y + h))} l\n`;
      ops += `${fmt(x + rx - k)} ${fmt(py(y + h))} ${fmt(x)} ${fmt(py(y + h - rx + k))} ${fmt(x)} ${fmt(py(y + h - rx))} c\n`;
      ops += `${fmt(x)} ${fmt(py(y + rx))} l\n`;
      ops += `${fmt(x)} ${fmt(py(y + rx - k))} ${fmt(x + rx - k)} ${fmt(py(y))} ${fmt(x + rx)} ${fmt(py(y))} c\n`;
      ops += 'h\n';
      return ops;
    }

    if (obj.type === 'ellipse') {
      const rx = obj.w / 2;
      const ry = obj.h / 2;
      const cx = obj.x + rx;
      const cy = obj.y + ry;
      const kx = rx * KAPPA;
      const ky = ry * KAPPA;
      ops += `${fmt(cx)} ${fmt(py(cy - ry))} m\n`;
      ops += `${fmt(cx + kx)} ${fmt(py(cy - ry))} ${fmt(cx + rx)} ${fmt(py(cy - ky))} ${fmt(cx + rx)} ${fmt(py(cy))} c\n`;
      ops += `${fmt(cx + rx)} ${fmt(py(cy + ky))} ${fmt(cx + kx)} ${fmt(py(cy + ry))} ${fmt(cx)} ${fmt(py(cy + ry))} c\n`;
      ops += `${fmt(cx - kx)} ${fmt(py(cy + ry))} ${fmt(cx - rx)} ${fmt(py(cy + ky))} ${fmt(cx - rx)} ${fmt(py(cy))} c\n`;
      ops += `${fmt(cx - rx)} ${fmt(py(cy - ky))} ${fmt(cx - kx)} ${fmt(py(cy - ry))} ${fmt(cx)} ${fmt(py(cy - ry))} c\n`;
      ops += 'h\n';
      return ops;
    }

    if (obj.type === 'polygon' || obj.type === 'star') {
      const pts = getPolyPoints(obj);
      if (pts.length < 2) return '';
      ops += `${fmt(pts[0].x)} ${fmt(py(pts[0].y))} m\n`;
      for (let i = 1; i < pts.length; i++) {
        ops += `${fmt(pts[i].x)} ${fmt(py(pts[i].y))} l\n`;
      }
      ops += 'h\n';
      return ops;
    }

    if (obj.type === 'line') {
      ops += `${fmt(obj.x1)} ${fmt(py(obj.y1))} m\n`;
      ops += `${fmt(obj.x2)} ${fmt(py(obj.y2))} l\n`;
      return ops;
    }

    return '';
  }

  /**
   * Render shaped Arabic/Unicode text onto a high-res offscreen canvas for crisp PDF/AI embedding.
   * Returns { rgbBytes, alphaBytes, pxW, pxH, x, y, w, h } in SVG coordinates.
   */
  function rasterizeTextForPdf(obj) {
    if (typeof document === 'undefined') return null;
    const text = String(obj.text || '');
    if (!text.trim()) return null;

    const fs = obj.fontSize || 48;
    const weight = obj.fontWeight || '700';
    const family = obj.fontFamily || 'Tajawal, Cairo, "Noto Sans Arabic", Arial, sans-serif';
    const align = obj.align === 'middle' ? 'center' : (obj.align === 'end' ? 'right' : (obj.align === 'start' ? 'left' : (obj.align || 'center')));
    const lines = text.split('\n');
    const lineH = fs * 1.38;

    const scale = Math.min(3, Math.max(2, Math.round(700 / Math.max(fs, 20))));
    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');
    mctx.font = `${weight} ${fs}px ${family}`;
    let maxW = 10;
    for (const ln of lines) {
      maxW = Math.max(maxW, mctx.measureText(ln).width);
    }

    const pad = Math.max(fs * 0.35, obj.strokeWidth ? obj.strokeWidth * 2 : 6);
    const boxW = Math.ceil(maxW + pad * 2);
    const boxH = Math.ceil(lines.length * lineH + pad * 2);

    const pxW = Math.min(1024, Math.max(16, Math.round(boxW * scale)));
    const pxH = Math.min(1024, Math.max(16, Math.round(boxH * scale)));
    const effScaleX = pxW / boxW;
    const effScaleY = pxH / boxH;

    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, pxW, pxH);
    ctx.scale(effScaleX, effScaleY);
    ctx.font = `${weight} ${fs}px ${family}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';

    let drawX = pad;
    if (align === 'center') drawX = boxW / 2;
    else if (align === 'right') drawX = boxW - pad;

    const hasFill = obj.fill && obj.fill !== 'none';
    const hasStroke = obj.stroke && obj.stroke !== 'none' && (obj.strokeWidth || 0) > 0;
    ctx.globalAlpha = 1;

    for (let i = 0; i < lines.length; i++) {
      const ly = pad + (i + 0.5) * lineH;
      if (hasStroke) {
        ctx.strokeStyle = obj.stroke;
        ctx.lineWidth = obj.strokeWidth;
        ctx.lineJoin = 'round';
        ctx.strokeText(lines[i], drawX, ly);
      }
      if (hasFill) {
        ctx.fillStyle = obj.fill;
        ctx.fillText(lines[i], drawX, ly);
      }
    }

    const img = ctx.getImageData(0, 0, pxW, pxH).data;
    const rgbBytes = new Uint8Array(pxW * pxH * 3);
    const alphaBytes = new Uint8Array(pxW * pxH);
    for (let i = 0, p = 0, q = 0; i < img.length; i += 4, p += 3, q += 1) {
      const a = img[i + 3];
      alphaBytes[q] = a;
      // Un-premultiply RGB so semi-transparent anti-aliased edges look crisp in Illustrator
      rgbBytes[p] = img[i];
      rgbBytes[p + 1] = img[i + 1];
      rgbBytes[p + 2] = img[i + 2];
    }

    let boxLeft = obj.x - pad;
    if (align === 'center') boxLeft = obj.x - boxW / 2;
    else if (align === 'right') boxLeft = obj.x - boxW + pad;
    const boxTop = obj.y - fs * 0.65 - pad;

    return { rgbBytes, alphaBytes, pxW, pxH, x: boxLeft, y: boxTop, w: boxW, h: boxH };
  }

  /**
   * Build a pure ASCII check for whether PDF base-14 Helvetica can render text cleanly.
   */
  function isSimpleLatinText(str) {
    return /^[\x20-\x7E\n]*$/.test(String(str || ''));
  }

  /**
   * Build a spec-compliant PDF 1.5 / Adobe Illustrator (.ai) Uint8Array.
   */
  function exportAI(doc, options) {
    const opts = Object.assign(
      {
        colorMode: 'rgb', // 'rgb' | 'cmyk'
        includeBackground: true,
        embedArabicAsImage: true,
        title: doc.name || 'Rassam Vector Design',
      },
      options || {}
    );

    const W = doc.width || 800;
    const H = doc.height || 800;

    // PDF object storage (1-indexed)
    const objects = [];
    function addObj(bodyBytesOrStr) {
      const id = objects.length + 1;
      objects.push(bodyBytesOrStr);
      return id;
    }

    function makeStreamObj(dictStr, dataBytes) {
      const header = stringToBytes(`<< ${dictStr} /Length ${dataBytes.length} >>\nstream\n`);
      const footer = stringToBytes('\nendstream');
      return concatBytes([header, dataBytes, footer]);
    }

    // Reserve slots for Catalog (1), Pages (2), Page (3), Metadata (4)
    addObj(''); // 1: Catalog
    addObj(''); // 2: Pages
    addObj(''); // 3: Page
    addObj(''); // 4: XMP Metadata

    // Standard font for pure ASCII/Latin vector text
    const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

    const gsMap = new Map();
    const gsResources = [];
    function getExtGState(fillOp, strokeOp) {
      const fo = Math.max(0, Math.min(1, fillOp == null ? 1 : fillOp));
      const so = Math.max(0, Math.min(1, strokeOp == null ? 1 : strokeOp));
      if (Math.abs(fo - 1) < 1e-3 && Math.abs(so - 1) < 1e-3) return null;
      const key = `${fmt(fo)}_${fmt(so)}`;
      if (gsMap.has(key)) return gsMap.get(key);
      const name = `GS${gsResources.length + 1}`;
      const id = addObj(`<< /Type /ExtGState /ca ${fmt(fo)} /CA ${fmt(so)} >>`);
      gsResources.push(`/${name} ${id} 0 R`);
      gsMap.set(key, name);
      return name;
    }

    const xObjResources = [];
    let xObjCounter = 0;
    function packBitsEncode(data) {
      const out = [];
      let i = 0;
      const n = data.length;
      while (i < n) {
        let runLen = 1;
        while (i + runLen < n && runLen < 128 && data[i + runLen] === data[i]) runLen++;
        if (runLen >= 3) {
          out.push(257 - runLen);
          out.push(data[i]);
          i += runLen;
        } else {
          const litStart = i;
          let litLen = 0;
          while (i < n && litLen < 128) {
            if (i + 2 < n && data[i] === data[i + 1] && data[i] === data[i + 2]) break;
            i++;
            litLen++;
          }
          out.push(litLen - 1);
          for (let j = 0; j < litLen; j++) out.push(data[litStart + j]);
        }
      }
      out.push(128); // EOD marker required by PDF RunLengthDecode
      return new Uint8Array(out);
    }

    function addRasterImage(imgData) {
      xObjCounter++;
      const packedAlpha = packBitsEncode(imgData.alphaBytes);
      const packedRgb = packBitsEncode(imgData.rgbBytes);
      const smaskId = addObj(
        makeStreamObj(
          `/Type /XObject /Subtype /Image /Width ${imgData.pxW} /Height ${imgData.pxH} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /RunLengthDecode`,
          packedAlpha
        )
      );
      const imgId = addObj(
        makeStreamObj(
          `/Type /XObject /Subtype /Image /Width ${imgData.pxW} /Height ${imgData.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /RunLengthDecode /SMask ${smaskId} 0 R`,
          packedRgb
        )
      );
      const name = `Im${xObjCounter}`;
      xObjResources.push(`/${name} ${imgId} 0 R`);
      return name;
    }

    // Create Optional Content Groups (OCG / Layers) for Illustrator Layer panel
    const layers = doc.layers || [];
    const ocgIds = [];
    const ocgOn = [];
    const ocgOff = [];
    const ocgPropEntries = [];
    const layerToOcName = new Map();

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const ocName = `OC${li + 1}`;
      const ocId = addObj(`<< /Type /OCG /Name ${pdfStr(layer.name || `Layer ${li + 1}`)} >>`);
      ocgIds.push(ocId);
      if (layer.visible !== false) ocgOn.push(`${ocId} 0 R`);
      else ocgOff.push(`${ocId} 0 R`);
      ocgPropEntries.push(`/${ocName} ${ocId} 0 R`);
      layerToOcName.set(layer.id, ocName);
    }

    // Build page content stream
    let stream = '';

    // Optional artboard background
    if (opts.includeBackground && doc.background && doc.background !== 'none' && doc.background !== 'transparent') {
      stream += 'q\n';
      stream += colorOp(doc.background, false, opts.colorMode);
      stream += `0 0 ${fmt(W)} ${fmt(H)} re f\n`;
      stream += 'Q\n';
    }

    // Render layers bottom-to-top (layers array is stored bottom -> top)
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const ocName = layerToOcName.get(layer.id);
      const items = (doc.objects || []).filter((o) => o.layerId === layer.id);
      if (items.length === 0) continue;

      if (ocName) stream += `/OC /${ocName} BDC\n`;

      for (const obj of items) {
        if (obj.hidden) continue;
        const opacity = obj.opacity == null ? 1 : obj.opacity;
        const hasFill = obj.type !== 'line' && obj.fill && obj.fill !== 'none' && obj.fill !== 'transparent';
        const hasStroke = obj.stroke && obj.stroke !== 'none' && obj.stroke !== 'transparent' && (obj.strokeWidth || 0) > 0;
        if (!hasFill && !hasStroke && obj.type !== 'text') continue;

        stream += 'q\n';

        const gs = getExtGState(opacity, opacity);
        if (gs) stream += `/${gs} gs\n`;

        const mat = objectPdfMatrix(obj, H);
        if (mat) {
          stream += `${mat.map(fmt).join(' ')} cm\n`;
        }

        if (obj.type === 'text') {
          const textStr = String(obj.text || '');
          const isAscii = isSimpleLatinText(textStr);
          if (!isAscii && opts.embedArabicAsImage) {
            const imgData = rasterizeTextForPdf(obj);
            if (imgData) {
              const imName = addRasterImage(imgData);
              const pdfBottom = H - (imgData.y + imgData.h);
              stream += 'q\n';
              stream += `${fmt(imgData.w)} 0 0 ${fmt(imgData.h)} ${fmt(imgData.x)} ${fmt(pdfBottom)} cm\n`;
              stream += `/${imName} Do\n`;
              stream += 'Q\n';
            }
          } else {
            // Pure native PDF vector text (editable in Adobe Illustrator!)
            const fs = obj.fontSize || 48;
            const lines = textStr.split('\n');
            const lead = fs * 1.25;
            stream += 'BT\n';
            stream += `/F1 ${fmt(fs)} Tf\n`;
            if (hasFill) stream += colorOp(obj.fill, false, opts.colorMode);
            if (hasStroke) {
              stream += colorOp(obj.stroke, true, opts.colorMode);
              stream += `${fmt(obj.strokeWidth || 1)} w\n`;
              stream += hasFill ? '2 Tr\n' : '1 Tr\n';
            } else {
              stream += '0 Tr\n';
            }
            for (let ti = 0; ti < lines.length; ti++) {
              const ln = lines[ti];
              const estW = ln.length * fs * 0.52;
              let tx = obj.x;
              if (obj.align === 'middle' || obj.align === 'center') tx = obj.x - estW / 2;
              else if (obj.align === 'end' || obj.align === 'right') tx = obj.x - estW;
              const ty = H - (obj.y + ti * lead);
              stream += `1 0 0 1 ${fmt(tx)} ${fmt(ty)} Tm\n`;
              stream += `${pdfStr(ln)} Tj\n`;
            }
            stream += 'ET\n';
          }
        } else {
          const pathOps = objectToPdfPathOps(obj, H);
          if (pathOps) {
            if (hasFill) stream += colorOp(obj.fill, false, opts.colorMode);
            if (hasStroke) {
              stream += colorOp(obj.stroke, true, opts.colorMode);
              stream += `${fmt(obj.strokeWidth || 1)} w\n`;
              const capMap = { butt: 0, round: 1, square: 2 };
              const joinMap = { miter: 0, round: 1, bevel: 2 };
              stream += `${capMap[obj.lineCap || 'round'] ?? 1} J\n`;
              stream += `${joinMap[obj.lineJoin || 'round'] ?? 1} j\n`;
              if (obj.dash && obj.dash !== 'solid') {
                const sw = Math.max(1, obj.strokeWidth || 1);
                if (obj.dash === 'dashed') stream += `[${fmt(sw * 4)} ${fmt(sw * 2.5)}] 0 d\n`;
                else if (obj.dash === 'dotted') stream += `[${fmt(sw * 0.5)} ${fmt(sw * 2)}] 0 d\n`;
              } else {
                stream += '[] 0 d\n';
              }
            }
            stream += pathOps;
            if (hasFill && hasStroke) stream += 'B\n';
            else if (hasFill) stream += 'f\n';
            else if (hasStroke) stream += 'S\n';
          }
        }

        stream += 'Q\n';
      }

      if (ocName) stream += 'EMC\n';
    }

    const contentId = addObj(makeStreamObj('', stringToBytes(stream)));

    const nowIso = new Date().toISOString();
    const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(opts.title)}</rdf:li></rdf:Alt></dc:title>
   <xmp:CreatorTool>Rassam Vector Studio (Android)</xmp:CreatorTool>
   <xmp:CreateDate>${nowIso}</xmp:CreateDate>
   <xmp:ModifyDate>${nowIso}</xmp:ModifyDate>
   <pdf:Producer>Rassam Vector PDF-AI Engine v1.0</pdf:Producer>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
    const xmpBytes = new TextEncoder().encode(xmp);
    objects[3] = makeStreamObj('/Type /Metadata /Subtype /XML', xmpBytes);

    // Info dict
    const nowPdf = 'D:' + nowIso.replace(/[-:T]/g, '').slice(0, 14) + 'Z';
    const infoId = addObj(
      `<< /Title ${pdfStr(opts.title)} /Creator (Rassam Vector Studio) /Producer (Rassam Vector PDF-AI Engine) /CreationDate (${nowPdf}) /ModDate (${nowPdf}) /Subject (Adobe Illustrator PDF-compatible vector file) >>`
    );

    // Resources dictionary
    const resParts = [`/Font << /F1 ${fontId} 0 R >>`];
    if (gsResources.length) resParts.push(`/ExtGState << ${gsResources.join(' ')} >>`);
    if (xObjResources.length) resParts.push(`/XObject << ${xObjResources.join(' ')} >>`);
    if (ocgPropEntries.length) resParts.push(`/Properties << ${ocgPropEntries.join(' ')} >>`);

    // Page object (3)
    objects[2] =
      `<< /Type /Page /Parent 2 0 R ` +
      `/MediaBox [0 0 ${fmt(W)} ${fmt(H)}] ` +
      `/CropBox [0 0 ${fmt(W)} ${fmt(H)}] ` +
      `/ArtBox [0 0 ${fmt(W)} ${fmt(H)}] ` +
      `/Resources << ${resParts.join(' ')} >> ` +
      `/Contents ${contentId} 0 R >>`;

    // Pages object (2)
    objects[1] = `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`;

    // Catalog object (1) with Illustrator-compatible OCG Layer order (top-to-bottom)
    let ocProps = '';
    if (ocgIds.length > 0) {
      const reversedOrder = [...ocgIds].reverse().map((id) => `${id} 0 R`).join(' ');
      ocProps =
        ` /OCProperties << /OCGs [${ocgIds.map((id) => `${id} 0 R`).join(' ')}] ` +
        `/D << /Order [${reversedOrder}] ` +
        (ocgOn.length ? `/ON [${ocgOn.join(' ')}] ` : '') +
        (ocgOff.length ? `/OFF [${ocgOff.join(' ')}] ` : '') +
        `/ListMode /AllPages >> >>`;
    }
    objects[0] = `<< /Type /Catalog /Pages 2 0 R /Metadata 4 0 R${ocProps} >>`;

    // Serialize PDF with exact byte-offset xref table
    const chunks = [];
    const header = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x35, 0x0a, // %PDF-1.5\n
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // %âãÏÓ\n (binary marker)
    ]);
    chunks.push(header);
    let offset = header.length;

    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(offset);
      const start = stringToBytes(`${i + 1} 0 obj\n`);
      const body = typeof objects[i] === 'string' ? stringToBytes(objects[i]) : objects[i];
      const end = stringToBytes('\nendobj\n');
      chunks.push(start, body, end);
      offset += start.length + body.length + end.length;
    }

    const xrefOffset = offset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    xref +=
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`;
    chunks.push(stringToBytes(xref));

    return concatBytes(chunks);
  }

  /**
   * Build a clean Adobe Illustrator compatible SVG string with named layer <g> groups.
   */
  function exportSVG(doc, options) {
    const opts = Object.assign({ includeBackground: true }, options || {});
    const W = doc.width || 800;
    const H = doc.height || 800;
    const layers = doc.layers || [];
    const lines = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
      `  <title>${escapeXml(doc.name || 'Rassam Vector Design')}</title>`,
    ];

    if (opts.includeBackground && doc.background && doc.background !== 'none' && doc.background !== 'transparent') {
      lines.push(`  <rect id="artboard-bg" x="0" y="0" width="${W}" height="${H}" fill="${escapeXml(doc.background)}" />`);
    }

    for (const layer of layers) {
      const items = (doc.objects || []).filter((o) => o.layerId === layer.id);
      const vis = layer.visible === false ? ' style="display:none"' : '';
      lines.push(`  <g id="${escapeXml(layer.id)}" inkscape:label="${escapeXml(layer.name)}"${vis}>`);

      for (const obj of items) {
        if (obj.hidden) continue;
        const attrs = [];
        const c = getObjectCenter(obj);
        const transforms = [];
        if (obj.rotation && Math.abs(obj.rotation) > 1e-4) {
          transforms.push(`rotate(${fmt(obj.rotation)} ${fmt(c.x)} ${fmt(c.y)})`);
        }
        if (obj.flipX || obj.flipY) {
          transforms.push(
            `translate(${fmt(c.x)} ${fmt(c.y)}) scale(${obj.flipX ? -1 : 1} ${obj.flipY ? -1 : 1}) translate(${fmt(-c.x)} ${fmt(-c.y)})`
          );
        }
        if (transforms.length) attrs.push(`transform="${transforms.join(' ')}"`);
        if (obj.opacity != null && obj.opacity < 0.999) attrs.push(`opacity="${fmt(obj.opacity)}"`);

        if (obj.type === 'text') {
          const fs = obj.fontSize || 48;
          const anchor = obj.align === 'right' || obj.align === 'end' ? 'end' : (obj.align === 'left' || obj.align === 'start' ? 'start' : 'middle');
          const fill = obj.fill && obj.fill !== 'none' ? obj.fill : 'none';
          const stroke = obj.stroke && obj.stroke !== 'none' && obj.strokeWidth > 0 ? obj.stroke : 'none';
          attrs.push(`x="${fmt(obj.x)}"`);
          attrs.push(`y="${fmt(obj.y)}"`);
          attrs.push(`font-size="${fmt(fs)}"`);
          attrs.push(`font-weight="${escapeXml(obj.fontWeight || '700')}"`);
          attrs.push(`font-family="${escapeXml(obj.fontFamily || 'Tajawal, Cairo, sans-serif')}"`);
          attrs.push(`text-anchor="${anchor}"`);
          attrs.push(`fill="${escapeXml(fill)}"`);
          if (stroke !== 'none') {
            attrs.push(`stroke="${escapeXml(stroke)}"`);
            attrs.push(`stroke-width="${fmt(obj.strokeWidth)}"`);
          }
          const tLines = String(obj.text || '').split('\n');
          if (tLines.length === 1) {
            lines.push(`    <text ${attrs.join(' ')}>${escapeXml(tLines[0])}</text>`);
          } else {
            lines.push(`    <text ${attrs.join(' ')}>`);
            tLines.forEach((ln, idx) => {
              const dy = idx === 0 ? '0' : fmt(fs * 1.3);
              lines.push(`      <tspan x="${fmt(obj.x)}" dy="${dy}">${escapeXml(ln)}</tspan>`);
            });
            lines.push(`    </text>`);
          }
        } else {
          const d = objectToPathD(obj);
          if (!d) continue;
          const fill = obj.type === 'line' ? 'none' : (obj.fill || 'none');
          const stroke = obj.stroke || 'none';
          attrs.push(`d="${d}"`);
          attrs.push(`fill="${escapeXml(fill)}"`);
          attrs.push(`stroke="${escapeXml(stroke)}"`);
          if (stroke !== 'none' && obj.strokeWidth > 0) {
            attrs.push(`stroke-width="${fmt(obj.strokeWidth)}"`);
            attrs.push(`stroke-linecap="${escapeXml(obj.lineCap || 'round')}"`);
            attrs.push(`stroke-linejoin="${escapeXml(obj.lineJoin || 'round')}"`);
            if (obj.dash === 'dashed') attrs.push(`stroke-dasharray="${fmt(obj.strokeWidth * 4)} ${fmt(obj.strokeWidth * 2.5)}"`);
            else if (obj.dash === 'dotted') attrs.push(`stroke-dasharray="${fmt(obj.strokeWidth * 0.5)} ${fmt(obj.strokeWidth * 2)}"`);
          }
          lines.push(`    <path ${attrs.join(' ')} />`);
        }
      }

      lines.push(`  </g>`);
    }

    lines.push('</svg>');
    return lines.join('\n');
  }

  /**
   * Render document to a high-res PNG base64 string (without data URL prefix).
   */
  function exportPNG(doc, options) {
    const opts = Object.assign({ scale: 2, includeBackground: true }, options || {});
    return new Promise((resolve, reject) => {
      const svgStr = exportSVG(doc, { includeBackground: opts.includeBackground });
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round((doc.width || 800) * opts.scale);
          canvas.height = Math.round((doc.height || 800) * opts.scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          const dataUrl = canvas.toDataURL('image/png');
          resolve(dataUrl.split(',')[1]);
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = function (e) {
        URL.revokeObjectURL(url);
        reject(e);
      };
      img.src = url;
    });
  }

  /**
   * Parse a basic SVG string into Rassam Vector objects (for importing SVG files).
   */
  function parseSimpleSvg(svgText) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(svgText, 'image/svg+xml');
    const svgEl = xml.querySelector('svg');
    if (!svgEl) return null;

    let width = 800, height = 800;
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        width = parts[2];
        height = parts[3];
      }
    } else {
      width = parseFloat(svgEl.getAttribute('width')) || 800;
      height = parseFloat(svgEl.getAttribute('height')) || 800;
    }

    const importedObjects = [];
    const elements = svgEl.querySelectorAll('rect, circle, ellipse, line, polygon, polyline, path, text');
    elements.forEach((el, idx) => {
      if (el.id === 'artboard-bg') return;
      const tag = el.tagName.toLowerCase();
      const fill = el.getAttribute('fill') || (tag === 'line' || tag === 'polyline' ? 'none' : '#38bdf8');
      const stroke = el.getAttribute('stroke') || 'none';
      const sw = parseFloat(el.getAttribute('stroke-width')) || (stroke !== 'none' ? 2 : 0);
      const opacity = parseFloat(el.getAttribute('opacity'));
      const base = {
        id: 'imp_' + Date.now() + '_' + idx,
        layerId: 'layer_1',
        fill,
        stroke,
        strokeWidth: sw,
        opacity: Number.isFinite(opacity) ? opacity : 1,
        rotation: 0,
        lineCap: el.getAttribute('stroke-linecap') || 'round',
        lineJoin: el.getAttribute('stroke-linejoin') || 'round',
        dash: 'solid',
      };

      if (tag === 'rect') {
        importedObjects.push({
          ...base,
          type: 'rect',
          name: 'مستطيل مستورد',
          x: parseFloat(el.getAttribute('x')) || 0,
          y: parseFloat(el.getAttribute('y')) || 0,
          w: parseFloat(el.getAttribute('width')) || 100,
          h: parseFloat(el.getAttribute('height')) || 100,
          rx: parseFloat(el.getAttribute('rx')) || 0,
        });
      } else if (tag === 'circle') {
        const cx = parseFloat(el.getAttribute('cx')) || 0;
        const cy = parseFloat(el.getAttribute('cy')) || 0;
        const r = parseFloat(el.getAttribute('r')) || 50;
        importedObjects.push({
          ...base,
          type: 'ellipse',
          name: 'دائرة مستوردة',
          x: cx - r,
          y: cy - r,
          w: r * 2,
          h: r * 2,
        });
      } else if (tag === 'ellipse') {
        const cx = parseFloat(el.getAttribute('cx')) || 0;
        const cy = parseFloat(el.getAttribute('cy')) || 0;
        const rx = parseFloat(el.getAttribute('rx')) || 50;
        const ry = parseFloat(el.getAttribute('ry')) || 40;
        importedObjects.push({
          ...base,
          type: 'ellipse',
          name: 'بيضوي مستورد',
          x: cx - rx,
          y: cy - ry,
          w: rx * 2,
          h: ry * 2,
        });
      } else if (tag === 'line') {
        importedObjects.push({
          ...base,
          type: 'line',
          name: 'خط مستورد',
          x1: parseFloat(el.getAttribute('x1')) || 0,
          y1: parseFloat(el.getAttribute('y1')) || 0,
          x2: parseFloat(el.getAttribute('x2')) || 100,
          y2: parseFloat(el.getAttribute('y2')) || 100,
          fill: 'none',
          stroke: stroke === 'none' ? '#ffffff' : stroke,
          strokeWidth: sw || 3,
        });
      } else if (tag === 'path') {
        const d = el.getAttribute('d') || '';
        const parsed = parsePathDToNodes(d);
        if (parsed && parsed.nodes.length > 0) {
          importedObjects.push({
            ...base,
            type: 'path',
            name: 'مسار مستورد',
            nodes: parsed.nodes,
            closed: parsed.closed,
          });
        }
      } else if (tag === 'polygon' || tag === 'polyline') {
        const raw = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
        const nodes = [];
        for (let i = 0; i + 1 < raw.length; i += 2) {
          nodes.push({ x: raw[i], y: raw[i + 1], hIn: null, hOut: null });
        }
        if (nodes.length > 1) {
          importedObjects.push({
            ...base,
            type: 'path',
            name: tag === 'polygon' ? 'مضلع مستورد' : 'خط متعدد',
            nodes,
            closed: tag === 'polygon',
          });
        }
      } else if (tag === 'text') {
        importedObjects.push({
          ...base,
          type: 'text',
          name: 'نص مستورد',
          text: el.textContent || 'نص',
          x: parseFloat(el.getAttribute('x')) || width / 2,
          y: parseFloat(el.getAttribute('y')) || height / 2,
          fontSize: parseFloat(el.getAttribute('font-size')) || 42,
          fontWeight: el.getAttribute('font-weight') || '700',
          align: el.getAttribute('text-anchor') === 'end' ? 'right' : (el.getAttribute('text-anchor') === 'start' ? 'left' : 'center'),
        });
      }
    });

    return { width, height, objects: importedObjects };
  }

  /**
   * Parse SVG path `d` supporting M, m, L, l, H, h, V, v, C, c, Q, q, Z, z into cubic Bezier nodes.
   */
  function parsePathDToNodes(d) {
    const tokens = d.match(/[a-df-zA-DF-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) return null;
    const nodes = [];
    let closed = false;
    let i = 0;
    let cmd = '';
    let cx = 0, cy = 0;
    let sx = 0, sy = 0;

    function nextNum() {
      return parseFloat(tokens[i++]);
    }
    function isCmd(tok) {
      return /^[a-df-zA-DF-Z]$/.test(tok);
    }

    while (i < tokens.length) {
      if (isCmd(tokens[i])) cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        closed = true;
        cx = sx; cy = sy;
        cmd = '';
        continue;
      }
      if (i >= tokens.length) break;
      if (cmd === 'M' || cmd === 'm') {
        const x = nextNum();
        const y = nextNum();
        cx = cmd === 'm' ? cx + x : x;
        cy = cmd === 'm' ? cy + y : y;
        sx = cx; sy = cy;
        nodes.push({ x: cx, y: cy, hIn: null, hOut: null });
        cmd = cmd === 'm' ? 'l' : 'L';
      } else if (cmd === 'L' || cmd === 'l') {
        const x = nextNum();
        const y = nextNum();
        cx = cmd === 'l' ? cx + x : x;
        cy = cmd === 'l' ? cy + y : y;
        nodes.push({ x: cx, y: cy, hIn: null, hOut: null });
      } else if (cmd === 'H' || cmd === 'h') {
        const x = nextNum();
        cx = cmd === 'h' ? cx + x : x;
        nodes.push({ x: cx, y: cy, hIn: null, hOut: null });
      } else if (cmd === 'V' || cmd === 'v') {
        const y = nextNum();
        cy = cmd === 'v' ? cy + y : y;
        nodes.push({ x: cx, y: cy, hIn: null, hOut: null });
      } else if (cmd === 'C' || cmd === 'c') {
        const x1 = nextNum(), y1 = nextNum();
        const x2 = nextNum(), y2 = nextNum();
        const x = nextNum(), y = nextNum();
        const rx1 = cmd === 'c' ? cx + x1 : x1;
        const ry1 = cmd === 'c' ? cy + y1 : y1;
        const rx2 = cmd === 'c' ? cx + x2 : x2;
        const ry2 = cmd === 'c' ? cy + y2 : y2;
        const rx = cmd === 'c' ? cx + x : x;
        const ry = cmd === 'c' ? cy + y : y;
        if (nodes.length > 0) {
          nodes[nodes.length - 1].hOut = { x: rx1, y: ry1 };
        }
        nodes.push({ x: rx, y: ry, hIn: { x: rx2, y: ry2 }, hOut: null });
        cx = rx; cy = ry;
      } else if (cmd === 'Q' || cmd === 'q') {
        const qx = nextNum(), qy = nextNum();
        const x = nextNum(), y = nextNum();
        const rqx = cmd === 'q' ? cx + qx : qx;
        const rqy = cmd === 'q' ? cy + qy : qy;
        const rx = cmd === 'q' ? cx + x : x;
        const ry = cmd === 'q' ? cy + y : y;
        const c1x = cx + (2 / 3) * (rqx - cx);
        const c1y = cy + (2 / 3) * (rqy - cy);
        const c2x = rx + (2 / 3) * (rqx - rx);
        const c2y = ry + (2 / 3) * (rqy - ry);
        if (nodes.length > 0) {
          nodes[nodes.length - 1].hOut = { x: c1x, y: c1y };
        }
        nodes.push({ x: rx, y: ry, hIn: { x: c2x, y: c2y }, hOut: null });
        cx = rx; cy = ry;
      } else {
        i++;
      }
    }

    // If closed and last node duplicates first node, merge handles
    if (closed && nodes.length > 2) {
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
        if (last.hIn) first.hIn = last.hIn;
        nodes.pop();
      }
    }

    return { nodes, closed };
  }

  /**
   * Convert any shape object into an editable Bezier node path object.
   */
  function convertToPath(obj) {
    if (obj.type === 'path') return obj;
    const d = objectToPathD(obj);
    const parsed = parsePathDToNodes(d);
    if (!parsed) return obj;
    return {
      id: obj.id,
      layerId: obj.layerId,
      type: 'path',
      name: (obj.name || 'شكل') + ' (مسار)',
      nodes: parsed.nodes,
      closed: parsed.closed,
      fill: obj.fill,
      stroke: obj.stroke,
      strokeWidth: obj.strokeWidth,
      opacity: obj.opacity,
      rotation: obj.rotation || 0,
      flipX: obj.flipX || false,
      flipY: obj.flipY || false,
      lineCap: obj.lineCap || 'round',
      lineJoin: obj.lineJoin || 'round',
      dash: obj.dash || 'solid',
    };
  }

  global.RassamExporter = {
    exportAI,
    exportSVG,
    exportPNG,
    parseSimpleSvg,
    objectToPathD,
    getObjectBounds,
    getObjectCenter,
    convertToPath,
    bytesToBase64,
    base64ToBytes,
    hexToRgb,
    rgbToCmyk,
  };
})(typeof window !== 'undefined' ? window : globalThis);
