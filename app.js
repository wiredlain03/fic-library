/* =========================================================
   app.js — Clean iPhone-Style Fic Library & Reader
   ========================================================= */

const state = {
  fics: [],
  folders: [],
  settings: { ...DEFAULT_SETTINGS, cleanSpacing: true, readerAlign: 'left' },
  learnedTags: { fandoms: [], ships: [], characters: [], tags: [] },
  filters: {
    search: '', status: 'all', folderId: null, seriesName: null,
    onlyOneShots: false, wordRange: 'all', sortBy: 'recent',
    ratings: {}, fandoms: {}, ships: {}, characters: {}, tags: {}
  },
  bulkMode: false,
  selectedIds: new Set(),
  editorTags: { fandoms: [], ships: [], characters: [], tags: [] },
  editorCover: null,
  detailFicId: null,
  editChapterIndex: null,
  editChapterFromReader: false,
  folderPickerTargetIds: [],
  pendingConflict: null,
  randomPickId: null,
  backupRestoreMode: 'merge',
  readerFicId: null,
  readerChapterIndex: 0,
  scrollSaveTimer: null,
  pinMode: 'unlock',
  pinBuffer: '',
  pinFirstEntry: '',
  hiddenAt: null,
  swReg: null
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let toastTimer = null;
function showToast(msg, ms = 2500) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function openModal(id) { $(id)?.classList.remove('hidden'); }
function closeModal(x) {
  const m = typeof x === 'string' ? $(x) : x?.closest('.modal');
  if (m) {
    m.classList.add('hidden');
    if (m.id === 'modal-add-chapter') m.style.zIndex = '';
  }
}
function closeAllModals() {
  $$('.modal').forEach((m) => {
    m.classList.add('hidden');
    if (m.id === 'modal-add-chapter') m.style.zIndex = '';
  });
}

/* ---------- Clean Editable Text <-> Safe HTML (Keeps *italics* & **bold**) ---------- */
function htmlToEditableText(html = '') {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstChild;
  if (!root) return '';

  const walk = (node) => {
    if (node.nodeType === 3) return node.nodeValue.replace(/\u00a0/g, ' ');
    if (node.nodeType !== 1) return '';
    const tag = node.nodeName.toUpperCase();
    if (tag === 'BR') return '\n';
    if (tag === 'HR') return '\n\n---\n\n';
    let inner = '';
    node.childNodes.forEach((c) => { inner += walk(c); });

    if (tag === 'EM' || tag === 'I') {
      const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return m && m[2] ? `${m[1]}*${m[2]}*${m[3]}` : inner;
    }
    if (tag === 'STRONG' || tag === 'B') {
      const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return m && m[2] ? `${m[1]}**${m[2]}**${m[3]}` : inner;
    }
    if (['P', 'DIV', 'BLOCKQUOTE', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)) {
      const t = inner.trim();
      return t ? `${t}\n\n` : '';
    }
    return inner;
  };

  return walk(root).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function editableTextToHtml(text = '') {
  const cleaned = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return '';
  return cleaned.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    if (!trimmed) return '';
    if (/^[-_=]{3,}$/.test(trimmed)) return '<hr>';
    const html = esc(trimmed)
      .replace(/\*\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^\s*](?:[^*\n]*?[^\s*])?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
    return `<p>${html}</p>`;
  }).filter(Boolean).join('\n');
}

/* ---------- Boot & Persistence ---------- */
async function init() {
  await DB.open();
  const [fics, folders, savedSettings, savedLearned] = await Promise.all([
    DB.getAll('fics'), DB.getAll('folders'),
    DB.get('meta', 'settings'), DB.get('meta', 'learnedTags')
  ]);
  state.fics = fics || [];
  state.folders = (folders || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  state.settings = { ...DEFAULT_SETTINGS, cleanSpacing: true, readerAlign: 'left', ...(savedSettings?.value || {}) };
  state.filters.sortBy = state.settings.sortBy || 'recent';
  state.learnedTags = { fandoms: [], ships: [], characters: [], tags: [], ...(savedLearned?.value || {}) };

  // Inject Spacing, Alignment & Edit This Chapter into Aa menu
  const aaBody = $('#reader-aa-panel .popover-body');
  if (aaBody && !$('#reader-clean-spacing')) {
    aaBody.insertAdjacentHTML('beforeend', `
      <label class="ios-row" style="padding:6px 0;border-bottom:none;">
        <span>✨ Auto-Clean Weird Spacing</span>
        <input type="checkbox" id="reader-clean-spacing" class="ios-switch" />
      </label>
      <div class="ios-row-stack" style="padding:4px 0;border-bottom:none;">
        <label>Text Alignment</label>
        <div class="segmented" id="reader-align-seg">
          <button type="button" data-ralign="left">Left</button>
          <button type="button" data-ralign="book">Book (Justify)</button>
        </div>
      </div>
      <button type="button" class="btn btn-soft full-width" id="btn-reader-edit-ch">✏️ Edit This Chapter</button>
    `);
  }

  // Enhance chapter editor modal with formatting hint + delete chapter button
  const chForm = $('#add-chapter-form');
  if (chForm && !$('#btn-delete-chapter')) {
    $('#add-ch-content').rows = 14;
    chForm.insertAdjacentHTML('beforeend', `
      <p class="muted small-text" style="margin:0;">Tip: Use <em>*italics*</em>, <strong>**bold**</strong>, and <code>---</code> on its own line for scene breaks.</p>
      <button type="button" class="btn btn-danger full-width hidden" id="btn-delete-chapter">Delete This Chapter</button>
    `);
  }

  applyVisualSettings();
  bindEvents();
  registerServiceWorker();
  renderAll();
  if (state.settings.pinEnabled && state.settings.pinCode) showPinScreen('unlock');
}

async function saveSettings() {
  await DB.put('meta', { key: 'settings', value: state.settings });
  applyVisualSettings();
}

async function learnTagsFromFic(fic) {
  let changed = false;
  ['fandoms', 'ships', 'characters', 'tags'].forEach((cat) => {
    const set = new Set(state.learnedTags[cat] || []);
    (fic[cat] || []).forEach((t) => {
      const c = t.trim();
      if (c && !set.has(c)) { set.add(c); changed = true; }
    });
    state.learnedTags[cat] = Array.from(set);
  });
  if (changed) await DB.put('meta', { key: 'learnedTags', value: state.learnedTags });
}

function applyVisualSettings() {
  const s = state.settings;
  document.body.classList.toggle('dark-mode', !!s.darkMode);
  document.body.setAttribute('data-font-choice', s.themeFont || 'clean');
  document.body.setAttribute('data-font-scope', s.fontScope || 'reading');
  document.title = s.appName || DEFAULT_SETTINGS.appName;
  $('#pin-stamp').textContent = s.coverStamp || DEFAULT_SETTINGS.coverStamp;
  $('#meta-theme-color').setAttribute('content', s.darkMode ? '#170f13' : '#fff5f9');

  $('#reader-view').setAttribute('data-rtheme', s.readerTheme || 'pink');
  const wrap = $('#reader-content-wrap');
  wrap.style.fontSize = `${s.readerFontSize || 17}px`;
  wrap.style.lineHeight = `${s.readerLineHeight || 1.72}`;
  wrap.style.paddingLeft = `${s.readerMargins || 18}px`;
  wrap.style.paddingRight = `${s.readerMargins || 18}px`;
  $('#reader-body').classList.toggle('align-book', s.readerAlign === 'book');
  $('#reader-dim-overlay').style.opacity = `${(s.readerDim || 0) / 100}`;
  $('#fic-container').className = `fic-container view-${s.viewMode || 'list'}`;
  updateHeaderContext();
}

function updateHeaderContext() {
  const back = $('#lib-back-pill');
  const titleEl = $('#header-app-name');
  const fldLabel = $('#active-folder-label');
  if (state.filters.folderId) {
    const fld = state.folders.find((f) => f.id === state.filters.folderId);
    titleEl.textContent = fld ? `${fld.emoji || '🎀'} ${fld.name}` : 'Folder';
    fldLabel.textContent = fld ? fld.name : 'Folder';
    back.classList.remove('hidden');
  } else if (state.filters.seriesName) {
    titleEl.textContent = `📚 ${state.filters.seriesName}`;
    fldLabel.textContent = 'Series';
    back.classList.remove('hidden');
  } else {
    titleEl.textContent = state.settings.appName || DEFAULT_SETTINGS.appName;
    fldLabel.textContent = 'All';
    back.classList.add('hidden');
  }
}

/* ---------- Service Worker & App Updater ---------- */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    $('#sw-version-label').textContent = 'Not supported';
    return;
  }
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    state.swReg = reg;
    updateSwLabel();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          showToast('Update ready! Tap Settings → Check Updates ✨', 3500);
        }
      });
    });
  }).catch(() => { $('#sw-version-label').textContent = 'Local preview mode'; });
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload());
}

function updateSwLabel() {
  if (!navigator.serviceWorker.controller) {
    $('#sw-version-label').textContent = 'Offline ready after reload';
    return;
  }
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => { $('#sw-version-label').textContent = `Offline active (${e.data?.version || 'v2'})`; };
  navigator.serviceWorker.controller.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
}

async function checkAppUpdate() {
  if (!state.swReg) return showToast('Offline cache activates on GitHub Pages ♥');
  try {
    await state.swReg.update();
    if (state.swReg.waiting) { state.swReg.waiting.postMessage({ type: 'SKIP_WAITING' }); showToast('Updating ✨'); }
    else { showToast('Already on the latest version ♥'); updateSwLabel(); }
  } catch { showToast('Offline right now — running from local cache ♥'); }
}

