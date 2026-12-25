    // --- 9. BOUCLIER D'APPS (SAS DE RESPIRATION & GRAYSCALE) ---
    let installedApps = [];
    let installedPkgs = {};
    let gateMode = false;
    let sessionPkg = null;

    function loadInstalledApps() {
      const l = nbJson('getInstalledApps');
      if (Array.isArray(l)) { installedApps = l; installedPkgs = {}; l.forEach(a => { installedPkgs[a.pkg] = a.name; }); }
    }

    function renderShieldApps() {
      const box = document.getElementById('shield-apps-list');
      box.innerHTML = '';
      if (state.shieldApps.length === 0) {
        box.innerHTML = `<div class="cs-card rounded-2xl p-4 text-center text-xs cs-text-dim">Aucune application surveillée. Ajoute-en une ci-dessous.</div>`;
      }
      state.shieldApps.forEach(app => {
        const unlinked = NATIVE && !app.pkg;
        const missing = NATIVE && app.pkg && !installedPkgs[app.pkg];
        const disabled = unlinked || missing;
        const sub = unlinked ? '⚠️ Non liée à une app installée' : missing ? 'Non installée sur ce téléphone' : `${app.usedMins || 0} min aujourd'hui`;
        box.innerHTML += `
          <div class="cs-card rounded-2xl p-3.5 space-y-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-9 h-9 rounded-xl flex items-center justify-center font-bold shrink-0 cs-text-accent" style="background:var(--cs-accent-bg);border:1px solid var(--cs-accent-border)">${esc(app.name.charAt(0))}</div>
                <div class="min-w-0"><h3 class="text-sm font-bold truncate" style="color:var(--cs-text)">${esc(app.name)}</h3><p class="text-[10px] ${disabled ? 'cs-text-warn' : 'cs-text-dim'}">${sub}</p></div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button aria-label="Retirer ${esc(app.name)} du bouclier" data-action="removeShieldApp" data-id="${app.id}" title="Retirer" class="p-2 rounded-xl cs-btn-subtle active:scale-95"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                <button data-action="launchShieldApp" data-id="${app.id}" ${disabled ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl cs-btn-primary text-xs font-bold active:scale-95 ${disabled ? 'opacity-40' : ''}">Lancer</button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2 pt-1 text-xs" style="border-top:1px solid var(--cs-card-border)">
              <label class="flex items-center justify-between p-2 rounded-xl cursor-pointer" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)">
                <span class="text-[11px] cs-text-sub">Filtre Gris Auto</span>
                <input type="checkbox" ${app.grayscale ? 'checked' : ''} onchange="toggleAppRule('${app.id}', 'grayscale', this.checked)" class="w-4 h-4" />
              </label>
              <label class="flex items-center justify-between p-2 rounded-xl cursor-pointer" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)">
                <span class="text-[11px] cs-text-sub">Breath Gate</span>
                <input type="checkbox" ${app.breathGate ? 'checked' : ''} onchange="toggleAppRule('${app.id}', 'breathGate', this.checked)" class="w-4 h-4" />
              </label>
            </div>
          </div>
        `;
      });
      lucide.createIcons();
    }

    function toggleAppRule(id, field, val) {
      const app = state.shieldApps.find(a => a.id === id);
      if (app) { app[field] = val; saveState(); }
    }

    function addShieldApp() {
      const input = document.getElementById('new-app-name');
      const name = input.value.trim();
      if (!name) return;
      state.shieldApps.push({ id: 'app_' + Date.now(), name, grayscale: true, breathGate: true, usedMins: 0 });
      input.value = ''; saveState(); renderShieldApps();
    }

    function removeShieldApp(id) {
      state.shieldApps = state.shieldApps.filter(a => a.id !== id);
      saveState(); renderShieldApps();
    }

    function openAppPicker() {
      loadInstalledApps();
      document.getElementById('apps-search').value = '';
      showModal('apps-modal');
      renderAppPicker();
    }
    function closeAppPicker() {
      hideModal('apps-modal');
      renderShieldApps();
    }
    function renderAppPicker() {
      const q = document.getElementById('apps-search').value.trim().toLowerCase();
      const box = document.getElementById('apps-picker-list');
      const list = installedApps.filter(a => !q || a.name.toLowerCase().includes(q));
      box.innerHTML = list.length ? '' : '<p class="text-xs cs-text-dim text-center py-6">Aucune application trouvée.</p>';
      list.forEach(a => {
        const on = state.shieldApps.some(s => s.pkg === a.pkg);
        box.innerHTML += `
          <div data-action="togglePickerApp" data-id="${a.pkg}" class="p-2.5 rounded-xl flex items-center justify-between cursor-pointer" style="background:${on ? 'var(--cs-accent-bg)' : 'var(--cs-input-bg)'};border:1px solid ${on ? 'var(--cs-accent-border)' : 'var(--cs-input-border)'}">
            <div class="min-w-0"><p class="text-xs font-bold truncate" style="color:var(--cs-text)">${esc(a.name)}</p><p class="text-[10px] cs-text-dim truncate">${esc(a.pkg)}</p></div>
            <span class="text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${on ? 'cs-btn-primary' : 'cs-badge'}">${on ? 'Surveillée' : 'Ajouter'}</span>
          </div>`;
      });
    }
    function togglePickerApp(pkg) {
      const idx = state.shieldApps.findIndex(s => s.pkg === pkg);
      if (idx !== -1) {
        state.shieldApps.splice(idx, 1);
      } else {
        const info = installedApps.find(a => a.pkg === pkg);
        if (!info) return;
        state.shieldApps.push({ id: 'app_' + pkg, name: info.name, pkg, grayscale: true, breathGate: true, usedMins: 0 });
      }
      saveState(); renderAppPicker(); syncAndroidUsageStats();
    }

    function launchShieldApp(id) {
      const app = state.shieldApps.find(a => a.id === id);
      if (!app) return;
      activeApp = app;
      if (NATIVE) {
        if (!app.pkg) { toast("Lie d'abord cette app via « Choisir une application »"); return; }
        gateMode = false;
        if (app.breathGate) openBreathModal(app);
        else if (!nb('launchApp', app.pkg)) toast("Impossible d'ouvrir " + app.name);
        return;
      }
      if (app.grayscale) document.documentElement.classList.add('grayscale-active');
      if (app.breathGate) openBreathModal(app); else startAppSession(5);
    }

    function openBreathModal(app) {
      showModal('breath-modal');
      document.getElementById('breath-app-title').textContent = app.name;
      const choices = document.getElementById('breath-durations');
      const isNightLock = isSleepBlockActiveNow();

      const sleepBadge = document.getElementById('breath-sleep-badge');
      const standardBadge = document.getElementById('breath-standard-badge');
      const sleepNotice = document.getElementById('breath-sleep-notice');
      const subTitle = document.getElementById('breath-app-subtitle');
      const mainCloseBtn = document.getElementById('breath-main-close-btn');

      if (isNightLock) {
        if (sleepBadge) sleepBadge.classList.remove('hidden');
        if (standardBadge) standardBadge.classList.add('hidden');
        if (sleepNotice) sleepNotice.classList.remove('hidden');
        if (subTitle) subTitle.textContent = "Couvre-feu nocturne actif (" + (sleepSettings.blockStart || '22:00') + " - " + (sleepSettings.blockEnd || '08:00') + "). Les applications sont verrouillées pour préserver votre repos.";
        if (choices) choices.classList.add('hidden');
        if (mainCloseBtn) mainCloseBtn.textContent = "🌙 Fermer l'application et dormir";
      } else {
        if (sleepBadge) sleepBadge.classList.add('hidden');
        if (standardBadge) standardBadge.classList.remove('hidden');
        if (sleepNotice) sleepNotice.classList.add('hidden');
        if (subTitle) subTitle.textContent = "Respire consciemment avant de décider du temps d'utilisation.";
        if (choices) {
          choices.classList.remove('hidden');
          choices.classList.add('opacity-30', 'pointer-events-none');
        }
        if (mainCloseBtn) mainCloseBtn.textContent = "✋ J'ai fini / Fermer l'appli";
      }

      const circle = document.getElementById('breath-circle');
      const phase = document.getElementById('breath-phase');
      const sec = document.getElementById('breath-sec');
      let rem = 6;
      sec.textContent = `${rem}s`;
      phase.textContent = isNightLock ? 'Couvre-feu' : 'Inspire...';
      circle.style.transform = 'scale(1.15)';
      if (breathTimer) clearInterval(breathTimer);
      breathTimer = setInterval(() => {
        rem--;
        if (!isNightLock) {
          if (rem > 3) { phase.textContent = 'Inspire...'; circle.style.transform = 'scale(1.15)'; }
          else if (rem > 0) { phase.textContent = 'Expire...'; circle.style.transform = 'scale(0.75)'; }
        } else {
          phase.textContent = 'Sommeil...';
          circle.style.transform = rem % 2 === 0 ? 'scale(1.05)' : 'scale(0.95)';
        }
        if (rem <= 0) {
          clearInterval(breathTimer);
          phase.textContent = isNightLock ? 'Nuit' : 'Prêt';
          sec.textContent = isNightLock ? '💤' : 'Choisis';
          circle.style.transform = 'scale(1)';
          if (!isNightLock && choices) {
            choices.classList.remove('opacity-30', 'pointer-events-none');
          }
        } else {
          sec.textContent = `${rem}s`;
        }
      }, 1000);
    }

    function closeBreathModal() {
      if (breathTimer) clearInterval(breathTimer);
      hideModal('breath-modal');
    }

    function declineGate() {
      closeBreathModal();
      if (NATIVE) {
        const wasGate = gateMode;
        gateMode = false; activeApp = null;
        if (wasGate) nb('goHome');
        return;
      }
      stopActiveSession();
    }

    function fmtMMSS(totalSec) {
      return String(Math.floor(totalSec / 60)).padStart(2, '0') + ':' + String(totalSec % 60).padStart(2, '0');
    }

    function startAppSession(mins) {
      closeBreathModal();
      if (!activeApp) return;
      if (NATIVE) {
        gateMode = false;
        nb('startSession', activeApp.pkg, mins);
        refreshSession();
        if (!nb('launchApp', activeApp.pkg)) toast("Impossible d'ouvrir " + activeApp.name);
        return;
      }
      activeApp.usedMins = (activeApp.usedMins || 0) + mins;
      const rec = getDayRec();
      rec.screenTimeHours = Number((rec.screenTimeHours + (mins / 60)).toFixed(2));
      saveState(); renderToday(); renderShieldApps();
      document.getElementById('active-session-banner').classList.remove('hidden');
      document.getElementById('banner-app-name').textContent = activeApp.name;
      sessionRemainingSec = mins * 60;
      if (sessionTimer) clearInterval(sessionTimer);
      sessionTimer = setInterval(() => {
        sessionRemainingSec--;
        document.getElementById('banner-countdown').textContent = fmtMMSS(Math.max(0, sessionRemainingSec));
        if (sessionRemainingSec <= 0) {
          clearInterval(sessionTimer);
          alert(`⏳ Temps écoulé sur ${activeApp.name} (${mins} min). Retour au sas de respiration !`);
          openBreathModal(activeApp);
        }
      }, 1000);
    }

    function refreshSession() {
      if (!NATIVE) return;
      if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; }
      const banner = document.getElementById('active-session-banner');
      const s = nbJson('getSession');
      if (!s) { banner.classList.add('hidden'); sessionPkg = null; return; }
      sessionPkg = s.pkg;
      const app = state.shieldApps.find(a => a.pkg === s.pkg);
      document.getElementById('banner-app-name').textContent = app ? app.name : s.pkg;
      banner.classList.remove('hidden');
      const tick = () => {
        if (document.hidden) return;
        const rem = Math.max(0, Math.round((s.endsAt - Date.now()) / 1000));
        document.getElementById('banner-countdown').textContent = fmtMMSS(rem);
        if (rem <= 0) { clearInterval(sessionTimer); sessionTimer = null; banner.classList.add('hidden'); }
      };
      tick();
      sessionTimer = setInterval(tick, 1000);
    }

    function stopActiveSession() {
      if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; }
      document.getElementById('active-session-banner').classList.add('hidden');
      document.documentElement.classList.remove('grayscale-active');
      if (NATIVE && sessionPkg) { nb('endSession', sessionPkg); sessionPkg = null; }
      activeApp = null;
    }

    // Appelé par le service natif
    window.__nativeIntent = function () {
      if (!NATIVE) return;
      const it = nbJson('consumeIntent');
      if (!it) return;
      if (it.gate) {
        const app = state.shieldApps.find(a => a.pkg === it.gate);
        if (app) {
          closeMorningModal();
          hideModal('presets-modal');
          hideModal('apps-modal');
          activeApp = app; gateMode = true;
          openBreathModal(app);
        }
      }
      if (it.open === 'morning') openMorningModal();
      if (it.open === 'reading') { switchTab('reading'); refreshWidgetReading(); }
      if (it.open === 'widget-reading-pending') {
        switchTab('reading');
        refreshWidgetReading();
        if (widgetReading.pendingStart) openWidgetSessionModal();
      }
    };

    window.__onNativeResume = function () {
      refreshPermissions();
      syncAndroidUsageStats();
      updateClock();
      refreshSession();
      refreshWidgetReading();
      window.__nativeIntent();
    };

    const DELEGATED_ACTIONS = {
      abandonBook, deleteBook, deleteReadingSession, finishBook, launchShieldApp,
      openBookModal, reactivateBook, removeShieldApp, resetAbstinence, selectWidgetBook,
      startReadingSession, toggleBookPaused, toggleHabit, togglePickerApp,
      togglePresetDetox, togglePresetHabit
    };
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.dataset.action;
      if (action === 'adjustLimit') { adjustLimit(el.dataset.id, parseFloat(el.dataset.delta)); return; }
      const fn = DELEGATED_ACTIONS[action];
      if (fn) fn(el.dataset.id);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && window.__onBack) window.__onBack();
    });
    window.__onBack = function () {
      if (!document.getElementById('day-bubble').classList.contains('hidden')) { hideDayBubble(); return true; }
      if (!document.getElementById('breath-modal').classList.contains('hidden')) { declineGate(); return true; }
      if (!document.getElementById('restricted-modal').classList.contains('hidden')) { closeRestrictedModal(); return true; }
      if (!document.getElementById('apps-modal').classList.contains('hidden')) { closeAppPicker(); return true; }
      if (!document.getElementById('presets-modal').classList.contains('hidden')) { closePresetsModal(); return true; }
      if (!document.getElementById('morning-modal').classList.contains('hidden')) { closeMorningModal(); return true; }
      if (!document.getElementById('widget-session-modal').classList.contains('hidden')) { closeWidgetSessionModal(); return true; }
      if (document.getElementById('tab-today').classList.contains('hidden')) { switchTab('today'); return true; }
      return false;
    };

    // --- Pause planifiée du bouclier (phase 5) ---
    // Fonction pure testée : échéance selon l'option choisie.
    function shieldPauseUntil(option, nowMs) {
      const now = new Date(nowMs);
      if (option === '1h') return nowMs + 3600000;
      if (option === 'tomorrow') {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 7, 0, 0);
        return d.getTime();
      }
      const hours = parseFloat(option);
      if (hours > 0 && hours <= 72) return nowMs + hours * 3600000;
      return 0;
    }
    function setShieldPauseOption(option) {
      const until = shieldPauseUntil(option, Date.now());
      if (!until) { toast('Durée invalide'); return; }
      if (NATIVE && window.AndroidBridge.setShieldPause) nb('setShieldPause', until);
      else { localStorage.setItem('cosmos_shield_pause_until', String(until)); }
      toast('Bouclier en pause jusqu’à ' + new Date(until).toLocaleString('fr-FR',
        { weekday: 'short', hour: '2-digit', minute: '2-digit' }));
      renderShieldPause();
    }
    function setShieldPauseCustom() {
      const answer = prompt('Pause du bouclier pendant combien d’heures ? (max 72)', '2');
      if (answer === null) return;
      setShieldPauseOption(answer.replace(',', '.'));
    }
    function cancelShieldPause() {
      if (NATIVE && window.AndroidBridge.setShieldPause) nb('setShieldPause', 0);
      localStorage.removeItem('cosmos_shield_pause_until');
      toast('Pause annulée, bouclier actif');
      renderShieldPause();
    }
    function currentShieldPauseUntil() {
      let until = 0;
      if (NATIVE && window.AndroidBridge.getShieldPause) until = Number(nb('getShieldPause')) || 0;
      else until = Number(localStorage.getItem('cosmos_shield_pause_until')) || 0;
      return until > Date.now() ? until : 0;
    }
    function renderShieldPause() {
      const status = document.getElementById('shield-pause-status');
      if (!status) return;
      const until = currentShieldPauseUntil();
      status.textContent = until
        ? 'En pause jusqu’à ' + new Date(until).toLocaleString('fr-FR',
            { weekday: 'long', hour: '2-digit', minute: '2-digit' }) +
          ' (le blocus sommeil reste actif).'
        : 'Bouclier actif.';
      document.getElementById('shield-pause-cancel').classList.toggle('hidden', !until);
    }
