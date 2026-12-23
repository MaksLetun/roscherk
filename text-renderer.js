const families = {
  script: { family: 'RoscherkScript', file: '/fonts/BadScript-Regular.ttf' },
  handwritten: { family: 'RoscherkHand', file: '/fonts/Caveat.ttf' },
  plain: { family: 'Arial, sans-serif' },
  italic: { family: 'Georgia, serif', italic: true },
};
const loaded = new Map();
async function loadStyle(style) {
  const entry = families[style];
  if (!entry) throw new Error('Выберите стиль текста.');
  if (entry.file && !loaded.has(style)) {
    const loading = new FontFace(entry.family, `url("${entry.file}")`).load()
      .then(face => { document.fonts.add(face); return face; })
      .catch(() => { loaded.delete(style); throw new Error('Не удалось загрузить рукописный шрифт. Обновите страницу.'); });
    loaded.set(style, loading);
  }
  if (entry.file) await loaded.get(style);
  return entry;
}
export async function renderText({ text, style, fontSize, color, stroke = 'thin', ink = 82 }, maxWidth = 480) {
  if (!text.trim()) throw new Error('Сначала введите текст.');
  if (text.length > 2000) throw new Error('В одном блоке можно добавить до 2000 символов.');
  const face = await loadStyle(style);
  const size = Number(fontSize);
  if (!Number.isFinite(size) || size < 8 || size > 60) throw new Error('Размер текста — от 8 до 60 пт.');
  const font = `${face.italic ? 'italic ' : ''}${size}px ${face.family}`;
  const scratch = document.createElement('canvas').getContext('2d'); scratch.font = font;
  const padding = size * .5, available = Math.max(size * 2, maxWidth - padding * 2);
  const lines = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const char of paragraph) {
      if (line && scratch.measureText(line + char).width > available) {
        const lastSpace = line.lastIndexOf(' ');
        if (lastSpace > 0) { lines.push(line.slice(0, lastSpace)); line = line.slice(lastSpace + 1) + char; }
        else { lines.push(line); line = char; }
      } else line += char;
    }
    lines.push(line);
  }
  const metrics = lines.map(line => scratch.measureText(line || ' '));
  const ascent = Math.max(size, ...metrics.map(m => m.actualBoundingBoxAscent || 0));
  const descent = Math.max(size * .35, ...metrics.map(m => m.actualBoundingBoxDescent || 0));
  const lineHeight = Math.max(size * 1.65, ascent + descent);
  const width = Math.ceil(Math.max(size, ...metrics.map(m => Math.max(m.width, m.actualBoundingBoxRight || 0))) + padding * 2);
  const height = Math.ceil(padding * 2 + ascent + descent + (lines.length - 1) * lineHeight);
  if (height > 2200) throw new Error('Текст слишком длинный. Разделите его на несколько блоков.');
  const canvas = document.createElement('canvas'); const scale = 4;
  canvas.width = width * scale; canvas.height = height * scale;
  const ctx = canvas.getContext('2d'); ctx.scale(scale, scale); ctx.font = font; ctx.fillStyle = color;
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], padding, padding + ascent + i * lineHeight);
  // Work at 4x resolution so thinning changes the stroke rather than just its colour.
  // Interpolate with a one-pixel alpha erosion to retain antialiased hairlines.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const original = new Uint8ClampedArray(pixels.data);
  const amount = style === 'script' || style === 'handwritten' ? ({ thin: .55, regular: .15, original: 0 }[stroke] ?? .55) : 0;
  const opacity = Math.max(.45, Math.min(1, Number(ink) / 100 || .82));
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4 + 3, alpha = original[i];
      if (!alpha) continue;
      const neighbours = [alpha];
      if (x > 0) neighbours.push(original[i - 4]);
      if (x + 1 < canvas.width) neighbours.push(original[i + 4]);
      if (y > 0) neighbours.push(original[i - canvas.width * 4]);
      if (y + 1 < canvas.height) neighbours.push(original[i + canvas.width * 4]);
      const thinned = alpha + (Math.min(...neighbours) - alpha) * amount;
      // Small, smooth pressure variation avoids solid uniform marker-like strokes.
      const pressure = amount ? .97 + .03 * Math.sin(x / (size * scale * .8) + y / (size * scale * 1.7)) : 1;
      pixels.data[i] = Math.round(thinned * opacity * pressure);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return { image: canvas.toDataURL('image/png'), width, height, ratio: width / height };
}
