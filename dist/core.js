(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SignCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function correctChannel(v, brightness, contrast) {
    const gamma = Math.pow(2, -brightness / 100);
    const f = contrast >= 0 ? 1 + contrast / 25 : 1 + contrast / 100;
    return clamp((255 * Math.pow(clamp(v, 0, 255) / 255, gamma) - 127.5) * f + 127.5, 0, 255);
  }
  // Deterministic browser approximation of the Word correction controls.
  // Existing alpha is preserved; color-key transparency is applied after corrections.
  function processPixels(input, width, height, options) {
    const { sharpness = 100, brightness = 50, contrast = 100, removeBackground = true,
      background = [255, 255, 255], tolerance = 40, ink = 'original' } = options;
    const out = new Uint8ClampedArray(input.length);
    const corrected = background.map(v => correctChannel(v, brightness, contrast));
    const amount = sharpness / 100 * 1.5;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const rgb = [];
      for (let c = 0; c < 3; c++) {
        let v = input[p + c];
        if (amount && x && y && x < width - 1 && y < height - 1) {
          const neighbors = (input[p - 4 + c] + input[p + 4 + c] + input[p - width * 4 + c] + input[p + width * 4 + c]) / 4;
          v += amount * (v - neighbors);
        }
        rgb.push(correctChannel(v, brightness, contrast));
      }
      let alpha = input[p + 3];
      if (removeBackground) {
        const distance = Math.sqrt(rgb.reduce((s, v, c) => s + (v - corrected[c]) ** 2, 0) / 3);
        alpha *= clamp((distance - tolerance) / 24, 0, 1);
      }
      if (ink === 'black') rgb.splice(0, 3, 16, 24, 39);
      if (ink === 'blue') rgb.splice(0, 3, 25, 53, 125);
      out.set([...rgb, alpha], p);
    }
    return out;
  }
  function alphaBounds(data, width, height, padding = 8) {
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
    }
    if (right < 0) return null;
    left = Math.max(0, left - padding); top = Math.max(0, top - padding);
    return { x: left, y: top, w: Math.min(width, right + padding + 1) - left, h: Math.min(height, bottom + padding + 1) - top };
  }
  function fitSignature(box, aspect) {
    let w = box.w, h = w / aspect;
    if (h > box.h) { h = box.h; w = h * aspect; }
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }
  function constrainRect(rect, width, height) {
    const factor = Math.min(1, width / rect.w, height / rect.h);
    const w = rect.w * factor, h = rect.h * factor;
    return { ...rect, x: clamp(rect.x, 0, Math.max(0, width - w)), y: clamp(rect.y, 0, Math.max(0, height - h)), w, h };
  }
  function pdfPlacement(viewport, rect) {
    const [x, y] = viewport.convertToPdfPoint(rect.x, rect.y + rect.h);
    return { x, y, width: rect.w / viewport.scale, height: rect.h / viewport.scale, rotation: viewport.rotation };
  }
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  function wordAnchor(rect, anchors) {
    if (!anchors.length) throw new Error('No Word paragraph anchors');
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    const inside = box => cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h;
    const cells = anchors.filter(a => a.cell && inside(a.cell));
    const cell = cells.length ? cells.reduce((a, b) => a.cell.w * a.cell.h <= b.cell.w * b.cell.h ? a : b).cell : null;
    const candidates = cell ? anchors.filter(a => a.cell && a.cell.key === cell.key) : anchors.filter(a => !a.cell);
    const pool = candidates.length ? candidates : anchors;
    const distance = a => {
      const dx = Math.max(a.left - cx, 0, cx - (a.left + a.w));
      const dy = Math.max(a.y - cy, 0, cy - (a.y + a.h));
      return dx * dx + dy * dy;
    };
    const anchor = [...pool].sort((a, b) => distance(a) - distance(b) || Math.abs(cy - a.y) - Math.abs(cy - b.y))[0];
    return { paragraph: anchor.paragraph, x: rect.x - anchor.x, y: rect.y - anchor.y, inCell: !!anchor.cell };
  }
  function drawingXML({ id, rid, x, y, w, h, inCell = false }) {
    const emu = v => Math.round(v * 9525);
    return `<w:r xmlns:w="${W}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + id}" behindDoc="0" locked="1" layoutInCell="${inCell ? 1 : 0}" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="character"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV><wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Signature ${id}" descr="Image signature"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Signature ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  }
  return { clamp, correctChannel, processPixels, alphaBounds, fitSignature, constrainRect, pdfPlacement, wordAnchor, drawingXML, W };
});
