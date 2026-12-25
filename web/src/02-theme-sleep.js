    // --- 3. GESTION DES THÈMES & LUMINOSITÉ ---
    function initTheme() {
      const t = localStorage.getItem(THEME_KEY) || 'warrior';
      const m = localStorage.getItem(MODE_KEY) || 'dark';
      applyTheme(t, m);
      if (NATIVE) {
        const v = nb('getGrayscaleIntensity');
        if (v) {
          document.getElementById('gray-intensity-range').value = v;
          document.getElementById('gray-intensity-txt').textContent = v + '%';
        }
      }
      loadNotifSettings();
    }

    function setTheme(t) {
      const m = document.documentElement.getAttribute('data-mode') || 'dark';
      applyTheme(t, m);
    }
    function setMode(m) {
      const t = document.documentElement.getAttribute('data-theme') || 'cosmic';
      applyTheme(t, m);
    }

    function applyTheme(theme, mode) {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.setAttribute('data-mode', mode);
      localStorage.setItem(THEME_KEY, theme);
      localStorage.setItem(MODE_KEY, mode);

      // Met à jour les boutons de sélection de thèmes
      ['cosmic', 'calm', 'warrior', 'blue'].forEach(k => {
        const btn = document.getElementById('theme-btn-' + k);
        if (btn) btn.classList.toggle('active', k === theme);
      });

      const badge = document.getElementById('current-theme-badge');
      if (badge) {
        const names = { cosmic: 'Cosmique', calm: 'White Calm', warrior: 'Warrior', blue: 'Blue & Black' };
        badge.textContent = (names[theme] || theme) + ' • ' + (mode === 'dark' ? 'Sombre' : 'Clair');
      }

      // Boutons mode
      const bd = document.getElementById('btn-mode-dark');
      const bl = document.getElementById('btn-mode-light');
      if (mode === 'dark') {
        bd.style.background = 'var(--cs-accent)'; bd.style.color = '#ffffff'; bd.style.borderColor = 'var(--cs-accent)';
        bl.style.background = ''; bl.style.color = ''; bl.style.borderColor = '';
      } else {
        bl.style.background = 'var(--cs-accent)'; bl.style.color = '#ffffff'; bl.style.borderColor = 'var(--cs-accent)';
        bd.style.background = ''; bd.style.color = ''; bd.style.borderColor = '';
      }

      // Meta theme-color
      const meta = document.getElementById('meta-theme-color');
      const cs = getComputedStyle(document.documentElement);
      meta.content = cs.getPropertyValue('--cs-bg').trim();

      // Si l'onglet Grilles est ouvert, rafraîchit pour ajuster les couleurs
      if (!document.getElementById('tab-grids').classList.contains('hidden')) renderGrids();

      lucide.createIcons();
    }

    // --- 4. INTENSITÉ DU FILTRE GRIS (OVERLAY SANS ADB) ---
    function onGrayIntensityChange(val) {
      document.getElementById('gray-intensity-txt').textContent = val + '%';
      if (NATIVE) nb('setGrayscaleIntensity', parseInt(val));
    }
    function restoreColors() {
      if (NATIVE) nb('restoreColors');
      document.documentElement.classList.remove('grayscale-active');
      toast('Couleurs rétablies');
    }

    // --- 5. GESTION DU SOMMEIL, COUVRE-FEU & NOTIFICATIONS ---
    let sleepSettings = {
      notifCurfew: true,
      curfewTime: '22:00',
      notifMorning: true,
      morningTime: '08:00',
      sleepBlock: true,
      blockStart: '22:00',
      blockEnd: '08:00',
      sleepGrayscale: true,
      shield: true
    };

    function isTimeInRange(curH, curM, startStr, endStr) {
      const [sh, sm] = (startStr || '22:00').split(':').map(Number);
      const [eh, em] = (endStr || '08:00').split(':').map(Number);
      const cur = curH * 60 + curM;
      const start = (sh || 0) * 60 + (sm || 0);
      const end = (eh || 0) * 60 + (em || 0);
      if (start <= end) {
        return cur >= start && cur < end;
      } else {
        return cur >= start || cur < end;
      }
    }

    function isSleepBlockActiveNow() {
      if (!sleepSettings.sleepBlock) return false;
      if (NATIVE) {
        try {
          const res = nb('isSleepBlockActive');
          if (res === 'true' || res === true) return true;
        } catch(e) {}
      }
      const now = new Date();
      return isTimeInRange(now.getHours(), now.getMinutes(), sleepSettings.blockStart, sleepSettings.blockEnd);
    }

    function calcDurationHours(startStr, endStr) {
      const [sh, sm] = (startStr || '22:00').split(':').map(Number);
      const [eh, em] = (endStr || '08:00').split(':').map(Number);
      let diff = (eh * 60 + em) - (sh * 60 + sm);
      if (diff <= 0) diff += 24 * 60;
      const h = Math.floor(diff / 60);
      const m = diff % 60;
      return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
    }

    function updateSleepLiveStatus() {
      const active = isSleepBlockActiveNow();
      const badge = document.getElementById('sleep-status-badge');
      if (badge) {
        if (active) {
          badge.textContent = '🌙 BLOCUS EN COURS';
          badge.style.color = 'var(--cs-warn-text)';
          badge.style.borderColor = 'rgba(245,158,11,0.5)';
          badge.style.background = 'rgba(245,158,11,0.18)';
        } else {
          badge.textContent = `${sleepSettings.blockStart || '22:00'} → ${sleepSettings.blockEnd || '08:00'}`;
          badge.style.color = '';
          badge.style.borderColor = '';
          badge.style.background = '';
        }
      }

      const shieldPill = document.getElementById('shield-sleep-pill');
      if (shieldPill) {
        shieldPill.textContent = `${sleepSettings.blockStart || '22:00'} — ${sleepSettings.blockEnd || '08:00'}`;
        if (active) {
          shieldPill.style.color = 'var(--cs-warn-text)';
          shieldPill.style.borderColor = 'rgba(245,158,11,0.5)';
        } else {
          shieldPill.style.color = '';
          shieldPill.style.borderColor = '';
        }
      }

      const shieldSub = document.getElementById('shield-sleep-sub');
      if (shieldSub) {
        if (active) {
          shieldSub.textContent = '🔒 Verrouillage nocturne actuellement actif';
          shieldSub.style.color = 'var(--cs-warn-text)';
        } else {
          shieldSub.textContent = `Verrouillage nocturne des apps (${sleepSettings.blockStart || '22:00'} à ${sleepSettings.blockEnd || '08:00'})`;
          shieldSub.style.color = '';
        }
      }
    }

    function updateSleepUI() {
      const start = sleepSettings.blockStart || '22:00';
      const end = sleepSettings.blockEnd || '08:00';
      const dur = calcDurationHours(start, end);
      const sum = document.getElementById('sleep-duration-summary');
      if (sum) {
        sum.textContent = `Durée : ${dur} de repos nocturne (${start} → ${end})`;
      }
      updateSleepLiveStatus();
      if (window.lucide && typeof lucide.createIcons === 'function') lucide.createIcons();
    }

    function loadSleepSettings() {
      if (NATIVE) {
        const s = nbJson('getSleepSettings');
        if (s && typeof s === 'object') {
          sleepSettings = { ...sleepSettings, ...s };
        }
      } else {
        try {
          const raw = localStorage.getItem('cs_sleep_settings');
          if (raw) {
            sleepSettings = { ...sleepSettings, ...JSON.parse(raw) };
          } else {
            const oldNotif = localStorage.getItem('cs_notif_prefs');
            if (oldNotif) {
              const p = JSON.parse(oldNotif);
              if ('curfew' in p) sleepSettings.notifCurfew = p.curfew !== false;
              if ('morning' in p) sleepSettings.notifMorning = p.morning !== false;
              if ('shield' in p) sleepSettings.shield = p.shield !== false;
              if (p.curfewTime) sleepSettings.curfewTime = p.curfewTime;
              if (p.morningTime) sleepSettings.morningTime = p.morningTime;
            }
          }
        } catch(e) {}
      }

      const elCurfew = document.getElementById('notif-curfew');
      if (elCurfew) elCurfew.checked = sleepSettings.notifCurfew !== false;
      const elCurfewTime = document.getElementById('sleep-notif-curfew-time');
      if (elCurfewTime) elCurfewTime.value = sleepSettings.curfewTime || '22:00';

      const elMorning = document.getElementById('notif-morning');
      if (elMorning) elMorning.checked = sleepSettings.notifMorning !== false;
      const elMorningTime = document.getElementById('sleep-notif-morning-time');
      if (elMorningTime) elMorningTime.value = sleepSettings.morningTime || '08:00';

      const elBlock = document.getElementById('sleep-block-toggle');
      if (elBlock) elBlock.checked = sleepSettings.sleepBlock !== false;

      const elBlockStart = document.getElementById('sleep-block-start');
      if (elBlockStart) elBlockStart.value = sleepSettings.blockStart || '22:00';

      const elBlockEnd = document.getElementById('sleep-block-end');
      if (elBlockEnd) elBlockEnd.value = sleepSettings.blockEnd || '08:00';

      const elGray = document.getElementById('sleep-grayscale-toggle');
      if (elGray) elGray.checked = sleepSettings.sleepGrayscale !== false;

      const elShield = document.getElementById('notif-shield');
      if (elShield) elShield.checked = sleepSettings.shield !== false;

      updateSleepUI();
    }

    function saveSleepSettings() {
      const elCurfew = document.getElementById('notif-curfew');
      const elCurfewTime = document.getElementById('sleep-notif-curfew-time');
      const elMorning = document.getElementById('notif-morning');
      const elMorningTime = document.getElementById('sleep-notif-morning-time');
      const elBlock = document.getElementById('sleep-block-toggle');
      const elBlockStart = document.getElementById('sleep-block-start');
      const elBlockEnd = document.getElementById('sleep-block-end');
      const elGray = document.getElementById('sleep-grayscale-toggle');
      const elShield = document.getElementById('notif-shield');

      if (elCurfew) sleepSettings.notifCurfew = elCurfew.checked;
      if (elCurfewTime) sleepSettings.curfewTime = elCurfewTime.value || '22:00';
      if (elMorning) sleepSettings.notifMorning = elMorning.checked;
      if (elMorningTime) sleepSettings.morningTime = elMorningTime.value || '08:00';
      if (elBlock) sleepSettings.sleepBlock = elBlock.checked;
      if (elBlockStart) sleepSettings.blockStart = elBlockStart.value || '22:00';
      if (elBlockEnd) sleepSettings.blockEnd = elBlockEnd.value || '08:00';
      if (elGray) sleepSettings.sleepGrayscale = elGray.checked;
      if (elShield) sleepSettings.shield = elShield.checked;

      localStorage.setItem('cs_sleep_settings', JSON.stringify(sleepSettings));
      localStorage.setItem('cs_notif_prefs', JSON.stringify({
        shield: sleepSettings.shield,
        curfew: sleepSettings.notifCurfew,
        morning: sleepSettings.notifMorning,
        curfewTime: sleepSettings.curfewTime,
        morningTime: sleepSettings.morningTime
      }));

      if (NATIVE) {
        nb('setSleepSettings', JSON.stringify(sleepSettings));
      }

      updateSleepUI();
      toast('Paramètres du sommeil mis à jour');
    }

    function onSleepBlockTimeChange() {
      const elStart = document.getElementById('sleep-block-start');
      const elEnd = document.getElementById('sleep-block-end');
      const elCurfewTime = document.getElementById('sleep-notif-curfew-time');
      const elMorningTime = document.getElementById('sleep-notif-morning-time');
      if (elStart && elCurfewTime) elCurfewTime.value = elStart.value;
      if (elEnd && elMorningTime) elMorningTime.value = elEnd.value;
      saveSleepSettings();
    }

    function setSleepPreset(start, end) {
      const elStart = document.getElementById('sleep-block-start');
      const elEnd = document.getElementById('sleep-block-end');
      const elCurfewTime = document.getElementById('sleep-notif-curfew-time');
      const elMorningTime = document.getElementById('sleep-notif-morning-time');
      if (elStart) elStart.value = start;
      if (elEnd) elEnd.value = end;
      if (elCurfewTime) elCurfewTime.value = start;
      if (elMorningTime) elMorningTime.value = end;
      saveSleepSettings();
    }

    function loadNotifSettings() { loadSleepSettings(); }
    function saveNotifSettings() { saveSleepSettings(); }

    function openShieldNotifChannel() {
      if (NATIVE) {
        nb('openShieldNotificationSettings');
      } else {
        toast("Disponible dans l'application Android");
      }
    }

    function emergencyUnlockGate() {
      if (confirm("Déverrouillage exceptionnel de 1 minute pendant le blocus nocturne. Es-tu certain(e) ?")) {
        startAppSession(1);
      }
    }
