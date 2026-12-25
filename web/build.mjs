// Génère les assets de l'app Android à partir des sources web/.
// Usage : npm install && npm run build
//
// Phase 1 (perf/poids) :
// - lucide.min.js est un bundle réduit aux icônes réellement utilisées
//   (scan de index.html + icônes dynamiques), API createIcons() compatible.
// - logo.png livré est redimensionné à 104 px (affiché en 26 px) depuis
//   web/logo.png (source pleine taille, gardée pour le README).
//   Le fichier assets/www/logo.png du dépôt reste l'ancien binaire :
//   il est régénéré ici à chaque build (local et CI) avant l'APK.
import { execSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';

const out = '../app/src/main/assets/www';
mkdirSync(out + '/fonts', { recursive: true });

// --- CSS Tailwind minifié ---
execSync(`npx tailwindcss -c tailwind.config.js -i input.css -o ${out}/app.css --minify`, { stdio: 'inherit' });

// --- Page (phase 4 : script recomposé depuis web/src/ si présent) ---
let page = readFileSync('index.html', 'utf8');
if (existsSync('src/manifest.json')) {
  const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
  const script = manifest.map(f => readFileSync('src/' + f, 'utf8')).join('\n');
  const marker = '/*__APP_SCRIPT__*/';
  if (!page.includes(marker)) throw new Error('Marqueur ' + marker + ' absent de index.html');
  page = page.replace(marker, () => script);
}
writeFileSync(out + '/index.html', page);

// --- Logo redimensionné (26 px affichés, 104 px = retina x4) ---
await sharp('logo.png').resize(104, 104, { fit: 'inside' })
  .png({ compressionLevel: 9 }).toFile(out + '/logo.png');

// --- Polices ---
copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', out + '/fonts/inter-latin-wght-normal.woff2');
copyFileSync('node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', out + '/fonts/jetbrains-mono-latin-wght-normal.woff2');

// --- Bundle Lucide réduit ---
// Icônes statiques (data-lucide="..."), presets (icon: '...') et noms
// dynamiques connus du code (habit.icon / item.icon / play-pause).
const DYNAMIC_ICONS = ['play', 'pause', 'star', 'dumbbell', 'shield-off', 'check', 'smartphone', 'book-open', 'moon'];
// Anciens noms Lucide renommés dans le package (alias officiels).
const ALIASES = {
  'plus-circle': 'circle-plus',
  'check-circle-2': 'circle-check',
  'grid': 'grid-3x3',
  'sliders': 'sliders-vertical',
  'unlock': 'lock-open',
};
const names = new Set(DYNAMIC_ICONS);
for (const m of page.matchAll(/data-lucide="([a-z0-9-]+)"/g)) names.add(m[1]);
for (const m of page.matchAll(/icon:\s*'([a-z0-9-]+)'/g)) names.add(m[1]);

const icons = {};
for (const name of [...names].sort()) {
  const file = ALIASES[name] || name;
  const path = `node_modules/lucide/dist/esm/icons/${file}.js`;
  if (!existsSync(path)) throw new Error(`Icône Lucide introuvable : ${name} (${path})`);
  const src = readFileSync(path, 'utf8');
  // Le module exporte [ "svg", defaultAttributes, [ enfants... ] ] :
  // on évalue le littéral (package épinglé, source de confiance) et on
  // ne garde que les enfants (paths/circles...).
  const literal = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^import.*$/m, '')
    .replace(/export\s*\{[^}]*\};?/, '')
    .replace(/\/\/.*$/m, '')
    .replace(/const\s+\w+\s*=/, 'return')
    .replace('defaultAttributes', '{}');
  const def = new Function(literal)();
  if (!Array.isArray(def) || !Array.isArray(def[2])) throw new Error('Format icône inattendu : ' + name);
  icons[name] = def[2];
}

const bundle = `// Lucide (ISC) — bundle réduit aux ${Object.keys(icons).length} icônes utilisées par Cosmos Shield.
// Généré par web/build.mjs depuis le package lucide ; ne pas éditer à la main.
(function () {
  var ICONS = ${JSON.stringify(icons)};
  var ATTRS = { xmlns: 'http://www.w3.org/2000/svg', width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  function createIcons() {
    document.querySelectorAll('[data-lucide]').forEach(function (el) {
      var name = el.getAttribute('data-lucide');
      var children = ICONS[name];
      if (!children) return;
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      Object.keys(ATTRS).forEach(function (k) { svg.setAttribute(k, ATTRS[k]); });
      for (var i = 0; i < el.attributes.length; i++) {
        var a = el.attributes[i];
        if (a.name !== 'data-lucide') svg.setAttribute(a.name, a.value);
      }
      svg.setAttribute('class', ('lucide lucide-' + name + ' ' + (el.getAttribute('class') || '')).trim());
      children.forEach(function (child) {
        var node = document.createElementNS('http://www.w3.org/2000/svg', child[0]);
        Object.keys(child[1] || {}).forEach(function (k) { node.setAttribute(k, child[1][k]); });
        svg.appendChild(node);
      });
      el.replaceWith(svg);
    });
  }
  window.lucide = { createIcons: createIcons, icons: ICONS };
})();
`;
writeFileSync(out + '/lucide.min.js', bundle);
console.log(`Assets générés dans ${out} (lucide réduit : ${Object.keys(icons).length} icônes, ${bundle.length} octets)`);