/* ---------- Filtering & Sorting ---------- */
function getFilteredFics() {
  const f = state.filters;
  const q = f.search.trim().toLowerCase();

  const list = state.fics.filter((fic) => {
    if (f.folderId && !(fic.folders || []).includes(f.folderId)) return false;
    if (f.seriesName && (fic.seriesName || '').toLowerCase() !== f.seriesName.toLowerCase()) return false;
    if (f.onlyOneShots && !fic.isOneShot) return false;
    if (f.status === 'reading' && fic.status !== 'reading') return false;
    if (f.status === 'unread' && fic.status !== 'unread') return false;
    if (f.status === 'finished' && fic.status !== 'finished') return false;
    if (f.status === 'favorites' && !fic.favorite) return false;

    const w = fic.wordCount || 0;
    if (f.wordRange === 'lt5k' && w >= 5000) return false;
    if (f.wordRange === '5k-20k' && (w < 5000 || w > 20000)) return false;
    if (f.wordRange === '20k-50k' && (w <= 20000 || w > 50000)) return false;
    if (f.wordRange === '50k+' && w <= 50000) return false;

    const rInc = Object.keys(f.ratings).filter((k) => f.ratings[k] === 1);
    const rExc = Object.keys(f.ratings).filter((k) => f.ratings[k] === -1);
    if (rInc.length && !rInc.includes(fic.rating)) return false;
    if (rExc.includes(fic.rating)) return false;

    for (const cat of ['fandoms', 'ships', 'characters', 'tags']) {
      const vals = (fic[cat] || []).map((x) => x.toLowerCase());
      for (const [tag, mode] of Object.entries(f[cat])) {
        const has = vals.includes(tag.toLowerCase());
        if (mode === 1 && !has) return false;
        if (mode === -1 && has) return false;
      }
    }

    if (q) {
      const hay = [
        fic.title, fic.author, fic.seriesName, fic.summary,
        ...(fic.fandoms || []), ...(fic.ships || []), ...(fic.characters || []), ...(fic.tags || [])
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (f.seriesName) return list.sort((a, b) => (a.seriesPart || 999) - (b.seriesPart || 999));

  switch (f.sortBy) {
    case 'hearts': list.sort((a, b) => (b.hearts || 0) - (a.hearts || 0) || (b.dateUpdated || 0) - (a.dateUpdated || 0)); break;
    case 'wordsDesc': list.sort((a, b) => (b.wordCount || 0) - (a.wordCount || 0)); break;
    case 'wordsAsc': list.sort((a, b) => (a.wordCount || 0) - (b.wordCount || 0)); break;
    case 'title': list.sort((a, b) => (a.title || '').localeCompare(b.title || '')); break;
    case 'lastRead': list.sort((a, b) => (b.readingPos?.updatedAt || 0) - (a.readingPos?.updatedAt || 0)); break;
    default: list.sort((a, b) => (b.dateUpdated || b.dateAdded || 0) - (a.dateUpdated || a.dateAdded || 0));
  }
  return list;
}

function countDrawerFilters() {
  const f = state.filters;
  let n = f.wordRange !== 'all' ? 1 : 0;
  ['ratings', 'fandoms', 'ships', 'characters', 'tags'].forEach((c) => { n += Object.keys(f[c]).length; });
  return n;
}

/* ---------- Main Page Rendering ---------- */
function renderAll() {
  updateHeaderContext();
  renderActiveFiltersBar();
  renderLibrary();
}

function renderActiveFiltersBar() {
  const bar = $('#active-filters-bar');
  const badge = $('#filter-badge');
  const f = state.filters;
  const count = countDrawerFilters();

  badge.textContent = count;
  badge.classList.toggle('hidden', count === 0);
  $('#btn-oneshot-pill').classList.toggle('active', f.onlyOneShots);

  const chips = [];
  if (f.wordRange !== 'all') {
    const lbl = { lt5k: '< 5k', '5k-20k': '5k–20k', '20k-50k': '20k–50k', '50k+': '50k+' };
    chips.push(`<span class="active-chip" data-clear="wordRange">📏 ${lbl[f.wordRange]} ✕</span>`);
  }
  ['ratings', 'fandoms', 'ships', 'characters', 'tags'].forEach((cat) => {
    Object.entries(f[cat]).forEach(([val, mode]) => {
      chips.push(`<span class="active-chip ${mode === -1 ? 'excluded' : ''}" data-clear-cat="${cat}" data-clear-val="${esc(val)}">${mode === -1 ? '✕' : '✓'} ${esc(val)}</span>`);
    });
  });

  if (chips.length) {
    bar.innerHTML = chips.join('') + `<span class="active-chip" data-clear="all">Clear</span>`;
    bar.classList.remove('hidden');
  } else {
    bar.innerHTML = '';
    bar.classList.add('hidden');
  }
}

function ficProgressPct(fic) {
  const total = Math.max(1, (fic.chapters || []).length);
  if (fic.status === 'finished') return 100;
  if (fic.status === 'unread' && !(fic.readingPos?.updatedAt)) return 0;
  return Math.min(100, Math.round((((fic.readingPos?.chapterIndex || 0) + (fic.readingPos?.scrollRatio || 0)) / total) * 100));
}

function renderLibrary() {
  const list = getFilteredFics();
  const box = $('#fic-container');
  const empty = $('#empty-state');
  const stamp = state.settings.coverStamp || DEFAULT_SETTINGS.coverStamp;
  const totalWords = list.reduce((s, f) => s + (f.wordCount || 0), 0);

  $('#library-summary').textContent = `${list.length} ${list.length === 1 ? 'fic' : 'fics'} · ${formatWords(totalWords)} words`;

  if (!list.length) {
    box.innerHTML = '';
    empty.classList.remove('hidden');
    $('#empty-title').textContent = state.fics.length ? 'No fics match' : 'Your shelf is waiting';
    $('#empty-sub').textContent = state.fics.length ? 'Try clearing a filter or switching folders.' : 'Tap ＋ to import AO3 HTML files or paste a fic.';
    $('#btn-empty-add').classList.toggle('hidden', state.fics.length > 0);
    return;
  }
  empty.classList.add('hidden');

  if (state.settings.viewMode === 'grid') {
    box.innerHTML = list.map((fic) => `
      <article class="grid-card ${state.bulkMode && state.selectedIds.has(fic.id) ? 'bulk-selected' : ''}" data-fic-id="${esc(fic.id)}">
        <div class="grid-cover ${fic.cover ? '' : `pal-${fic.coverPalette ?? 0}`}">
          ${fic.cover ? `<img src="${fic.cover}" alt="Cover" loading="lazy" />` : ''}
          <div class="grid-badge-top">
            <span class="rating-sq rating-${esc(fic.rating)}">${esc(fic.rating)}</span>
            ${fic.favorite ? `<span class="mini-badge" style="background:rgba(255,255,255,0.88);">♥</span>` : ''}
          </div>
          ${!fic.cover ? `<div class="grid-fallback"><div class="fallback-stamp">${esc(stamp)}</div><div class="fallback-title">${esc(fic.title)}</div></div>` : ''}
          <div class="grid-badge-top">
            ${fic.isOneShot ? `<span class="mini-badge oneshot">✦ 1-Shot</span>` : `<span class="mini-badge" style="background:rgba(0,0,0,0.45);color:#fff;">${esc(fic.chapterProgressText || fic.chapters.length)}</span>`}
          </div>
        </div>
        <div class="grid-title">${esc(fic.title)}</div>
        <div class="grid-sub"><span>${formatWords(fic.wordCount)}w</span><span>${fic.hearts ? `<span class="hearts-inline">${'♥'.repeat(fic.hearts)}</span>` : esc(fic.status)}</span></div>
      </article>`).join('');
    return;
  }

  box.innerHTML = list.map((fic) => {
    const pct = ficProgressPct(fic);
    const plainSum = (fic.summary || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const ships = (fic.ships || []).slice(0, 3).map((t) => `<span class="tag-chip tag-ship" data-tap-cat="ships" data-tap-val="${esc(t)}">${esc(t)}</span>`).join('');
    const addTags = (fic.tags || []).slice(0, 3).map((t) => `<span class="tag-chip tag-add" data-tap-cat="tags" data-tap-val="${esc(t)}">${esc(t)}</span>`).join('');
    const fandomLine = (fic.fandoms || []).slice(0, 2).join(' · ');

    return `
      <article class="fic-card ${state.bulkMode && state.selectedIds.has(fic.id) ? 'bulk-selected' : ''}" data-fic-id="${esc(fic.id)}">
        <div class="card-top">
          <div class="card-thumb ${fic.cover ? '' : `pal-${fic.coverPalette ?? 0}`}">
            ${fic.cover ? `<img src="${fic.cover}" alt="Cover" loading="lazy" />` : `<span style="font-size:0.55rem;opacity:.82;">${esc(stamp.slice(0, 16))}</span>`}
          </div>
          <div class="card-head-info">
            <div class="card-title-row">
              <span class="rating-sq rating-${esc(fic.rating)}">${esc(fic.rating)}</span>
              <div>
                <h3 class="card-title">${esc(fic.title)}</h3>
                <div class="card-author">by ${esc(fic.author)}${fic.favorite ? ' · ♥' : ''}</div>
              </div>
            </div>
            ${fandomLine ? `<div class="card-fandom-line">${esc(fandomLine)}</div>` : ''}
          </div>
        </div>

        ${ships || addTags || fic.isOneShot || fic.seriesName ? `
          <div class="card-tags-clean">
            ${fic.isOneShot ? `<span class="mini-badge oneshot">✦ One-Shot</span>` : ''}
            ${fic.seriesName ? `<span class="mini-badge" data-tap-series="${esc(fic.seriesName)}">📚 Pt ${fic.seriesPart || 1} · ${esc(fic.seriesName)}</span>` : ''}
            ${ships}${addTags}
          </div>` : ''}

        ${plainSum ? `<p class="card-summary">${esc(plainSum)}</p>` : ''}
        ${pct > 0 && pct < 100 ? `<div class="card-progress-mini"><div style="width:${pct}%"></div></div>` : ''}

        <div class="card-footer">
          <span>${formatWords(fic.wordCount)} words · ${esc(fic.chapterProgressText || fic.chapters.length)} ch</span>
          <span>${fic.hearts ? `<span class="hearts-inline">${'♥'.repeat(fic.hearts)}</span>` : esc(fic.status)}</span>
        </div>
      </article>`;
  }).join('');
}

/* ---------- Settings, Folders Hub & Stats Sheets ---------- */
function openSettingsModal() {
  const s = state.settings;
  $('#set-app-name').value = s.appName || '';
  $('#set-cover-stamp').value = s.coverStamp || '';
  $('#set-dark-mode').checked = !!s.darkMode;
  $('#set-font').value = s.themeFont || 'clean';
  $('#set-sort-by').value = s.sortBy || 'recent';
  $('#set-collapse-notes').checked = !!s.collapseNotes;
  $('#set-pin-enabled').checked = !!s.pinEnabled;
  $('#pin-settings-extra').classList.toggle('hidden', !s.pinEnabled);
  $('#set-pin-autolock').value = s.pinAutoLock || 'immediate';

  $$('#set-view-mode button').forEach((b) => b.classList.toggle('active', b.dataset.view === (s.viewMode || 'list')));
  $$('#set-font-scope button').forEach((b) => b.classList.toggle('active', b.dataset.scope === (s.fontScope || 'reading')));

  const badge = $('#backup-status-badge');
  if (!s.lastBackupAt) {
    badge.textContent = '⚠️ Never backed up yet — tap Export to save a copy!';
  } else {
    const days = Math.floor((Date.now() - s.lastBackupAt) / 86400000);
    const dStr = new Date(s.lastBackupAt).toLocaleDateString();
    badge.textContent = days >= 14 ? `💛 Last backed up ${days}d ago (${dStr})` : `✅ Last backed up: ${days === 0 ? 'Today' : `${days}d ago`} (${dStr})`;
  }
  openModal('#modal-settings');
}

function openFoldersHub() {
  const grid = $('#folders-grid');
  grid.innerHTML = `
    <div class="folder-tile all-tile" data-pick-fld="">
      <div class="folder-emoji">📚</div>
      <div><div class="folder-name">All Fics</div><div class="muted small-text">${state.fics.length} fics total</div></div>
    </div>
    ${state.folders.map((fld) => {
      const cnt = state.fics.filter((f) => (f.folders || []).includes(fld.id)).length;
      return `
        <div class="folder-tile" data-pick-fld="${esc(fld.id)}">
          <button class="folder-tile-edit" data-edit-fld="${esc(fld.id)}" aria-label="Edit">✎</button>
          <div class="folder-emoji">${esc(fld.emoji || '🎀')}</div>
          <div class="folder-name">${esc(fld.name)}</div>
          <div class="muted small-text">${cnt} ${cnt === 1 ? 'fic' : 'fics'}</div>
        </div>`;
    }).join('')}`;

  const seriesMap = new Map();
  state.fics.forEach((f) => {
    if (!f.seriesName) return;
    seriesMap.set(f.seriesName, (seriesMap.get(f.seriesName) || 0) + 1);
  });
  const sec = $('#series-section');
  if (seriesMap.size) {
    sec.classList.remove('hidden');
    $('#series-list').innerHTML = Array.from(seriesMap.entries()).map(([name, cnt]) => `
      <button type="button" class="ios-row ios-action-row" data-pick-series="${esc(name)}">
        <span>📚 ${esc(name)}</span>
        <span class="muted small-text">${cnt} parts ›</span>
      </button>`).join('');
  } else {
    sec.classList.add('hidden');
  }
  openModal('#modal-folders-hub');
}

function openStatsModal() {
  const finished = state.fics.filter((f) => f.status === 'finished').length;
  const wordsRead = state.fics.reduce((s, f) => s + ((f.status === 'finished' ? 1 : 0) + (f.rereadCount || 0)) * (f.wordCount || 0), 0);
  const rated = state.fics.filter((f) => f.hearts > 0);
  const avg = rated.length ? (rated.reduce((s, f) => s + f.hearts, 0) / rated.length).toFixed(1) : '—';

  const top = (cat, limit = 5) => {
    const m = new Map();
    state.fics.forEach((f) => (f[cat] || []).forEach((v) => m.set(v, (m.get(v) || 0) + 1)));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit);
  };
  const bars = (title, items) => {
    if (!items.length) return '';
    const max = items[0][1] || 1;
    return `<div class="detail-section"><h4>${title}</h4>${items.map(([k, v]) => `
      <div class="stat-bar-row"><div class="stat-bar-head"><span>${esc(k)}</span><strong>${v}</strong></div>
      <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.round((v / max) * 100)}%"></div></div></div>`).join('')}</div>`;
  };

  const allQuotes = [];
  state.fics.forEach((f) => (f.quotes || []).forEach((q) => allQuotes.push({ ...q, ficTitle: f.title, ficId: f.id })));
  allQuotes.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  $('#stats-body').innerHTML = `
    <div class="stats-grid">
      <div class="stat-tile"><div class="stat-num">${state.fics.length}</div><div class="stat-lbl">Saved Fics</div></div>
      <div class="stat-tile"><div class="stat-num">${finished}</div><div class="stat-lbl">Finished</div></div>
      <div class="stat-tile"><div class="stat-num">${formatWords(wordsRead)}</div><div class="stat-lbl">Words Read</div></div>
      <div class="stat-tile"><div class="stat-num">${avg} ♥</div><div class="stat-lbl">Avg Rating</div></div>
    </div>
    ${bars('💗 Top Ships', top('ships', 5))}
    ${bars('✨ Top Fandoms', top('fandoms', 4))}
    ${bars('🏷️ Top Tags', top('tags', 6))}
    <div class="detail-section">
      <h4>💬 Saved Quotes (${allQuotes.length})</h4>
      <div class="quotes-list">
        ${allQuotes.length
          ? allQuotes.slice(0, 20).map((q) => `
              <div class="quote-card" data-open-fic-stat="${esc(q.ficId)}" style="cursor:pointer;">
                <div>“${esc(q.text)}”</div>
                <div class="quote-meta"><span>${esc(q.ficTitle)} · ${esc(q.chapterTitle || '')}</span></div>
              </div>`).join('')
          : '<p class="muted small-text">Highlight any line while reading to save your favorite quotes!</p>'}
      </div>
    </div>`;
  openModal('#modal-stats');
}

/* ---------- Fic Detail & Chapter Editor ---------- */
function openChapterEditor(ficId, chIdx = null, fromReader = false) {
  const fic = state.fics.find((f) => f.id === ficId);
  if (!fic) return;
  state.editChapterIndex = chIdx;
  state.editChapterFromReader = fromReader;

  const isEdit = chIdx !== null && fic.chapters[chIdx];
  const ch = isEdit ? fic.chapters[chIdx] : null;

  $('#modal-add-chapter .sheet-header h3').textContent = isEdit ? `Edit Chapter ${chIdx + 1}` : 'Add Chapter';
  $('#add-ch-fic-id').value = fic.id;
  $('#add-ch-title').value = isEdit ? ch.title : `Chapter ${fic.chapters.length + 1}`;
  $('#add-ch-notes').value = isEdit ? htmlToEditableText(ch.notesBegin || '') : '';
  $('#add-ch-content').value = isEdit ? htmlToEditableText(ch.content || '') : '';
  $('#btn-delete-chapter')?.classList.toggle('hidden', !(isEdit && fic.chapters.length > 1));

  $('#modal-add-chapter').style.zIndex = fromReader ? '300' : '';
  openModal('#modal-add-chapter');
}

function openFicDetail(ficId) {
  const fic = state.fics.find((f) => f.id === ficId);
  if (!fic) return;
  state.detailFicId = ficId;

  const stamp = state.settings.coverStamp || DEFAULT_SETTINGS.coverStamp;
  const chIdx = fic.readingPos?.chapterIndex || 0;
  const hasPos = (fic.readingPos?.updatedAt || 0) > 0;

  let seriesHtml = '';
  if (fic.seriesName) {
    const sibs = state.fics.filter((f) => (f.seriesName || '').toLowerCase() === fic.seriesName.toLowerCase())
      .sort((a, b) => (a.seriesPart || 999) - (b.seriesPart || 999));
    seriesHtml = `
      <div class="series-box">
        <div class="row-between" style="margin-bottom:6px;"><strong style="font-size:.86rem;">📚 ${esc(fic.seriesName)}</strong>
        <button class="btn btn-soft btn-sm" id="btn-detail-filter-series">Open Series</button></div>
        ${sibs.map((s) => `<div class="series-list-item ${s.id === fic.id ? 'current' : ''}" data-open-fic="${esc(s.id)}"><span>Pt ${s.seriesPart || '?'}: ${esc(s.title)}</span><span class="muted">${formatWords(s.wordCount)}w</span></div>`).join('')}
      </div>`;
  }

  const fldChips = (fic.folders || []).map((id) => state.folders.find((fl) => fl.id === id)).filter(Boolean)
    .map((fl) => `<span class="mini-badge">${esc(fl.emoji || '🎀')} ${esc(fl.name)}</span>`).join('');

  const tagRow = (lbl, arr, cat, cls) => arr?.length
    ? `<div class="meta-row"><span class="meta-label">${lbl}</span>${arr.map((t) => `<span class="tag-chip ${cls}" data-tap-cat="${cat}" data-tap-val="${esc(t)}">${esc(t)}</span>`).join('')}</div>` : '';

  $('#detail-body').innerHTML = `
    <div class="detail-hero">
      <div class="detail-cover ${fic.cover ? '' : `pal-${fic.coverPalette ?? 0}`}">
        ${fic.cover ? `<img src="${fic.cover}" alt="Cover" />` : `<div class="fallback-stamp">${esc(stamp)}</div><div class="fallback-title" style="font-size:.82rem;">${esc(fic.title)}</div>`}
      </div>
      <div style="flex:1;min-width:0;">
        <div class="row-gap" style="margin-bottom:4px;">
          <span class="rating-sq rating-${esc(fic.rating)}">${esc(fic.rating)}</span>
          ${fic.isOneShot ? `<span class="mini-badge oneshot">✦ One-Shot</span>` : `<span class="mini-badge">${esc(fic.chapterProgressText || fic.chapters.length)} ch</span>`}
        </div>
        <h2 class="detail-title">${esc(fic.title)}</h2>
        <div class="muted small-text">by ${esc(fic.author)} · ${formatWords(fic.wordCount)}w (~${estimateMinutes(fic.wordCount)}m)</div>
        <div class="heart-picker" style="margin-top:8px;">
          ${[1, 2, 3, 4, 5].map((n) => `<button class="heart-btn ${n <= (fic.hearts || 0) ? 'filled' : ''}" data-set-heart="${n}">♥</button>`).join('')}
        </div>
      </div>
    </div>

    <div class="form-stack" style="gap:10px;">
      <button class="btn btn-primary full-width" id="btn-detail-read">${hasPos ? `Continue Reading (Ch ${chIdx + 1})` : 'Start Reading ♥'}</button>
      <div class="row-gap" style="flex-wrap:wrap;">
        <select id="detail-status-select" style="width:auto;flex:1;">
          <option value="unread" ${fic.status === 'unread' ? 'selected' : ''}>Unread</option>
          <option value="reading" ${fic.status === 'reading' ? 'selected' : ''}>Reading</option>
          <option value="finished" ${fic.status === 'finished' ? 'selected' : ''}>Finished</option>
        </select>
        <button class="btn ${fic.favorite ? 'btn-primary' : 'btn-soft'} btn-sm" id="btn-detail-fav">${fic.favorite ? '♥ Favorited' : '♡ Favorite'}</button>
        <button class="btn btn-soft btn-sm" id="btn-detail-reread">↻ Re-read (${fic.rereadCount || 0})</button>
      </div>
    </div>

    ${seriesHtml}

    <div class="detail-section">
      <div class="row-between"><h4>📁 Folders</h4><button class="btn btn-soft btn-sm" id="btn-detail-folders">Manage</button></div>
      <div class="row-gap" style="flex-wrap:wrap;">${fldChips || '<span class="muted small-text">In All Fics</span>'}</div>
    </div>

    <div class="detail-section">
      <h4>🏷️ AO3 Tags &amp; Summary</h4>
      <div class="meta-rows">
        ${tagRow('Fandom', fic.fandoms, 'fandoms', 'tag-fandom')}
        ${tagRow('Ships', fic.ships, 'ships', 'tag-ship')}
        ${tagRow('Chars', fic.characters, 'characters', 'tag-char')}
        ${tagRow('Tags', fic.tags, 'tags', 'tag-add')}
      </div>
      ${fic.summary ? `<div class="small-text" style="margin-top:10px;">${fic.summary}</div>` : ''}
    </div>

    <div class="detail-section">
      <div class="row-between"><h4>📖 Chapters (${fic.chapters.length})</h4><button class="btn btn-soft btn-sm" id="btn-detail-add-ch">＋ Chapter</button></div>
      ${fic.chapters.map((ch, i) => `
        <div class="chapter-row ${i === chIdx && hasPos ? 'current-ch' : ''}" data-read-ch="${i}">
          <span style="flex:1;min-width:0;padding-right:8px;">${i + 1}. ${esc(ch.title)}</span>
          <div class="row-gap" style="flex-shrink:0;">
            <span class="muted small-text">${formatWords(ch.wordCount)}w</span>
            <button type="button" class="btn btn-soft btn-sm" data-edit-ch="${i}" style="min-height:30px;padding:4px 9px;" aria-label="Edit chapter">✎</button>
          </div>
        </div>`).join('')}
    </div>

    <div class="detail-section">
      <h4>💬 Favorite Quotes (${(fic.quotes || []).length})</h4>
      <form id="detail-quote-form" class="row-gap" style="margin-bottom:8px;">
        <input type="text" id="detail-quote-input" placeholder="Save a favorite line..." />
        <button type="submit" class="btn btn-primary btn-sm">Add</button>
      </form>
      <div class="quotes-list">
        ${(fic.quotes || []).length
          ? fic.quotes.map((q) => `<div class="quote-card"><div>“${esc(q.text)}”</div><div class="quote-meta"><span>${esc(q.chapterTitle || `Ch ${(q.chapterIndex || 0) + 1}`)}</span><button class="clear-x" data-del-quote="${esc(q.id)}">Delete</button></div></div>`).join('')
          : '<p class="muted small-text">Highlight any line while reading to save quotes in 1 tap!</p>'}
      </div>
    </div>

    <div class="detail-section">
      <h4>📝 Private Notes &amp; Review</h4>
      <textarea id="detail-private-notes" rows="3" placeholder="Your private notes...">${esc(fic.privateNotes || '')}</textarea>
      <div style="margin-top:8px;text-align:right;"><button class="btn btn-soft btn-sm" id="btn-save-private-notes">Save Notes</button></div>
    </div>

    <div class="detail-section row-between">
      <span class="muted small-text">Added ${new Date(fic.dateAdded).toLocaleDateString()}</span>
      <button class="btn btn-danger btn-sm" id="btn-detail-delete">Delete Fic</button>
    </div>`;
  openModal('#modal-fic-detail');
}

/* ---------- Add / Edit Fic & Official Tag Suggestions ---------- */
function openFicEditor(ficId = null) {
  const fic = ficId ? state.fics.find((f) => f.id === ficId) : null;
  $('#editor-modal-title').textContent = fic ? 'Edit Fic' : 'Copy & Paste Fic';
  $('#edit-fic-id').value = fic ? fic.id : '';
  $('#edit-title').value = fic ? fic.title : '';
  $('#edit-author').value = fic ? fic.author : '';
  $('#edit-rating').value = fic ? fic.rating : 'T';
  $('#edit-status').value = fic ? fic.status : 'unread';
  $('#edit-oneshot').checked = !!fic?.isOneShot;
  $('#edit-series-name').value = fic?.seriesName || '';
  $('#edit-series-part').value = fic?.seriesPart || '';
  $('#edit-summary').value = fic ? htmlToEditableText(fic.summary || '') : '';
  $('#edit-paste-content').value = '';
  $('#manual-paste-section').classList.toggle('hidden', !!fic);

  state.editorCover = fic?.cover || null;
  renderEditorCover();
  state.editorTags = {
    fandoms: [...(fic?.fandoms || [])], ships: [...(fic?.ships || [])],
    characters: [...(fic?.characters || [])], tags: [...(fic?.tags || [])]
  };
  ['fandoms', 'ships', 'characters', 'tags'].forEach((c) => {
    $(`#input-${c}`).value = '';
    $(`#suggest-${c}`).classList.add('hidden');
    renderTagPills(c);
  });
  openModal('#modal-fic-editor');
}

function renderEditorCover() {
  $('#edit-cover-preview').innerHTML = state.editorCover ? `<img src="${state.editorCover}" alt="Cover" />` : '<span>Cover</span>';
}

function renderTagPills(cat) {
  $(`#pills-${cat}`).innerHTML = state.editorTags[cat].map((t, i) => `<span class="edit-pill">${esc(t)}<button type="button" data-rm-idx="${i}">✕</button></span>`).join('');
}

function addEditorTag(cat, val) {
  const c = val.trim();
  if (c && !state.editorTags[cat].some((x) => x.toLowerCase() === c.toLowerCase())) {
    state.editorTags[cat].push(c);
    renderTagPills(cat);
  }
  $(`#input-${cat}`).value = '';
  $(`#suggest-${cat}`).classList.add('hidden');
}

function getTagSuggestions(cat, q) {
  const low = q.trim().toLowerCase();
  if (low.length < 2) return [];
  const chosen = new Set(state.editorTags[cat].map((x) => x.toLowerCase()));
  const out = [];
  const seen = new Set();

  for (const item of OFFICIAL_TAGS[cat] || []) {
    const tl = item.tag.toLowerCase();
    if (chosen.has(tl) || seen.has(tl)) continue;
    if (tl.includes(low) || (item.aliases && item.aliases.includes(low))) {
      seen.add(tl); out.push({ tag: item.tag, src: 'AO3' });
    }
  }
  for (const t of state.learnedTags[cat] || []) {
    const tl = t.toLowerCase();
    if (!chosen.has(tl) && !seen.has(tl) && tl.includes(low)) {
      seen.add(tl); out.push({ tag: t, src: 'Saved' });
    }
  }
  return out.slice(0, 12);
}

/* ---------- AO3 Import (Single + Bulk) ---------- */
function findMatch(inc) {
  if (inc.ao3Id) {
    const hit = state.fics.find((f) => f.ao3Id && f.ao3Id === inc.ao3Id);
    if (hit) return hit;
  }
  const t = inc.title.trim().toLowerCase();
  const a = inc.author.trim().toLowerCase();
  return state.fics.find((f) => f.title.trim().toLowerCase() === t && f.author.trim().toLowerCase() === a) || null;
}

async function handleHtmlFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => /\.(html?|htm)$/i.test(f.name) || f.type.includes('html'));
  if (!files.length) return showToast('Please choose AO3 .html file(s)');
  closeModal('#modal-add-choice');

  if (files.length === 1) {
    const parsed = parseAO3Html(await files[0].text(), files[0].name);
    const match = findMatch(parsed);
    if (match) {
      state.pendingConflict = { existing: match, incoming: parsed };
      $('#wip-conflict-msg').textContent = `“${parsed.title}” is already saved (${match.chapters.length} → ${parsed.chapters.length} ch, ${formatWords(parsed.wordCount)} words).`;
      return openModal('#modal-wip-conflict');
    }
    if (state.filters.folderId) parsed.folders = [state.filters.folderId];
    state.fics.push(parsed);
    await DB.put('fics', parsed);
    await learnTagsFromFic(parsed);
    renderAll();
    return showToast(`Imported “${parsed.title}” (${parsed.chapters.length} ch) ♥`);
  }

  let added = 0, updated = 0, skipped = 0;
  for (const file of files) {
    try {
      const parsed = parseAO3Html(await file.text(), file.name);
      const match = findMatch(parsed);
      if (match) {
        if (parsed.chapters.length > match.chapters.length || parsed.wordCount !== match.wordCount) {
          const merged = applyWipUpdate(match, parsed);
          state.fics[state.fics.findIndex((f) => f.id === match.id)] = merged;
          await DB.put('fics', merged);
          await learnTagsFromFic(merged);
          updated++;
        } else skipped++;
      } else {
        if (state.filters.folderId) parsed.folders = [state.filters.folderId];
        state.fics.push(parsed);
        await DB.put('fics', parsed);
        await learnTagsFromFic(parsed);
        added++;
      }
    } catch (err) { console.error(err); }
  }
  renderAll();
  showToast(`+${added} new, ${updated} WIPs updated, ${skipped} skipped ♥`, 3800);
}

/* ---------- Filters Drawer, Folders & Random Picker ---------- */
function openFiltersDrawer() {
  const f = state.filters;
  $$('#filter-word-ranges .filter-chip').forEach((b) => b.classList.toggle('active', b.dataset.wrange === f.wordRange));
  $('#filter-ratings').innerHTML = ['G', 'T', 'M', 'E', 'NR'].map((r) => {
    const m = f.ratings[r] || 0;
    return `<button class="filter-chip ${m === 1 ? 'inc' : m === -1 ? 'exc' : ''}" data-fcat="ratings" data-fval="${r}">${m === 1 ? '✓ ' : m === -1 ? '✕ ' : ''}${r}</button>`;
  }).join('');

  const drawPool = (cat, sel) => {
    const counts = new Map();
    state.fics.forEach((fic) => (fic[cat] || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 60);
    $(sel).innerHTML = sorted.length
      ? sorted.map(([v, c]) => {
          const m = f[cat][v] || 0;
          return `<button class="filter-chip ${m === 1 ? 'inc' : m === -1 ? 'exc' : ''}" data-fcat="${cat}" data-fval="${esc(v)}">${m === 1 ? '✓ ' : m === -1 ? '✕ ' : ''}${esc(v)} (${c})</button>`;
        }).join('')
      : `<span class="muted small-text">None yet</span>`;
  };
  drawPool('fandoms', '#filter-fandoms');
  drawPool('ships', '#filter-ships');
  drawPool('characters', '#filter-characters');
  drawPool('tags', '#filter-tags');
  openModal('#modal-filters');
}

function openFolderEditor(id = null) {
  const fld = id ? state.folders.find((f) => f.id === id) : null;
  $('#folder-modal-title').textContent = fld ? 'Edit Folder' : 'New Folder';
  $('#folder-edit-id').value = fld ? fld.id : '';
  $('#folder-emoji').value = fld ? (fld.emoji || '') : '🎀';
  $('#folder-name').value = fld ? fld.name : '';
  $('#btn-delete-folder').classList.toggle('hidden', !fld);
  openModal('#modal-folder-editor');
}

function openFolderPicker(ids) {
  if (!state.folders.length) { showToast('Create a folder first ♥'); return openFolderEditor(null); }
  state.folderPickerTargetIds = ids;
  const single = ids.length === 1 ? state.fics.find((f) => f.id === ids[0]) : null;
  $('#folder-picker-title').textContent = ids.length > 1 ? `Add ${ids.length} Fics to Folders` : 'Manage Folders';
  $('#folder-picker-list').innerHTML = state.folders.map((fl) => `
    <label class="check-item"><input type="checkbox" value="${esc(fl.id)}" ${single && (single.folders || []).includes(fl.id) ? 'checked' : ''} />
    <span>${esc(fl.emoji || '🎀')} ${esc(fl.name)}</span></label>`).join('');
  openModal('#modal-folder-picker');
}

function pickRandomFic() {
  const pool = getFilteredFics();
  if (!pool.length) return showToast('No fics in current view!');
  let chosen = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && chosen.id === state.randomPickId) chosen = pool[(pool.findIndex((f) => f.id === chosen.id) + 1) % pool.length];
  state.randomPickId = chosen.id;
  const sum = (chosen.summary || '').replace(/<[^>]+>/g, ' ').trim();
  $('#random-body').innerHTML = `
    <div style="text-align:center;">
      <span class="rating-sq rating-${esc(chosen.rating)}">${esc(chosen.rating)}</span>
      ${chosen.isOneShot ? `<span class="mini-badge oneshot">✦ One-Shot</span>` : ''}
      <h3 style="margin:8px 0 4px;">${esc(chosen.title)}</h3>
      <div class="muted small-text">by ${esc(chosen.author)} · ${formatWords(chosen.wordCount)}w (~${estimateMinutes(chosen.wordCount)}m)</div>
      ${chosen.ships?.length ? `<div style="margin-top:8px;"><span class="tag-chip tag-ship">${esc(chosen.ships.slice(0, 2).join(', '))}</span></div>` : ''}
      ${sum ? `<p class="small-text" style="text-align:left;max-height:130px;overflow-y:auto;">${esc(sum)}</p>` : ''}
    </div>`;
  openModal('#modal-random');
}

/* ---------- Backup Export / Merge / Overwrite ---------- */
async function exportBackup() {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: Date.now(), settings: state.settings, folders: state.folders, learnedTags: state.learnedTags, fics: state.fics })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fic-library-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  state.settings.lastBackupAt = Date.now();
  await saveSettings();
  openSettingsModal();
  showToast('Backup exported ♥');
}

