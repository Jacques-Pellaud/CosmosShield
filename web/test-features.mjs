// Tests phase 5 : stats hebdo, estimation de fin, pause bouclier.
// Usage : node web/test-features.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

const html = readFileSync(new URL('../app/src/main/assets/www/index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script);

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

const code = `
  function getDateKey(d = new Date()) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }
  ${extract('readingKeyOffset')}
  ${extract('weeklyReadingStats')}
  ${extract('estimateFinish')}
  ${extract('shieldPauseUntil')}
  return { weeklyReadingStats, estimateFinish, shieldPauseUntil };
`;
const { weeklyReadingStats, estimateFinish, shieldPauseUntil } = new Function(code)();

// Stats hebdo : 7 jours, agrégation minutes/pages, jours vides à 0.
const sessions = [
  { bookId: 'b1', dateKey: '2026-12-25', minutes: 20, pagesRead: 12 },
  { bookId: 'b1', dateKey: '2026-12-25', minutes: 10, pagesRead: 5 },
  { bookId: 'b2', dateKey: '2026-12-20', minutes: 15, pagesRead: 8 },
  { bookId: 'b2', dateKey: '2026-12-01', minutes: 99, pagesRead: 99 },
];
const week = weeklyReadingStats(sessions, '2026-12-25');
assert.equal(week.length, 7);
assert.equal(week[6].key, '2026-12-25');
assert.equal(week[6].minutes, 30);
assert.equal(week[6].pages, 17);
assert.equal(week[1].key, '2026-12-20');
assert.equal(week[1].minutes, 15);
assert.equal(week[0].minutes, 0);

// Estimation : rythme récent, données insuffisantes, livre fini.
const book = { id: 'b1', totalPages: 300, currentPage: 200 };
const est = estimateFinish(book, [
  { bookId: 'b1', dateKey: '2026-12-21', pagesRead: 25 },
  { bookId: 'b1', dateKey: '2026-12-25', pagesRead: 25 },
], '2026-12-25');
assert(est, 'estimation présente');
assert.equal(est.pagesPerDay, 10); // 50 pages / 5 jours
assert.equal(est.daysLeft, 10);    // 100 pages restantes
assert.equal(est.dateKey, '2027-01-04');
assert.equal(estimateFinish(book, [{ bookId: 'b1', dateKey: '2026-12-25', pagesRead: 10 }], '2026-12-25'), null,
  'une seule session = insuffisant');
assert.equal(estimateFinish({ id: 'b1', totalPages: 0, currentPage: 0 }, sessions, '2026-12-25'), null);
assert.equal(estimateFinish({ id: 'b1', totalPages: 100, currentPage: 100 }, sessions, '2026-12-25'), null);

// Pause bouclier.
const now = new Date(2026, 11, 25, 21, 30).getTime();
assert.equal(shieldPauseUntil('1h', now), now + 3600000);
assert.equal(shieldPauseUntil('tomorrow', now), new Date(2026, 11, 26, 7, 0).getTime());
assert.equal(shieldPauseUntil('2.5', now), now + 2.5 * 3600000);
assert.equal(shieldPauseUntil('100', now), 0, 'max 72 h');
assert.equal(shieldPauseUntil('abc', now), 0);
assert.equal(shieldPauseUntil('-1', now), 0);

// Garde-fous d'intégration phase 5.
for (const needle of ['renderWeeklyStats', 'estimateFinish', 'pushWidgetSummary',
  'renderShieldPause', 'setShieldPauseOption']) {
  assert(html.includes(needle), `${needle} manquant`);
}

console.log('OK — stats hebdo, estimation de fin, pause bouclier.');
