// node build.mjs  ->  play/index.html + play/game.js (works by double-click, no server needed)
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const A = 'assets/art/', art = {};
for (const f of ['logo.png']) art[path.parse(f).name] = 'data:image/png;base64,' + fs.readFileSync(A + f).toString('base64'); // card art is painted at runtime by src/scenes.js
const models = JSON.parse(fs.readFileSync('assets/models.json')), F = 'node_modules/@fontsource/', font = (fam, w, f) => `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(F + f).toString('base64')}) format("woff2")}`;
const fonts = [font('Londrina Solid', 400, 'londrina-solid/files/londrina-solid-latin-400-normal.woff2'), font('Londrina Solid', 900, 'londrina-solid/files/londrina-solid-latin-900-normal.woff2'), font('Averia Sans Libre', 400, 'averia-sans-libre/files/averia-sans-libre-latin-400-normal.woff2'), font('Averia Sans Libre', 700, 'averia-sans-libre/files/averia-sans-libre-latin-700-normal.woff2')].join('\n');
fs.mkdirSync('play', { recursive: true });
// phones in one online match must run the very same rules, so the rules carry a version
const VER = createHash('sha1').update(['engine', 'ai', 'data', 'board', 'online'].map(f => fs.readFileSync(`src/${f}.js`, 'utf8')).join('')).digest('hex').slice(0, 10);
await build({ define: { __VER__: JSON.stringify(VER) }, entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', outfile: 'play/game.js', legalComments: 'none',
  plugins: [{ name: 'assets', setup(b) { b.onResolve({ filter: /^virtual:assets$/ }, () => ({ path: 'assets', namespace: 'v' })); b.onLoad({ filter: /.*/, namespace: 'v' }, () => ({ contents: JSON.stringify({ art, models }), loader: 'json' })); } }] });
fs.writeFileSync('play/index.html', fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => fs.readFileSync('src/style.css', 'utf8')));
for (const f of ['index.html', 'game.js']) console.log(f, (fs.statSync('play/' + f).size / 1e6).toFixed(2) + ' MB');