async function handleBackupRestore(file, mode) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data?.fics)) throw new Error('Invalid');
    if (mode === 'overwrite') {
      if (!confirm(`Overwrite all ${state.fics.length} fics with ${data.fics.length} fics from backup?`)) return;
      await Promise.all([DB.clear('fics'), DB.clear('folders')]);
      state.fics = data.fics;
      state.folders = data.folders || [];
      state.learnedTags = data.learnedTags || { fandoms: [], ships: [], characters: [], tags: [] };
      if (data.settings) state.settings = { ...DEFAULT_SETTINGS, cleanSpacing: true, readerAlign: 'left', ...data.settings };
      for (const f of state.fics) await DB.put('fics', f);
      for (const fl of state.folders) await DB.put('folders', fl);
      await DB.put('meta', { key: 'learnedTags', value: state.learnedTags });
      await saveSettings();
      closeModal('#modal-settings');
      renderAll();
      return showToast(`Restored ${state.fics.length} fics ♥`);
    }

    let added = 0, synced = 0;
    const fldMap = new Map();
    for (const fl of data.folders || []) {
      const ex = state.folders.find((x) => x.id === fl.id || x.name.trim().toLowerCase() === fl.name.trim().toLowerCase());
      if (ex) fldMap.set(fl.id, ex.id);
      else { state.folders.push(fl); await DB.put('folders', fl); fldMap.set(fl.id, fl.id); }
    }
    for (const inFic of data.fics) {
      const flds = Array.from(new Set((inFic.folders || []).map((id) => fldMap.get(id) || id)));
      const match = state.fics.find((f) => f.id === inFic.id) || findMatch(inFic);
      if (!match) {
        const fresh = { ...inFic, folders: flds };
        state.fics.push(fresh); await DB.put('fics', fresh); await learnTagsFromFic(fresh); added++;
      } else {
        let merged = (inFic.chapters || []).length > (match.chapters || []).length ? applyWipUpdate(match, inFic) : { ...match };
        if (!merged.cover && inFic.cover) merged.cover = inFic.cover;
        merged.folders = Array.from(new Set([...(merged.folders || []), ...flds]));
        const qSet = new Set((merged.quotes || []).map((q) => q.text));
        (inFic.quotes || []).forEach((q) => { if (!qSet.has(q.text)) merged.quotes.push(q); });
        state.fics[state.fics.findIndex((f) => f.id === match.id)] = merged;
        await DB.put('fics', merged); synced++;
      }
    }
    closeModal('#modal-settings');
    renderAll();
    showToast(`Merged! +${added} new, ${synced} synced (reading spots safe) ♥`, 3800);
  } catch { showToast('Invalid backup .json file'); }
}

