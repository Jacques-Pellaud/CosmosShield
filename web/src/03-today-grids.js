    // --- 6. RENDU DE L'ONGLET AUJOURD'HUI ---
    function renderToday() {
      const todayKey = getDateKey();
      const rec = getDayRec(todayKey);

      // Bannière Bilan du Matin : visible seulement si pas encore rempli aujourd'hui
      const morningBanner = document.getElementById('morning-banner');
      if (morningBanner) {
        morningBanner.classList.toggle('hidden', !!rec.morningDone);
      }

      const totalMins = Math.round(rec.screenTimeHours * 60);
      const h = Math.floor(totalMins / 60);
      const m = String(totalMins % 60).padStart(2, '0');
      document.getElementById('today-screentime').textContent = `${h}h ${m}m`;

      const st = state.detox.find(d => d.type === 'screentime');
      const limit = st ? st.limitHours : 2.0;
      document.getElementById('screentime-target-label').textContent = `/ Max ${limit}h`;
      document.getElementById('screentime-bar').style.width = `${Math.min(100, (rec.screenTimeHours / limit) * 100)}%`;

      const isEmpty = state.habits.length === 0 && state.detox.length === 0;
      document.getElementById('empty-state').classList.toggle('hidden', !isEmpty);
      document.getElementById('habits-wrapper').classList.toggle('hidden', state.habits.length === 0);
      document.getElementById('detox-wrapper').classList.toggle('hidden', state.detox.length === 0);

      // Habitudes
      const hBox = document.getElementById('habits-container');
      hBox.innerHTML = '';
      state.habits.forEach(habit => {
        const done = rec.completedHabits.includes(habit.id);
        const streak = calcStreak(habit.id);
        hBox.innerHTML += `
          <div data-action="toggleHabit" data-id="${habit.id}" class="cs-card rounded-2xl p-3.5 flex items-center justify-between cursor-pointer transition ${done ? 'cs-bg-success' : ''}">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl flex items-center justify-center border" style="background:${done ? 'var(--cs-success)' : 'var(--cs-accent-bg)'};color:${done ? '#ffffff' : 'var(--cs-accent-light)'};border-color:${done ? 'var(--cs-success)' : 'var(--cs-accent-border)'}">
                <i data-lucide="${done ? 'check' : (habit.icon || 'star')}" class="w-5 h-5"></i>
              </div>
              <div>
                <h3 class="text-sm font-bold ${done ? 'line-through opacity-80' : ''}" style="color:${done ? 'var(--cs-success-text)' : 'var(--cs-text)'}">${esc(habit.name)}</h3>
                <p class="text-[11px] cs-text-dim">${esc(habit.target)}</p>
              </div>
            </div>
            <span class="font-mono-num text-xs font-bold px-2 py-1 rounded-lg cs-badge">🔥 ${streak} j</span>
          </div>
        `;
      });

      // Detox
      const dBox = document.getElementById('detox-container');
      dBox.innerHTML = '';
      state.detox.forEach(item => {
        if (item.type === 'abstinence') {
          dBox.innerHTML += `
            <div class="cs-card rounded-2xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2.5">
                  <div class="w-9 h-9 rounded-xl flex items-center justify-center cs-text-accent" style="background:var(--cs-accent-bg);border:1px solid var(--cs-accent-border)"><i data-lucide="${item.icon}" class="w-4 h-4"></i></div>
                  <div><h3 class="text-sm font-bold" style="color:var(--cs-text)">${esc(item.name)}</h3><p class="text-[10px] cs-text-dim">Compteur temps réel</p></div>
                </div>
                <button data-action="resetAbstinence" data-id="${item.id}" class="px-2.5 py-1.5 rounded-xl cs-bg-danger text-[11px] font-semibold" style="color:var(--cs-danger-text)">Rechute (0)</button>
              </div>
              <div class="grid grid-cols-3 gap-2 text-center">
                <div class="rounded-xl p-2" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)"><span id="d-${item.id}" class="font-mono-num text-lg font-extrabold" style="color:var(--cs-text)">0</span><p class="text-[10px] cs-text-dim uppercase">Jours</p></div>
                <div class="rounded-xl p-2" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)"><span id="h-${item.id}" class="font-mono-num text-lg font-extrabold cs-text-accent">0</span><p class="text-[10px] cs-text-dim uppercase">Heures</p></div>
                <div class="rounded-xl p-2" style="background:var(--cs-input-bg);border:1px solid var(--cs-input-border)"><span id="m-${item.id}" class="font-mono-num text-lg font-extrabold" style="color:var(--cs-accent2)">0</span><p class="text-[10px] cs-text-dim uppercase">Minutes</p></div>
              </div>
            </div>
          `;
        } else if (item.type === 'screentime') {
          const isOver = rec.screenTimeHours > item.limitHours;
          dBox.innerHTML += `
            <div class="cs-card rounded-2xl p-4 flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl flex items-center justify-center" style="background:${isOver ? 'var(--cs-danger-bg)' : 'var(--cs-accent-bg)'};color:${isOver ? 'var(--cs-danger-text)' : 'var(--cs-accent-light)'};border:1px solid ${isOver ? 'var(--cs-danger-border)' : 'var(--cs-accent-border)'}"><i data-lucide="smartphone" class="w-4 h-4"></i></div>
                <div><h3 class="text-sm font-bold" style="color:var(--cs-text)">${esc(item.name)}</h3><p class="text-[11px] font-semibold" style="color:${isOver ? 'var(--cs-danger-text)' : 'var(--cs-success-text)'}">${rec.screenTimeHours.toFixed(1)}h / Max ${item.limitHours}h</p></div>
              </div>
              <div class="flex items-center gap-1">
                <button data-action="adjustLimit" data-id="${item.id}" data-delta="-0.5" class="w-7 h-7 rounded-lg font-bold cs-btn-subtle text-sm">-</button>
                <span class="text-xs font-mono-num px-1 cs-text-accent">${item.limitHours}h</span>
                <button data-action="adjustLimit" data-id="${item.id}" data-delta="0.5" class="w-7 h-7 rounded-lg font-bold cs-btn-subtle text-sm">+</button>
              </div>
            </div>
          `;
        }
      });
      lucide.createIcons();
    }

    function toggleHabit(id) {
      const rec = getDayRec();
      const idx = rec.completedHabits.indexOf(id);
      if (idx === -1) rec.completedHabits.push(id); else rec.completedHabits.splice(idx, 1);
      saveState(); renderToday();
    }

    function calcStreak(id) {
      let s = 0; const d = new Date();
      for (let i = 0; i < 365; i++) {
        const rec = state.history[getDateKey(d)];
        if (rec && rec.completedHabits.includes(id)) s++;
        else if (i > 0) break;
        d.setDate(d.getDate() - 1);
      }
      return s;
    }

    function resetAbstinence(id) {
      const item = state.detox.find(d => d.id === id);
      if (!item) return;
      item.startedAt = Date.now();
      getDayRec().relapses = (getDayRec().relapses || 0) + 1;
      saveState(); renderToday();
    }

    function adjustLimit(id, delta) {
      const item = state.detox.find(d => d.id === id);
      if (!item) return;
      item.limitHours = Math.max(0.5, Math.min(12, item.limitHours + delta));
      saveState(); renderToday();
    }

    function updateAbstinenceTimers() {
      const now = Date.now();
      state.detox.filter(d => d.type === 'abstinence').forEach(item => {
        const diff = Math.max(0, now - (item.startedAt || now));
        const d = Math.floor(diff / (1000 * 60 * 60 * 24));
        const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
        const m = Math.floor((diff / (1000 * 60)) % 60);
        if (document.getElementById(`d-${item.id}`)) document.getElementById(`d-${item.id}`).textContent = d;
        if (document.getElementById(`h-${item.id}`)) document.getElementById(`h-${item.id}`).textContent = h;
        if (document.getElementById(`m-${item.id}`)) document.getElementById(`m-${item.id}`).textContent = m;
      });
    }

    // --- 7. GRILLES MOIS INDICATIVES & BULLE DE DÉTAIL ---
    function changeMonth(dir) { monthOffset += dir; hideDayBubble(); renderGrids(); }

    function renderGrids() {
      const now = new Date();
      const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
      const year = targetDate.getFullYear();
      const month = targetDate.getMonth();

      document.getElementById('grid-month-title').textContent = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(targetDate);

      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const firstDayIdx = (new Date(year, month, 1).getDay() + 6) % 7;

      const gGrid = document.getElementById('green-grid');
      const rGrid = document.getElementById('red-grid');
      gGrid.innerHTML = ''; rGrid.innerHTML = '';

      for (let i = 0; i < firstDayIdx; i++) {
        gGrid.innerHTML += `<div class="h-9"></div>`;
        rGrid.innerHTML += `<div class="h-9"></div>`;
      }

      const totalH = state.habits.length;
      const st = state.detox.find(d => d.type === 'screentime');
      const limit = st ? st.limitHours : 2.0;

      let sumRatio = 0, countD = 0, violations = 0;
      const todayKey = getDateKey(now);

      for (let day = 1; day <= daysInMonth; day++) {
        const dObj = new Date(year, month, day);
        const key = getDateKey(dObj);
        const rec = state.history[key];
        const isToday = key === todayKey;

        // Grille Verte (Habitudes)
        let ratio = 0;
        if (rec && totalH > 0) ratio = rec.completedHabits.filter(id => state.habits.some(h => h.id === id)).length / totalH;
        if (dObj <= now && totalH > 0) { sumRatio += ratio; countD++; }

        let gBg = 'var(--cs-grid-empty)';
        let gBorder = 'var(--cs-grid-empty-border)';
        let gText = 'var(--cs-text-dim)';
        let gExtra = '';
        if (ratio > 0 && ratio <= 0.34) { gBg = '#064e3b'; gText = '#a7f3d0'; gBorder = '#065f46'; }
        else if (ratio > 0.34 && ratio <= 0.67) { gBg = '#059669'; gText = '#ffffff'; gBorder = '#10b981'; }
        else if (ratio >= 1) { gBg = '#10b981'; gText = '#ffffff'; gBorder = '#34d399'; gExtra = 'font-weight:800;box-shadow:0 0 10px rgba(16,185,129,0.55)'; }

        gGrid.innerHTML += `<button onclick="showDayBubble('${key}',this,'green',event)" class="h-9 rounded-xl text-xs font-mono-num flex items-center justify-center transition active:scale-95 ${isToday ? 'ring-2' : ''}" style="background:${gBg};border:1px solid ${gBorder};color:${gText};${gExtra};${isToday ? 'outline:2px solid var(--cs-accent);outline-offset:1px' : ''}">${day}</button>`;

        // Grille Rouge (Detox & Écarts)
        let redSev = 0;
        if (rec) {
          if (rec.relapses > 0) redSev += rec.relapses * 2;
          if (rec.screenTimeHours > limit) redSev += 2;
        }
        if (redSev > 0) violations++;

        let rBg = 'var(--cs-grid-empty)';
        let rBorder = 'var(--cs-grid-empty-border)';
        let rText = 'var(--cs-text-dim)';
        let rExtra = '';
        if (redSev === 1) { rBg = '#4c0519'; rText = '#fecdd3'; rBorder = '#881337'; }
        else if (redSev === 2) { rBg = '#9f1239'; rText = '#ffffff'; rBorder = '#e11d48'; }
        else if (redSev >= 3) { rBg = '#e11d48'; rText = '#ffffff'; rBorder = '#ff2a55'; rExtra = 'font-weight:800;box-shadow:0 0 12px rgba(225,29,72,0.6)'; }

        rGrid.innerHTML += `<button onclick="showDayBubble('${key}',this,'red',event)" class="h-9 rounded-xl text-xs font-mono-num flex items-center justify-center transition active:scale-95 ${isToday ? 'ring-2' : ''}" style="background:${rBg};border:1px solid ${rBorder};color:${rText};${rExtra};${isToday ? 'outline:2px solid var(--cs-accent);outline-offset:1px' : ''}">${day}</button>`;
      }

      document.getElementById('green-score').textContent = `${countD > 0 ? Math.round((sumRatio/countD)*100) : 0}% ce mois`;
      document.getElementById('red-score').textContent = `${violations} jour(s) écart`;
    }

    // --- 8. BULLE FLOTTANTE SUR LE JOUR CLIQUE ---
    function showDayBubble(key, el, type, event) {
      if (event) event.stopPropagation();
      hideDayBubble();

      const rec = state.history[key];
      const bubble = document.getElementById('day-bubble');
      const content = document.getElementById('day-bubble-content');
      const title = document.getElementById('day-bubble-title');

      const parts = key.split('-');
      const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      title.textContent = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);

      let html = '';
      const totalH = state.habits.length;
      const doneHabits = (rec && rec.completedHabits) ? rec.completedHabits : [];

      // Habitudes
      if (totalH > 0) {
        html += '<div class="space-y-1">';
        html += `<div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider cs-text-dim"><span>Habitudes (${doneHabits.length}/${totalH})</span></div>`;
        state.habits.forEach(h => {
          const isDone = doneHabits.includes(h.id);
          html += `
            <div class="flex items-center justify-between py-0.5">
              <span class="truncate pr-2 ${isDone ? 'cs-text-sub line-through opacity-80' : 'cs-text-sub'}">${esc(h.name)}</span>
              <span class="font-mono-num text-xs ${isDone ? 'cs-text-success font-bold' : 'cs-text-dim'}">${isDone ? '✓' : '—'}</span>
            </div>`;
        });
        html += '</div>';
      }

      // Métriques (Temps d'écran, Sommeil, Écarts)
      const st = rec ? (rec.screenTimeHours || 0) : 0;
      const sleep = rec ? (rec.sleepHours || 0) : 0;
      const relapses = rec ? (rec.relapses || 0) : 0;

      html += '<div class="pt-1.5 space-y-1 text-[11px]" style="border-top:1px solid var(--cs-card-border)">';
      if (st > 0) {
        const mins = Math.round(st * 60);
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        html += `<div class="flex items-center justify-between"><span class="cs-text-dim">📱 Temps d'écran</span><span class="font-mono-num font-bold cs-text-accent">${h}h ${String(m).padStart(2,'0')}m</span></div>`;
      }
      if (sleep > 0) {
        html += `<div class="flex items-center justify-between"><span class="cs-text-dim">😴 Sommeil</span><span class="font-mono-num font-bold cs-text-success">${sleep}h</span></div>`;
      }
      if (relapses > 0) {
        html += `<div class="flex items-center justify-between"><span class="cs-text-dim">⚠️ Écarts / rechutes</span><span class="font-mono-num font-bold cs-text-danger">${relapses}</span></div>`;
      } else if (rec && (totalH > 0 || st > 0 || sleep > 0)) {
        html += `<div class="flex items-center justify-between"><span class="cs-text-dim">🛡️ Bouclier detox</span><span class="font-mono-num font-bold cs-text-success">Clean (0 écart)</span></div>`;
      }

      if (totalH === 0 && st === 0 && sleep === 0 && relapses === 0) {
        html = '<p class="text-xs cs-text-dim py-1 text-center">Aucune activité enregistrée ce jour.</p>';
      } else {
        html += '</div>';
      }

      content.innerHTML = html;

      // Positionnement de la bulle
      bubble.classList.remove('hidden');
      const bWidth = 240;
      const rect = el.getBoundingClientRect();
      let left = rect.left + rect.width / 2 - bWidth / 2;
      left = Math.max(12, Math.min(window.innerWidth - bWidth - 12, left));
      bubble.style.left = left + 'px';
      bubble.style.width = bWidth + 'px';

      const bHeight = bubble.offsetHeight || 135;
      const arrow = document.getElementById('day-bubble-arrow');
      const arrowLeft = Math.max(16, Math.min(bWidth - 16, (rect.left + rect.width / 2) - left));
      arrow.style.left = arrowLeft + 'px';
      arrow.style.marginLeft = '-6px';

      // Affichage au-dessus ou au-dessous selon la hauteur disponible dans le viewport
      if (rect.top - bHeight - 12 < 55) {
        // En dessous de la case
        bubble.style.top = (rect.bottom + 10) + 'px';
        arrow.style.top = '-6px';
        arrow.style.bottom = '';
        arrow.style.transform = 'rotate(-135deg)';
      } else {
        // Au-dessus de la case
        bubble.style.top = (rect.top - bHeight - 10) + 'px';
        arrow.style.top = '';
        arrow.style.bottom = '-6px';
        arrow.style.transform = 'rotate(45deg)';
      }

      lucide.createIcons();
      setTimeout(() => {
        document.removeEventListener('click', hideDayBubble);
        document.addEventListener('click', hideDayBubble, { once: true });
      }, 50);
    }

    function hideDayBubble() {
      document.getElementById('day-bubble').classList.add('hidden');
    }
