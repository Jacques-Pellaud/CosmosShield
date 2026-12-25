    // --- Sauvegarde : export/import validés (phase 2) ---
    function buildExportPayload() {
      const data = {
        app: 'CosmosShield', version: 2, schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(), storage: {}, covers: {}
      };
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key !== QUARANTINE_KEY && key !== PRE_IMPORT_BACKUP_KEY) {
          data.storage[key] = localStorage.getItem(key);
        }
      }
      // Couvertures en fichiers natifs : relues en data URL pour l'export.
      ensureReadingState();
      state.reading.books.forEach(book => {
        if (book.cover && book.cover.startsWith('covers/') && NATIVE) {
          const dataUrl = nb('readCover', book.id);
          if (dataUrl) data.covers[book.id] = dataUrl;
        }
      });
      return data;
    }
    function exportData() {
      const text = JSON.stringify(buildExportPayload());
      if (NATIVE && window.AndroidBridge.exportToFile) {
        const name = 'cosmosshield-' + getDateKey() + '.json';
        nb('exportToFile', name, text);
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => toast('Sauvegarde copiée'));
      } else toast('Copie impossible ici');
    }
    function exportDataClipboard() {
      const text = JSON.stringify(buildExportPayload());
      if (NATIVE) { nb('copyText', text); toast('Sauvegarde copiée : colle-la dans un fichier ou une note'); }
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Sauvegarde copiée'));
      else toast('Copie impossible ici');
    }
    window.__onExportDone = function (ok) {
      toast(ok ? 'Sauvegarde exportée dans le fichier choisi' : 'Export annulé ou impossible');
    };
    // Validation pure d'une sauvegarde (testée par web/test-data.mjs).
    function validateImportPayload(data, rawLength) {
      if (!data || typeof data !== 'object') return 'Ce texte n’est pas une sauvegarde CosmosShield';
      if (data.app !== 'CosmosShield') return 'Ce texte n’est pas une sauvegarde CosmosShield';
      if (rawLength > 20 * 1024 * 1024) return 'Sauvegarde trop volumineuse (max 20 Mo)';
      if (data.version !== undefined && (!Number.isInteger(data.version) || data.version < 1 || data.version > 2)) {
        return 'Version de sauvegarde non prise en charge : ' + data.version;
      }
      if (!data.storage || typeof data.storage !== 'object' || typeof data.storage[STORAGE_KEY] !== 'string') {
        return 'Sauvegarde incomplète (état manquant)';
      }
      let parsedState;
      try { parsedState = JSON.parse(data.storage[STORAGE_KEY]); }
      catch (e) { return 'État de la sauvegarde illisible (JSON invalide)'; }
      if (!isValidStateShape(parsedState)) return 'État de la sauvegarde de forme invalide';
      if (data.covers !== undefined) {
        if (!data.covers || typeof data.covers !== 'object' || Array.isArray(data.covers)) {
          return 'Couvertures de la sauvegarde invalides';
        }
        for (const [id, v] of Object.entries(data.covers)) {
          if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 'Identifiant de couverture invalide : ' + id;
          if (typeof v !== 'string' || !v.startsWith('data:image/') || v.length > 4 * 1024 * 1024) {
            return 'Couverture invalide pour le livre ' + id;
          }
        }
      }
      return null;
    }
    function applyImport(data) {
      // Sauvegarde automatique de l'état actuel avant remplacement.
      try {
        localStorage.setItem(PRE_IMPORT_BACKUP_KEY, JSON.stringify({
          savedAt: new Date().toISOString(), payload: buildExportPayload()
        }));
      } catch (e) { /* on continue : l'import reste possible */ }
      Object.keys(data.storage).forEach(key => {
        if (/^cosmos_|^cs_/.test(key)) localStorage.setItem(key, data.storage[key]);
      });
      // Couvertures : réécrites en fichiers natifs, chemins restaurés.
      if (data.covers && NATIVE && window.AndroidBridge.saveCover) {
        try {
          const st = JSON.parse(localStorage.getItem(STORAGE_KEY));
          if (st.reading && Array.isArray(st.reading.books)) {
            st.reading.books.forEach(book => {
              const dataUrl = data.covers[book.id];
              if (dataUrl && nb('saveCover', book.id, dataUrl) && nb('hasCover', book.id)) {
                book.cover = 'covers/' + book.id + '.jpg';
                book.coverV = Date.now();
              } else if (dataUrl && (!book.cover || book.cover.startsWith('covers/'))) {
                book.cover = dataUrl; // repli : base64 dans l'état
              }
            });
            localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
          }
        } catch (e) { console.error('Restauration couvertures', e); }
      }
      toast('Sauvegarde importée, rechargement…');
      setTimeout(() => location.reload(), 600);
    }
    function importFromText(raw) {
      if (!raw || !raw.trim()) { toast('Colle d’abord une sauvegarde'); return; }
      let data;
      try { data = JSON.parse(raw); } catch (e) { toast('Sauvegarde illisible (JSON invalide)'); return; }
      const error = validateImportPayload(data, raw.length);
      if (error) { toast(error); return; }
      if (!confirm('Remplacer toutes les données actuelles par cette sauvegarde ?\nUne copie de l’état actuel sera gardée (restaurable dans les Réglages).')) return;
      applyImport(data);
    }
    function importData() {
      importFromText(document.getElementById('import-data').value);
    }
    function importDataFile() {
      if (NATIVE && window.AndroidBridge.importFromFile) nb('importFromFile');
      else toast('Import par fichier disponible dans l’app Android');
    }
    window.__onImportFile = function (text) {
      if (text === null || text === undefined) { toast('Import annulé ou fichier illisible'); return; }
      importFromText(text);
    };
    function restorePreImportBackup() {
      let backup;
      try { backup = JSON.parse(localStorage.getItem(PRE_IMPORT_BACKUP_KEY) || 'null'); }
      catch (e) { backup = null; }
      if (!backup || !backup.payload) { toast('Aucune sauvegarde d’avant import'); return; }
      const error = validateImportPayload(backup.payload, JSON.stringify(backup.payload).length);
      if (error) { toast(error); return; }
      if (!confirm('Restaurer l’état d’avant le dernier import (' + (backup.savedAt || '') + ') ?')) return;
      applyImport(backup.payload);
    }
    function refreshBackupRestoreButton() {
      const btn = document.getElementById('restore-backup-btn');
      if (btn) btn.classList.toggle('hidden', !localStorage.getItem(PRE_IMPORT_BACKUP_KEY));
    }
    function factoryReset() {
      if (confirm('Tout effacer et remettre à zéro ?')) {
        localStorage.removeItem(STORAGE_KEY);
        if (NATIVE && window.AndroidBridge.clearCovers) nb('clearCovers');
        state = defaultState();
        pushShieldConfig();
        if (NATIVE) { stopActiveSession(); }
        renderToday(); renderGrids(); renderShieldApps(); renderReading();
        switchTab('today');
        toast('Application réinitialisée');
      }
    }
