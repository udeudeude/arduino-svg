'use strict';
/* A restrained, source-attributed editorial plate around the original, editable
 * circuit drawing. Does not alter artwork, pads, wires, or diagram metadata. */
globalThis.CircuitPlate = (() => {
  const n = value => Math.round(value * 100) / 100;
  const text = (x, y, value, size, color, weight = 400, extra = {}) => ({
    tag: 'text',
    attrs: { x: n(x), y: n(y), 'font-family': 'system-ui,Arial,sans-serif',
      'font-size': size, 'font-weight': weight, fill: color, ...extra },
    text: String(value)
  });
  const line = (x1, y1, x2, y2, color, width = 1) => ({
    tag: 'line',
    attrs: { x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2),
      stroke: color, 'stroke-width': width }
  });
  const rect = (x, y, width, height, fill) => ({
    tag: 'rect', attrs: { x: n(x), y: n(y), width: n(width), height: n(height), fill }
  });
  function wrap(value, maxChars) {
    const words = String(value).split(/\s+/).filter(Boolean);
    const result = [];
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars && current) {
        result.push(current); current = '';
      }
      if (word.length > maxChars) {
        if (current) { result.push(current); current = ''; }
        for (let i = 0; i < word.length; i += maxChars)
          result.push(word.slice(i, i + maxChars));
      } else current += (current ? ' ' : '') + word;
    }
    if (current) result.push(current);
    return result;
  }
  function credits(diagram, registry) {
    const names = new Map();
    for (const part of diagram.components) {
      const asset = registry.components[part.type].artwork || {};
      const by = asset.author || asset.source || 'Source not recorded';
      const license = asset.license || 'License not recorded';
      const key = by + '\u0000' + license;
      if (!names.has(key)) names.set(key, { by, license, types: new Set() });
      names.get(key).types.add(part.type);
    }
    return [...names.values()].sort((a, b) => {
      const external = a => a.license === 'CC0-1.0' ? 1 : 0;
      return external(a) - external(b) || a.by.localeCompare(b.by);
    }).map(asset => asset.by + ' / ' + asset.license +
      ' / ' + asset.types.size + (asset.types.size === 1 ? ' component' : ' components'));
  }
  function layout(bounds, diagram, registry) {
    if (!bounds || !['x', 'y', 'w', 'h'].every(key => Number.isFinite(bounds[key])) ||
        bounds.w < 240 || bounds.h < 150 ||
        !Array.isArray(diagram?.components) || !Array.isArray(diagram?.connections))
      throw Error('Invalid drawing bounds or diagram for publication plate');
    const left = bounds.x + 18, right = bounds.x + bounds.w - 18;
    const top = bounds.y - 116;
    const after = bounds.y + bounds.h;
    const contentWidth = bounds.w - 36;
    const lines = (credits(diagram, registry).length
      ? credits(diagram, registry) : ['No components in this document'])
      .flatMap(s => wrap(s, Math.max(24, Math.floor(contentWidth / 6.4))));
    const caution = wrap('Illustrative vector diagram. Verify electrical ratings and physical pinouts.',
      Math.max(24, Math.floor(contentWidth / 6.4)));
    const footerHeight = 112 + lines.length * 16 + caution.length * 14;
    const page = { x: bounds.x - 20, y: top, w: bounds.w + 40,
      h: 116 + bounds.h + footerHeight };
    const art = [];
    // A continuous matte unifies the title, illustration and credit block.
    art.push(rect(page.x, page.y, page.w, page.h, '#f5f4ef'));
    art.push(rect(page.x, page.y, 5, page.h, '#1a625e'));
    art.push(text(left, top + 25, 'CIRCUIT ATLAS   /   VECTOR PLATE', 10, '#1a625e', 750,
      {'letter-spacing': 1.25}));
    art.push(text(left, top + 70, 'CIRCUIT STUDY', 27, '#172f39', 760,
      {'letter-spacing': -0.45}));
    const count = diagram.components.length + ' components  /  ' +
      diagram.connections.length + ' connections';
    art.push(text(left, top + 93, count, 11, '#5c7177', 500));
    art.push(line(left, bounds.y - 13, right, bounds.y - 13, '#84a7a0', 1.4));
    // Subtle registration ticks demarcate the actual diagram, not invented geometry.
    for (const x of [left, right]) {
      art.push(line(x, bounds.y - 20, x, bounds.y - 8, '#84a7a0'));
      art.push(line(x, after + 8, x, after + 20, '#84a7a0'));
    }
    art.push(line(left, after + 15, right, after + 15, '#84a7a0', 1.4));
    art.push(text(left, after + 39, 'ARTWORK & RIGHTS', 10, '#1a625e', 750,
      {'letter-spacing': 1.25}));
    lines.forEach((caption, index) =>
      art.push(text(left, after + 60 + index * 16, caption, 10.5, '#344f57')));
    const noteTop = after + 68 + lines.length * 16;
    art.push(line(left, noteTop, right, noteTop, '#c0cec9', 0.9));
    caution.forEach((caption, index) =>
      art.push(text(left, noteTop + 18 + index * 14, caption, 9.5, '#62757a')));
    art.push(text(left, page.y + page.h - 12, 'SELF-CONTAINED  /  REOPENABLE  /  EDITABLE SVG',
      9, '#5f7779', 650, {'letter-spacing': 0.5}));
    return { page, art, diagramBounds: { ...bounds }, creditLines: lines };
  }
  return { layout, credits, wrap };
})();
