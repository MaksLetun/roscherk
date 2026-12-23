import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, degrees } from 'pdf-lib';
import { placementOptions } from './geometry.js';
import { renderText } from './text-renderer.js';
import { cleanInk } from './image-cleanup.js';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const $ = id => document.getElementById(id);
let bytes, pdf, filename, signature, sourceImage, pageNumber = 1, marks = [], selected, viewport, rendering = false;
let imageCrop = null, pendingCrop = null;
let textBusy = false, previewVersion = 0, previewReady = false;
let editorTarget = null, nextMarkId = 0;
const message = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
function controls() {
  $('add').disabled = !pdf || !signature || rendering || textBusy;
  $('cropImage').disabled = !sourceImage || rendering || textBusy;
  $('updateImage').disabled = !selected || selected.type === 'text' || !signature || rendering || textBusy;
  $('download').disabled = !marks.length || rendering || textBusy;
  $('prev').disabled = !pdf || pageNumber === 1 || rendering || textBusy;
  $('next').disabled = !pdf || pageNumber === pdf.numPages || rendering || textBusy;
  $('size').disabled = !selected || selected.type === 'text' || rendering || textBusy;
  $('remove').disabled = !selected || rendering || textBusy;
  $('deleteSelected').disabled = !selected || rendering || textBusy;
  $('editSelected').disabled = selected?.type !== 'text' || rendering || textBusy;
  $('newText').disabled = rendering || textBusy;
  document.querySelectorAll('[data-element-action]').forEach(button => { button.disabled = rendering || textBusy; });
  $('addText').disabled = !pdf || !previewReady || rendering || textBusy;
  $('updateText').disabled = !selected || selected.type !== 'text' || !previewReady || rendering || textBusy;
  $('textEditorState').textContent = selected?.type === 'text' ? `Редактирование текста ${marks.indexOf(selected) + 1}` : 'Новый текст';
  $('addText').textContent = selected?.type === 'text' ? '＋ Добавить ещё один текст' : '＋ Добавить текст на страницу';
  $('selectionLabel').textContent = selected ? markLabel(selected) : 'Нажмите элемент на странице или выберите его в списке';
  const textCount = marks.filter(mark => mark.type === 'text').length;
  $('count').textContent = textCount ? `${marks.length - textCount} подп. · ${textCount} текст.` : `${marks.length} подп. в документе`;
  if (selected && selected.type !== 'text') { $('size').value = Math.round(selected.w * 100); $('sizeLabel').value = `${Math.round(selected.w * 100)}%`; }
}
function drawMarks() {
  $('overlays').replaceChildren();
  for (const mark of marks.filter(m => m.page === pageNumber)) {
    mark.id ||= String(++nextMarkId);
    const el = document.createElement('div'); el.className = `placed${selected === mark ? ' selected' : ''}`;
    Object.assign(el.style, { left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.w * 100}%`, height: `${mark.h * 100}%` });
    const img = new Image(); img.src = mark.image; img.alt = mark.type === 'text' ? mark.text : 'Подпись. Перетащите для размещения'; el.append(img); el.tabIndex = 0;
    el.dataset.type = mark.type || 'image';
    el.dataset.id = mark.id;
    el.setAttribute('aria-label', mark.type === 'text' ? `Текст: ${mark.text}` : 'Подпись или печать');
    el.onfocus = () => selectMark(mark, el);
    el.onkeydown = e => { if (e.target === el && e.key === 'Enter' && mark.type === 'text') { e.preventDefault(); editMark(mark); } };
    el.ondblclick = () => { if (mark.type === 'text') editMark(mark); };
    const actions = document.createElement('div'); actions.className = 'mark-actions';
    if (mark.y < .06) actions.classList.add('below');
    if (mark.type === 'text') actions.append(actionButton('Редактировать выбранный текст', 'Изменить', () => editMark(mark)));
    actions.append(actionButton('Удалить выбранный элемент', '✕', () => removeMark(mark)));
    el.append(actions);
    el.onpointerdown = e => {
      if (rendering || textBusy || e.target.closest('button')) return;
      e.preventDefault(); selectMark(mark, el);
      el.focus({preventScroll:true});
      el.setPointerCapture(e.pointerId);
      const rect = $('page').getBoundingClientRect(), startX = e.clientX, startY = e.clientY, x = mark.x, y = mark.y;
      el.onpointermove = move => { mark.x = Math.max(0, Math.min(1 - mark.w, x + (move.clientX - startX) / rect.width)); mark.y = Math.max(0, Math.min(1 - mark.h, y + (move.clientY - startY) / rect.height)); el.style.left = `${mark.x * 100}%`; el.style.top = `${mark.y * 100}%`; };
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
    };
    $('overlays').append(el);
  }
  drawElementList();
  controls();
}
function markLabel(mark) {
  const number = marks.indexOf(mark) + 1;
  return mark.type === 'text' ? `${number}. Текст: ${mark.text.replace(/\s+/g,' ').slice(0,55)}` : `${number}. Подпись / печать`;
}
function actionButton(label, text, action) {
  const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
  button.setAttribute('aria-label', label); button.title = label; button.dataset.elementAction = '';
  button.onpointerdown = event => event.stopPropagation();
  button.onclick = event => { event.stopPropagation(); if (!rendering && !textBusy) action(); };
  return button;
}
function drawElementList() {
  const list = $('elementList'), pageMarks = marks.filter(mark => mark.page === pageNumber);
  list.replaceChildren(); $('elementCount').textContent = String(pageMarks.length);
  if (!pageMarks.length) { const empty = document.createElement('p'); empty.className = 'hint'; empty.textContent = 'Пока нет добавленных элементов.'; list.append(empty); }
  for (const mark of pageMarks) {
    const number = marks.indexOf(mark) + 1, row = document.createElement('div'); row.className = 'element-row'; row.dataset.id = mark.id;
    row.classList.toggle('selected', selected === mark);
    const pick = actionButton(`Выбрать элемент ${number}`, markLabel(mark), () => {
      const el = [...$('overlays').children].find(node => node.dataset.id === mark.id);
      selectMark(mark, el); el?.scrollIntoView({block:'nearest',inline:'nearest'});
    });
    pick.className = 'element-pick'; row.append(pick);
    if (mark.type === 'text') row.append(actionButton(`Изменить текст ${number}`, 'Изменить', () => editMark(mark)));
    const remove = actionButton(`Удалить элемент ${number}`, '✕', () => removeMark(mark)); remove.className = 'element-delete'; row.append(remove);
    list.append(row);
  }
}
function syncSelection() {
  document.querySelectorAll('.placed, .element-row').forEach(node => node.classList.toggle('selected', node.dataset.id === selected?.id));
  controls();
}
function editMark(mark) {
  if (rendering || textBusy || mark.type !== 'text') return;
  const el = [...$('overlays').children].find(node => node.dataset.id === mark.id);
  selectMark(mark, el);
  $('textTitle').scrollIntoView({block:'start',behavior:'smooth'});
  $('textInput').focus({preventScroll:true});
}
async function render() {
  rendering = true; controls();
  try {
    const page = await pdf.getPage(pageNumber); viewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1600 / viewport.width); const display = page.getViewport({ scale });
    const canvas = $('canvas'); canvas.width = display.width; canvas.height = display.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: display }).promise;
    $('page').style.maxWidth = `${viewport.width}px`;
    $('pageLabel').textContent = `СТРАНИЦА ${pageNumber} ИЗ ${pdf.numPages}`;
    $('empty').hidden = true; $('pageScroll').hidden = false; drawMarks(); void updateTextPreview();
  } finally { rendering = false; controls(); }
}
async function loadPdf(file) {
  if (!file || rendering || textBusy) return;
  if (file.size > 50 * 1024 * 1024) return message('PDF должен быть меньше 50 МБ.', true);
  rendering = true; controls(); message('Открываю PDF…');
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    // Reject protected files; this service only edits ordinary, unprotected PDFs.
    const check = await PDFDocument.load(data);
    if (check.isEncrypted) throw new Error('protected');
    const next = await pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, cMapUrl: '/pdf-assets/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf-assets/standard_fonts/', wasmUrl: '/pdf-assets/wasm/' }).promise;
    const previous = pdf; pdf = next; bytes = data; filename = file.name; pageNumber = 1; marks = []; selected = null; editorTarget = null;
    $('filename').textContent = filename; if (previous) await previous.destroy();
    await render(); message('Документ открыт. Добавьте подпись и перетащите её в нужное место.');
  } catch (error) { message(/encrypt|password|protected/i.test(error.message) ? 'PDF защищён. Выберите обычный PDF без защиты.' : 'Не удалось открыть PDF. Проверьте, что файл не повреждён.', true); }
  finally { rendering = false; controls(); $('pdfInput').value = ''; }
}
$('pdfInput').onchange = e => loadPdf(e.target.files[0]);
for (const event of ['dragover', 'dragleave', 'drop']) $('pdfDrop').addEventListener(event, e => { e.preventDefault(); $('pdfDrop').classList.toggle('drag', event === 'dragover'); if (event === 'drop') loadPdf(e.dataTransfer.files[0]); });
function processSignature() {
  if (!sourceImage) return;
  const crop = imageCrop || {x:0,y:0,w:1,h:1};
  const sw = sourceImage.width * crop.w, sh = sourceImage.height * crop.h;
  const canvas = document.createElement('canvas'); const scale = Math.min(1, 1800 / Math.max(sw, sh));
  canvas.width = Math.max(1, Math.round(sw * scale)); canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d'); ctx.drawImage(sourceImage, sourceImage.width*crop.x, sourceImage.height*crop.y, sw, sh, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let cleanup;
  $('cleanupSettings').hidden = !$('removeWhite').checked;
  $('cleanupLabel').value = `${$('cleanupStrength').value}%`;
  if ($('removeWhite').checked) cleanup = cleanInk(pixels, {mode:$('cleanupMode').value, strength:Number($('cleanupStrength').value)});
  ctx.putImageData(pixels, 0, 0);
  let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) if (pixels.data[(y * canvas.width + x) * 4 + 3] > 15) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  if (right < left) { signature = null; $('signaturePreview').hidden = true; controls(); return message('Чернила не найдены. Уменьшите очистку, смените режим или выберите другую область фото.', true); }
  const cropped = document.createElement('canvas'); cropped.width = right - left + 1; cropped.height = bottom - top + 1;
  cropped.getContext('2d').drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  signature = { image: cropped.toDataURL('image/png'), ratio: cropped.width / cropped.height };
  $('signaturePreview').src = signature.image; $('signaturePreview').hidden = false; controls();
  message($('removeWhite').checked ? `Фон подписи удалён. ${cleanup.mode === 'blue' ? 'Режим синих / фиолетовых чернил.' : cleanup.mode === 'transparent' ? 'PNG уже прозрачный.' : 'Оставлены тёмные чернила. Чёрный печатный текст нужно исключить выбором области.'}` : 'Подпись загружена с исходным фоном.');
}
$('signatureInput').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024 || !['image/png','image/jpeg'].includes(file.type)) throw new Error('Нужна картинка PNG или JPG до 10 МБ.');
    const bitmap = await createImageBitmap(file); if (sourceImage) sourceImage.close(); sourceImage = bitmap; imageCrop = null; $('removeWhite').checked = true; processSignature();
  } catch (error) { message(error.message || 'Не удалось открыть картинку.', true); }
  e.target.value = '';
};
$('removeWhite').onchange = processSignature;
$('cleanupMode').onchange = processSignature;
$('cleanupStrength').oninput = processSignature;
$('add').onclick = () => {
  let w = .25, h = w * viewport.width / (signature.ratio * viewport.height);
  if (h > .7) { w *= .7 / h; h = .7; }
  selected = { page: pageNumber, x: .5 - w/2, y: .65 - h/2, w, h, image: signature.image, ratio: signature.ratio }; marks.push(selected); drawMarks();
  message('Перетащите подпись в нужное место. Для ещё одной нажмите «Добавить на страницу».');
};
$('size').oninput = e => { if (!selected || selected.type === 'text') return; selected.w = Number(e.target.value) / 100; selected.h = selected.w * viewport.width / (selected.ratio * viewport.height); if (selected.h > .95) { selected.w *= .95 / selected.h; selected.h = .95; } selected.x = Math.min(selected.x, 1-selected.w); selected.y = Math.min(selected.y, 1-selected.h); drawMarks(); };
function removeMark(mark) {
  if (!mark || rendering || textBusy) return;
  marks = marks.filter(item => item !== mark);
  if (selected === mark) selected = null;
  if (editorTarget === mark) editorTarget = null;
  drawMarks(); message('Элемент удалён. Остальные элементы сохранены.');
}
function removeSelected() { removeMark(selected); }
$('remove').onclick = removeSelected;
$('deleteSelected').onclick = removeSelected;
$('editSelected').onclick = () => { if (selected) editMark(selected); };
async function navigate(delta) { if (rendering || textBusy) return; pageNumber += delta; selected = null; editorTarget = null; try { await render(); } catch { message('Не удалось показать страницу.', true); } }
$('prev').onclick = () => navigate(-1); $('next').onclick = () => navigate(1);
$('download').onclick = async () => {
  rendering = true; controls(); message('Собираю подписанный документ…');
  try {
    const doc = await PDFDocument.load(bytes); const images = new Map();
    for (const mark of marks) {
      if (!images.has(mark.image)) images.set(mark.image, await doc.embedPng(mark.image));
      const page = doc.getPage(mark.page - 1), view = (await pdf.getPage(mark.page)).getViewport({ scale: 1 });
      const opts = placementOptions(mark, view); page.drawImage(images.get(mark.image), { ...opts, rotate: degrees(view.rotation) });
    }
    const result = await doc.save(); const url = URL.createObjectURL(new Blob([result], { type: 'application/pdf' }));
    const link = document.createElement('a'); link.href = url; link.download = filename.replace(/\.pdf$/i, '') + ' — подписано.pdf'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    message('Готово! Подписанный PDF скачан.');
  } catch { message('Не удалось сохранить документ. Попробуйте другой PDF.', true); }
  finally { rendering = false; controls(); }
};
function textSettings() {
  return { text: $('textInput').value, style: $('textStyle').value, fontSize: Number($('textFontSize').value), color: $('textColor').value, stroke: $('textStroke').value, ink: Number($('textInk').value) };
}
function selectMark(mark, element) {
  if (rendering || textBusy) return;
  selected = mark;
  if (mark.type === 'text' && editorTarget !== mark) {
    editorTarget = mark;
    $('textInput').value = mark.text; $('textStyle').value = mark.style;
    $('textFontSize').value = mark.fontSize; $('textColor').value = mark.color;
    $('textStroke').value = mark.stroke || 'thin'; $('textInk').value = mark.ink ?? 82;
    void updateTextPreview();
  } else if (mark.type !== 'text') editorTarget = null;
  syncSelection();
}
function startNewText() {
  if (rendering || textBusy) return;
  selected = null; editorTarget = null; $('textInput').value = '';
  syncSelection(); void updateTextPreview();
  $('textTitle').scrollIntoView({block:'start',behavior:'smooth'});
  $('textInput').focus({preventScroll:true});
  message('Введите новый текст и нажмите «Добавить текст на страницу».');
}
$('newText').onclick = startNewText;
$('overlays').onpointerdown = event => {
  if (event.target !== $('overlays') || rendering || textBusy) return;
  selected = null; editorTarget = null; syncSelection();
};
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || rendering || textBusy || $('cropDialog').open) return;
  if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected) { event.preventDefault(); removeSelected(); }
  if (event.key === 'Escape') { selected = null; editorTarget = null; syncSelection(); }
});
async function updateTextPreview() {
  const version = ++previewVersion; previewReady = false; controls();
  const settings = textSettings();
  $('inkLabel').value = `${settings.ink}%`;
  $('textStroke').disabled = !['script', 'handwritten'].includes(settings.style);
  if (!settings.text.trim()) {
    $('textPreview').hidden = true; $('textPlaceholder').hidden = false;
    $('textPlaceholder').textContent = 'Здесь появится ваш текст'; return;
  }
  try {
    const result = await renderText(settings, viewport ? viewport.width * .85 : 450);
    if (version !== previewVersion) return;
    $('textPreview').src = result.image; $('textPreview').hidden = false; $('textPlaceholder').hidden = true;
    previewReady = true;
  } catch (error) {
    if (version !== previewVersion) return;
    $('textPreview').hidden = true; $('textPlaceholder').hidden = false;
    $('textPlaceholder').textContent = error.message;
  }
  controls();
}
for (const id of ['textInput', 'textStyle', 'textFontSize', 'textColor', 'textStroke', 'textInk']) $(id).addEventListener('input', updateTextPreview);
async function placeText(update = false) {
  if (!pdf || rendering || textBusy) return;
  const target = update ? selected : null;
  if (update && target?.type !== 'text') return;
  textBusy = true; controls();
  try {
    const settings = textSettings();
    const result = await renderText(settings, viewport.width * .85);
    const w = result.width / viewport.width, h = result.height / viewport.height;
    if (h > .95) throw new Error('Текст не помещается на страницу. Уменьшите размер или разделите на блоки.');
    const values = { type: 'text', ...settings, image: result.image, ratio: result.ratio, w, h };
    if (target) {
      Object.assign(target, values); target.x = Math.min(target.x, 1 - w); target.y = Math.min(target.y, 1 - h);
      selected = target;
    } else {
      const position = newTextPosition(w, h);
      selected = { ...values, page: pageNumber, ...position };
      marks.push(selected);
    }
    editorTarget = selected;
    drawMarks(); message(target ? 'Изменения выбранного текста сохранены.' : 'Добавлен отдельный текстовый блок. Можно переместить его, изменить или удалить.');
  } catch (error) { message(error.message || 'Не удалось добавить текст.', true); }
  finally { textBusy = false; controls(); }
}
function newTextPosition(w, h) {
  const pageMarks = marks.filter(mark => mark.page === pageNumber);
  for (let i=0;i<36;i++) {
    const x = Math.max(0, Math.min(1-w, (1-w)/2 + Math.floor(i/9)*.025));
    const y = Math.max(0, Math.min(1-h, .18 + (i%9)*.08));
    if (!pageMarks.some(mark => x < mark.x+mark.w+.015 && x+w+.015 > mark.x && y < mark.y+mark.h+.015 && y+h+.015 > mark.y)) return {x,y};
  }
  return {x:Math.min(1-w,.08+(pageMarks.length%5)*.03),y:Math.min(1-h,.15+(pageMarks.length%7)*.09)};
}
$('addText').onclick = () => placeText();
$('updateText').onclick = () => placeText(true);
$('reset').onclick = () => { if (rendering || textBusy) return; location.reload(); };

$('updateImage').onclick = () => {
  if (!selected || selected.type === 'text' || !signature || rendering || textBusy) return;
  selected.image = signature.image; selected.ratio = signature.ratio;
  selected.h = selected.w * viewport.width / (signature.ratio * viewport.height);
  if (selected.h > .95) { selected.w *= .95 / selected.h; selected.h = .95; }
  selected.x = Math.min(selected.x, 1 - selected.w); selected.y = Math.min(selected.y, 1 - selected.h);
  drawMarks(); message('Выбранная картинка обновлена. Скачайте PDF заново.');
};
function showCropSelection() {
  const el = $('cropSelection'); el.hidden = !pendingCrop;
  if (pendingCrop) Object.assign(el.style, {left:`${pendingCrop.x*100}%`,top:`${pendingCrop.y*100}%`,width:`${pendingCrop.w*100}%`,height:`${pendingCrop.h*100}%`});
  $('cropApply').disabled = !pendingCrop || pendingCrop.w < .005 || pendingCrop.h < .005;
}
$('cropImage').onclick = () => {
  if (!sourceImage) return;
  const canvas = $('cropCanvas'), scale = Math.min(1, 900/sourceImage.width, 650/sourceImage.height);
  canvas.width = Math.round(sourceImage.width*scale); canvas.height = Math.round(sourceImage.height*scale);
  canvas.getContext('2d').drawImage(sourceImage,0,0,canvas.width,canvas.height);
  pendingCrop = imageCrop ? {...imageCrop} : null; showCropSelection(); $('cropDialog').showModal();
};
$('cropSurface').onpointerdown = e => {
  e.preventDefault(); const el = $('cropSurface'), rect = el.getBoundingClientRect();
  const point = event => ({x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))});
  const start = point(e); el.setPointerCapture(e.pointerId);
  el.onpointermove = move => {const end=point(move);pendingCrop={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};showCropSelection();};
  el.onpointerup = el.onpointercancel = () => {el.onpointermove=null;};
};
$('cropApply').onclick = () => {if($('cropApply').disabled)return;imageCrop={...pendingCrop};$('cropDialog').close();processSignature();};
$('cropReset').onclick = () => {imageCrop=null;pendingCrop=null;$('cropDialog').close();processSignature();};
