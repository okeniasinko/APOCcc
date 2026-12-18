// Hand-built SVG: enamel-pin hex tokens (gold linework over d20 facets) and ink icons.
const INK = '#1b1016', GOLD = '#d9b048', GOLD2 = '#8f6a1f';
const hexPts = (cx, cy, r) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 3 * i - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const P = a => a.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
function hexBase(c1, c2, c3) {
  const o = hexPts(60, 60, 46), t = [[60, 34], [83, 72], [37, 72]];
  const f = (a, c) => `<polygon points="${P(a)}" fill="${c}" stroke="${GOLD}" stroke-width="1.6" stroke-linejoin="round"/>`;
  return `<polygon points="${P(hexPts(60, 60, 55))}" fill="${INK}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><polygon points="${P(hexPts(60, 60, 52))}" fill="${GOLD}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/>
  <polygon points="${P(hexPts(60, 60, 47))}" fill="${GOLD2}"/>` +
    f([o[0], o[1], t[0]], c1) + f([o[0], o[5], t[0]], c2) + f([o[1], t[1], t[0]], c2) + f([o[1], o[2], t[1]], c3) + f([o[2], o[3], t[1]], c2) + f([o[3], t[1], t[2]], c3) + f([o[3], o[4], t[2]], c1) + f([o[4], o[5], t[2]], c2) + f([o[5], t[0], t[2]], c1) + f(t, c2);
}
const gear = (cx, cy, r, n, fill) => { let d = ''; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, w = Math.PI / n; for (const [k, rr] of [[-.95, r * .78], [-.55, r], [.55, r], [.95, r * .78]]) d += (d ? 'L' : 'M') + (cx + rr * Math.cos(a + k * w)).toFixed(1) + ' ' + (cy + rr * Math.sin(a + k * w)).toFixed(1); } return `<path d="${d}Z" fill="${fill}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`; };

