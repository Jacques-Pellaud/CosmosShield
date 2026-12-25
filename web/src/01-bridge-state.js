    // --- 1. PONT NATIF ANDROID (AndroidBridge injecté par MainActivity) ---
    const NATIVE = typeof window.AndroidBridge !== 'undefined';
    function nb(method, ...args) {
      try { return window.AndroidBridge[method](...args); } catch (e) { console.error('AndroidBridge.' + method, e); return null; }
    }
    function nbJson(method, ...args) {
      const r = nb(method, ...args);
      if (!r) return null;
      try { return JSON.parse(r); } catch (e) { return null; }
    }
    let toastTimer = null;
    function toast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
    }
    function esc(s) {
      return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // --- 2. CATALOGUE PRESETS ---
    const PRESET_HABITS = [
      { id: 'hab_book', name: 'Lecture (Livre)', target: '30 min', icon: 'book-open' },
      { id: 'hab_sport', name: 'Sport & Musculation', target: 'Séance', icon: 'dumbbell' },
      { id: 'hab_sleep', name: 'Sommeil 8 Heures', target: '≥ 8h', icon: 'moon' }
    ];
    const PRESET_DETOX = [
      { id: 'det_porn', name: 'Abstinence', type: 'abstinence', icon: 'shield-off' },
      { id: 'det_screen', name: "Temps d'écran Global", type: 'screentime', limitHours: 2.0, icon: 'smartphone' }
    ];
    const DEFAULT_APPS = [
      { id: 'app_insta', pkg: 'com.instagram.android', name: 'Instagram', grayscale: true, breathGate: true, usedMins: 0 },
      { id: 'app_tiktok', pkg: 'com.zhiliaoapp.musically', name: 'TikTok', grayscale: true, breathGate: true, usedMins: 0 },
      { id: 'app_youtube', pkg: 'com.google.android.youtube', name: 'YouTube', grayscale: false, breathGate: true, usedMins: 0 }
    ];

    const STORAGE_KEY = 'cosmos_android_v3_state';
    const SCHEMA_VERSION = 2;
    const QUARANTINE_KEY = 'cosmos_state_quarantine';
    const PRE_IMPORT_BACKUP_KEY = 'cosmos_backup_before_import';
    let stateWasQuarantined = false;
    const THEME_KEY = 'cosmos_theme';
    const MODE_KEY = 'cosmos_mode';

    function defaultState() {
      return { schemaVersion: SCHEMA_VERSION, habits: [], detox: [], history: {}, shieldApps: JSON.parse(JSON.stringify(DEFAULT_APPS)), reading: defaultReadingState() };
    }
    // Forme minimale attendue d'un état (import + chargement).
    function isValidStateShape(v) {
      return !!v && typeof v === 'object' && !Array.isArray(v) &&
        Array.isArray(v.habits) && Array.isArray(v.detox) &&
        !!v.history && typeof v.history === 'object' && !Array.isArray(v.history) &&
        Array.isArray(v.shieldApps) &&
        (v.reading === undefined || (!!v.reading && typeof v.reading === 'object' &&
          (v.reading.books === undefined || Array.isArray(v.reading.books)) &&
          (v.reading.sessions === undefined || Array.isArray(v.reading.sessions))));
    }
    function loadState() {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      try {
        const parsed = JSON.parse(raw);
        if (!isValidStateShape(parsed)) throw new Error('forme invalide');
        if (Array.isArray(parsed.detox)) {
          parsed.detox.forEach(d => {
            if (d.id === 'det_porn' || d.name === 'No Porn / Abstinence') {
              d.name = 'Abstinence';
            }
          });
        }
        if (!parsed.schemaVersion) parsed.schemaVersion = SCHEMA_VERSION;
        return parsed;
      } catch (e) {
        // État corrompu : on le met en quarantaine (récupérable) au lieu
        // de l'écraser silencieusement par les valeurs par défaut.
        try {
          localStorage.setItem(QUARANTINE_KEY, JSON.stringify({
            quarantinedAt: new Date().toISOString(), raw
          }));
        } catch (e2) { /* stockage plein : on démarre quand même */ }
        stateWasQuarantined = true;
        return defaultState();
      }
    }
    let state = loadState();
    let monthOffset = 0;
    let currentTab = 'today';
    let lastUsageSyncAt = 0;
    let activeApp = null;
    let breathTimer = null;
    let sessionTimer = null;
    let sessionRemainingSec = 0;

    function saveState() {
      state.schemaVersion = SCHEMA_VERSION;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        console.error('Sauvegarde impossible', e);
        toast('Stockage local plein : exporte une sauvegarde puis allège l’historique');
      }
      pushShieldConfig();
      pushWidgetSummary();
    }
    // Résumé widget écran d'accueil (phase 5) : lecture du jour, série,
    // habitudes du jour. Le natif stocke et rafraîchit le widget.
    function pushWidgetSummary() {
      if (!NATIVE || !window.AndroidBridge.setWidgetSummary) return;
      try {
        const todayKey = getDateKey();
        const sessions = (state.reading && state.reading.sessions) || [];
        const todayMin = sessions.filter(x => x.dateKey === todayKey)
          .reduce((sum, x) => sum + (x.minutes || 0), 0);
        const streak = typeof readingStreak === 'function' ? readingStreak(sessions, todayKey) : 0;
        const rec = state.history[todayKey];
        const done = rec && rec.completedHabits ? rec.completedHabits.length : 0;
        // Session de livre active : le widget Lecture ne doit pas démarrer
        // une session générique en parallèle, il reflète celle-ci.
        const active = state.reading && state.reading.activeSession;
        const activeBook = active && state.reading.books.find(b => b.id === active.bookId);
        nb('setWidgetSummary', JSON.stringify({
          dateKey: todayKey, todayMin, goalMin: (state.reading && state.reading.goalMin) || 15,
          streak, habitsDone: done, habitsTotal: state.habits.length,
          activeTitle: activeBook ? activeBook.title : '',
          activePaused: !!(active && active.pausedAt),
          activeStartedAt: active ? active.startedAt : 0
        }));
      } catch (e) { /* widget best-effort */ }
    }

    function pushShieldConfig() {
      if (!NATIVE) return;
      const cfg = state.shieldApps.filter(a => a.pkg).map(a => ({ pkg: a.pkg, name: a.name, grayscale: !!a.grayscale, breathGate: !!a.breathGate }));
      nb('setShieldConfig', JSON.stringify(cfg));
    }

    function getDateKey(d = new Date()) {
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }
    function getDayRec(key = getDateKey()) {
      if (!state.history[key]) state.history[key] = { completedHabits: [], relapses: 0, screenTimeHours: 0, sleepHours: 0 };
      return state.history[key];
    }
    const clockFormatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    function updateClock() {
      const now = new Date();
      document.getElementById('live-system-date').textContent = clockFormatter.format(now);
      updateAbstinenceTimers();
      checkAutoNotifications(now);
      updateSleepLiveStatus();
      if (typeof renderShieldPause === 'function') renderShieldPause();
    }
    // L'affichage est à la minute : un tick par minute, aligné, suffit
    // (avant : 1 tick/seconde + formateur recréé à chaque fois).
    function startClock() {
      updateClock();
      const msToNextMinute = 60000 - (Date.now() % 60000) + 50;
      setTimeout(() => { updateClock(); setInterval(updateClock, 60000); }, msToNextMinute);
    }
