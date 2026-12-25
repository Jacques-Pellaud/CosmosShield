    // --- 10. PERMISSIONS ---
    let perms = { usage: false, overlay: false, notif: false, battery: false, restricted: false };
    let hasPromptedRestricted = false;

    function refreshPermissions() {
      if (NATIVE) {
        const p = nbJson('getPermissions');
        if (p) {
          perms = p;
          // Si l'utilisateur est sur Android 13+ et a les réglages restreints actifs, afficher le guidage au démarrage
          if (perms.restricted && !hasPromptedRestricted) {
            hasPromptedRestricted = true;
            openRestrictedModal();
          }
        }
      }
      renderPermissions();
    }

    function openRestrictedModal() {
      const modal = document.getElementById('restricted-modal');
      if (modal) modal.classList.remove('hidden');
    }

    function closeRestrictedModal() {
      const modal = document.getElementById('restricted-modal');
      if (modal) modal.classList.add('hidden');
    }

    function renderPermissions() {
      // 0. Paramètres restreints
      const restrictedBadge = document.getElementById('perm-restricted');
      const restrictedRow = document.getElementById('row-perm-restricted');
      if (restrictedBadge && restrictedRow) {
        if (!NATIVE) {
          restrictedBadge.textContent = 'App Android';
          restrictedBadge.style.cssText = 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-badge-bg);color:var(--cs-text-dim);border:1px solid var(--cs-badge-border);font-family:JetBrains Mono,monospace';
        } else if (perms.restricted) {
          restrictedBadge.textContent = 'À débloquer (3 points ⋮)';
          restrictedBadge.style.cssText = 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-danger-bg);color:var(--cs-danger-text);border:1px solid var(--cs-danger-border);font-family:JetBrains Mono,monospace';
        } else {
          restrictedBadge.textContent = 'Autorisé';
          restrictedBadge.style.cssText = 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-success-bg);color:var(--cs-success-text);border:1px solid var(--cs-success-border);font-family:JetBrains Mono,monospace';
        }
      }

      ['usage', 'overlay', 'notif', 'battery'].forEach(k => {
        const badge = document.getElementById('perm-' + k);
        if (!badge) return;
        const ok = !!perms[k];
        badge.textContent = !NATIVE ? 'App Android' : ok ? 'Activé' : 'À activer';
        badge.style.cssText = !NATIVE
          ? 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-badge-bg);color:var(--cs-text-dim);border:1px solid var(--cs-badge-border);font-family:JetBrains Mono,monospace'
          : ok
          ? 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-success-bg);color:var(--cs-success-text);border:1px solid var(--cs-success-border);font-family:JetBrains Mono,monospace'
          : 'font-size:10px;padding:2px 8px;border-radius:9999px;background:var(--cs-danger-bg);color:var(--cs-danger-text);border:1px solid var(--cs-danger-border);font-family:JetBrains Mono,monospace';
      });
      const critical = NATIVE && (!(perms.usage && perms.overlay) || perms.restricted);
      const dot = document.getElementById('settings-dot');
      if (dot) dot.style.background = critical ? 'var(--cs-warn)' : 'var(--cs-success)';
      const warn = document.getElementById('shield-warning');
      if (warn) warn.classList.toggle('hidden', !critical);
    }

    function openAndroidSettings(type) {
      if (!NATIVE) { toast("Disponible uniquement dans l'app Android"); return; }
      nb('openSettings', type);
    }

    function requestAppNotifications() {
      if (NATIVE) { nb('requestNotifications'); return; }
      if ('Notification' in window) {
        Notification.requestPermission().then(perm => {
          if (perm === 'granted') toast('Notifications autorisées');
        });
      }
    }

    // Temps d'écran RÉEL
    function syncAndroidUsageStats(force) {
      // Phase 1 : le re-scan des événements Android depuis minuit ne se
      // fait que lorsque l'onglet Bouclier est visible (ou sur demande
      // explicite via le bouton Sync), au plus toutes les 60 s.
      if (!force) {
        if (currentTab !== 'shield' || document.hidden) return;
        if (Date.now() - lastUsageSyncAt < 60000) return;
      }
      lastUsageSyncAt = Date.now();
      const status = document.getElementById('screentime-status');
      if (!NATIVE) {
        status.textContent = "Mode navigateur : temps d'écran simulé. Installe l'app Android pour la mesure réelle.";
        return;
      }
      const p = nbJson('getPermissions');
      if (p) { perms = p; renderPermissions(); }
      if (!perms.usage) {
        status.innerHTML = '⚠️ Accès aux données d\'utilisation requis — <span class="underline cs-text-accent" style="cursor:pointer" onclick="openAndroidSettings(\'usage\')">activer</span>';
        return;
      }
      const u = nbJson('getUsage');
      if (!u) return;
      const rec = getDayRec();
      rec.screenTimeHours = Number((u.totalMin / 60).toFixed(2));
      state.shieldApps.forEach(a => { if (a.pkg) a.usedMins = (u.perApp && u.perApp[a.pkg]) || 0; });
      saveState(); renderToday();
      if (!document.getElementById('tab-shield').classList.contains('hidden')) renderShieldApps();
      if (!document.getElementById('tab-grids').classList.contains('hidden')) renderGrids();
      status.textContent = 'Mesuré par Android • mis à jour à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    let lastNotifKey = '';
    function checkAutoNotifications(now) {
      if (NATIVE) return;
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const key = getDateKey(now) + hhmm;
      if (key === lastNotifKey) return;
      if (!('Notification' in window) || Notification.permission !== 'granted') return;

      const curfewTime = sleepSettings.curfewTime || '22:00';
      const morningTime = sleepSettings.morningTime || '08:00';

      if (hhmm === curfewTime && sleepSettings.notifCurfew !== false) {
        lastNotifKey = key;
        const [h, m] = curfewTime.split(':');
        new Notification(`🌙 ${h}h${m} — Couvre-feu Digital`, { body: 'Pose ton téléphone, passe en mode nuit et prends ton livre avant de dormir.' });
      } else if (hhmm === morningTime && sleepSettings.notifMorning !== false) {
        lastNotifKey = key;
        const [h, m] = morningTime.split(':');
        new Notification(`☀️ ${h}h${m} — Bilan du Matin`, { body: "Note ton sommeil et valide ta journée d'hier." });
      }
    }

    // --- 11. MODALES PRESETS & BILAN MATIN ---
    function openPresetsModal() {
      showModal('presets-modal');
      const hBox = document.getElementById('modal-habits-list');
      const dBox = document.getElementById('modal-detox-list');
      hBox.innerHTML = ''; dBox.innerHTML = '';

      PRESET_HABITS.forEach(p => {
        const active = state.habits.some(h => h.id === p.id);
        hBox.innerHTML += `
          <div data-action="togglePresetHabit" data-id="${p.id}" class="p-3 rounded-2xl flex items-center justify-between cursor-pointer" style="background:${active ? 'var(--cs-success-bg)' : 'var(--cs-input-bg)'};border:1px solid ${active ? 'var(--cs-success-border)' : 'var(--cs-input-border)'}">
            <div><p class="text-xs font-bold" style="color:var(--cs-text)">${p.name}</p><p class="text-[10px] cs-text-dim">${p.target}</p></div>
            <span class="text-xs font-bold px-2 py-1 rounded-lg" style="background:${active ? 'var(--cs-success)' : 'var(--cs-badge-bg)'};color:${active ? '#ffffff' : 'var(--cs-accent-light)'}">${active ? 'Activé' : 'Activer'}</span>
          </div>
        `;
      });

      PRESET_DETOX.forEach(p => {
        const active = state.detox.some(d => d.id === p.id);
        dBox.innerHTML += `
          <div data-action="togglePresetDetox" data-id="${p.id}" class="p-3 rounded-2xl flex items-center justify-between cursor-pointer" style="background:${active ? 'var(--cs-danger-bg)' : 'var(--cs-input-bg)'};border:1px solid ${active ? 'var(--cs-danger-border)' : 'var(--cs-input-border)'}">
            <div><p class="text-xs font-bold" style="color:var(--cs-text)">${p.name}</p><p class="text-[10px] cs-text-dim">${p.type === 'abstinence' ? 'Compteur 0j' : 'Limite ' + p.limitHours + 'h'}</p></div>
            <span class="text-xs font-bold px-2 py-1 rounded-lg" style="background:${active ? 'var(--cs-danger)' : 'var(--cs-badge-bg)'};color:${active ? '#ffffff' : 'var(--cs-accent-light)'}">${active ? 'Activé' : 'Activer'}</span>
          </div>
        `;
      });
    }

    function closePresetsModal() {
      hideModal('presets-modal');
      renderToday(); renderGrids();
    }

    function togglePresetHabit(id) {
      const idx = state.habits.findIndex(h => h.id === id);
      if (idx === -1) state.habits.push(PRESET_HABITS.find(p => p.id === id));
      else state.habits.splice(idx, 1);
      saveState(); openPresetsModal();
    }

    function togglePresetDetox(id) {
      const idx = state.detox.findIndex(d => d.id === id);
      if (idx === -1) state.detox.push({ ...PRESET_DETOX.find(p => p.id === id), startedAt: Date.now() });
      else state.detox.splice(idx, 1);
      saveState(); openPresetsModal();
    }

    function addCustomGoal() {
      const name = document.getElementById('custom-name').value.trim();
      const type = document.getElementById('custom-type').value;
      if (!name) return;
      if (type === 'habit') state.habits.push({ id: 'ch_' + Date.now(), name, target: 'Perso', icon: 'check' });
      else if (type === 'abstinence') state.detox.push({ id: 'cd_' + Date.now(), name, type: 'abstinence', startedAt: Date.now(), icon: 'shield-off' });
      else state.detox.push({ id: 'cs_' + Date.now(), name, type: 'screentime', limitHours: 1.5 });
      document.getElementById('custom-name').value = '';
      saveState(); openPresetsModal();
    }

    function onMorningSleepChange(val) {
      document.getElementById('morning-sleep-txt').textContent = val + ' h';
      const hours = parseFloat(val);
      // Cocher automatiquement le sommeil de 8h si la barre est >= 8h, décocher si < 8h
      document.querySelectorAll('.morning-check').forEach(ch => {
        const id = ch.getAttribute('data-id');
        const habit = state.habits.find(h => h.id === id);
        if (habit && (habit.id === 'hab_sleep' || habit.name.toLowerCase().includes('sommeil'))) {
          ch.checked = hours >= 8;
        }
      });
    }

    function openMorningModal() {
      showModal('morning-modal');
      const box = document.getElementById('morning-habits-checklist');
      box.innerHTML = '';
      const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
      const yRec = getDayRec(getDateKey(yesterday));
      const currentSleep = parseFloat(document.getElementById('morning-sleep-range').value || '8');

      state.habits.forEach(h => {
        let checked = yRec.completedHabits.includes(h.id);
        if (h.id === 'hab_sleep' || h.name.toLowerCase().includes('sommeil')) {
          checked = currentSleep >= 8;
        }
        box.innerHTML += `
          <label class="flex items-center justify-between p-2 rounded-xl cursor-pointer" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)">
            <span class="text-xs" style="color:var(--cs-text)">${esc(h.name)}</span>
            <input type="checkbox" data-id="${h.id}" ${checked ? 'checked' : ''} class="morning-check w-4 h-4" />
          </label>
        `;
      });
    }

    function closeMorningModal() { hideModal('morning-modal'); }

    function submitMorningReview() {
      const sleep = parseFloat(document.getElementById('morning-sleep-range').value);
      const clean = document.getElementById('morning-clean-toggle').checked;
      const todayRec = getDayRec();
      todayRec.sleepHours = sleep;
      todayRec.morningDone = true;

      const sleepHabit = state.habits.find(h => h.id === 'hab_sleep' || h.name.toLowerCase().includes('sommeil'));
      if (sleepHabit) {
        if (sleep >= 8) {
          if (!todayRec.completedHabits.includes(sleepHabit.id)) todayRec.completedHabits.push(sleepHabit.id);
        } else {
          todayRec.completedHabits = todayRec.completedHabits.filter(id => id !== sleepHabit.id);
        }
      }

      const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
      const yRec = getDayRec(getDateKey(yesterday));
      yRec.completedHabits = [];
      document.querySelectorAll('.morning-check').forEach(ch => {
        if (ch.checked) yRec.completedHabits.push(ch.getAttribute('data-id'));
      });
      yRec.relapses = clean ? 0 : 1;
      saveState(); closeMorningModal(); renderToday(); renderGrids();
      toast('Bilan enregistré');
    }
