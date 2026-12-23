/* Garments the figure library has no pattern for, cut and painted here: saris, lehengas, kurtas,
   abayas, full skirts, and strips of cloth worn draped. Colours are the wearer's choice. */
import { TOP, TW, TH, SHEET, bodyHalf } from './tailor.js';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/* half widths by height, from a few given points */
const shape = (hem, pts) => Float32Array.from({ length: 64 }, (_, i) => { const y = TOP + (hem - TOP) * i / 63; let w = pts[0][1]; for (let k = 1; k < pts.length; k++) { const [a, p] = pts[k - 1], [b, q] = pts[k]; if (y <= a) w = p + (q - p) * cl((a - y) / (a - b)); } return Math.max(w, bodyHalf(y) * (y > 0.6 ? 1.02 : 0.8)); });
const flower = (g, x, y, r) => { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.45, r * 0.22, a, 0, 7); g.fill(); } }, drop = (g, x, y, r) => { g.beginPath(); g.moveTo(x, y - r); g.bezierCurveTo(x + r, y - r * 0.2, x + r * 0.7, y + r, x, y + r); g.bezierCurveTo(x - r * 0.7, y + r, x - r, y - r * 0.2, x, y - r); g.fill(); };
/* a woven band: lines, a row of drops, a row of flowers */
function band(g, x0, x1, y0, y1, ink, ground) { const h = y1 - y0, n = Math.max(1, Math.round((x1 - x0) / (h * 0.62))), s = (x1 - x0) / n; g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, h); g.clip(); g.fillStyle = ink; g.fillRect(x0, y0, x1 - x0, h); g.fillStyle = ground; g.fillRect(x0, y0 + h * 0.08, x1 - x0, h * 0.05); g.fillRect(x0, y0 + h * 0.86, x1 - x0, h * 0.05); for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * s, y = y0 + h * 0.48; g.fillStyle = ground; drop(g, x, y, h * 0.25); g.fillStyle = ink; flower(g, x, y + h * 0.06, h * 0.1); g.fillStyle = ground; g.beginPath(); g.arc(x + s / 2, y, h * 0.07, 0, 7); g.fill(); } g.restore(); }
/* o: {hem, border m, dots cm apart, cuff, yoke, neck, back, open} */
const paint = (hem, o) => (c1, c2) => {
  const c = canvas(...SHEET), m = canvas(...SHEET), g = c.getContext('2d'), h = m.getContext('2d'), pm = TH / (TOP - hem), row = y => (TOP - y) * pm; g.fillStyle = c1; g.fillRect(0, 0, ...SHEET);
  if (o.dots) { g.fillStyle = c2; const s = o.dots * pm, sx = s * 1.25; let k = 0; for (let y = row(o.from || 1.36); y < TH; y += s * 0.8, k++) for (let x = (k & 1) * sx / 2; x < TW * 2 + 320; x += sx) flower(g, x, y, s * 0.13); }
  if (o.panel) { const x = TW * 0.5, w = TW * o.panel; g.fillStyle = c2; g.globalAlpha = 0.25; g.fillRect(x - w, row(1.33), w * 2, TH); g.globalAlpha = 1; for (const q of [-w, w]) for (let y = row(1.33); y < TH; y += 26) drop(g, x + q, y, 9); }
  for (const x of [0, TW]) if (o.border) band(g, x, x + TW, TH - o.border * pm, TH, c2, c1);
  if (o.lines) { g.strokeStyle = '#00000030'; g.lineWidth = 3; for (let i = 0; i < 26; i++) { const x = TW * 2 * i / 26; g.beginPath(); g.moveTo(x, row(1.0)); g.lineTo(x, TH); g.stroke(); } }
  if (o.cuff) for (const x of [TW * 2, TW * 2 + 160]) band(g, x, x + 160, TH * (1 - o.cuff), TH, c2, c1);
  h.fillStyle = '#fff'; h.fillRect(0, 0, ...SHEET); if (!o.closed) for (const [x0, deep] of [[0, o.neck || 1.25], [TW, o.back || 1.3]]) { const edge = i => { const y = 1.38, X = Math.abs(Math.sin((i / TW - 0.5) * Math.PI)) * bodyHalf(y); return Math.min(TOP, deep + (X / (o.wideNeck || 0.085)) ** 2.4 * (1.39 - deep)); }; h.fillStyle = '#000'; g.strokeStyle = c2; g.lineWidth = 9; g.beginPath(); for (let i = Math.round(TW * 0.2); i <= TW * 0.8; i++) { const y = row(edge(i)); h.fillRect(x0 + i, 0, 1, y); g[i === Math.round(TW * 0.2) ? 'moveTo' : 'lineTo'](x0 + i, y + 5); } if (o.trim !== false) g.stroke(); }
  return { color: c, mask: m };
};
/* a strip: edges, a rich end, small flowers */
const strip = (o = {}) => (c1, c2) => { const c = canvas(1024, 256), g = c.getContext('2d'); g.fillStyle = c1; g.fillRect(0, 0, 1024, 256); if (o.plain) { g.fillStyle = c2; for (let i = 0; i < 5; i++) g.fillRect(24 + i * 14, 0, 6, 256), g.fillRect(1024 - 30 - i * 14, 0, 6, 256); return { color: c }; } g.fillStyle = c2; for (let x = 60, k = 0; x < 800; x += 52, k++) for (let y = 70 + (k & 1) * 30; y < 200; y += 60) flower(g, x, y, 9); for (const y of [0, 224]) band(g, 0, 1024, y, y + 32, c2, c1); for (const x of o.both ? [0, 924] : [860]) { g.save(); g.translate(x, 256); g.rotate(-Math.PI / 2); band(g, 0, 256, 0, o.both ? 100 : 164, c2, c1); g.restore(); } return { color: c }; };
const cut = (type, hem, pts, more) => ({ type, hem, sleeve: 0, wide: shape(hem, pts), long: 1, full: 1, ...more });
export const SEWN = {
  blouse: { name: 'Fitted blouse', slot: 'top', cut: cut('top', 0.96, [[1.02, 0.13], [0.9, 0.16]], { sleeve: 0.55 }), paint: paint(0.96, { border: 0.02, cuff: 0.16, neck: 1.25, back: 1.24 }) },
  longblouse: { name: 'Long-sleeved blouse', slot: 'top', cut: cut('top', 0.92, [[1.02, 0.135], [0.9, 0.175]], { sleeve: 1.85 }), paint: paint(0.92, { border: 0.02, cuff: 0.06, neck: 1.29, back: 1.33 }) },
  sariskirt: { name: 'Sari skirt', slot: 'bottom', cut: cut('skirt', 0.04, [[1.02, 0.135], [0.87, 0.19], [0.5, 0.2], [0.04, 0.25]], { pleat: 0.011 }), paint: paint(0.04, { border: 0.1, dots: 0.13, closed: 1 }) },
  lehenga: { name: 'Lehenga skirt', slot: 'bottom', cut: cut('skirt', 0.05, [[1.02, 0.135], [0.87, 0.24], [0.5, 0.38], [0.05, 0.52]]), paint: paint(0.05, { border: 0.17, dots: 0.15, lines: 1, closed: 1 }) },
  fullskirt: { name: 'Full skirt', slot: 'bottom', cut: cut('skirt', 0.36, [[1.02, 0.135], [0.87, 0.23], [0.36, 0.36]]), paint: paint(0.36, { closed: 1 }) },
  aline: { name: 'A-line skirt', slot: 'bottom', cut: cut('skirt', 0.5, [[1.02, 0.135], [0.87, 0.195], [0.5, 0.25]]), paint: paint(0.5, { closed: 1 }) },
  longskirt: { name: 'Long flowing skirt', slot: 'bottom', cut: cut('skirt', 0.05, [[1.02, 0.135], [0.87, 0.21], [0.05, 0.36]]), paint: paint(0.05, { closed: 1 }) },
  miniskirt: { name: 'Mini skirt', slot: 'bottom', cut: cut('skirt', 0.62, [[1.02, 0.135], [0.87, 0.185], [0.62, 0.2]]), paint: paint(0.62, { closed: 1 }) },
  skater: { name: 'Flared mini skirt', slot: 'bottom', cut: cut('skirt', 0.61, [[1.02, 0.135], [0.87, 0.215], [0.61, 0.32]]), paint: paint(0.61, { closed: 1 }) },
  leggings: { name: 'Leggings', slot: 'bottom', cut: { type: 'trousers', close: 1, hem: 0.1, long: 1, full: 1 }, paint: null },
  jumper: { name: 'Jumper', slot: 'top', cut: cut('top', 0.86, [[1.02, 0.16], [0.86, 0.19]], { sleeve: 1.9, roomy: 0.5 }), paint: paint(0.86, { neck: 1.36, back: 1.37 }) },
  shift: { name: 'Shift mini dress', slot: 'dress', cut: cut('dress', 0.62, [[1.02, 0.15], [0.87, 0.19], [0.62, 0.215]], { sleeve: 0.5 }), paint: paint(0.62, { neck: 1.34, back: 1.36 }) },
  skaterdress: { name: 'Skater mini dress', slot: 'dress', cut: cut('dress', 0.61, [[1.02, 0.13], [0.87, 0.225], [0.61, 0.33]], { sleeve: 0.4 }), paint: paint(0.61, { neck: 1.27, back: 1.3 }) },
  partymini: { name: 'Long-sleeved mini dress', slot: 'dress', cut: cut('dress', 0.62, [[1.02, 0.13], [0.87, 0.18], [0.62, 0.19]], { sleeve: 1.88 }), paint: paint(0.62, { neck: 1.33, back: 1.35, trim: false }) },
  strappy: { name: 'Strappy mini dress', slot: 'dress', cut: cut('dress', 0.61, [[1.02, 0.135], [0.87, 0.2], [0.61, 0.26]]), paint: paint(0.61, { neck: 1.265, back: 1.24, wideNeck: 0.105, trim: false }) },
  anarkali: { name: 'Anarkali', slot: 'dress', cut: cut('dress', 0.2, [[1.02, 0.13], [0.87, 0.22], [0.5, 0.35], [0.2, 0.44]], { sleeve: 1.85 }), paint: paint(0.2, { border: 0.12, dots: 0.12, cuff: 0.07, lines: 1, neck: 1.26, back: 1.31 }) },
  kameez: { name: 'Kameez', slot: 'dress', cut: cut('dress', 0.46, [[1.02, 0.145], [0.87, 0.2], [0.46, 0.235]], { sleeve: 1.35, roomy: 0.3 }), paint: paint(0.46, { border: 0.06, cuff: 0.08, panel: 0.09, dots: 0.12, neck: 1.27, back: 1.32 }) },
  kurta: { name: 'Kurta', slot: 'dress', cut: cut('dress', 0.5, [[1.02, 0.16], [0.87, 0.2], [0.5, 0.23]], { sleeve: 1.9, roomy: 0.5 }), paint: paint(0.5, { panel: 0.05, neck: 1.33, back: 1.36, cuff: 0.03 }) },
  sherwani: { name: 'Sherwani coat', slot: 'dress', cut: cut('dress', 0.42, [[1.02, 0.165], [0.87, 0.2], [0.42, 0.24]], { sleeve: 1.92, roomy: 0.6 }), paint: paint(0.42, { border: 0.05, cuff: 0.06, panel: 0.07, dots: 0.08, neck: 1.37, back: 1.38 }) },
  abaya: { name: 'Abaya', slot: 'dress', cut: cut('dress', 0.04, [[1.02, 0.17], [0.87, 0.22], [0.5, 0.27], [0.04, 0.34]], { sleeve: 1.95, roomy: 1.3 }), paint: paint(0.04, { border: 0.04, cuff: 0.12, neck: 1.36, back: 1.38 }) }
};
const waist = [[0.1, 1.0, -0.13], [-0.1, 0.99, -0.12], [-0.18, 0.98, 0.02]];
export const DRAPES = {
  pallu: { name: 'Sari end over the shoulder', path: [...waist, [-0.09, 1.03, 0.14], [0.02, 1.16, 0.17], [0.1, 1.31, 0.1], [0.125, 1.38, 0], [0.12, 1.27, -0.13], [0.12, 1.0, -0.17], [0.13, 0.66, -0.21]], wide: s => 0.17 + 0.12 * Math.abs(s - 0.62) + 0.08 * cl((s - 0.75) * 4), paint: strip() },
  dupatta: { name: 'Dupatta', path: [[0.12, 0.72, -0.2], [0.125, 1.1, -0.17], [0.13, 1.36, -0.03], [0.08, 1.24, 0.13], [0, 1.16, 0.16], [-0.08, 1.24, 0.13], [-0.13, 1.36, -0.03], [-0.125, 1.1, -0.17], [-0.12, 0.72, -0.2]], wide: s => 0.15 + 0.12 * Math.abs(s - 0.5) * 2, paint: strip({ both: 1 }) },
  stole: { name: 'Stole over the shoulders', path: [[0.11, 0.62, 0.2], [0.11, 1.0, 0.16], [0.1, 1.25, 0.12], [0.1, 1.385, 0], [0, 1.39, -0.09], [-0.1, 1.385, 0], [-0.1, 1.25, 0.12], [-0.11, 1.0, 0.16], [-0.11, 0.62, 0.2]], wide: 0.15, paint: strip({ both: 1 }) },
  scarf: { name: 'Winter scarf', path: [[0.055, 0.9, 0.19], [0.05, 1.15, 0.17], [0.05, 1.33, 0.12], [0.085, 1.4, 0.02], [0, 1.42, -0.08], [-0.085, 1.4, 0.02], [-0.05, 1.33, 0.12], [-0.05, 1.18, 0.18], [-0.05, 1.0, 0.19]], wide: 0.12, up: 0.028, paint: strip({ plain: 1 }) },
  shawl: { name: 'Shawl', path: [[0.17, 0.85, 0.2], [0.16, 1.1, 0.15], [0.15, 1.3, 0.07], [0.11, 1.36, -0.06], [0, 1.33, -0.13], [-0.11, 1.36, -0.06], [-0.15, 1.3, 0.07], [-0.16, 1.1, 0.15], [-0.17, 0.85, 0.2]], wide: 0.3, paint: strip({ both: 1 }) }
};