/* ================= AUTO-CLEAN WEIRD AO3 SPACING ================= */
function cleanChapterSpacing(rawHtml = '') {
  if (!rawHtml) return '';
  const doc = new DOMParser().parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = doc.body.firstChild;
  if (!root) return rawHtml;

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let txtNode;
  while ((txtNode = walker.nextNode())) {
    txtNode.nodeValue = txtNode.nodeValue.replace(/[\u00a0\t]+/g, ' ').replace(/ {2,}/g, ' ');
  }

  root.querySelectorAll('div').forEach((div) => {
    if (!div.querySelector('p, div, blockquote, hr, ul, ol, h1, h2, h3, h4, h5, h6, table')) {
      const p = doc.createElement('p');
      while (div.firstChild) p.appendChild(div.firstChild);
      div.replaceWith(p);
    }
  });

  root.querySelectorAll('p, li').forEach((p) => {
    if (p.firstChild?.nodeType === 3) p.firstChild.nodeValue = p.firstChild.nodeValue.replace(/^\s+/, '');
    if (p.lastChild?.nodeType === 3) p.lastChild.nodeValue = p.lastChild.nodeValue.replace(/\s+$/, '');
    while (p.firstChild && (p.firstChild.nodeName === 'BR' || (p.firstChild.nodeType === 3 && !p.firstChild.nodeValue.trim()))) p.firstChild.remove();
    while (p.lastChild && (p.lastChild.nodeName === 'BR' || (p.lastChild.nodeType === 3 && !p.lastChild.nodeValue.trim()))) p.lastChild.remove();

    Array.from(p.querySelectorAll('br')).forEach((br) => {
      if (!br.parentNode) return;
      const run = [br];
      let cur = br.nextSibling;
      while (cur) {
        if (cur.nodeName === 'BR') { run.push(cur); cur = cur.nextSibling; }
        else if (cur.nodeType === 3 && !cur.nodeValue.trim()) { cur = cur.nextSibling; }
        else break;
      }
      if (run.length >= 2) {
        const sp = doc.createElement('span');
        sp.className = run.length >= 4 ? 'ao3-scene-break' : 'ao3-p-break';
        br.replaceWith(sp);
        run.slice(1).forEach((b) => b.remove());
        return;
      }
      const prevTxt = (br.previousSibling?.textContent || '').trimEnd();
      const nextTxt = (br.nextSibling?.textContent || '').trimStart();
      if (prevTxt && nextTxt && /[a-zA-Z0-9,]$/.test(prevTxt) && /^[a-z]/.test(nextTxt)) {
        br.replaceWith(doc.createTextNode(' '));
      }
    });

    const remBrs = Array.from(p.querySelectorAll('br'));
    if (remBrs.length >= 3 && p.textContent.trim().length / (remBrs.length + 1) > 75) {
      remBrs.forEach((br) => {
        const prevTxt = (br.previousSibling?.textContent || '').trimEnd();
        if (/[.!?"”’'…—~*]$/.test(prevTxt)) {
          const sp = doc.createElement('span');
          sp.className = 'ao3-p-break';
          br.replaceWith(sp);
        }
      });
    }
  });

  const isEmpty = (el) => !el.querySelector('img, hr') && el.textContent.replace(/[\s\u00a0]/g, '').length === 0;
  const blocks = Array.from(root.children);
  const totalP = blocks.filter((b) => b.nodeName === 'P').length;
  const singleEmpties = blocks.filter((b, i) =>
    b.nodeName === 'P' && isEmpty(b) && !(blocks[i - 1] && isEmpty(blocks[i - 1])) && !(blocks[i + 1] && isEmpty(blocks[i + 1]))
  ).length;
  const isDoubleSpaced = singleEmpties >= 3 && totalP > 0 && (singleEmpties / totalP) > 0.18;

  let streak = [];
  const flush = (isEdge) => {
    if (!streak.length) return;
    if (isEdge) { streak.forEach((e) => e.remove()); }
    else if (streak.length >= 2) {
      const hr = doc.createElement('hr');
      hr.className = 'ao3-clean-hr';
      streak[0].replaceWith(hr);
      streak.slice(1).forEach((e) => e.remove());
    } else if (isDoubleSpaced) {
      streak[0].remove();
    } else {
      streak[0].className = 'ao3-empty-gap';
      streak[0].innerHTML = '';
    }
    streak = [];
  };

  blocks.forEach((el, idx) => {
    if ((el.nodeName === 'P' || el.nodeName === 'DIV') && isEmpty(el)) streak.push(el);
    else flush(idx === streak.length);
  });
  flush(true);

  root.querySelectorAll('p').forEach((p) => {
    const compact = p.textContent.trim().replace(/\s+/g, '');
    if (compact.length >= 3 && compact.length <= 60 && /^[-_=*~•·♡♥✦✧]+$/.test(compact)) {
      if (/^[-_=]{4,}$/.test(compact)) {
        const hr = doc.createElement('hr');
        hr.className = 'ao3-clean-hr';
        p.replaceWith(hr);
      } else {
        p.classList.add('ao3-scene-sym');
      }
    }
  });

  return root.innerHTML;
}

/* ================= FULLSCREEN READER ================= */
function openReader(ficId, chIdx = null) {
  const fic = state.fics.find((f) => f.id === ficId);
  if (!fic || !fic.chapters.length) return;
  closeAllModals();
  state.readerFicId = ficId;
  state.readerChapterIndex = chIdx !== null ? Math.max(0, Math.min(chIdx, fic.chapters.length - 1)) : Math.max(0, Math.min(fic.readingPos?.chapterIndex || 0, fic.chapters.length - 1));
  if (fic.status === 'unread') { fic.status = 'reading'; DB.put('fics', fic); }

  $('#reader-view').classList.remove('hidden', 'chrome-hidden');
  closeReaderPopovers();
  syncReaderUI();
  renderReaderChapter(chIdx === null);
}

function closeReader() {
  saveReadingPos();
  $('#reader-view').classList.add('hidden');
  $('#quote-float-bar').classList.add('hidden');
  closeReaderPopovers();
  state.readerFicId = null;
  renderAll();
}

function closeReaderPopovers() {
  ['#reader-aa-panel', '#reader-search-panel', '#reader-quotes-panel'].forEach((id) => $(id).classList.add('hidden'));
}

function syncReaderUI() {
  const s = state.settings;
  $$('#rtheme-swatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.rtheme === (s.readerTheme || 'pink')));
  $('#reader-font-select').value = s.themeFont || 'clean';
  $('#range-fontsize').value = s.readerFontSize || 17; $('#val-fontsize').textContent = `${s.readerFontSize || 17}px`;
  $('#range-lineheight').value = s.readerLineHeight || 1.72; $('#val-lineheight').textContent = `${s.readerLineHeight || 1.72}`;
  $('#range-margins').value = s.readerMargins || 18; $('#val-margins').textContent = `${s.readerMargins || 18}px`;
  $('#range-dim').value = s.readerDim || 0; $('#val-dim').textContent = `${s.readerDim || 0}%`;
  $('#reader-collapse-notes').checked = !!s.collapseNotes;
  if ($('#reader-clean-spacing')) $('#reader-clean-spacing').checked = s.cleanSpacing !== false;
  $$('#reader-align-seg button').forEach((b) => b.classList.toggle('active', b.dataset.ralign === (s.readerAlign || 'left')));
}

function renderReaderChapter(restoreScroll = false, highlightTerm = '') {
  const fic = state.fics.find((f) => f.id === state.readerFicId);
  if (!fic) return;
  const idx = state.readerChapterIndex;
  const ch = fic.chapters[idx];
  const openAttr = state.settings.collapseNotes ? '' : 'open';

  $('#reader-fic-title').textContent = fic.title;
  $('#reader-chapter-select').innerHTML = fic.chapters.map((c, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>Ch ${i + 1}: ${esc(c.title)}</option>`).join('');
  $('#reader-chapter-header').innerHTML = `<h2>${esc(ch.title)}</h2><div class="reader-ch-sub">Chapter ${idx + 1} of ${fic.chapters.length} · ${formatWords(ch.wordCount)} words · ~${estimateMinutes(ch.wordCount)} min</div>`;

  let nb = '';
  if (idx === 0 && fic.notesBegin) nb += `<details class="an-box" ${openAttr}><summary>📝 Author's Notes</summary>${fic.notesBegin}</details>`;
  if (ch.summary) nb += `<details class="an-box" ${openAttr}><summary>✨ Chapter Summary</summary>${ch.summary}</details>`;
  if (ch.notesBegin) nb += `<details class="an-box" ${openAttr}><summary>📝 Chapter Notes</summary>${ch.notesBegin}</details>`;
  $('#reader-notes-begin').innerHTML = nb;

  const bodyEl = $('#reader-body');
  const rawHtml = ch.content || '<p class="muted">(Empty chapter)</p>';
  bodyEl.innerHTML = state.settings.cleanSpacing !== false ? cleanChapterSpacing(rawHtml) : rawHtml;

  let ne = '';
  if (ch.notesEnd) ne += `<details class="an-box" ${openAttr}><summary>📝 Chapter End Notes</summary>${ch.notesEnd}</details>`;
  if (idx === fic.chapters.length - 1 && fic.notesEnd) ne += `<details class="an-box" ${openAttr}><summary>📝 Work End Notes</summary>${fic.notesEnd}</details>`;
  $('#reader-notes-end').innerHTML = ne;

  const isLast = idx === fic.chapters.length - 1;
  $('#reader-end-card').innerHTML = isLast
    ? `<div style="font-size:1.1rem;margin-bottom:8px;">🎀 End of Fic 🎀</div>
       <div class="heart-picker" style="margin-bottom:12px;">${[1, 2, 3, 4, 5].map((n) => `<button class="heart-btn ${n <= (fic.hearts || 0) ? 'filled' : ''}" data-reader-heart="${n}">♥</button>`).join('')}</div>
       <div class="row-gap" style="justify-content:center;flex-wrap:wrap;">
         ${fic.status !== 'finished' ? `<button class="btn btn-primary" id="btn-reader-finish">✓ Mark Finished ♥</button>` : `<button class="btn btn-primary" id="btn-reader-reread">↻ Log Re-read (${(fic.rereadCount || 0) + 1}x)</button>`}
         <button class="btn btn-soft" id="btn-reader-done-back">Library</button>
       </div>`
    : `<button class="btn btn-primary" id="btn-reader-next-inline">Next: ${esc(fic.chapters[idx + 1].title)} ›</button>`;

  $('#btn-prev-ch').disabled = idx === 0;
  $('#btn-next-ch').disabled = isLast;

  const scroller = $('#reader-scroll');
  if (highlightTerm) {
    const hit = highlightTermInNode(bodyEl, highlightTerm);
    if (hit) requestAnimationFrame(() => hit.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    return updateReaderProgress();
  }
  if (restoreScroll && fic.readingPos?.chapterIndex === idx && fic.readingPos?.scrollRatio > 0) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      scroller.scrollTop = Math.round(Math.max(0, scroller.scrollHeight - scroller.clientHeight) * fic.readingPos.scrollRatio);
      updateReaderProgress();
    }));
  } else {
    scroller.scrollTop = 0;
    updateReaderProgress();
    saveReadingPos();
  }
}

function highlightTermInNode(root, term) {
  const q = term.trim().toLowerCase();
  if (!q) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) if (n.nodeValue.toLowerCase().includes(q)) nodes.push(n);
  let first = null;
  nodes.slice(0, 25).forEach((tn) => {
    const val = tn.nodeValue;
    const i = val.toLowerCase().indexOf(q);
    if (i === -1) return;
    const frag = document.createDocumentFragment();
    if (i > 0) frag.appendChild(document.createTextNode(val.slice(0, i)));
    const mark = document.createElement('mark');
    mark.className = 'search-hit';
    mark.textContent = val.slice(i, i + q.length);
    if (!first) first = mark;
    frag.appendChild(mark);
    if (i + q.length < val.length) frag.appendChild(document.createTextNode(val.slice(i + q.length)));
    tn.parentNode.replaceChild(frag, tn);
  });
  return first;
}

