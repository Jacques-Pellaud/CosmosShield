    // Modales : focus initial + retour du focus à la fermeture.
    let lastFocusedBeforeModal = null;
    function showModal(id) {
      lastFocusedBeforeModal = document.activeElement;
      const el = document.getElementById(id);
      el.classList.remove('hidden');
      const focusable = el.querySelector('input, textarea, button:not([aria-label="Fermer"])') ||
        el.querySelector('button');
      if (focusable) setTimeout(() => focusable.focus(), 50);
    }
    function hideModal(id) {
      document.getElementById(id).classList.add('hidden');
      if (lastFocusedBeforeModal && lastFocusedBeforeModal.focus) lastFocusedBeforeModal.focus();
    }
    function switchTab(tab) {
      currentTab = tab;
      hideDayBubble();
      ['today', 'grids', 'reading', 'shield', 'settings'].forEach(t => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tab);
        const btn = document.getElementById(`nav-${t}`);
        btn.className = 'flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition ' +
          (t === tab ? 'font-semibold cs-text-accent' : 'font-medium cs-text-dim');
      });
      if (tab === 'grids') renderGrids();
      if (tab === 'reading') renderReading();
      if (tab === 'shield') { if (NATIVE) loadInstalledApps(); renderShieldApps(); syncAndroidUsageStats(); if (typeof renderShieldPause === 'function') renderShieldPause(); }
      if (tab === 'settings') { refreshPermissions(); loadNotifSettings(); }
      lucide.createIcons();
    }

    window.addEventListener('DOMContentLoaded', () => {
      initTheme();
      document.getElementById('add-app-web').classList.toggle('hidden', NATIVE);
      document.getElementById('add-app-native').classList.toggle('hidden', !NATIVE);
      if (NATIVE) pushShieldConfig();
      startClock();
      // Rendu paresseux : les autres onglets se rendent à leur ouverture
      // (switchTab), la liste des apps et le temps d'écran aussi.
      migrateCoversToFiles();
      renderToday(); updateReadingTodayCard();
      refreshBackupRestoreButton();
      if (stateWasQuarantined) {
        toast('Données illisibles mises en quarantaine : exporte-les depuis les Réglages si besoin');
      }
      refreshPermissions(); refreshSession();
      refreshWidgetReading();
      window.__nativeIntent();
      setInterval(() => syncAndroidUsageStats(), 60000);
      lucide.createIcons();
    });