const ART = {
  E: hexBase('#2f6f86', '#245468', '#1b3d4f') + `
    <g fill="none" stroke="${INK}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"><path d="M26 92 L38 74 L30 70 L44 52"/><path d="M96 26 L84 42 L93 46 L80 62"/></g>
    <g fill="none" stroke="#9ff3e6" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><path d="M26 92 L38 74 L30 70 L44 52"/><path d="M96 26 L84 42 L93 46 L80 62"/></g>
    <g transform="rotate(24 60 60)"><rect x="50" y="5" width="20" height="12" rx="3" fill="#e8d9b4" stroke="${INK}" stroke-width="3"/>
    <rect x="40" y="14" width="40" height="92" rx="8" fill="#d8c79e" stroke="${INK}" stroke-width="3.6"/><rect x="40" y="14" width="40" height="16" rx="7" fill="#c9653a" stroke="${INK}" stroke-width="3"/><rect x="40" y="90" width="40" height="16" rx="7" fill="#c9653a" stroke="${INK}" stroke-width="3"/>
    <rect x="46" y="34" width="28" height="52" rx="6" fill="#123b46" stroke="${INK}" stroke-width="3"/><path d="M48 52 q7 -6 12 0 t12 0 V80 q0 4 -4 4 H52 q-4 0 -4 -4Z" fill="#41d6c3"/><path d="M62 40 L52 62 H59 L56 79 L69 55 H61 L66 40Z" fill="#fff6cf" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M44 38 V82" stroke="#fff6dc" stroke-width="2.6" stroke-linecap="round" opacity=".85"/></g>`,
  S: hexBase('#55803f', '#40682f', '#2c4b25') + `
    <path d="M86 92 q22 -6 20 -30 q-20 2 -24 20Z M30 94 q-20 -8 -18 -28 q18 4 22 20Z" fill="#9cc65a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M103 66 Q92 76 86 92 M15 70 Q26 80 31 93" stroke="${INK}" stroke-width="2" fill="none"/>
    <path d="M42 34 q0 -18 18 -18 t18 18" fill="none" stroke="${INK}" stroke-width="10"/><path d="M42 34 q0 -18 18 -18 t18 18" fill="none" stroke="#c98b45" stroke-width="4.5"/>
    <rect x="24" y="32" width="72" height="62" rx="10" fill="#e9ddbb" stroke="${INK}" stroke-width="3.8"/><path d="M26 74 H94 V84 q0 8 -8 8 H34 q-8 0 -8 -8Z" fill="#c8b88e"/><path d="M24 52 H96" stroke="${INK}" stroke-width="3"/><rect x="32" y="46" width="11" height="14" rx="3" fill="${GOLD}" stroke="${INK}" stroke-width="2.6"/><rect x="77" y="46" width="11" height="14" rx="3" fill="${GOLD}" stroke="${INK}" stroke-width="2.6"/>
    <circle cx="60" cy="66" r="19" fill="#fff6dc" stroke="${INK}" stroke-width="3"/><path d="M55 53 h10 v8 h8 v10 h-8 v8 h-10 v-8 h-8 v-10 h8Z" fill="#c9402f" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`,
  C: hexBase('#a5552f', '#813c24', '#5a281d') + `
    ${gear(66, 64, 37, 9, '#c9733c')}<circle cx="66" cy="64" r="22" fill="#8f4627" stroke="${INK}" stroke-width="2.6"/><path d="M42 48 A29 29 0 0 1 62 36" stroke="#f2b27a" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="66" cy="64" r="11" fill="#33201c" stroke="${INK}" stroke-width="2.6"/>
    <g transform="rotate(-42 56 62)"><path d="M49 34 V104 q0 8 7.500 8 t7.500 -8 V34 q11 -5 10 -19 q0 -5 -2 -9 l-9 9 l-13 0 l-9 -9 q-2 4 -2 9 q-1 14 10 19Z" fill="#b9b7ac" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/><path d="M53 40 V102" stroke="#f3eedd" stroke-width="3" stroke-linecap="round"/><circle cx="56.500" cy="104" r="2.800" fill="${INK}"/></g>
    ${gear(93, 93, 16, 7, '#e0a04a')}<circle cx="93" cy="93" r="5" fill="${INK}"/>`,
};
export const tokenSVG = (r, size = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" ${size ? `width="${size}" height="${size}"` : ''} class="tok tok-${r}">${ART[r]}</svg>`;

// Single-colour ink icons, 24x24
const I = {
  move: '<path d="M7 3h6l1 9 6 3c1.500.8 2 2 2 4v1H4V9z"/><path d="M3 22h19v1.500H3z"/>',
  attack: '<path d="M3 2l11 9.500 2.500-2.500 1.500 1.500-2.700 2.700 5.200 5.300-2.800 2.800-5.200-5.200L9.800 19 8.300 17.500l2.200-2.500z"/><path d="M21 2l-6 5 2 2z"/><path d="M4 17l3 3-3 2.500L1.500 20z"/>',
  defend: '<path d="M12 1.500l9 3V12c0 5-3.500 8.500-9 10.800C6.500 20.500 3 17 3 12V4.500z"/><path d="M12 5v14c3.500-1.700 5.700-4 5.700-7.300V6.900z" fill="#0004"/>',
  trick: '<path d="M2 12C5 6.500 8.500 4.500 12 4.500S19 6.500 22 12c-3 5.500-6.500 7.500-10 7.500S5 17.500 2 12z"/><circle cx="12" cy="12" r="4.200" fill="#0009"/><circle cx="13.400" cy="10.600" r="1.300" fill="#fff"/>',
  event: '<path d="M12 1l3 6.500L22 9l-5 5 1.200 7.500L12 18l-6.200 3.500L7 14 2 9l7-1.500z"/>',
  hp: '<path d="M12 21.500C5 16 2 12.500 2 8.300 2 5 4.400 3 7 3c2.200 0 4 1.300 5 3.300C13 4.300 14.800 3 17 3c2.600 0 5 2 5 5.300 0 4.200-3 7.700-10 13.200z"/>',
  bunker: '<path d="M2 21V13C2 7 6.500 3.500 12 3.500S22 7 22 13v8z"/><circle cx="12" cy="14" r="4.800" fill="#0008"/><circle cx="12" cy="14" r="1.800"/><path d="M8.500 6.600h7v1.700h-7z" fill="#0009"/>',
  skull: '<path d="M12 2C6.500 2 3 5.500 3 10.500c0 3 1.300 5 3.500 6.300V21h3v-2h1.500v2h2v-2h1.500v2h3v-4.200c2.200-1.300 3.500-3.300 3.500-6.300C21 5.500 17.500 2 12 2z"/><circle cx="8.300" cy="11" r="2.300" fill="#000b"/><circle cx="15.700" cy="11" r="2.300" fill="#000b"/>',
  cards: '<rect x="7" y="2" width="12" height="17" rx="2" transform="rotate(9 13 10)"/><rect x="4" y="4" width="12" height="17" rx="2" stroke="#0008" stroke-width="1.200"/>',
  map: '<path d="M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21z"/><path d="M8 3v15.500M16 5.500V21" stroke="#0008" stroke-width="1.400"/>',
  book: '<path d="M2 4c4-1.500 7-1 10 1.200C15 3 18 2.500 22 4v15.500c-4-1.300-7-1-10 1.300-3-2.300-6-2.600-10-1.300z"/><path d="M12 5.200v15.600" stroke="#0008" stroke-width="1.400"/>',
  sound: '<path d="M3 9h4l6-5v16l-6-5H3z"/><path d="M16 8c2 2 2 6 0 8M18.800 5c3.800 4 3.800 10 0 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  mute: '<path d="M3 9h4l6-5v16l-6-5H3z"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  speed: '<path d="M2 4l9 8-9 8zM12 4l10 8-10 8z"/>',
  home: '<path d="M12 2l10 9h-3v10h-5v-6h-4v6H5V11H2z"/>',
  wrench: '<path d="M21 6.500l-3.500 3.500-3-.8-.8-3L17.200 2.700A6.500 6.500 0 0 0 9 11L2.500 17.500a2.800 2.800 0 0 0 4 4L13 15a6.500 6.500 0 0 0 8-8.500z"/>',
  cannon: '<path d="M2 8l13-5 2 5-13 5z"/><path d="M17 3.500l4.500-1.500 1.500 4-4.500 1.500z"/><path d="M8 13h5l4 8H4z"/>',
  orbit: '<path d="M11 1h2l1.500 11h-5z"/><path d="M12 11l4 5 6-1-4 4 1 4H5l1-4-4-4 6 1z"/>',
  swap: '<path d="M2 8h13V4l7 6.500-7 6V13H2zM10 20v-3H6v3z"/>',
  flag: '<path d="M4 1h2.500v22H4z"/><path d="M7 2c5-2 8 2.500 14 0v11c-6 2.500-9-2-14 0z"/>',
  tunnel: '<path d="M7 2h2.500v3h5V2H17v20h-2.500v-3h-5v3H7zM9.500 7.500v3h5v-3zM9.500 13v3.500h5V13z" fill-rule="evenodd"/>',
  zoom: '<path d="M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6" fill="none" stroke="currentColor" stroke-width="3"/>',
  people: '<circle cx="8" cy="7" r="4.300"/><path d="M1 21c0-6 3-8.500 7-8.500S15 15 15 21z"/><circle cx="17" cy="8" r="3.400"/><path d="M17 21c0-3.500-.6-6-2-7.800 4.600-1 8 1.800 8 7.800z"/>',
  close: '<path d="M4 7l3-3 5 5 5-5 3 3-5 5 5 5-3 3-5-5-5 5-3-3 5-5z"/>',
};
export const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${I[n] || ''}</svg>`;
export const iconPath = n => I[n];
export function svgImage(svg, w, h) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.width = w; i.height = h; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }); }
