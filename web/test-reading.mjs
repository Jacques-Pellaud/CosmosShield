// Tests de la logique pure de la quête lecture (XP, niveaux, série).
// Usage : node web/test-reading.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

// Page livrée (script recomposé depuis web/src/ par build.mjs, phase 4).
let html;
try {
  html = readFileSync(new URL('../app/src/main/assets/www/index.html', import.meta.url), 'utf8');
} catch {
  html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
}

// Le script principal doit au moins être syntaxiquement valide.
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script);

// Extrait les fonctions pures testées depuis index.html (source unique).
function extract(name) {
  const start = script.indexOf(`function ${name}(`);
  assert(start >= 0, `fonction ${name} introuvable`);
  let depth = 0;
  for (let i = script.indexOf('{', start); i < script.length; i++) {
    if (script[i] === '{') depth++;
    if (script[i] === '}' && --depth === 0) return script.slice(start, i + 1);
  }
  throw new Error(`fonction ${name} non fermée`);
}
const code = ['getDateKey', 'computeReadingXp', 'readingLevelInfo', 'readingKeyOffset', 'readingStreak', 'coverCropRect']
  .map(extract).join('\n');
const { computeReadingXp, readingLevelInfo, readingStreak, coverCropRect } =
  new Function(`${code}; return { computeReadingXp, readingLevelInfo, readingStreak, coverCropRect };`)();

// XP : 2/min + 5/page, pages créditées plafonnées à 3/min (min 10), +100 si livre fini.
assert.equal(computeReadingXp(15, 10, false), 15 * 2 + 10 * 5);
assert.equal(computeReadingXp(15, 200, false), 15 * 2 + 45 * 5, 'plafond anti-gonflage');
assert.equal(computeReadingXp(2, 8, false), 2 * 2 + 8 * 5, 'petite session : 10 pages créditées max');
assert.equal(computeReadingXp(30, 20, true), 30 * 2 + 20 * 5 + 100, 'bonus livre terminé');
assert.equal(computeReadingXp(0, 0, false), 0);

// Niveaux : seuils cumulatifs 100, 300, 600, 1000...
assert.deepEqual(readingLevelInfo(0), { level: 1, current: 0, needed: 100, pct: 0 });
assert.equal(readingLevelInfo(99).level, 1);
assert.deepEqual(readingLevelInfo(100), { level: 2, current: 0, needed: 200, pct: 0 });
assert.equal(readingLevelInfo(299).level, 2);
assert.equal(readingLevelInfo(300).level, 3);
assert.equal(readingLevelInfo(1000).level, 5);

// Série : jours consécutifs, aujourd'hui non lu ne casse pas la veille.
const sess = (...days) => days.map(dateKey => ({ dateKey }));
assert.equal(readingStreak([], '2026-12-25'), 0);
assert.equal(readingStreak(sess('2026-12-25'), '2026-12-25'), 1);
assert.equal(readingStreak(sess('2026-12-23', '2026-12-24'), '2026-12-25'), 2, 'veille incluse');
assert.equal(readingStreak(sess('2026-12-22', '2026-12-24', '2026-12-25'), '2026-12-25'), 2, 'trou = série coupée');
assert.equal(readingStreak(sess('2026-12-31', '2027-01-01'), '2027-01-01'), 2, 'passage d\'année');
assert.equal(readingStreak(sess('2026-12-25', '2026-12-25'), '2026-12-25'), 1, 'doublons ignorés');

// Recadrage couverture 2:3 centré, photo paysage ou portrait.
assert.deepEqual(coverCropRect(3000, 2000), { x: 834, y: 0, w: 1333, h: 2000 });
assert.deepEqual(coverCropRect(2000, 3000), { x: 0, y: 0, w: 2000, h: 3000 });
assert.deepEqual(coverCropRect(1000, 1000), { x: 167, y: 0, w: 667, h: 1000 });

// Garde-fous d'intégration dans la page.
for (const needle of ['id="tab-reading"', 'id="nav-reading"', 'id="book-modal"',
  'id="finish-reading-modal"', 'id="manual-session-modal"', 'renderReading()', 'id="book-cover-input"', 'onCoverSelected', 'bookVisual']) {
  assert(html.includes(needle), `${needle} manquant dans index.html`);
}

console.log('OK — logique quête lecture : XP, niveaux, série, intégration.');