function updateReaderProgress() {
  const fic = state.fics.find((f) => f.id === state.readerFicId);
  if (!fic) return;
  const ch = fic.chapters[state.readerChapterIndex];
  const sc = $('#reader-scroll');
  const ratio = Math.min(1, Math.max(0, sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight)));
  $('#reader-progress-fill').style.width = `${Math.round(ratio * 100)}%`;
  const mins = Math.max(1, Math.round(((ch.wordCount || 0) * (1 - ratio)) / 230));
  $('#reader-meta-pill').textContent = `Ch ${state.readerChapterIndex + 1}/${fic.chapters.length} · ${ratio > 0.96 ? 'End' : `~${mins}m left`}`;
}

function saveReadingPos() {
  const fic = state.fics.find((f) => f.id === state.readerFicId);
  if (!fic) return;
  const sc = $('#reader-scroll');
  const ratio = Math.min(1, Math.max(0, sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight)));
  fic.readingPos = { chapterIndex: state.readerChapterIndex, scrollRatio: Number(ratio.toFixed(4)), updatedAt: Date.now() };
  DB.put('fics', fic);
}

async function saveQuote(ficId, text, chIdx = 0) {
  const fic = state.fics.find((f) => f.id === ficId);
  if (!fic || !text.trim()) return;
  fic.quotes = fic.quotes || [];
  fic.quotes.unshift({ id: uid('q'), text: text.trim(), chapterIndex: chIdx, chapterTitle: fic.chapters[chIdx]?.title || `Chapter ${chIdx + 1}`, createdAt: Date.now() });
  await DB.put('fics', fic);
  showToast('Saved quote ♥');
}

