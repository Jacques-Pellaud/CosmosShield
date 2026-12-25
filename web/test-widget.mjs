// Tests widget « Cosmos Lecture » (1.2.0) : minutes créditées,
// attribution d'une session générique à un livre, anti-double-session.
// Usage : node web/test-widget.mjs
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
  let widgetReading = { startedAt: 0, pendingStart: 0, pendingEnd: 0 };
  ${extract('computeReadingXp')}
  ${extract('widgetCreditedMinutes')}
  ${extract('widgetReadingBusy')}
  ${extract('planWidgetAttribution')}
  return { computeReadingXp, widgetCreditedMinutes, widgetReadingBusy,
           planWidgetAttribution,
           setWidgetReading: v => { widgetReading = v; } };
`;
const { computeReadingXp, widgetCreditedMinutes, widgetReadingBusy,
        planWidgetAttribution, setWidgetReading } = new Function(code)();

// Minutes créditées : < 30 s = 0 (à jeter), arrondi au plus proche, min 1.
const t0 = new Date(2026, 11, 25, 22, 0, 0).getTime();
assert.equal(widgetCreditedMinutes(t0, t0 + 20_000), 0, '20 s = trop court');
assert.equal(widgetCreditedMinutes(t0, t0 + 29_000), 0);
assert.equal(widgetCreditedMinutes(t0, t0 + 30_000), 1, '30 s = 1 min minimum');
assert.equal(widgetCreditedMinutes(t0, t0 + 89_000), 1);
assert.equal(widgetCreditedMinutes(t0, t0 + 91_000), 2, 'arrondi au plus proche');
assert.equal(widgetCreditedMinutes(t0, t0 + 25 * 60000), 25);
assert.equal(widgetCreditedMinutes(t0, t0), 0);
assert.equal(widgetCreditedMinutes(t0, t0 - 60000), 0, 'fin avant début');

// Attribution : progression, réactivation d'un livre en pause, XP.
const pausedBook = { id: 'b1', title: 'Dune', status: 'paused', totalPages: 600, currentPage: 120 };
const plan = planWidgetAttribution(pausedBook, t0, t0 + 25 * 60000, 18);
assert(plan, 'plan présent');
assert.equal(plan.minutes, 25);
assert.equal(plan.pagesRead, 18);
assert.equal(plan.endPage, 138, 'page avancée de 18');
assert.equal(plan.endedAt, t0 + 25 * 60000, 'datée à la fin de session');
assert.equal(plan.reactivate, true, 'livre en pause réactivé');
assert.equal(computeReadingXp(plan.minutes, plan.pagesRead, false), 25 * 2 + 18 * 5, 'XP identique aux sessions normales');

const readingBook = { id: 'b2', title: 'Fondation', status: 'reading', totalPages: 300, currentPage: 290 };
const plan2 = planWidgetAttribution(readingBook, t0, t0 + 12 * 60000, 0);
assert.equal(plan2.pagesRead, 0, 'pages optionnelles');
assert.equal(plan2.endPage, 290);
assert.equal(plan2.reactivate, false);

// Refus : trop court, livre absent, bornes invalides.
assert.equal(planWidgetAttribution(pausedBook, t0, t0 + 10_000, 5), null, 'trop court refusé');
assert.equal(planWidgetAttribution(null, t0, t0 + 600000, 5), null);
assert.equal(planWidgetAttribution(pausedBook, 0, t0, 5), null);
assert.equal(planWidgetAttribution(pausedBook, t0, t0, 5), null);

// Anti-double-session côté page : en cours ou en attente = occupé.
setWidgetReading({ startedAt: 0, pendingStart: 0, pendingEnd: 0 });
assert.equal(widgetReadingBusy(), false);
setWidgetReading({ startedAt: t0, pendingStart: 0, pendingEnd: 0 });
assert.equal(widgetReadingBusy(), true, 'session générique en cours');
setWidgetReading({ startedAt: 0, pendingStart: t0, pendingEnd: t0 + 600000 });
assert.equal(widgetReadingBusy(), true, 'session en attente d\'attribution');

// Garde-fous d'intégration dans la page livrée.
for (const needle of ['widget-session-modal', 'widget-reading-banner',
  'openWidgetSessionModal', 'validateWidgetSession', 'discardWidgetSession',
  'refreshWidgetReading', 'getWidgetReading', 'widget-reading-pending']) {
  assert(html.includes(needle), `${needle} manquant dans index.html`);
}

console.log('OK — widget Lecture : minutes, attribution, anti-double-session.');
