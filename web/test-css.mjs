// Garde-fou CSS : toute classe utilisée dans les templates (HTML
// statique + src/*.js dynamiques) doit exister dans le app.css livré
// ou dans le <style> de index.html. Régression 1.1 : tailwind.config
// ne scannait que index.html, les classes JS-only (w-12 h-16 des
// couvertures, w-3 h-3 des icônes) étaient purgées -> interface cassée.
// Usage : node web/test-css.mjs (après npm run build)
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert';

const here = new URL('.', import.meta.url);
const html = readFileSync(new URL('./index.html', here), 'utf8');
const css = readFileSync(new URL('../app/src/main/assets/www/app.css', here), 'utf8');
const sources = [html, ...readdirSync(new URL('./src', here))
  .filter(f => f.endsWith('.js'))
  .map(f => readFileSync(new URL('./src/' + f, here), 'utf8'))];

// Classes définies à la main dans le <style> de index.html.
const styleBlock = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
const custom = new Set([...styleBlock.matchAll(/\.([A-Za-z_][\w-]*)/g)].map(m => m[1]));

const tokens = new Set();
function addClassAttr(value) {
  // Littéraux de chaînes dans les expressions ${cond ? 'a b' : ''}.
  for (const lit of value.matchAll(/'([^']*)'/g)) {
    lit[1].split(/\s+/).forEach(t => t && tokens.add(t));
  }
  value.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).forEach(t => t && tokens.add(t));
}
for (const src of sources) {
  for (const m of src.matchAll(/class="([^"]*)"/g)) addClassAttr(m[1]);
  for (const m of src.matchAll(/class='([^']*)'/g)) addClassAttr(m[1]);
  // classList.add/toggle('x', 'y') et className = '...'
  for (const m of src.matchAll(/classList\.(?:add|toggle|remove)\(([^)]*)\)/g)) {
    for (const lit of m[1].matchAll(/'([^']*)'/g)) lit[1].split(/\s+/).forEach(t => t && tokens.add(t));
  }
  for (const m of src.matchAll(/className\s*=\s*'([^']*)'/g)) m[1].split(/\s+/).forEach(t => t && tokens.add(t));
  for (const m of src.matchAll(/className\s*=\s*"([^"]*)"/g)) m[1].split(/\s+/).forEach(t => t && tokens.add(t));
}

// Sélecteur CSS échappé tel que Tailwind l'écrit dans app.css.
const cssClasses = new Set(
  [...css.matchAll(/\.((?:\\.|[A-Za-z0-9_-])+)/g)].map(m => m[1].replace(/\\(.)/g, '$1')));
function inCss(token) { return cssClasses.has(token); }

// Classes connues non-Tailwind : hooks JS / états définis ailleurs.
const ignore = new Set(['active', 'grayscale-active', 'morning-check', 'no-scrollbar']);

const missing = [...tokens]
  .filter(t => /^[A-Za-z]/.test(t) && !t.includes('${') && !t.endsWith('-'))
  .filter(t => !custom.has(t) && !ignore.has(t) && !inCss(t))
  .sort();

assert.deepEqual(missing, [],
  'Classes utilisées mais absentes de app.css (tailwind.config content ? ' +
  'relance npm run build) : ' + missing.join(' '));

// Les coupables exactes de la régression 1.1.
for (const key of ['w-12', 'h-16', 'w-3', 'h-3', 'w-10', 'h-14']) {
  assert(inCss(key), key + ' manquante dans app.css');
}

console.log('OK — CSS : ' + tokens.size + ' classes auditées, aucune manquante dans app.css.');