function renderReaderQuotes() {
  const fic = state.fics.find((f) => f.id === state.readerFicId);
  $('#reader-quotes-list').innerHTML = fic?.quotes?.length
    ? fic.quotes.map((q) => `<div class="quote-card"><div>“${esc(q.text)}”</div><div class="quote-meta"><span>${esc(q.chapterTitle || '')}</span><button class="clear-x" data-reader-del-q="${esc(q.id)}">Delete</button></div></div>`).join('')
    : '<p class="muted small-text">No quotes saved yet.</p>';
}

function runInFicSearch(q) {
  const fic = state.fics.find((f) => f.id === state.readerFicId);
  const box = $('#reader-search-results');
  if (!fic || q.trim().length < 2) { box.innerHTML = '<p class="muted small-text">Type 2+ letters to search all chapters.</p>'; return; }
  const low = q.trim().toLowerCase();
  const hits = [];
  fic.chapters.forEach((ch, ci) => {
    const plain = (ch.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    let start = 0, c = 0;
    while (c < 5 && hits.length < 35) {
      const idx = plain.toLowerCase().indexOf(low, start);
      if (idx === -1) break;
      const snip = plain.slice(Math.max(0, idx - 40), Math.min(plain.length, idx + low.length + 60));
      hits.push({ ci, title: ch.title, snip });
      start = idx + low.length; c++;
    }
  });
  box.innerHTML = hits.length
    ? hits.map((h) => `<div class="search-hit-row" data-jump-ch="${h.ci}"><div class="search-hit-ch">Ch ${h.ci + 1}: ${esc(h.title)}</div><div>…${esc(h.snip)}…</div></div>`).join('')
    : '<p class="muted small-text">No matches found.</p>';
}

/* ---------- Pink PIN Lock ---------- */
function showPinScreen(mode = 'unlock') {
  state.pinMode = mode; state.pinBuffer = ''; state.pinFirstEntry = '';
  $('#pin-error').textContent = '';
  $('#pin-title').textContent = mode === 'unlock' ? 'Enter Passcode' : 'Set 4-Digit PIN';
  $('#pin-sub').textContent = mode === 'unlock' ? 'Private offline library' : 'Choose a new passcode';
  $('#pin-cancel-btn').classList.toggle('hidden', mode === 'unlock');
  updatePinDots();
  $('#pin-overlay').classList.remove('hidden');
}

function updatePinDots() {
  $$('#pin-dots span').forEach((s, i) => { s.textContent = i < state.pinBuffer.length ? '♥' : '♡'; });
}

async function handlePinDigit(d) {
  if (state.pinBuffer.length >= 4) return;
  state.pinBuffer += d;
  updatePinDots();
  if (state.pinBuffer.length < 4) return;

  if (state.pinMode === 'unlock') {
    if (state.pinBuffer === state.settings.pinCode) { $('#pin-overlay').classList.add('hidden'); state.pinBuffer = ''; }
    else {
      $('#pin-error').textContent = 'Wrong PIN — try again';
      const dots = $('#pin-dots'); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
      state.pinBuffer = ''; setTimeout(updatePinDots, 240);
    }
  } else if (state.pinMode === 'set1') {
    state.pinFirstEntry = state.pinBuffer; state.pinBuffer = ''; state.pinMode = 'set2';
    $('#pin-title').textContent = 'Confirm PIN'; $('#pin-sub').textContent = 'Enter it again';
    setTimeout(updatePinDots, 120);
  } else if (state.pinBuffer === state.pinFirstEntry) {
    state.settings.pinCode = state.pinBuffer; state.settings.pinEnabled = true;
    await saveSettings(); $('#pin-overlay').classList.add('hidden'); openSettingsModal(); showToast('PIN Lock enabled 🔒♥');
  } else {
    $('#pin-error').textContent = 'Did not match — try again';
    state.pinMode = 'set1'; state.pinFirstEntry = ''; state.pinBuffer = '';
    $('#pin-title').textContent = 'Set 4-Digit PIN'; setTimeout(updatePinDots, 240);
  }
}

/* ================= EVENT LISTENERS ================= */
function bindEvents() {
  document.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) closeModal(e.target);
    if (e.target.matches('[data-close-pop]')) closeReaderPopovers();
  });

  $('#btn-add-menu').addEventListener('click', () => openModal('#modal-add-choice'));
  $('#btn-empty-add').addEventListener('click', () => openModal('#modal-add-choice'));
  $('#btn-settings').addEventListener('click', openSettingsModal);
  $('#btn-filters').addEventListener('click', openFiltersDrawer);
  $('#btn-open-folders').addEventListener('click', openFoldersHub);
  $('#lib-back-pill').addEventListener('click', () => { state.filters.folderId = null; state.filters.seriesName = null; renderAll(); });

  const sInp = $('#search-input');
  sInp.addEventListener('input', () => {
    state.filters.search = sInp.value;
    $('#btn-clear-search').classList.toggle('hidden', !sInp.value);
    renderLibrary();
  });
  $('#btn-clear-search').addEventListener('click', () => { sInp.value = ''; state.filters.search = ''; $('#btn-clear-search').classList.add('hidden'); renderLibrary(); });

  $('#status-tabs').addEventListener('click', (e) => {
    if (e.target.closest('#btn-oneshot-pill')) { state.filters.onlyOneShots = !state.filters.onlyOneShots; return renderAll(); }
    const tab = e.target.closest('[data-status]');
    if (!tab) return;
    $$('#status-tabs [data-status]').forEach((b) => b.classList.remove('active'));
    tab.classList.add('active');
    state.filters.status = tab.dataset.status;
    renderLibrary();
  });

  $('#active-filters-bar').addEventListener('click', (e) => {
    const c = e.target.closest('.active-chip');
    if (!c) return;
    if (c.dataset.clear === 'all') {
      state.filters.wordRange = 'all'; state.filters.onlyOneShots = false;
      ['ratings', 'fandoms', 'ships', 'characters', 'tags'].forEach((k) => { state.filters[k] = {}; });
    } else if (c.dataset.clear === 'wordRange') state.filters.wordRange = 'all';
    else if (c.dataset.clearCat) delete state.filters[c.dataset.clearCat][c.dataset.clearVal];
    renderAll();
  });

  const exitBulk = () => { state.bulkMode = false; state.selectedIds.clear(); $('#bulk-bar').classList.add('hidden'); renderLibrary(); };
  $('#btn-bulk-done').addEventListener('click', exitBulk);
  $('#btn-bulk-folder').addEventListener('click', () => state.selectedIds.size ? openFolderPicker(Array.from(state.selectedIds)) : showToast('Tap fics to select them first'));

  $('#fic-container').addEventListener('click', (e) => {
    const tag = e.target.closest('[data-tap-cat]');
    if (tag && !state.bulkMode) { e.stopPropagation(); state.filters[tag.dataset.tapCat][tag.dataset.tapVal] = 1; renderAll(); return showToast(`Filtered: ${tag.dataset.tapVal}`); }
    const ser = e.target.closest('[data-tap-series]');
    if (ser && !state.bulkMode) { e.stopPropagation(); state.filters.seriesName = ser.dataset.tapSeries; state.filters.folderId = null; return renderAll(); }
    const card = e.target.closest('[data-fic-id]');
    if (!card) return;
    const id = card.dataset.ficId;
    if (state.bulkMode) {
      state.selectedIds.has(id) ? state.selectedIds.delete(id) : state.selectedIds.add(id);
      $('#bulk-count').textContent = `${state.selectedIds.size} selected`;
      renderLibrary();
    } else openFicDetail(id);
  });

  $('#btn-tool-random').addEventListener('click', () => { closeModal('#modal-settings'); pickRandomFic(); });
  $('#btn-tool-stats').addEventListener('click', () => { closeModal('#modal-settings'); openStatsModal(); });
  $('#btn-tool-folders').addEventListener('click', () => { closeModal('#modal-settings'); openFoldersHub(); });
  $('#btn-tool-bulk').addEventListener('click', () => {
    closeModal('#modal-settings');
    state.bulkMode = true; state.selectedIds.clear();
    $('#bulk-count').textContent = '0 selected';
    $('#bulk-bar').classList.remove('hidden');
    renderLibrary();
    showToast('Tap fics to select, then tap Add to Folders');
  });

  $('#set-view-mode').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    state.settings.viewMode = b.dataset.view;
    $$('#set-view-mode button').forEach((x) => x.classList.toggle('active', x === b));
    await saveSettings(); renderLibrary();
  });
  $('#set-sort-by').addEventListener('change', async (e) => {
    state.settings.sortBy = e.target.value; state.filters.sortBy = e.target.value;
    await saveSettings(); renderLibrary();
  });
  $('#set-app-name').addEventListener('input', async (e) => { state.settings.appName = e.target.value || DEFAULT_SETTINGS.appName; await saveSettings(); });
  $('#set-cover-stamp').addEventListener('input', async (e) => { state.settings.coverStamp = e.target.value || DEFAULT_SETTINGS.coverStamp; await saveSettings(); renderLibrary(); });
  $('#set-dark-mode').addEventListener('change', async (e) => { state.settings.darkMode = e.target.checked; await saveSettings(); });
  $('#set-font').addEventListener('change', async (e) => { state.settings.themeFont = e.target.value; await saveSettings(); });
  $('#set-font-scope').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-scope]'); if (!b) return;
    state.settings.fontScope = b.dataset.scope;
    $$('#set-font-scope button').forEach((x) => x.classList.toggle('active', x === b));
    await saveSettings();
  });
  $('#set-collapse-notes').addEventListener('change', async (e) => { state.settings.collapseNotes = e.target.checked; await saveSettings(); });
  $('#set-pin-enabled').addEventListener('change', async (e) => {
    if (e.target.checked) {
      if (!state.settings.pinCode) { e.target.checked = false; showPinScreen('set1'); }
      else { state.settings.pinEnabled = true; $('#pin-settings-extra').classList.remove('hidden'); await saveSettings(); }
    } else { state.settings.pinEnabled = false; $('#pin-settings-extra').classList.add('hidden'); await saveSettings(); }
  });
  $('#btn-change-pin').addEventListener('click', () => showPinScreen('set1'));
  $('#set-pin-autolock').addEventListener('change', async (e) => { state.settings.pinAutoLock = e.target.value; await saveSettings(); });
  $('#btn-export-backup').addEventListener('click', exportBackup);
  $('#btn-merge-backup').addEventListener('click', () => { state.backupRestoreMode = 'merge'; $('#file-backup-input').click(); });
  $('#btn-overwrite-backup').addEventListener('click', () => { state.backupRestoreMode = 'overwrite'; $('#file-backup-input').click(); });
  $('#file-backup-input').addEventListener('change', (e) => { if (e.target.files?.[0]) handleBackupRestore(e.target.files[0], state.backupRestoreMode); e.target.value = ''; });
  $('#btn-check-update').addEventListener('click', checkAppUpdate);

  $('#btn-new-folder').addEventListener('click', () => openFolderEditor(null));
  $('#folders-grid').addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit-fld]');
    if (ed) { e.stopPropagation(); return openFolderEditor(ed.dataset.editFld); }
    const tile = e.target.closest('[data-pick-fld]');
    if (!tile) return;
    state.filters.folderId = tile.dataset.pickFld || null;
    state.filters.seriesName = null;
    closeModal('#modal-folders-hub');
    renderAll();
  });
  $('#series-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-series]'); if (!btn) return;
    state.filters.seriesName = btn.dataset.pickSeries; state.filters.folderId = null;
    closeModal('#modal-folders-hub'); renderAll();
  });
  $('#stats-body').addEventListener('click', (e) => {
    const q = e.target.closest('[data-open-fic-stat]');
    if (q) { closeModal('#modal-stats'); openFicDetail(q.dataset.openFicStat); }
  });

  $('#btn-pick-html').addEventListener('click', () => $('#file-html-input').click());
  $('#file-html-input').addEventListener('change', (e) => { handleHtmlFiles(e.target.files); e.target.value = ''; });
  $('#btn-open-manual-add').addEventListener('click', () => { closeModal('#modal-add-choice'); openFicEditor(null); });
  const dz = $('#drop-zone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
  dz.addEventListener('drop', (e) => handleHtmlFiles(e.dataTransfer.files));

  $('#btn-wip-update').addEventListener('click', async () => {
    if (!state.pendingConflict) return;
    const { existing, incoming } = state.pendingConflict;
    const merged = applyWipUpdate(existing, incoming);
    state.fics[state.fics.findIndex((f) => f.id === existing.id)] = merged;
    await DB.put('fics', merged); await learnTagsFromFic(merged);
    state.pendingConflict = null; closeModal('#modal-wip-conflict'); renderAll();
    showToast(`Updated WIP (${merged.chapters.length} ch) ✨`);
  });
  $('#btn-wip-new').addEventListener('click', async () => {
    if (!state.pendingConflict) return;
    const { incoming } = state.pendingConflict;
    if (state.filters.folderId) incoming.folders = [state.filters.folderId];
    state.fics.push(incoming); await DB.put('fics', incoming); await learnTagsFromFic(incoming);
    state.pendingConflict = null; closeModal('#modal-wip-conflict'); renderAll(); showToast('Saved copy ♥');
  });

  $('#btn-upload-cover').addEventListener('click', () => $('#edit-cover-input').click());
  $('#edit-cover-input').addEventListener('change', async (e) => {
    if (!e.target.files?.[0]) return;
    try { state.editorCover = await compressCoverImage(e.target.files[0]); renderEditorCover(); }
    catch { showToast('Invalid image'); }
    e.target.value = '';
  });
  $('#btn-remove-cover').addEventListener('click', () => { state.editorCover = null; renderEditorCover(); });

  ['fandoms', 'ships', 'characters', 'tags'].forEach((cat) => {
    const inp = $(`#input-${cat}`), menu = $(`#suggest-${cat}`), pills = $(`#pills-${cat}`);
    inp.addEventListener('input', () => {
      const list = getTagSuggestions(cat, inp.value);
      menu.classList.toggle('hidden', !list.length);
      menu.innerHTML = list.map((s) => `<div class="tag-suggest-item" data-pick="${esc(s.tag)}"><span>${esc(s.tag)}</span><span class="suggest-badge">${s.src}</span></div>`).join('');
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (inp.value.trim()) addEditorTag(cat, inp.value); }
      else if (e.key === 'Backspace' && !inp.value && state.editorTags[cat].length) { state.editorTags[cat].pop(); renderTagPills(cat); }
    });
    inp.addEventListener('blur', () => setTimeout(() => menu.classList.add('hidden'), 150));
    menu.addEventListener('pointerdown', (e) => { const it = e.target.closest('[data-pick]'); if (it) { e.preventDefault(); addEditorTag(cat, it.dataset.pick); } });
    pills.addEventListener('click', (e) => { const b = e.target.closest('[data-rm-idx]'); if (b) { state.editorTags[cat].splice(Number(b.dataset.rmIdx), 1); renderTagPills(cat); } });
  });

  $('#fic-editor-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    ['fandoms', 'ships', 'characters', 'tags'].forEach((c) => { const v = $(`#input-${c}`).value.trim(); if (v) addEditorTag(c, v); });
    const id = $('#edit-fic-id').value;
    const title = $('#edit-title').value.trim();
    if (!title) return;
    const base = {
      title, author: $('#edit-author').value.trim() || 'Anonymous', rating: $('#edit-rating').value,
      status: $('#edit-status').value, isOneShot: $('#edit-oneshot').checked,
      seriesName: $('#edit-series-name').value.trim(),
      seriesPart: parseInt($('#edit-series-part').value, 10) || ($('#edit-series-name').value.trim() ? 1 : null),
      summary: editableTextToHtml($('#edit-summary').value.trim()),
      cover: state.editorCover,
      fandoms: [...state.editorTags.fandoms], ships: [...state.editorTags.ships],
      characters: [...state.editorTags.characters], tags: [...state.editorTags.tags],
      dateUpdated: Date.now()
    };
    if (id) {
      const fic = state.fics.find((f) => f.id === id);
      if (fic) { Object.assign(fic, base); await DB.put('fics', fic); await learnTagsFromFic(fic); closeModal('#modal-fic-editor'); renderAll(); if (state.detailFicId === id) openFicDetail(id); showToast('Updated ♥'); }
    } else {
      const parts = ($('#edit-paste-content').value.trim() || '').split(/^\s*===CHAPTER===\s*$/m);
      const chapters = parts.map((txt, i) => { const html = editableTextToHtml(txt) || '<p></p>'; return { id: uid('ch'), title: parts.length === 1 ? title : `Chapter ${i + 1}`, summary: '', notesBegin: '', notesEnd: '', content: html, wordCount: countWords(html) }; });
      const fic = {
        id: uid('fic'), ao3Id: null, ao3Url: '', warnings: [], notesBegin: '', notesEnd: '', ...base,
        chapters, wordCount: chapters.reduce((s, c) => s + c.wordCount, 0),
        chapterProgressText: `${chapters.length}/${chapters.length}`, isComplete: true, isOneShot: base.isOneShot || chapters.length === 1,
        coverPalette: Math.floor(Math.random() * 8), favorite: false, hearts: 0,
        folders: state.filters.folderId ? [state.filters.folderId] : [], quotes: [], privateNotes: '', rereadCount: 0,
        readingPos: { chapterIndex: 0, scrollRatio: 0, updatedAt: 0 }, dateAdded: Date.now(), dateFinished: base.status === 'finished' ? Date.now() : null
      };
      state.fics.push(fic); await DB.put('fics', fic); await learnTagsFromFic(fic);
      closeModal('#modal-fic-editor'); renderAll(); showToast('Added to library ♥');
    }
  });

  // Save Added OR Edited Chapter
  $('#add-chapter-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fic = state.fics.find((f) => f.id === $('#add-ch-fic-id').value);
    const html = editableTextToHtml($('#add-ch-content').value.trim());
    if (!fic || !html) return;

    const notesHtml = editableTextToHtml($('#add-ch-notes').value.trim());
    const idx = state.editChapterIndex;

    if (idx !== null && fic.chapters[idx]) {
      const ch = fic.chapters[idx];
      ch.title = $('#add-ch-title').value.trim() || `Chapter ${idx + 1}`;
      ch.notesBegin = notesHtml;
      ch.content = html;
      ch.wordCount = countWords(html);
    } else {
      fic.chapters.push({
        id: uid('ch'),
        title: $('#add-ch-title').value.trim() || `Chapter ${fic.chapters.length + 1}`,
        summary: '', notesBegin: notesHtml, notesEnd: '',
        content: html, wordCount: countWords(html)
      });
      fic.isOneShot = false;
    }

    fic.wordCount = fic.chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
    fic.chapterProgressText = `${fic.chapters.length}/${fic.isComplete ? fic.chapters.length : '?'}`;
    fic.dateUpdated = Date.now();
    await DB.put('fics', fic);
    closeModal('#modal-add-chapter');
    renderAll();

    if (state.editChapterFromReader && state.readerFicId === fic.id) {
      renderReaderChapter(true);
    } else if (state.detailFicId === fic.id) {
      openFicDetail(fic.id);
    }
    showToast(idx !== null ? 'Chapter edits saved ♥' : 'Chapter added ♥');
  });

  // Delete Individual Chapter
  $('#btn-delete-chapter')?.addEventListener('click', async () => {
    const fic = state.fics.find((f) => f.id === $('#add-ch-fic-id').value);
    const idx = state.editChapterIndex;
    if (!fic || idx === null || fic.chapters.length <= 1) return;
    if (!confirm(`Delete “${fic.chapters[idx].title}”?`)) return;

    fic.chapters.splice(idx, 1);
    fic.wordCount = fic.chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
    fic.chapterProgressText = `${fic.chapters.length}/${fic.isComplete ? fic.chapters.length : '?'}`;
    if (fic.readingPos?.chapterIndex >= fic.chapters.length) {
      fic.readingPos.chapterIndex = Math.max(0, fic.chapters.length - 1);
      fic.readingPos.scrollRatio = 0;
    }
    fic.dateUpdated = Date.now();
    await DB.put('fics', fic);
    closeModal('#modal-add-chapter');
    renderAll();

    if (state.editChapterFromReader && state.readerFicId === fic.id) {
      state.readerChapterIndex = Math.min(state.readerChapterIndex, fic.chapters.length - 1);
      renderReaderChapter(false);
    } else if (state.detailFicId === fic.id) {
      openFicDetail(fic.id);
    }
    showToast('Chapter deleted');
  });

  $('#btn-detail-edit').addEventListener('click', () => { const id = state.detailFicId; closeModal('#modal-fic-detail'); openFicEditor(id); });
  $('#detail-body').addEventListener('click', async (e) => {
    const fic = state.fics.find((f) => f.id === state.detailFicId); if (!fic) return;
    const h = e.target.closest('[data-set-heart]');
    if (h) { const v = Number(h.dataset.setHeart); fic.hearts = fic.hearts === v ? 0 : v; await DB.put('fics', fic); openFicDetail(fic.id); return renderLibrary(); }
    if (e.target.closest('#btn-detail-read')) return openReader(fic.id, null);
    if (e.target.closest('#btn-detail-fav')) { fic.favorite = !fic.favorite; await DB.put('fics', fic); openFicDetail(fic.id); return renderLibrary(); }
    if (e.target.closest('#btn-detail-reread')) { fic.rereadCount = (fic.rereadCount || 0) + 1; fic.status = 'finished'; fic.dateFinished = fic.dateFinished || Date.now(); await DB.put('fics', fic); openFicDetail(fic.id); renderLibrary(); return showToast(`Re-read logged (${fic.rereadCount + 1}x) ♥`); }
    if (e.target.closest('#btn-detail-filter-series')) { state.filters.seriesName = fic.seriesName; state.filters.folderId = null; closeModal('#modal-fic-detail'); return renderAll(); }
    const sib = e.target.closest('[data-open-fic]'); if (sib) return openFicDetail(sib.dataset.openFic);
    if (e.target.closest('#btn-detail-folders')) return openFolderPicker([fic.id]);
    const tc = e.target.closest('[data-tap-cat]'); if (tc) { state.filters[tc.dataset.tapCat][tc.dataset.tapVal] = 1; closeModal('#modal-fic-detail'); return renderAll(); }
    if (e.target.closest('#btn-detail-add-ch')) return openChapterEditor(fic.id, null, false);
    const ec = e.target.closest('[data-edit-ch]'); if (ec) { e.stopPropagation(); return openChapterEditor(fic.id, Number(ec.dataset.editCh), false); }
    const cr = e.target.closest('[data-read-ch]'); if (cr) return openReader(fic.id, Number(cr.dataset.readCh));
    const dq = e.target.closest('[data-del-quote]'); if (dq) { fic.quotes = (fic.quotes || []).filter((q) => q.id !== dq.dataset.delQuote); await DB.put('fics', fic); return openFicDetail(fic.id); }
    if (e.target.closest('#btn-save-private-notes')) { fic.privateNotes = $('#detail-private-notes').value; await DB.put('fics', fic); return showToast('Notes saved ♥'); }
    if (e.target.closest('#btn-detail-delete')) { if (!confirm(`Delete “${fic.title}”?`)) return; state.fics = state.fics.filter((f) => f.id !== fic.id); await DB.delete('fics', fic.id); closeModal('#modal-fic-detail'); renderAll(); showToast('Deleted'); }
  });
  $('#detail-body').addEventListener('change', async (e) => {
    if (e.target.id !== 'detail-status-select') return;
    const fic = state.fics.find((f) => f.id === state.detailFicId); if (!fic) return;
    fic.status = e.target.value; if (fic.status === 'finished' && !fic.dateFinished) fic.dateFinished = Date.now();
    await DB.put('fics', fic); renderLibrary();
  });
  $('#detail-body').addEventListener('submit', async (e) => {
    if (e.target.id !== 'detail-quote-form') return;
    e.preventDefault(); const inp = $('#detail-quote-input');
    if (inp.value.trim()) { await saveQuote(state.detailFicId, inp.value, 0); openFicDetail(state.detailFicId); }
  });

  $('#modal-filters').addEventListener('click', (e) => {
    const wr = e.target.closest('[data-wrange]'); if (wr) { state.filters.wordRange = wr.dataset.wrange; openFiltersDrawer(); return renderAll(); }
    const ch = e.target.closest('[data-fcat]');
    if (ch) {
      const { fcat, fval } = ch.dataset; const cur = state.filters[fcat][fval] || 0;
      if (cur === 0) state.filters[fcat][fval] = 1; else if (cur === 1) state.filters[fcat][fval] = -1; else delete state.filters[fcat][fval];
      openFiltersDrawer(); renderAll();
    }
  });
  $('#btn-filters-reset').addEventListener('click', () => {
    state.filters.wordRange = 'all'; state.filters.onlyOneShots = false;
    ['ratings', 'fandoms', 'ships', 'characters', 'tags'].forEach((k) => { state.filters[k] = {}; });
    openFiltersDrawer(); renderAll();
  });

  $('#folder-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#folder-edit-id').value, emoji = $('#folder-emoji').value.trim() || '🎀', name = $('#folder-name').value.trim();
    if (!name) return;
    if (id) { const fl = state.folders.find((f) => f.id === id); if (fl) { fl.emoji = emoji; fl.name = name; await DB.put('folders', fl); } }
    else { const fl = { id: uid('fld'), emoji, name, createdAt: Date.now() }; state.folders.push(fl); await DB.put('folders', fl); }
    closeModal('#modal-folder-editor'); renderAll(); if (!$('#modal-folders-hub').classList.contains('hidden')) openFoldersHub(); showToast(`Saved ${emoji} ${name}`);
  });
  $('#btn-delete-folder').addEventListener('click', async () => {
    const id = $('#folder-edit-id').value;
    if (!id || !confirm('Delete this folder? (Your fics stay safe in All!)')) return;
    state.folders = state.folders.filter((f) => f.id !== id); await DB.delete('folders', id);
    for (const f of state.fics) if ((f.folders || []).includes(id)) { f.folders = f.folders.filter((x) => x !== id); await DB.put('fics', f); }
    if (state.filters.folderId === id) state.filters.folderId = null;
    closeModal('#modal-folder-editor'); renderAll(); if (!$('#modal-folders-hub').classList.contains('hidden')) openFoldersHub(); showToast('Folder deleted');
  });
  $('#btn-save-folder-picker').addEventListener('click', async () => {
    const checked = $$('#folder-picker-list input:checked').map((i) => i.value);
    const bulk = state.folderPickerTargetIds.length > 1;
    for (const fid of state.folderPickerTargetIds) {
      const f = state.fics.find((x) => x.id === fid); if (!f) continue;
      f.folders = bulk ? Array.from(new Set([...(f.folders || []), ...checked])) : checked;
      await DB.put('fics', f);
    }
    closeModal('#modal-folder-picker');
    if (bulk) { exitBulk(); showToast('Added fics to folders ♥'); }
    else { renderAll(); if (state.detailFicId === state.folderPickerTargetIds[0]) openFicDetail(state.detailFicId); showToast('Folders updated ♥'); }
  });

  $('#btn-random-reroll').addEventListener('click', pickRandomFic);
  $('#btn-random-read').addEventListener('click', () => { if (state.randomPickId) openReader(state.randomPickId, null); });

  $$('.pin-key[data-digit]').forEach((b) => b.addEventListener('click', () => handlePinDigit(b.dataset.digit)));
  $('#pin-back-btn').addEventListener('click', () => { state.pinBuffer = state.pinBuffer.slice(0, -1); updatePinDots(); });
  $('#pin-cancel-btn').addEventListener('click', () => $('#pin-overlay').classList.add('hidden'));

  $('#btn-reader-back').addEventListener('click', closeReader);
  $('#reader-chapter-select').addEventListener('change', (e) => { saveReadingPos(); state.readerChapterIndex = Number(e.target.value); renderReaderChapter(false); });
  $('#btn-prev-ch').addEventListener('click', () => { if (state.readerChapterIndex > 0) { saveReadingPos(); state.readerChapterIndex--; renderReaderChapter(false); } });
  $('#btn-next-ch').addEventListener('click', () => { const f = state.fics.find((x) => x.id === state.readerFicId); if (f && state.readerChapterIndex < f.chapters.length - 1) { saveReadingPos(); state.readerChapterIndex++; renderReaderChapter(false); } });

  const togglePop = (id) => { const el = $(id), was = el.classList.contains('hidden'); closeReaderPopovers(); if (was) el.classList.remove('hidden'); };
  $('#btn-reader-aa').addEventListener('click', () => { syncReaderUI(); togglePop('#reader-aa-panel'); });
  $('#btn-reader-search').addEventListener('click', () => { togglePop('#reader-search-panel'); if (!$('#reader-search-panel').classList.contains('hidden')) { $('#reader-search-input').focus(); runInFicSearch($('#reader-search-input').value); } });
  $('#btn-reader-quotes').addEventListener('click', () => { renderReaderQuotes(); togglePop('#reader-quotes-panel'); });

  $('#reader-scroll').addEventListener('scroll', () => { updateReaderProgress(); clearTimeout(state.scrollSaveTimer); state.scrollSaveTimer = setTimeout(saveReadingPos, 400); });
  $('#reader-content-wrap').addEventListener('click', (e) => {
    if (e.target.closest('button, a, summary, details, input, select, .reader-end-card') || (window.getSelection()?.toString() || '').trim()) return;
    closeReaderPopovers(); $('#reader-view').classList.toggle('chrome-hidden');
  });

  document.addEventListener('selectionchange', () => {
    if (!state.readerFicId) return;
    const sel = window.getSelection();
    const ok = sel && sel.anchorNode && $('#reader-body').contains(sel.anchorNode) && sel.toString().trim().length >= 3;
    $('#quote-float-bar').classList.toggle('hidden', !ok);
  });
  $('#btn-save-highlight').addEventListener('pointerdown', async (e) => {
    e.preventDefault(); const txt = (window.getSelection()?.toString() || '').trim();
    if (txt && state.readerFicId) { await saveQuote(state.readerFicId, txt, state.readerChapterIndex); window.getSelection()?.removeAllRanges(); $('#quote-float-bar').classList.add('hidden'); }
  });

  $('#reader-end-card').addEventListener('click', async (e) => {
    const f = state.fics.find((x) => x.id === state.readerFicId); if (!f) return;
    const h = e.target.closest('[data-reader-heart]');
    if (h) { const v = Number(h.dataset.readerHeart); f.hearts = f.hearts === v ? 0 : v; await DB.put('fics', f); return renderReaderChapter(false); }
    if (e.target.closest('#btn-reader-finish')) { f.status = 'finished'; f.dateFinished = Date.now(); await DB.put('fics', f); renderReaderChapter(false); return showToast('Finished ♥'); }
    if (e.target.closest('#btn-reader-reread')) { f.rereadCount = (f.rereadCount || 0) + 1; await DB.put('fics', f); renderReaderChapter(false); return showToast('Re-read logged ♥'); }
    if (e.target.closest('#btn-reader-done-back')) return closeReader();
    if (e.target.closest('#btn-reader-next-inline')) { saveReadingPos(); state.readerChapterIndex++; renderReaderChapter(false); }
  });

  $('#rtheme-swatches').addEventListener('click', async (e) => { const sw = e.target.closest('.swatch'); if (!sw) return; state.settings.readerTheme = sw.dataset.rtheme; await saveSettings(); syncReaderUI(); });
  $('#reader-font-select').addEventListener('change', async (e) => { state.settings.themeFont = e.target.value; await saveSettings(); });
  $('#range-fontsize').addEventListener('input', async (e) => { state.settings.readerFontSize = Number(e.target.value); $('#val-fontsize').textContent = `${e.target.value}px`; await saveSettings(); });
  $('#range-lineheight').addEventListener('input', async (e) => { state.settings.readerLineHeight = Number(e.target.value); $('#val-lineheight').textContent = e.target.value; await saveSettings(); });
  $('#range-margins').addEventListener('input', async (e) => { state.settings.readerMargins = Number(e.target.value); $('#val-margins').textContent = `${e.target.value}px`; await saveSettings(); });
  $('#range-dim').addEventListener('input', async (e) => { state.settings.readerDim = Number(e.target.value); $('#val-dim').textContent = `${e.target.value}%`; await saveSettings(); });
  $('#reader-collapse-notes').addEventListener('change', async (e) => { state.settings.collapseNotes = e.target.checked; await saveSettings(); $$('#reader-view .an-box').forEach((d) => { d.open = !e.target.checked; }); });

  $('#reader-clean-spacing')?.addEventListener('change', async (e) => {
    saveReadingPos();
    state.settings.cleanSpacing = e.target.checked;
    await saveSettings();
    renderReaderChapter(true);
    showToast(e.target.checked ? 'Auto-Clean Spacing ON ✨' : 'Showing original AO3 spacing');
  });
  $('#reader-align-seg')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ralign]'); if (!b) return;
    state.settings.readerAlign = b.dataset.ralign;
    await saveSettings();
    syncReaderUI();
  });
  $('#btn-reader-edit-ch')?.addEventListener('click', () => {
    if (!state.readerFicId) return;
    saveReadingPos();
    closeReaderPopovers();
    openChapterEditor(state.readerFicId, state.readerChapterIndex, true);
  });

  $('#reader-search-input').addEventListener('input', (e) => runInFicSearch(e.target.value));
  $('#reader-search-results').addEventListener('click', (e) => {
    const r = e.target.closest('[data-jump-ch]'); if (!r) return;
    state.readerChapterIndex = Number(r.dataset.jumpCh); closeReaderPopovers(); renderReaderChapter(false, $('#reader-search-input').value.trim());
  });
  $('#quick-quote-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const inp = $('#quick-quote-input');
    if (inp.value.trim() && state.readerFicId) { await saveQuote(state.readerFicId, inp.value, state.readerChapterIndex); inp.value = ''; renderReaderQuotes(); }
  });
  $('#reader-quotes-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-reader-del-q]'); if (!b) return;
    const f = state.fics.find((x) => x.id === state.readerFicId); if (!f) return;
    f.quotes = (f.quotes || []).filter((q) => q.id !== b.dataset.readerDelQ); await DB.put('fics', f); renderReaderQuotes();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { saveReadingPos(); state.hiddenAt = Date.now(); }
    else if (state.settings.pinEnabled && state.settings.pinCode && state.hiddenAt) {
      if (state.settings.pinAutoLock === 'immediate' || Date.now() - state.hiddenAt >= 300000) showPinScreen('unlock');
      state.hiddenAt = null;
    }
  });
  document.addEventListener('keydown', (e) => {
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === 'Escape') {
      if (!$('#modal-add-chapter').classList.contains('hidden')) return closeModal('#modal-add-chapter');
      state.readerFicId ? ($$('.reader-popover:not(.hidden)').length ? closeReaderPopovers() : closeReader()) : closeAllModals();
      return;
    }
    if (typing) return;
    if (e.key === '/' && !state.readerFicId) { e.preventDefault(); $('#search-input').focus(); }
    else if (state.readerFicId && e.key === 'ArrowRight') $('#btn-next-ch').click();
    else if (state.readerFicId && e.key === 'ArrowLeft') $('#btn-prev-ch').click();
  });
}

init();
