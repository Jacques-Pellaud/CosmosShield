    // --- QUÊTE LECTURE : livres en parallèle, sessions, XP ---
    // Chaque livre est une planète ; on peut en lire 3-4 (ou plus) en même temps,
    // en mettre en pause ou en abandonner sans pénalité.
    const READING_PLANETS = [
      ['#8b5cf6', '#4c1d95'], ['#06b6d4', '#155e75'], ['#f59e0b', '#92400e'],
      ['#ec4899', '#831843'], ['#22c55e', '#14532d'], ['#3b82f6', '#1e3a8a'],
      ['#ef4444', '#7f1d1d'], ['#14b8a6', '#134e4a']
    ];
    let readingTimer = null;
    let pendingCover = null; // couverture en cours d'édition dans la modale livre
    let readingUidCounter = 0;
    function readingUid(prefix) {
      return prefix + Date.now().toString(36) + (readingUidCounter++).toString(36) +
        Math.floor(Math.random() * 1679616).toString(36);
    }

    function defaultReadingState() {
      return { books: [], sessions: [], activeSession: null, goalMin: 15 };
    }
    function ensureReadingState() {
      if (!state.reading || typeof state.reading !== 'object') state.reading = defaultReadingState();
      if (!Array.isArray(state.reading.books)) state.reading.books = [];
      if (!Array.isArray(state.reading.sessions)) state.reading.sessions = [];
      if (!state.reading.goalMin) state.reading.goalMin = 15;
      if (state.reading.activeSession && !state.reading.books.some(b => b.id === state.reading.activeSession.bookId)) {
        state.reading.activeSession = null;
      }
    }
    // XP : 2 par minute + 5 par page, pages créditées plafonnées à un rythme
    // plausible (3 pages/min, minimum 10) pour éviter les sessions gonflées.
    function computeReadingXp(minutes, pages, finishedBook) {
      const m = Math.max(0, Math.round(minutes || 0));
      const p = Math.max(0, Math.round(pages || 0));
      const creditedPages = Math.min(p, Math.max(10, m * 3));
      return m * 2 + creditedPages * 5 + (finishedBook ? 100 : 0);
    }
    function readingLevelInfo(totalXp) {
      let level = 1, threshold = 100;
      while (totalXp >= threshold) { level++; threshold += level * 100; }
      const prev = threshold - level * 100;
      const needed = threshold - prev;
      const current = totalXp - prev;
      return { level, current, needed, pct: Math.min(100, Math.round(current / needed * 100)) };
    }
    function readingKeyOffset(key, offsetDays) {
      const parts = key.split('-').map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2] + offsetDays);
      return getDateKey(d);
    }
    // Série de jours avec au moins une session ; aujourd'hui pas encore lu
    // ne casse pas la série de la veille.
    function readingStreak(sessions, todayKey) {
      const days = new Set(sessions.map(s => s.dateKey));
      let cursor = days.has(todayKey) ? todayKey : readingKeyOffset(todayKey, -1);
      let streak = 0;
      while (days.has(cursor)) { streak++; cursor = readingKeyOffset(cursor, -1); }
      return streak;
    }
    function readingTotals() {
      ensureReadingState();
      const todayKey = getDateKey();
      const today = state.reading.sessions.filter(s => s.dateKey === todayKey);
      return {
        totalXp: state.reading.sessions.reduce((sum, s) => sum + (s.xp || 0), 0),
        todayMin: today.reduce((sum, s) => sum + (s.minutes || 0), 0),
        todayPages: today.reduce((sum, s) => sum + (s.pagesRead || 0), 0),
        streak: readingStreak(state.reading.sessions, todayKey),
        finished: state.reading.books.filter(b => b.status === 'finished').length
      };
    }
    // Recadrage centré au format couverture (2:3) : rectangle source à dessiner.
    function coverCropRect(width, height) {
      const ratio = 2 / 3;
      if (width / height > ratio) {
        const w = Math.round(height * ratio);
        return { x: Math.round((width - w) / 2), y: 0, w, h: height };
      }
      const h = Math.round(width / ratio);
      return { x: 0, y: Math.round((height - h) / 2), w: width, h };
    }
    function renderCoverPreview() {
      const box = document.getElementById('book-cover-preview');
      const removeBtn = document.getElementById('book-cover-remove');
      if (pendingCover) {
        box.innerHTML = `<img src="${pendingCover}" alt="Couverture" class="w-full h-full object-cover" />`;
        box.style.borderStyle = 'solid';
        removeBtn.classList.remove('hidden');
      } else {
        box.innerHTML = '<i data-lucide="book-open" class="w-8 h-8"></i>';
        box.style.borderStyle = 'dashed';
        removeBtn.classList.add('hidden');
        if (window.lucide) lucide.createIcons();
      }
    }
    function removeCover() {
      pendingCover = null;
      document.getElementById('book-cover-input').value = '';
      renderCoverPreview();
    }
    // Dans l'app Android, le natif lit et réduit la photo lui-même :
    // la WebView ne peut pas lire les URI content:// du sélecteur.
    function pickCoverPhoto(fromCamera) {
      if (NATIVE && window.AndroidBridge.pickCover) {
        nb(fromCamera ? 'pickCover' : 'pickCoverGallery');
      } else document.getElementById('book-cover-input').click();
    }
    window.__onCoverPicked = function (dataUrl) {
      pendingCover = dataUrl;
      renderCoverPreview();
      toast('Couverture ajoutée');
    };
    window.__onCoverError = function (detail) {
      toast('Photo illisible' + (detail ? ' : ' + String(detail).slice(0, 120) : ', réessaie avec une autre image'));
    };
    // Repli navigateur web : photo recadrée 2:3, réduite à 360x540 JPEG,
    // stockée en data URL locale (quelques dizaines de Ko par livre).
    async function onCoverSelected(input) {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      try {
        let bitmap;
        if (window.createImageBitmap) {
          bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
        } else {
          bitmap = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = URL.createObjectURL(file);
          });
        }
        const srcW = bitmap.width, srcH = bitmap.height;
        const crop = coverCropRect(srcW, srcH);
        const canvas = document.createElement('canvas');
        canvas.width = 360; canvas.height = 540;
        canvas.getContext('2d').drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, 360, 540);
        if (bitmap.close) bitmap.close();
        pendingCover = canvas.toDataURL('image/jpeg', 0.82);
        renderCoverPreview();
        toast('Couverture ajoutée');
      } catch (e) {
        console.error('Couverture illisible', e);
        toast('Photo illisible, réessaie avec une autre image');
      }
    }
    // Couvertures : en natif, fichiers internes servis sous covers/<id>.jpg ;
    // en navigateur, data URL dans l'état (repli inchangé).
    function coverSrc(book) {
      if (!book.cover) return null;
      return book.cover + (book.coverV ? '?v=' + book.coverV : '');
    }
    // Migration idempotente : base64 -> fichier natif, vérifiée avant de
    // retirer le base64 de l'état. En cas d'échec, on garde le base64.
    function migrateCoversToFiles() {
      if (!NATIVE || !window.AndroidBridge.saveCover) return 0;
      ensureReadingState();
      let migrated = 0;
      state.reading.books.forEach(book => {
        if (book.cover && book.cover.startsWith('data:')) {
          const ok = nb('saveCover', book.id, book.cover) && nb('hasCover', book.id);
          if (ok) {
            book.cover = 'covers/' + book.id + '.jpg';
            book.coverV = Date.now();
            migrated++;
          }
        }
      });
      if (migrated) saveState();
      return migrated;
    }
    // Visuel d'un livre : sa couverture si elle existe, sinon sa planète.
    function bookVisual(book, coverClass, orbClass) {
      if (book.cover) {
        return `<img src="${esc(coverSrc(book))}" alt="Couverture de ${esc(book.title)}" class="${coverClass} rounded-lg object-cover shrink-0" style="border:1px solid var(--cs-card-border)" />`;
      }
      return planetOrb(book, orbClass);
    }
    function planetOrb(book, sizeClass) {
      const seed = String(book.title || '') + '|' + String(book.id);
      let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
      const idx = h % READING_PLANETS.length;
      const colors = READING_PLANETS[idx];
      return `<div class="${sizeClass} rounded-full shrink-0" title="${esc(book.title)}" style="background:radial-gradient(circle at 32% 30%, ${colors[0]}, ${colors[1]} 72%);box-shadow:inset -4px -4px 8px rgba(0,0,0,0.35)"></div>`;
    }
    function bookProgressPct(book) {
      if (!book.totalPages) return null;
      return Math.min(100, Math.round((book.currentPage || 0) / book.totalPages * 100));
    }

    // Stats 7 jours (phase 5, fonction pure testée).
    function weeklyReadingStats(sessions, todayKey) {
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const key = readingKeyOffset(todayKey, -i);
        const day = sessions.filter(s => s.dateKey === key);
        days.push({
          key,
          minutes: day.reduce((sum, s) => sum + (s.minutes || 0), 0),
          pages: day.reduce((sum, s) => sum + (s.pagesRead || 0), 0)
        });
      }
      return days;
    }
    // Estimation de fin selon le rythme récent du livre (14 jours).
    // Retourne { daysLeft, dateKey, pagesPerDay } ou null si insuffisant.
    function estimateFinish(book, sessions, todayKey) {
      if (!book || !book.totalPages) return null;
      const remaining = book.totalPages - (book.currentPage || 0);
      if (remaining <= 0) return null;
      const cutoff = readingKeyOffset(todayKey, -13);
      const recent = sessions.filter(s => s.bookId === book.id && s.dateKey >= cutoff);
      const pages = recent.reduce((sum, s) => sum + (s.pagesRead || 0), 0);
      if (recent.length < 2 || pages <= 0) return null;
      const firstKey = recent.reduce((min, s) => s.dateKey < min ? s.dateKey : min, todayKey);
      const spanDays = Math.max(1, Math.round(
        (new Date(todayKey) - new Date(firstKey)) / 86400000) + 1);
      const pagesPerDay = pages / spanDays;
      const daysLeft = Math.ceil(remaining / pagesPerDay);
      return { daysLeft, dateKey: readingKeyOffset(todayKey, daysLeft), pagesPerDay };
    }
    function renderWeeklyStats() {
      const el = document.getElementById('reading-week-stats');
      if (!el) return;
      const days = weeklyReadingStats(state.reading.sessions, getDateKey());
      const max = Math.max(1, ...days.map(d => d.minutes));
      const totalMin = days.reduce((sum, d) => sum + d.minutes, 0);
      const totalPages = days.reduce((sum, d) => sum + d.pages, 0);
      const labels = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
      el.innerHTML = `
        <div class="flex items-end gap-1.5" style="height:72px" role="img"
             aria-label="Lecture des 7 derniers jours : ${totalMin} minutes, ${totalPages} pages">
          ${days.map(d => {
            const h = Math.max(4, Math.round(d.minutes / max * 56));
            const dow = new Date(d.key + 'T12:00:00').getDay();
            return `<div class="flex-1 flex flex-col items-center justify-end gap-1">
              <span class="text-[9px] font-mono-num cs-text-dim">${d.minutes || ''}</span>
              <div class="w-full rounded-t-md" style="height:${h}px;background:${d.minutes ? 'var(--cs-accent)' : 'var(--cs-grid-empty)'}"></div>
              <span class="text-[9px] cs-text-dim">${labels[dow]}</span>
            </div>`;
          }).join('')}
        </div>
        <p class="text-[11px] cs-text-dim">${totalMin} min • ${totalPages} pages sur 7 jours</p>`;
    }
    function renderReading() {
      ensureReadingState();
      const totals = readingTotals();
      const info = readingLevelInfo(totals.totalXp);
      const goal = state.reading.goalMin;
      document.getElementById('reading-level').textContent = 'Niv. ' + info.level;
      document.getElementById('reading-xp-total').textContent = totals.totalXp;
      document.getElementById('reading-xp-bar').style.width = info.pct + '%';
      document.getElementById('reading-xp-next').textContent = `${info.current} / ${info.needed} XP avant le niveau ${info.level + 1}`;
      document.getElementById('reading-streak').textContent = totals.streak + (totals.streak > 1 ? ' jours' : ' jour');
      document.getElementById('reading-today-min').textContent = totals.todayMin + ' min';
      document.getElementById('reading-today-detail').textContent = totals.todayPages + (totals.todayPages > 1 ? ' pages lues' : ' page lue');
      document.getElementById('reading-goal-bar').style.width = Math.min(100, Math.round(totals.todayMin / goal * 100)) + '%';
      document.getElementById('reading-goal-label').textContent = totals.todayMin >= goal
        ? 'Objectif du jour atteint. La planète avance.'
        : `Objectif : ${goal} minutes. Ouvrir le livre, c'est déjà réussir.`;
      document.querySelectorAll('#reading-goal-btns button').forEach(btn => {
        const active = Number(btn.getAttribute('data-goal')) === goal;
        btn.style.background = active ? 'var(--cs-accent)' : '';
        btn.style.color = active ? '#ffffff' : '';
      });
      updateReadingTodayCard(totals, info);
      renderWeeklyStats();
      renderWidgetReadingBanner();
      renderReadingActive();
      renderReadingBooks();
      renderReadingSessions();
      if (window.lucide) lucide.createIcons();
    }

    function updateReadingTodayCard(totals, info) {
      ensureReadingState();
      totals = totals || readingTotals();
      info = info || readingLevelInfo(totals.totalXp);
      const cardText = document.getElementById('reading-today-card-text');
      if (!cardText) return;
      cardText.textContent = totals.todayMin > 0
        ? `${totals.todayMin} min aujourd'hui — objectif ${state.reading.goalMin} min`
        : `0 min aujourd'hui — ouvre un livre`;
      document.getElementById('reading-today-card-sub').textContent =
        `Niveau ${info.level} • ${totals.totalXp} XP • série de ${totals.streak} ${totals.streak > 1 ? 'jours' : 'jour'}`;
    }
    function renderReadingActive() {
      const active = state.reading.activeSession;
      const card = document.getElementById('reading-active-card');
      if (!active) { card.classList.add('hidden'); stopReadingTimer(); return; }
      const book = state.reading.books.find(b => b.id === active.bookId);
      card.classList.remove('hidden');
      document.getElementById('reading-active-title').textContent = book ? book.title : 'Livre';
      document.getElementById('reading-active-visual').innerHTML = book ? bookVisual(book, 'w-10 h-14', 'w-10 h-10') : '';
      document.getElementById('reading-active-sub').textContent =
        `Page de départ : ${active.startPage}` + (active.pausedAt ? ' • en pause' : '');
      document.getElementById('reading-pause-label').textContent = active.pausedAt ? 'Reprendre' : 'Pause';
      updateReadingElapsed();
      startReadingTimer();
    }
    function readingElapsedSec() {
      const active = state.reading.activeSession;
      if (!active) return 0;
      const end = active.pausedAt || Date.now();
      return Math.max(0, Math.floor((active.accumulatedSec || 0) + (end - active.startedAt) / 1000));
    }
    function formatElapsed(sec) {
      const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
      const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
      return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }
    function updateReadingElapsed() {
      if (document.hidden) return;
      const el = document.getElementById('reading-active-elapsed');
      if (el) el.textContent = formatElapsed(readingElapsedSec());
    }
    function startReadingTimer() {
      if (readingTimer) return;
      readingTimer = setInterval(updateReadingElapsed, 1000);
    }
    function stopReadingTimer() {
      if (readingTimer) { clearInterval(readingTimer); readingTimer = null; }
    }

    function renderReadingBooks() {
      const shelf = state.reading.books.filter(b => b.status === 'reading' || b.status === 'paused');
      const done = state.reading.books.filter(b => b.status === 'finished' || b.status === 'abandoned');
      const finished = state.reading.books.filter(b => b.status === 'finished');
      document.getElementById('reading-empty').classList.toggle('hidden', state.reading.books.length > 0);
      const activeId = state.reading.activeSession ? state.reading.activeSession.bookId : null;
      document.getElementById('reading-books').innerHTML = shelf.map(book => {
        const pct = bookProgressPct(book);
        const paused = book.status === 'paused';
        return `
        <div class="cs-card rounded-2xl p-3.5 space-y-2.5" style="${paused ? 'opacity:0.65' : ''}">
          <div class="flex items-center gap-3">
            ${bookVisual(book, 'w-12 h-16', 'w-10 h-10')}
            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold truncate" style="color:var(--cs-text)">${esc(book.title)}</p>
              <p class="text-[11px] cs-text-dim truncate">${book.author ? esc(book.author) + ' • ' : ''}page ${book.currentPage || 0}${book.totalPages ? ' / ' + book.totalPages : ''}${pct !== null ? ' • ' + pct + ' %' : ''}${paused ? ' • en pause' : ''}</p>
              ${(() => { const est = estimateFinish(book, state.reading.sessions, getDateKey());
                return est ? `<p class="text-[11px] cs-text-accent">Fin estimée vers le ${new Date(est.dateKey + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} (rythme récent)</p>` : ''; })()}
            </div>
            ${activeId === book.id
              ? '<span class="text-[10px] font-bold px-2 py-1 rounded-full cs-badge shrink-0">EN COURS</span>'
              : `<button data-action="startReadingSession" data-id="${book.id}" ${paused ? 'disabled' : ''} class="px-3.5 py-2 rounded-xl cs-btn-primary text-xs font-bold shrink-0 active:scale-95" style="${paused ? 'opacity:0.4' : ''}">Lire</button>`}
          </div>
          ${pct !== null ? `<div class="w-full h-1.5 rounded-full overflow-hidden" style="background:var(--cs-grid-empty)"><div class="h-full" style="width:${pct}%;background:linear-gradient(to right, var(--cs-accent), var(--cs-accent2))"></div></div>` : ''}
          <div class="flex flex-wrap gap-1.5 text-[10px] font-semibold">
            <button data-action="openBookModal" data-id="${book.id}" class="px-2 py-1.5 rounded-lg cs-btn-subtle flex items-center gap-1"><i data-lucide="pencil" class="w-3 h-3"></i>Éditer</button>
            <button data-action="toggleBookPaused" data-id="${book.id}" class="px-2 py-1.5 rounded-lg cs-btn-subtle flex items-center gap-1"><i data-lucide="${paused ? 'play' : 'pause'}" class="w-3 h-3"></i>${paused ? 'Reprendre' : 'Pause'}</button>
            <button data-action="finishBook" data-id="${book.id}" class="px-2 py-1.5 rounded-lg cs-btn-subtle flex items-center gap-1"><i data-lucide="check" class="w-3 h-3"></i>Terminé</button>
            <button data-action="abandonBook" data-id="${book.id}" class="px-2 py-1.5 rounded-lg cs-btn-subtle flex items-center gap-1"><i data-lucide="archive" class="w-3 h-3"></i>Abandonner</button>
            <button aria-label="Supprimer le livre" data-action="deleteBook" data-id="${book.id}" class="px-2 py-1.5 rounded-lg cs-bg-danger ml-auto" style="color:var(--cs-danger-text)"><i data-lucide="trash-2" class="w-3 h-3"></i></button>
          </div>
        </div>`;
      }).join('');
      document.getElementById('reading-finished-count').textContent =
        finished.length + (finished.length > 1 ? ' livres terminés' : ' livre terminé');
      document.getElementById('reading-constellation').innerHTML = finished.length
        ? finished.map(book => bookVisual(book, 'w-10 h-14', 'w-7 h-7')).join('')
        : '<p class="text-[11px] cs-text-dim">Termine un premier livre pour allumer ta constellation.</p>';
      document.getElementById('reading-shelf-done').innerHTML = done.map(book => `
        <div class="flex items-center gap-2.5 py-1">
          ${bookVisual(book, 'w-5 h-7', 'w-5 h-5')}
          <p class="text-xs flex-1 truncate" style="color:var(--cs-text)">${esc(book.title)}</p>
          <span class="text-[10px] font-bold cs-text-dim">${book.status === 'finished' ? 'TERMINÉ' : 'ABANDONNÉ'}</span>
          <button data-action="reactivateBook" data-id="${book.id}" class="text-[10px] font-semibold cs-text-accent">Reprendre</button>
          <button aria-label="Supprimer le livre" data-action="deleteBook" data-id="${book.id}" class="cs-text-dim"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>`).join('');
    }

    function renderReadingSessions() {
      const recent = [...state.reading.sessions].sort((a, b) => b.endedAt - a.endedAt).slice(0, 8);
      document.getElementById('reading-sessions').innerHTML = recent.length ? recent.map(s => {
        const book = state.reading.books.find(b => b.id === s.bookId);
        const date = new Date(s.endedAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
        return `
        <div class="cs-card rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
          ${book ? bookVisual(book, 'w-6 h-9', 'w-6 h-6') : ''}
          <div class="min-w-0 flex-1">
            <p class="text-xs font-bold truncate" style="color:var(--cs-text)">${book ? esc(book.title) : 'Livre supprimé'}</p>
            <p class="text-[10px] cs-text-dim capitalize">${date} • ${s.minutes} min • ${s.pagesRead} ${s.pagesRead > 1 ? 'pages' : 'page'}</p>
          </div>
          <span class="text-xs font-extrabold cs-text-accent shrink-0">+${s.xp} XP</span>
          <button aria-label="Supprimer la session" data-action="deleteReadingSession" data-id="${s.id}" class="cs-text-dim shrink-0"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
        </div>`;
      }).join('') : '<p class="text-[11px] cs-text-dim">Aucune session pour le moment. La première est la plus importante.</p>';
    }

    function setReadingGoal(min) {
      ensureReadingState();
      state.reading.goalMin = min;
      saveState(); renderReading();
    }
    function openBookModal(bookId) {
      ensureReadingState();
      const book = bookId ? state.reading.books.find(b => b.id === bookId) : null;
      document.getElementById('book-modal-title').textContent = book ? 'Éditer le livre' : 'Ajouter un livre';
      document.getElementById('book-edit-id').value = book ? book.id : '';
      document.getElementById('book-title').value = book ? book.title : '';
      document.getElementById('book-author').value = book ? (book.author || '') : '';
      document.getElementById('book-total').value = book && book.totalPages ? book.totalPages : '';
      document.getElementById('book-current').value = book ? (book.currentPage || 0) : 0;
      pendingCover = book ? (book.cover || null) : null;
      renderCoverPreview();
      showModal('book-modal');
      if (window.lucide) lucide.createIcons();
    }
    function closeBookModal() { hideModal('book-modal'); }
    function saveBook() {
      ensureReadingState();
      const title = document.getElementById('book-title').value.trim();
      if (!title) { toast('Donne un titre au livre'); return; }
      const total = Math.max(0, parseInt(document.getElementById('book-total').value, 10) || 0);
      let current = Math.max(0, parseInt(document.getElementById('book-current').value, 10) || 0);
      if (total > 0) current = Math.min(current, total);
      const editId = document.getElementById('book-edit-id').value;
      const bookId = editId || readingUid('book_');
      // Couverture : en natif, on écrit le fichier et l'état ne garde
      // que le chemin ; en navigateur, la data URL reste dans l'état.
      let coverValue = pendingCover;
      let coverV = null;
      if (pendingCover && pendingCover.startsWith('data:') && NATIVE && window.AndroidBridge.saveCover) {
        if (nb('saveCover', bookId, pendingCover) && nb('hasCover', bookId)) {
          coverValue = 'covers/' + bookId + '.jpg';
          coverV = Date.now();
        }
      }
      if (!pendingCover && NATIVE && window.AndroidBridge.deleteCover) {
        nb('deleteCover', bookId);
      }
      if (editId) {
        const book = state.reading.books.find(b => b.id === editId);
        if (book) {
          book.title = title;
          book.author = document.getElementById('book-author').value.trim();
          book.totalPages = total;
          book.currentPage = current;
          book.cover = coverValue;
          book.coverV = coverV || book.coverV || null;
          if (book.status === 'finished' && total > 0 && current < total) book.status = 'reading';
        }
      } else {
        state.reading.books.push({
          id: bookId,
          title, author: document.getElementById('book-author').value.trim(),
          totalPages: total, currentPage: current, status: 'reading', addedAt: Date.now(),
          cover: coverValue, coverV
        });
      }
      saveState(); closeBookModal(); renderReading();
      toast(editId ? 'Livre mis à jour' : 'Planète ajoutée à ton système');
    }
    function toggleBookPaused(bookId) {
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book) return;
      book.status = book.status === 'paused' ? 'reading' : 'paused';
      saveState(); renderReading();
    }
    function finishBook(bookId) {
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book) return;
      if (book.totalPages) book.currentPage = book.totalPages;
      book.status = 'finished';
      saveState(); renderReading();
      toast('Livre terminé — une étoile de plus dans ta constellation');
    }
    function abandonBook(bookId) {
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book) return;
      book.status = 'abandoned';
      saveState(); renderReading();
      toast('Livre abandonné, sans pénalité. Le suivant t\'attend.');
    }
    function reactivateBook(bookId) {
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book) return;
      book.status = 'reading';
      saveState(); renderReading();
    }
    function deleteBook(bookId) {
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book) return;
      if (!confirm(`Supprimer « ${book.title} » ? Ses sessions et leur XP restent comptées.`)) return;
      if (state.reading.activeSession && state.reading.activeSession.bookId === bookId) state.reading.activeSession = null;
      if (NATIVE && window.AndroidBridge.deleteCover) nb('deleteCover', bookId);
      state.reading.books = state.reading.books.filter(b => b.id !== bookId);
      saveState(); renderReading();
    }

    function startReadingSession(bookId) {
      ensureReadingState();
      if (state.reading.activeSession) { toast('Une session est déjà en cours'); switchTab('reading'); return; }
      if (widgetReadingBusy()) {
        toast(widgetReading.pendingStart
          ? 'Attribue d\'abord ta session widget'
          : 'Session widget en cours : arrête-la pour choisir le livre');
        switchTab('reading'); return;
      }
      const book = state.reading.books.find(b => b.id === bookId);
      if (!book || book.status !== 'reading') return;
      state.reading.activeSession = {
        bookId, startedAt: Date.now(), accumulatedSec: 0,
        pausedAt: null, startPage: book.currentPage || 0
      };
      saveState(); renderReading();
      toast('Bonne lecture. Le minuteur tourne, pose le téléphone.');
    }
    function toggleReadingPause() {
      const active = state.reading.activeSession;
      if (!active) return;
      if (active.pausedAt) {
        active.startedAt = Date.now();
        active.pausedAt = null;
      } else {
        active.accumulatedSec = readingElapsedSec();
        active.pausedAt = Date.now();
      }
      saveState(); renderReadingActive();
      if (window.lucide) lucide.createIcons();
    }
    function cancelReadingSession() {
      if (!confirm('Annuler la session en cours sans l\'enregistrer ?')) return;
      state.reading.activeSession = null;
      saveState(); renderReading();
    }
    function openFinishReadingModal() {
      const active = state.reading.activeSession;
      if (!active) return;
      const book = state.reading.books.find(b => b.id === active.bookId);
      document.getElementById('finish-reading-book').textContent =
        (book ? book.title : 'Livre') + ` — départ page ${active.startPage}`;
      document.getElementById('finish-end-page').value = book ? (book.currentPage || 0) : active.startPage;
      document.getElementById('finish-minutes').value = Math.max(1, Math.round(readingElapsedSec() / 60));
      updateFinishXpPreview();
      showModal('finish-reading-modal');
      if (window.lucide) lucide.createIcons();
    }
    function closeFinishReadingModal() { hideModal('finish-reading-modal'); }
    function updateFinishXpPreview() {
      const active = state.reading.activeSession;
      if (!active) return;
      const book = state.reading.books.find(b => b.id === active.bookId);
      const endPage = Math.max(0, parseInt(document.getElementById('finish-end-page').value, 10) || 0);
      const minutes = Math.max(1, parseInt(document.getElementById('finish-minutes').value, 10) || 1);
      const pages = Math.max(0, endPage - active.startPage);
      const finished = !!(book && book.totalPages && endPage >= book.totalPages);
      document.getElementById('finish-xp-preview').textContent =
        `${pages} ${pages > 1 ? 'pages' : 'page'} • +${computeReadingXp(minutes, pages, finished)} XP` + (finished ? ' (livre terminé !)' : '');
    }
    function recordReadingSession(book, minutes, pagesRead, endPage, opts) {
      const finished = !!(book.totalPages && endPage >= book.totalPages);
      const beforeLevel = readingLevelInfo(readingTotals().totalXp).level;
      const xp = computeReadingXp(minutes, pagesRead, finished);
      book.currentPage = book.totalPages ? Math.min(endPage, book.totalPages) : endPage;
      if (finished) book.status = 'finished';
      // opts.endedAt : session widget attribuée après coup, datée à sa fin.
      const endedAt = (opts && opts.endedAt) || Date.now();
      const dateKey = getDateKey(new Date(endedAt));
      state.reading.sessions.push({
        id: readingUid('sess_'), bookId: book.id,
        dateKey, endedAt,
        minutes, pagesRead, xp
      });
      // Une vraie session coche l'habitude lecture du jour, si elle existe.
      if (minutes >= 10) {
        const habit = state.habits.find(h => h.id === 'hab_book' || h.name.toLowerCase().includes('lecture'));
        if (habit) {
          const rec = getDayRec(dateKey);
          if (!rec.completedHabits.includes(habit.id)) rec.completedHabits.push(habit.id);
        }
      }
      saveState(); renderReading(); renderToday();
      const afterLevel = readingLevelInfo(readingTotals().totalXp).level;
      toast(afterLevel > beforeLevel
        ? `Niveau ${afterLevel} atteint ! +${xp} XP`
        : `Session enregistrée : +${xp} XP`);
    }
    function saveFinishedReadingSession() {
      const active = state.reading.activeSession;
      if (!active) { closeFinishReadingModal(); return; }
      const book = state.reading.books.find(b => b.id === active.bookId);
      const endPage = Math.max(0, parseInt(document.getElementById('finish-end-page').value, 10) || 0);
      const minutes = Math.max(1, parseInt(document.getElementById('finish-minutes').value, 10) || 1);
      const pages = Math.max(0, endPage - active.startPage);
      state.reading.activeSession = null;
      closeFinishReadingModal();
      if (book) recordReadingSession(book, minutes, pages, endPage);
      else { saveState(); renderReading(); }
    }
    function openManualSessionModal() {
      ensureReadingState();
      if (widgetReading.startedAt) {
        toast('Session widget en cours : arrête-la pour choisir le livre');
        switchTab('reading'); return;
      }
      const shelf = state.reading.books.filter(b => b.status === 'reading' || b.status === 'paused');
      if (!shelf.length) { toast('Ajoute d\'abord un livre à ton étagère'); openBookModal(); return; }
      document.getElementById('manual-book').innerHTML =
        shelf.map(b => `<option value="${b.id}">${esc(b.title)}</option>`).join('');
      document.getElementById('manual-minutes').value = '';
      document.getElementById('manual-pages').value = '';
      showModal('manual-session-modal');
      if (window.lucide) lucide.createIcons();
    }
    function closeManualSessionModal() { hideModal('manual-session-modal'); }
    function saveManualSession() {
      const book = state.reading.books.find(b => b.id === document.getElementById('manual-book').value);
      const minutes = Math.max(1, parseInt(document.getElementById('manual-minutes').value, 10) || 0);
      const pages = Math.max(0, parseInt(document.getElementById('manual-pages').value, 10) || 0);
      if (!book || !minutes) { toast('Indique au moins les minutes lues'); return; }
      closeManualSessionModal();
      recordReadingSession(book, minutes, pages, (book.currentPage || 0) + pages);
    }
    function deleteReadingSession(sessionId) {
      const session = state.reading.sessions.find(s => s.id === sessionId);
      if (!session) return;
      if (!confirm('Supprimer cette session ? Son XP sera retiré.')) return;
      const book = state.reading.books.find(b => b.id === session.bookId);
      if (book) {
        book.currentPage = Math.max(0, (book.currentPage || 0) - (session.pagesRead || 0));
        if (book.status === 'finished' && book.totalPages && book.currentPage < book.totalPages) book.status = 'reading';
      }
      state.reading.sessions = state.reading.sessions.filter(s => s.id !== sessionId);
      saveState(); renderReading();
    }

    // --- Widget « Cosmos Lecture » : session générique (1.2.0) ---
    // Démarrée sans livre depuis l'écran d'accueil (état natif Prefs),
    // attribuée à un livre à la fin. Minutes créditées : arrondi au plus
    // proche, minimum 1 dès 30 s ; en dessous, on propose de jeter.
    let widgetReading = { startedAt: 0, pendingStart: 0, pendingEnd: 0 };
    let widgetTimer = null;
    let widgetSelectedBookId = null;

    function widgetCreditedMinutes(startMs, endMs) {
      const sec = Math.max(0, (endMs - startMs) / 1000);
      if (sec < 30) return 0;
      return Math.max(1, Math.round(sec / 60));
    }
    function widgetReadingBusy() {
      return !!(widgetReading.startedAt || widgetReading.pendingStart);
    }
    // Attribution pure (testée) : prépare l'enregistrement sans toucher
    // à l'état. Retourne null si durée trop courte ou livre invalide.
    function planWidgetAttribution(book, pendingStart, pendingEnd, pages) {
      if (!book || !pendingStart || !pendingEnd || pendingEnd <= pendingStart) return null;
      const minutes = widgetCreditedMinutes(pendingStart, pendingEnd);
      if (!minutes) return null;
      const pagesRead = Math.max(0, Math.round(pages || 0));
      return {
        minutes, pagesRead,
        endPage: (book.currentPage || 0) + pagesRead,
        endedAt: pendingEnd,
        reactivate: book.status === 'paused'
      };
    }
    function refreshWidgetReading() {
      if (NATIVE && window.AndroidBridge.getWidgetReading) {
        const r = nbJson('getWidgetReading');
        if (r) widgetReading = {
          startedAt: r.startedAt || 0,
          pendingStart: r.pendingStart || 0,
          pendingEnd: r.pendingEnd || 0
        };
      }
      renderWidgetReadingBanner();
      return widgetReading;
    }
    function widgetClock(ms) {
      return new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    function renderWidgetReadingBanner() {
      const banner = document.getElementById('widget-reading-banner');
      if (!banner) return;
      if (widgetReading.startedAt) {
        banner.classList.remove('hidden');
        banner.innerHTML = `
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[10px] uppercase tracking-wider font-bold cs-text-accent">Session widget en cours</p>
              <p class="text-sm font-bold" style="color:var(--cs-text)">Lecture depuis ${widgetClock(widgetReading.startedAt)}</p>
              <p class="text-[11px] cs-text-dim">Tu choisiras le livre à la fin.</p>
            </div>
            <span id="widget-reading-elapsed" class="font-mono-num text-2xl font-extrabold shrink-0" style="color:var(--cs-text)">${formatElapsed(Math.floor((Date.now() - widgetReading.startedAt) / 1000))}</span>
          </div>
          <button onclick="stopWidgetReadingFromApp()" class="w-full py-2.5 rounded-xl cs-btn-primary text-xs font-bold active:scale-95">Arrêter et choisir le livre</button>`;
        if (!widgetTimer) {
          widgetTimer = setInterval(() => {
            const el = document.getElementById('widget-reading-elapsed');
            if (el && widgetReading.startedAt && !document.hidden) {
              el.textContent = formatElapsed(Math.floor((Date.now() - widgetReading.startedAt) / 1000));
            }
          }, 1000);
        }
      } else if (widgetReading.pendingStart) {
        if (widgetTimer) { clearInterval(widgetTimer); widgetTimer = null; }
        const mins = widgetCreditedMinutes(widgetReading.pendingStart, widgetReading.pendingEnd);
        banner.classList.remove('hidden');
        banner.innerHTML = `
          <div class="min-w-0">
            <p class="text-[10px] uppercase tracking-wider font-bold cs-text-accent">Session widget à attribuer</p>
            <p class="text-sm font-bold" style="color:var(--cs-text)">${mins ? mins + ' min' : 'Moins d\'une minute'} de lecture ${widgetClock(widgetReading.pendingStart)} → ${widgetClock(widgetReading.pendingEnd)}</p>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="openWidgetSessionModal()" class="py-2.5 rounded-xl cs-btn-primary text-xs font-bold active:scale-95">Attribuer</button>
            <button onclick="discardWidgetSession()" class="py-2.5 rounded-xl cs-bg-danger text-xs font-bold" style="color:var(--cs-danger-text)">Jeter</button>
          </div>`;
      } else {
        if (widgetTimer) { clearInterval(widgetTimer); widgetTimer = null; }
        banner.classList.add('hidden');
        banner.innerHTML = '';
      }
      if (window.lucide) lucide.createIcons();
    }
    function stopWidgetReadingFromApp() {
      if (NATIVE && window.AndroidBridge.stopWidgetReading) nb('stopWidgetReading');
      refreshWidgetReading();
      if (widgetReading.pendingStart) openWidgetSessionModal();
    }
    function openWidgetSessionModal() {
      ensureReadingState();
      refreshWidgetReading();
      if (!widgetReading.pendingStart) return;
      const mins = widgetCreditedMinutes(widgetReading.pendingStart, widgetReading.pendingEnd);
      document.getElementById('widget-session-duration').textContent = mins
        ? `📖 ${mins} min de lecture (${widgetClock(widgetReading.pendingStart)} → ${widgetClock(widgetReading.pendingEnd)})`
        : 'Session de moins de 30 secondes : trop courte pour compter, tu peux la jeter.';
      const shelf = state.reading.books.filter(b => b.status === 'reading' || b.status === 'paused');
      if (!shelf.some(b => b.id === widgetSelectedBookId)) {
        widgetSelectedBookId = shelf.length === 1 ? shelf[0].id : null;
      }
      const list = document.getElementById('widget-session-books');
      list.innerHTML = shelf.length ? shelf.map(book => `
        <button data-action="selectWidgetBook" data-id="${book.id}"
          class="w-full cs-card rounded-2xl px-3 py-2.5 flex items-center gap-3 text-left active:scale-95"
          style="${book.id === widgetSelectedBookId ? 'border-color:var(--cs-accent);box-shadow:0 0 0 1px var(--cs-accent)' : ''}"
          aria-pressed="${book.id === widgetSelectedBookId}">
          ${bookVisual(book, 'w-8 h-12', 'w-8 h-8')}
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-bold truncate" style="color:var(--cs-text)">${esc(book.title)}</span>
            <span class="block text-[11px] cs-text-dim truncate">${book.author ? esc(book.author) + ' • ' : ''}page ${book.currentPage || 0}${book.totalPages ? ' / ' + book.totalPages : ''}${book.status === 'paused' ? ' • en pause (sera réactivé)' : ''}</span>
          </span>
          ${book.id === widgetSelectedBookId ? '<i data-lucide="check-circle-2" class="w-5 h-5 cs-text-accent shrink-0"></i>' : ''}
        </button>`).join('')
        : `<p class="text-xs cs-text-dim text-center">Aucun livre en cours. Ajoute-en un, ta session reste en attente.</p>
           <button onclick="closeWidgetSessionModal(); openBookModal()" class="w-full py-2.5 rounded-xl cs-btn-primary text-xs font-bold">Ajouter un livre</button>`;
      document.getElementById('widget-session-pages').value = '';
      updateWidgetSessionPreview();
      showModal('widget-session-modal');
      if (window.lucide) lucide.createIcons();
    }
    function closeWidgetSessionModal() { hideModal('widget-session-modal'); }
    function selectWidgetBook(bookId) {
      widgetSelectedBookId = bookId;
      openWidgetSessionModal();
    }
    function updateWidgetSessionPreview() {
      const el = document.getElementById('widget-session-preview');
      const validate = document.getElementById('widget-session-validate');
      const book = state.reading.books.find(b => b.id === widgetSelectedBookId);
      const pages = Math.max(0, parseInt(document.getElementById('widget-session-pages').value, 10) || 0);
      const plan = book && planWidgetAttribution(book, widgetReading.pendingStart, widgetReading.pendingEnd, pages);
      if (!plan) {
        el.textContent = widgetCreditedMinutes(widgetReading.pendingStart, widgetReading.pendingEnd)
          ? 'Choisis le livre lu'
          : '';
        validate.disabled = true;
        validate.style.opacity = '0.4';
        return;
      }
      const finished = !!(book.totalPages && plan.endPage >= book.totalPages);
      el.textContent = `${plan.minutes} min • ${plan.pagesRead} ${plan.pagesRead > 1 ? 'pages' : 'page'} • +${computeReadingXp(plan.minutes, plan.pagesRead, finished)} XP` +
        (finished ? ' (livre terminé !)' : '');
      validate.disabled = false;
      validate.style.opacity = '';
    }
    function validateWidgetSession() {
      ensureReadingState();
      const book = state.reading.books.find(b => b.id === widgetSelectedBookId);
      const pages = Math.max(0, parseInt(document.getElementById('widget-session-pages').value, 10) || 0);
      const plan = book && planWidgetAttribution(book, widgetReading.pendingStart, widgetReading.pendingEnd, pages);
      if (!plan) { toast('Choisis le livre lu'); return; }
      if (plan.reactivate) book.status = 'reading';
      // On efface l'attente native d'abord : pas de double attribution.
      if (NATIVE && window.AndroidBridge.clearWidgetPending) nb('clearWidgetPending');
      widgetReading = { startedAt: 0, pendingStart: 0, pendingEnd: 0 };
      widgetSelectedBookId = null;
      closeWidgetSessionModal();
      recordReadingSession(book, plan.minutes, plan.pagesRead, plan.endPage, { endedAt: plan.endedAt });
      renderWidgetReadingBanner();
    }
    function discardWidgetSession() {
      const mins = widgetCreditedMinutes(widgetReading.pendingStart, widgetReading.pendingEnd);
      if (mins > 2 && !confirm(`Jeter cette session de ${mins} min sans l'enregistrer ?`)) return;
      if (NATIVE && window.AndroidBridge.clearWidgetPending) nb('clearWidgetPending');
      widgetReading = { startedAt: 0, pendingStart: 0, pendingEnd: 0 };
      widgetSelectedBookId = null;
      closeWidgetSessionModal();
      renderWidgetReadingBanner();
      toast('Session widget jetée');
    }
