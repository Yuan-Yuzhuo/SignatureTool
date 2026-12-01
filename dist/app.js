(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = SignCore;
  const state = { doc: null, signature: null, processed: null, png: null, pages: [], stamps: [], selected: null,
    mode: false, history: [], nextId: 1, currentPage: 0, busy: false };
  let toastTimer, updateTimer;
  function toast(message, duration = 4200) {
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, duration);
  }
  function status(message) { $('statusText').textContent = message; }
  async function busy(message, task) {
    if (state.busy) return;
    state.busy = true; $('busyText').textContent = message; $('busyOverlay').hidden = false;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    try { return await task(); }
    catch (error) { console.error(error); toast(error.message || '处理失败，请换一个文件后重试。', 9000); status('处理未完成 · ' + (error.message || '请重试')); }
    finally { state.busy = false; $('busyOverlay').hidden = true; syncControls(); }
  }
  function settings() {
    return { sharpness: +$('sharpness').value, brightness: +$('brightness').value,
      contrast: +$('contrast').value, removeBackground: true, background: [255,255,255], tolerance: 40, ink: 'original' };
  }
  function syncControls() {
    const ready = !!(state.doc && state.png && state.pages.length && !state.doc.overflow);
    $('placeBtn').disabled = !ready || state.busy;
    $('exportBtn').disabled = !ready || !state.stamps.length || state.busy;
    $('documentInput').disabled = $('signatureInput').disabled = state.busy;
    $('undoBtn').disabled = !state.history.length || state.busy;
    $('deleteBtn').disabled = state.selected == null || state.busy;
    $('prevPage').disabled = !state.pages.length || state.currentPage === 0;
    $('nextPage').disabled = !state.pages.length || state.currentPage >= state.pages.length - 1;
    $('pageCount').textContent = state.pages.length ? `${state.currentPage + 1} / ${state.pages.length}` : '— / —';
    $('viewControls').hidden = !state.doc;
    $('pageNav').hidden = state.pages.length <= 1;
    $('placementPanel').hidden = !ready;
    $('adjustments').hidden = !state.signature;
    $('editActions').hidden = !state.stamps.length && !state.history.length;
    $('placeBtn').classList.toggle('active-place', state.mode);
    $('placeBtn').textContent = state.mode ? '取消放置' : state.stamps.length ? '再添加一处' : '放置签名';
    state.pages.forEach(p => p.overlay.classList.toggle('placing', state.mode));
  }
  function record() { state.history.push(JSON.stringify({ stamps: state.stamps, selected: state.selected })); if (state.history.length > 60) state.history.shift(); }
  function undo() {
    if (!state.history.length) return;
    Object.assign(state, JSON.parse(state.history.pop())); renderStamps(); status('已撤销上一次位置操作');
  }
  function setMode(on) {
    if (on && (!state.doc || !state.png)) return toast('请先上传文档和签名图片。');
    state.mode = on; state.selected = null; renderStamps();
  }
  function drawPreview() {
    const source = state.processed;
    if (!source) { $('signatureCanvas').hidden = true; $('signatureEmpty').hidden = false; return; }
    const canvas = $('signatureCanvas'); canvas.width = source.width; canvas.height = source.height;
    canvas.getContext('2d').drawImage(source, 0, 0);
    canvas.hidden = false; $('signatureEmpty').hidden = true;
  }
  function processSignature() {
    for (const key of ['sharpness', 'brightness', 'contrast']) $(key + 'Value').textContent = $(key).value + '%';
    if (!state.signature) return;
    const src = state.signature, context = src.getContext('2d', { willReadFrequently: true });
    const image = context.getImageData(0, 0, src.width, src.height);
    image.data.set(C.processPixels(image.data, src.width, src.height, settings()));
    const full = document.createElement('canvas'); full.width = src.width; full.height = src.height;
    full.getContext('2d').putImageData(image, 0, 0);
    const bounds = C.alphaBounds(image.data, src.width, src.height);
    if (!bounds) {
      state.processed = full; state.png = null; drawPreview();
      $('signatureInfo').textContent = '看不到笔迹？展开“调整笔迹”，降低亮度或对比度。';
      state.mode = false; renderStamps(); return;
    }
    const box = bounds;
    const canvas = document.createElement('canvas'); canvas.width = box.w; canvas.height = box.h;
    canvas.getContext('2d').drawImage(full, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    state.processed = canvas; state.png = canvas.toDataURL('image/png');
    $('signatureInfo').textContent = '已自动去除白底，可直接放置。';
    // Keep existing positions and widths stable while updating the image's aspect ratio.
    const ratio = canvas.width / canvas.height;
    state.stamps = state.stamps.map(s => C.constrainRect({ ...s, h: s.w / ratio }, state.pages[s.page].w, state.pages[s.page].h));
    drawPreview(); renderStamps();
  }
  async function loadSignature(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) return toast('请选择 PNG、JPG 或 WebP 签名图片。');
    if (file.size > 20 * 1024 * 1024) return toast('签名图片不能超过 20 MB。');
    return busy('正在处理签名图片…', async () => {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image(); img.src = url;
        try { await img.decode(); } catch { throw new Error('无法读取这张图片，请重新导出为 PNG 或 JPG。'); }
        const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        state.signature = canvas;
        // Previous position history is incompatible with a new image's aspect ratio.
        state.history = []; $('signatureLabel').textContent = '更换签名图片'; $('signatureLabel').title = file.name;
        processSignature();
        if (state.doc && !state.doc.overflow && state.png && !state.stamps.length) state.mode = true;
        syncControls(); status(state.doc ? '点击或框选文档中的签名位置。' : '签名已就绪，请选择文档。');
      } finally { URL.revokeObjectURL(url); }
    });
  }
  function readXml(text) {
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('Word 文档 XML 无法解析，请在 Word 中另存为 DOCX 后重试。');
    return xml;
  }
  function serialize(xml) { return new XMLSerializer().serializeToString(xml); }
  async function loadDocument(file) {
    if (!file) return;
    const type = /\.pdf$/i.test(file.name) ? 'pdf' : /\.docx$/i.test(file.name) ? 'docx' : null;
    if (!type) return toast('支持 PDF 和 DOCX；旧版 .doc 请先另存为 DOCX。');
    if (file.size > 30 * 1024 * 1024) return toast('文档不能超过 30 MB。');
    await busy('正在打开文档…', async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = { bytes, type, name: file.name, size: file.size, overflow: false };
      let rawPages;
      if (type === 'pdf') rawPages = await preparePdf(doc);
      else rawPages = await prepareDocx(doc);
      const oldDoc = state.doc;
      state.doc = doc; state.stamps = []; state.selected = null; state.history = []; state.currentPage = 0; state.mode = false;
      state.pages = []; $('pages').replaceChildren(); $('emptyState').hidden = true;
      for (let i = 0; i < rawPages.length; i++) mountPage(rawPages[i], i);
      if (oldDoc && oldDoc.pdf) oldDoc.pdf.destroy();
      $('fileName').textContent = file.name; $('fileName').title = file.name; $('documentLabel').textContent = '更换文档';
      $('fileMeta').textContent = `${type.toUpperCase()} · ${state.pages.length} 页 · ${(file.size / 1024).toFixed(0)} KB`;
      $('docxNotice').hidden = type !== 'docx';
      $('docxNotice').textContent = doc.overflow ? '此 Word 文档缺少可靠的分页信息，暂不能直接定位签名。请在 Word 中另存为 PDF 后再上传。' : 'Word 预览可能与本机略有差异。签名会跟随单元格或段落；固定整页版式请用 PDF。';
      state.mode = !!state.png && !doc.overflow;
      applyZoom(); $('pageScroller').scrollTop = 0; syncControls();
      status(doc.overflow ? '此 Word 文档需要先转为 PDF。' : state.png ? '点击或框选文档中的签名位置。' : '文档已就绪，请选择签名图片。');
      if (doc.overflow) toast('已检测到 Word 自动分页无法可靠还原，请先转成 PDF。', 7500);
    });
  }
  async function preparePdf(doc) {
    let pdf;
    try {
      const task = pdfjsLib.getDocument({ data: doc.bytes.slice(), isEvalSupported: false });
      task.onPassword = (_callback, reason) => { task.destroy(); };
      pdf = await task.promise;
    } catch (e) { throw new Error(e.name === 'PasswordException' ? '此 PDF 有打开密码，请先另存为无密码副本。' : '无法打开 PDF，请检查文件是否完整且未加密。'); }
    if (pdf.numPages > 100) { pdf.destroy(); throw new Error('第一版最多支持 100 页，请拆分文档后再上传。'); }
    doc.pdf = pdf;
    const pages = [];
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        $('busyText').textContent = `正在渲染第 ${i} / ${pdf.numPages} 页…`;
        const page = await pdf.getPage(i), viewport = page.getViewport({ scale: 96 / 72 });
        const maxPixels = Math.min(1800000, 36000000 / pdf.numPages), ratio = Math.min(1.7, Math.sqrt(maxPixels / (viewport.width * viewport.height)));
        const canvas = document.createElement('canvas'), display = page.getViewport({ scale: viewport.scale * ratio });
        canvas.width = Math.ceil(display.width); canvas.height = Math.ceil(display.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: display }).promise;
        pages.push({ w: viewport.width, h: viewport.height, content: canvas, viewport });
        page.cleanup();
      }
    } catch (error) { pdf.destroy(); throw error; }
    return pages;
  }
  async function prepareDocx(doc) {
    let zip;
    try { zip = await JSZip.loadAsync(doc.bytes); } catch { throw new Error('不是有效的 DOCX 文件，请在 Word 中重新保存。'); }
    if (!zip.file('word/document.xml')) throw new Error('此文件不包含有效的 Word 正文。');
    const unpackedSize = Object.values(zip.files).reduce((s, f) => s + (f._data?.uncompressedSize || 0), 0);
    if (unpackedSize > 120 * 1024 * 1024) throw new Error('文档解压后过大，请压缩图片或拆分文档后重试。');
    doc.xml = await zip.file('word/document.xml').async('string');
    const xml = readXml(doc.xml), paragraphs = [...xml.getElementsByTagNameNS(C.W, 'p')];
    doc.paragraphCount = paragraphs.length;
    const prefix = '_SignTool_' + Math.random().toString(36).slice(2, 9) + '_'; doc.bookmarkPrefix = prefix;
    const bookmarkIds = [...xml.getElementsByTagNameNS(C.W, 'bookmarkStart')].map(n => +n.getAttributeNS(C.W, 'id') || 0);
    let nextBookmark = Math.max(0, ...bookmarkIds) + 1;
    paragraphs.forEach((p, index) => {
      const start = xml.createElementNS(C.W, 'w:bookmarkStart'), end = xml.createElementNS(C.W, 'w:bookmarkEnd');
      const id = String(nextBookmark++); start.setAttributeNS(C.W, 'w:id', id); start.setAttributeNS(C.W, 'w:name', prefix + index); end.setAttributeNS(C.W, 'w:id', id);
      const at = [...p.childNodes].find(n => !(n.namespaceURI === C.W && n.localName === 'pPr')) || null;
      p.insertBefore(start, at); p.insertBefore(end, at);
      // docx-preview 0.3.7 does not paginate a directly specified pageBreakBefore.
      // Add a preview-only explicit break before our bookmark so page anchoring stays correct.
      const props = [...p.children].find(n => n.namespaceURI === C.W && n.localName === 'pPr');
      const breakBefore = props && [...props.children].find(n => n.namespaceURI === C.W && n.localName === 'pageBreakBefore');
      if (index > 0 && breakBefore && !['0', 'false', 'off'].includes(breakBefore.getAttributeNS(C.W, 'val'))) {
        const run = xml.createElementNS(C.W, 'w:r'), br = xml.createElementNS(C.W, 'w:br');
        br.setAttributeNS(C.W, 'w:type', 'page'); run.append(br); p.insertBefore(run, start);
      }
    });
    zip.file('word/document.xml', serialize(xml));
    const previewBytes = await zip.generateAsync({ type: 'uint8array' });
    const stage = $('docxStage'); stage.replaceChildren(); $('docxStyles').replaceChildren();
    await docx.renderAsync(previewBytes, stage, $('docxStyles'), { inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false, renderAltChunks: false, renderComments: false, useBase64URL: true });
    await document.fonts.ready;
    await Promise.all([...stage.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
    const sections = [...stage.querySelectorAll('section.docx')];
    if (!sections.length) throw new Error('Word 预览为空，请另存为 PDF 后重试。');
    if (sections.length > 100) throw new Error('第一版最多支持 100 页，请拆分文档。');
    const pages = sections.map(section => {
      const rect = section.getBoundingClientRect(), css = getComputedStyle(section), expectedHeight = parseFloat(css.minHeight);
      if (expectedHeight > 200 && rect.height > expectedHeight + 20) doc.overflow = true;
      const anchors = [...section.querySelectorAll('[id]')].filter(n => n.id.startsWith(prefix)).map(n => {
        const r = n.getBoundingClientRect(), p = n.closest('p'), pr = p.getBoundingClientRect(), td = p.closest('td');
        const cr = td && td.getBoundingClientRect();
        return { paragraph: +n.id.slice(prefix.length), y: pr.top - rect.top, x: r.left - rect.left,
          left: pr.left - rect.left, w: pr.width, h: pr.height,
          cell: td ? { key: [...section.querySelectorAll('td')].indexOf(td), x: cr.left - rect.left,
            y: cr.top - rect.top, w: cr.width, h: cr.height } : null };
      });
      return { w: rect.width, h: rect.height, content: section, anchors };
    });
    return pages;
  }
  function mountPage(raw, index) {
    const shell = document.createElement('div'); shell.className = 'page-shell';
    const label = document.createElement('span'); label.className = 'page-label'; label.textContent = `第 ${index + 1} 页`;
    const surface = document.createElement('div'); surface.className = 'page-surface'; surface.style.width = raw.w + 'px'; surface.style.height = raw.h + 'px';
    const content = document.createElement('div'); content.className = 'page-content'; content.append(raw.content);
    const overlay = document.createElement('div'); overlay.className = 'page-overlay'; overlay.setAttribute('aria-label', `第 ${index + 1} 页签名放置区域`);
    surface.append(content, overlay); shell.append(label, surface); $('pages').append(shell);
    const page = { ...raw, shell, surface, overlay, index, scale: 1 }; state.pages.push(page);
    overlay.addEventListener('pointerdown', e => pagePointerDown(e, page));
  }
  function applyZoom() {
    const padding = innerWidth <= 650 ? 32 : 64;
    const available = $('pageScroller').clientWidth - padding;
    for (const p of state.pages) {
      p.scale = $('zoomSelect').value === 'fit' ? Math.min(1, Math.max(.2, available / p.w)) : +$('zoomSelect').value;
      p.shell.style.width = p.w * p.scale + 'px'; p.shell.style.height = p.h * p.scale + 'px';
      p.surface.style.transform = `scale(${p.scale})`;
    }
    const widest = Math.max(0, ...state.pages.map(p => p.w * p.scale));
    $('pages').style.width = widest ? Math.max($('pageScroller').clientWidth, widest + padding) + 'px' : '';
  }
  function point(e, page) {
    const r = page.overlay.getBoundingClientRect();
    return { x: C.clamp((e.clientX - r.left) / page.scale, 0, page.w), y: C.clamp((e.clientY - r.top) / page.scale, 0, page.h) };
  }
  function place(box, page) {
    if (!state.png) return;
    const fit = C.fitSignature(box, state.processed.width / state.processed.height);
    record(); const stamp = C.constrainRect({ id: state.nextId++, page: page.index, ...fit }, page.w, page.h);
    state.stamps.push(stamp); state.selected = stamp.id; state.mode = false; state.currentPage = page.index; renderStamps();
    status(`已放置 ${state.stamps.length} 处签名 · 可以拖动或缩放`);
  }
  function pagePointerDown(e, page) {
    if (e.button !== 0 || e.target.closest('.stamp')) return;
    if (!state.mode) { state.selected = null; renderStamps(); return; }
    if (state.doc.type === 'docx' && !page.anchors.length) return toast('这一页没有可用的 Word 段落锚点，请转成 PDF 后签署。');
    e.preventDefault(); const start = point(e, page), draft = document.createElement('div'); draft.className = 'draft-box';
    page.overlay.append(draft); page.overlay.setPointerCapture(e.pointerId);
    function move(ev) { const p = point(ev, page); Object.assign(draft.style, { left: Math.min(start.x, p.x) + 'px', top: Math.min(start.y, p.y) + 'px', width: Math.abs(p.x - start.x) + 'px', height: Math.abs(p.y - start.y) + 'px' }); }
    function cleanup() { draft.remove(); page.overlay.removeEventListener('pointermove', move); page.overlay.removeEventListener('pointerup', up); page.overlay.removeEventListener('pointercancel', cancel); }
    function cancel() { cleanup(); }
    function up(ev) {
      const p = point(ev, page); cleanup();
      const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
      if (w < 5 && h < 5) {
        const width = Math.min(160, page.w * .32), height = width / (state.processed.width / state.processed.height);
        place({ x: start.x - width / 2, y: start.y - height / 2, w: width, h: height }, page);
      } else if (w >= 8 && h >= 5) place({ x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w, h }, page);
      else toast('签名框太窄，请重新框选。');
    }
    page.overlay.addEventListener('pointermove', move); page.overlay.addEventListener('pointerup', up); page.overlay.addEventListener('pointercancel', cancel);
  }
  function renderStamps() {
    state.pages.forEach(p => p.overlay.querySelectorAll('.stamp').forEach(n => n.remove()));
    for (let i = 0; i < state.stamps.length; i++) {
      const s = state.stamps[i], page = state.pages[s.page]; if (!page) continue;
      const el = document.createElement('div'); el.className = 'stamp' + (s.id === state.selected ? ' selected' : ''); el.dataset.id = s.id;
      el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-label', `签名 ${i + 1}，第 ${s.page + 1} 页。方向键微调，Delete 删除。`);
      setStampStyle(el, s);
      const img = document.createElement('img'); img.src = state.png || ''; img.alt = '签名图片'; img.draggable = false; el.append(img);
      if (s.id === state.selected) {
        const handle = document.createElement('button'); handle.className = 'resize-handle'; handle.title = '拖动缩放签名'; handle.setAttribute('aria-label', '拖动缩放签名');
        el.append(handle);
      }
      el.addEventListener('pointerdown', e => stampPointerDown(e, s, el, page));
      el.addEventListener('focus', () => { if (state.selected !== s.id) { state.selected = s.id; renderStamps(); const n = page.overlay.querySelector(`[data-id="${s.id}"]`); n?.focus({ preventScroll: true }); } });
      page.overlay.append(el);
    }
    syncControls();
  }
  function setStampStyle(el, s) { Object.assign(el.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' }); }
  function stampPointerDown(e, stamp, el, page) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); state.mode = false; state.currentPage = page.index;
    const resize = e.target.classList.contains('resize-handle');
    if (state.selected !== stamp.id) { state.selected = stamp.id; renderStamps(); el = page.overlay.querySelector(`[data-id="${stamp.id}"]`); }
    const begin = point(e, page), original = { ...stamp }; let changed = false;
    page.overlay.setPointerCapture(e.pointerId);
    function move(ev) {
      const p = point(ev, page), dx = p.x - begin.x, dy = p.y - begin.y;
      if (!changed && Math.abs(dx) + Math.abs(dy) < .5) return;
      if (!changed) { record(); changed = true; }
      if (resize) {
        const ratio = original.w / original.h;
        const projection = (dx + dy / ratio) / (1 + 1 / ratio ** 2);
        const maxW = Math.min(page.w - original.x, (page.h - original.y) * ratio);
        stamp.w = C.clamp(original.w + projection, Math.min(12, maxW), maxW); stamp.h = stamp.w / ratio;
      } else Object.assign(stamp, C.constrainRect({ ...stamp, x: original.x + dx, y: original.y + dy }, page.w, page.h));
      setStampStyle(el, stamp);
    }
    function cleanup() { page.overlay.removeEventListener('pointermove', move); page.overlay.removeEventListener('pointerup', up); page.overlay.removeEventListener('pointercancel', cancel); }
    function up() { cleanup(); renderStamps(); }
    function cancel() { if (changed) { Object.assign(stamp, original); state.history.pop(); } cleanup(); renderStamps(); }
    page.overlay.addEventListener('pointermove', move); page.overlay.addEventListener('pointerup', up); page.overlay.addEventListener('pointercancel', cancel);
  }
  function deleteSelected() { if (state.selected == null) return; record(); state.stamps = state.stamps.filter(s => s.id !== state.selected); state.selected = null; renderStamps(); status('已删除签名。可以撤销，或重新放置。'); }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function exportFile() {
    if (!state.png || !state.stamps.length || !state.doc) return;
    await busy('正在生成签署文件…', async () => {
      // Flush a pending slider change before capturing the pixels used in the export.
      clearTimeout(updateTimer); processSignature();
      if (!state.png) throw new Error('签名完全透明，请调整图片参数。');
      const result = state.doc.type === 'pdf' ? await exportPdf() : await exportDocx();
      const ext = state.doc.type, filename = state.doc.name.replace(/\.(pdf|docx)$/i, '') + '_signed.' + ext;
      download(new Blob([result], { type: ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), filename);
      status(`已导出 ${state.stamps.length} 处签名 · ${filename}`); toast('签署文件已生成，已开始下载。');
    });
  }
  async function exportPdf() {
    let pdf;
    try { pdf = await PDFLib.PDFDocument.load(state.doc.bytes.slice()); }
    catch { throw new Error('此 PDF 无法安全写入，请另存为普通 PDF 后重试。'); }
    const png = await pdf.embedPng(state.png);
    for (const s of state.stamps) {
      const spec = C.pdfPlacement(state.pages[s.page].viewport, s);
      pdf.getPage(s.page).drawImage(png, { x: spec.x, y: spec.y, width: spec.width, height: spec.height, rotate: PDFLib.degrees(spec.rotation) });
    }
    return await pdf.save();
  }
  function anchorForStamp(s) {
    const page = state.pages[s.page];
    if (!page.anchors.length) throw new Error(`第 ${s.page + 1} 页没有段落锚点，请先转为 PDF。`);
    return C.wordAnchor(s, page.anchors);
  }
  async function exportDocx() {
    if (state.doc.overflow) throw new Error('此 Word 缺少可靠分页信息，请先导出 PDF。');
    const zip = await JSZip.loadAsync(state.doc.bytes), xml = readXml(state.doc.xml);
    const paragraphs = [...xml.getElementsByTagNameNS(C.W, 'p')];
    const relPath = 'word/_rels/document.xml.rels', packageNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const rels = readXml(zip.file(relPath) ? await zip.file(relPath).async('string') : `<Relationships xmlns="${packageNS}"/>`);
    const existing = [...rels.getElementsByTagNameNS(packageNS, 'Relationship')].map(n => n.getAttribute('Id'));
    let n = 1; while (existing.includes('rIdSignTool' + n)) n++;
    const rid = 'rIdSignTool' + n;
    let filename = 'signature_tool_' + n + '.png';
    while (zip.file('word/media/' + filename)) filename = 'signature_tool_' + (++n) + '.png';
    zip.file('word/media/' + filename, state.png.split(',')[1], { base64: true });
    const rel = rels.createElementNS(packageNS, 'Relationship'); rel.setAttribute('Id', rid); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'); rel.setAttribute('Target', 'media/' + filename); rels.documentElement.append(rel);
    // Scan every story part so document-wide drawing IDs cannot collide with existing headers/footers.
    let id = 1;
    for (const path of Object.keys(zip.files).filter(p => /^word\/.*\.xml$/.test(p))) {
      const text = await zip.file(path).async('string');
      for (const m of text.matchAll(/<(?:\w+:)?docPr\b[^>]*\bid=["'](\d+)["']/g)) id = Math.max(id, +m[1] + 1);
    }
    for (const s of state.stamps) {
      const anchor = anchorForStamp(s), target = paragraphs[anchor.paragraph];
      if (!target) throw new Error('无法匹配 Word 段落，未生成文件。');
      const drawing = readXml(C.drawingXML({ ...s, ...anchor, id: id++, rid })).documentElement;
      // Match the preview bookmark at paragraph start, not the last text run.
      const at = [...target.childNodes].find(n => !(n.namespaceURI === C.W && n.localName === 'pPr')) || null;
      target.insertBefore(xml.importNode(drawing, true), at);
    }
    const types = readXml(await zip.file('[Content_Types].xml').async('string'));
    const typeNS = 'http://schemas.openxmlformats.org/package/2006/content-types';
    if (![...types.getElementsByTagNameNS(typeNS, 'Default')].some(n => n.getAttribute('Extension').toLowerCase() === 'png')) {
      const node = types.createElementNS(typeNS, 'Default'); node.setAttribute('Extension', 'png'); node.setAttribute('ContentType', 'image/png'); types.documentElement.append(node);
    }
    zip.file('word/document.xml', serialize(xml)); zip.file(relPath, serialize(rels)); zip.file('[Content_Types].xml', serialize(types));
    return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  $('documentInput').addEventListener('change', e => { loadDocument(e.target.files[0]); e.target.value = ''; });
  $('signatureInput').addEventListener('change', e => { loadSignature(e.target.files[0]); e.target.value = ''; });
  for (const [id, handler, input] of [['documentDrop', loadDocument, 'documentInput'], ['signatureDrop', loadSignature, 'signatureInput']]) {
    const zone = $(id);
    zone.addEventListener('keydown', e => { if (e.target === zone && ['Enter',' '].includes(e.key)) { e.preventDefault(); $(input).click(); } });
    for (const name of ['dragenter', 'dragover']) zone.addEventListener(name, e => { e.preventDefault(); zone.classList.add('drag-over'); });
    for (const name of ['dragleave', 'drop']) zone.addEventListener(name, e => { e.preventDefault(); zone.classList.remove('drag-over'); });
    zone.addEventListener('drop', e => { if (!state.busy) handler(e.dataTransfer.files[0]); });
  }
  for (const id of ['sharpness', 'brightness', 'contrast']) $(id).addEventListener('input', () => {
    $(id + 'Value').textContent = $(id).value + '%'; clearTimeout(updateTimer); updateTimer = setTimeout(processSignature, 70);
  });
  $('resetSettingsBtn').onclick = () => { $('sharpness').value = 100; $('brightness').value = 50; $('contrast').value = 100; processSignature(); };
  $('placeBtn').onclick = () => setMode(!state.mode);
  $('undoBtn').onclick = undo; $('deleteBtn').onclick = deleteSelected;
  $('exportBtn').onclick = exportFile; $('zoomSelect').onchange = applyZoom;
  $('prevPage').onclick = () => scrollToPage(state.currentPage - 1); $('nextPage').onclick = () => scrollToPage(state.currentPage + 1);
  function scrollToPage(index) { if (!state.pages[index]) return; state.currentPage = index; syncControls(); state.pages[index].shell.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  let scrolling = false;
  $('pageScroller').addEventListener('scroll', () => {
    if (scrolling) return; scrolling = true;
    requestAnimationFrame(() => {
      scrolling = false; if (!state.pages.length) return;
      const top = $('pageScroller').getBoundingClientRect().top + 100;
      let nearest = 0, distance = Infinity;
      state.pages.forEach((p, i) => { const rect = p.shell.getBoundingClientRect(); const d = rect.top <= top && rect.bottom > top ? 0 : Math.min(Math.abs(rect.top - top), Math.abs(rect.bottom - top)); if (d < distance) { nearest = i; distance = d; } });
      if (nearest !== state.currentPage) { state.currentPage = nearest; syncControls(); }
    });
  });
  window.addEventListener('resize', applyZoom);
  document.addEventListener('keydown', e => {
    if (state.busy || e.target.closest('input,textarea,select,summary')) return;
    if (e.key === 'Escape') { setMode(false); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (state.selected != null) { e.preventDefault(); deleteSelected(); } return; }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const s = state.stamps.find(s => s.id === state.selected); if (!s) return;
    e.preventDefault(); record(); const delta = e.shiftKey ? 10 : 1, p = state.pages[s.page];
    Object.assign(s, C.constrainRect({ ...s, x: s.x + (e.key === 'ArrowRight' ? delta : e.key === 'ArrowLeft' ? -delta : 0), y: s.y + (e.key === 'ArrowDown' ? delta : e.key === 'ArrowUp' ? -delta : 0) }, p.w, p.h)); renderStamps();
  });
  // A fake-worker handler is bundled on the main thread for reliable file:// operation.
  // No network worker, analytics, upload endpoint, or browser persistence is used.
  syncControls();
})();
