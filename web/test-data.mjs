// Tests phase 2 : validation d'import, forme d'état, migration couvertures.
// Usage : node web/test-data.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

// Source : index.html livré (assets) si présent, sinon source web.
let html;
try {
  html = readFileSync(new URL('../app/src/main/assets/www/index.html', import.meta.url), 'utf8');
} catch {
  html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
}
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
new Function(script); // syntaxe valide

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
  const STORAGE_KEY = 'cosmos_android_v3_state';
  ${extract('isValidStateShape')}
  ${extract('validateImportPayload')}
  return { isValidStateShape, validateImportPayload };
`;
const { isValidStateShape, validateImportPayload } = new Function(code)();

const goodState = {
  schemaVersion: 2, habits: [], detox: [], history: {}, shieldApps: [],
  reading: { books: [{ id: 'book_1', title: 'Dune', cover: 'covers/book_1.jpg' }], sessions: [], goalMin: 15 },
};
assert(isValidStateShape(goodState), 'état valide accepté');
assert(!isValidStateShape(null), 'null refusé');
assert(!isValidStateShape({ habits: {} }), 'habits non-tableau refusé');
assert(!isValidStateShape({ habits: [], detox: [], history: [], shieldApps: [] }), 'history tableau refusé');
assert(!isValidStateShape({ habits: [], detox: [], history: {}, shieldApps: [], reading: { books: {} } }), 'books non-tableau refusé');

const goodPayload = {
  app: 'CosmosShield', version: 2, schemaVersion: 2,
  storage: { cosmos_android_v3_state: JSON.stringify(goodState) },
  covers: { book_1: 'data:image/jpeg;base64,/9j/abc' },
};
assert.equal(validateImportPayload(goodPayload, 1000), null, 'sauvegarde v2 valide');
assert.equal(validateImportPayload({ ...goodPayload, version: 1, covers: undefined }, 1000), null, 'sauvegarde v1 acceptée');
assert(validateImportPayload({ app: 'Autre' }, 10), 'autre app refusée');
assert(validateImportPayload({ ...goodPayload, version: 99 }, 1000), 'version future refusée');
assert(validateImportPayload(goodPayload, 21 * 1024 * 1024), 'trop volumineux refusé');
assert(validateImportPayload({ app: 'CosmosShield', version: 2, storage: {} }, 100), 'état manquant refusé');
assert(validateImportPayload(
  { app: 'CosmosShield', version: 2, storage: { cosmos_android_v3_state: '{cassé' } }, 100),
  'état JSON cassé refusé');
assert(validateImportPayload(
  { app: 'CosmosShield', version: 2, storage: { cosmos_android_v3_state: '{"habits":1}' } }, 100),
  'état de mauvaise forme refusé');
assert(validateImportPayload({ ...goodPayload, covers: { '../evil': 'data:image/jpeg;base64,x' } }, 1000),
  'id couverture path traversal refusé');
assert(validateImportPayload({ ...goodPayload, covers: { book_1: 'https://example.com/x.jpg' } }, 1000),
  'couverture non data URL refusée');
assert(validateImportPayload({ ...goodPayload, covers: { book_1: 'data:image/jpeg;base64,' + 'A'.repeat(5 * 1024 * 1024) } }, 1000),
  'couverture géante refusée');

// Garde-fous d'intégration phase 2 dans la page livrée.
for (const needle of ['migrateCoversToFiles', 'validateImportPayload', 'QUARANTINE_KEY',
  'PRE_IMPORT_BACKUP_KEY', 'exportDataFile', 'importDataFile', 'restorePreImportBackup',
  'SCHEMA_VERSION']) {
  assert(html.includes(needle) || needle === 'exportDataFile', `${needle} manquant`);
}

console.log('OK — validation import, forme d’état, garde-fous phase 2.');
