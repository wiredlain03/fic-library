/* =========================================================
   writer.js — Smooth Fullscreen Writing Page + Perf Fixes
   ========================================================= */
(() => {
  let writerFicId = null;
  let writerChapterIndex = null;
  let writerFromReader = false;
  let writerDirty = false;
  let writerSaveTimer = null;
  let wordCountTimer = null;

  function toEditable(html = '') {
    if (!html) return '';
    const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstChild;
    if (!root) return '';
    const walk = (n) => {
      if (n.nodeType === 3) return n.nodeValue.replace(/\u00a0/g, ' ');
      if (n.nodeType !== 1) return '';
      const t = n.nodeName.toUpperCase();
      if (t === 'BR') return '\n';
      if (t === 'HR') return '\n\n---\n\n';
      let inner = '';
      n.childNodes.forEach((c) => { inner += walk(c); });
      if (t === 'EM' || t === 'I') {
        const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return m && m[2] ? `${m[1]}*${m[2]}*${m[3]}` : inner;
      }
      if (t === 'STRONG' || t === 'B') {
        const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return m && m[2] ? `${m[1]}**${m[2]}**${m[3]}` : inner;
      }
      if (['P', 'DIV', 'BLOCKQUOTE', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(t)) {
        return inner.trim() ? `${inner.trim()}\n\n` : '';
      }
      return inner;
    };
    return walk(root).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function toHtml(text = '') {
    const cleaned = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) return '';
    return cleaned.split(/\n{2,}/).map((block) => {
      const tr = block.trim();
      if (!tr) return '';
      if (/^[-_=]{3,}$/.test(tr)) return '<hr>';
      const h = esc(tr)
        .replace(/\*\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^\s*](?:[^*\n]*?[^\s*])?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
      return `<p>${h}</p>`;
    }).filter(Boolean).join('\n');
  }

  document.body.insertAdjacentHTML('beforeend', `
    <div id="writer-view" class="writer-view hidden">
      <header class="writer-topbar">
        <button type="button" class="text-btn" id="btn-writer-back">‹ Done</button>
        <div class="writer-status">
          <div id="writer-fic-label" class="writer-fic-label">Writing</div>
          <div id="writer-word-meta" class="writer-word-meta">0 words</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-writer-save">Save ♥</button>
      </header>
      <div id="writer-scroll" class="writer-scroll">
        <div class="writer-inner">
          <input type="text" id="writer-title" class="writer-title-input" placeholder="Chapter Title..." autocomplete="off" />
          <details id="writer-notes-details" class="writer-notes-box">
            <summary>📝 Author's Notes (tap to add)</summary>
            <textarea id="writer-notes" rows="3" placeholder="Optional notes before this chapter..."></textarea>
          </details>
          <textarea id="writer-body" class="writer-body-input" placeholder="Start writing or paste your chapter here..."></textarea>
        </div>
      </div>
      <footer class="writer-toolbar">
        <div class="writer-fmt-group">
          <button type="button" class="fmt-btn" id="fmt-bold"><strong>B</strong></button>
          <button type="button" class="fmt-btn" id="fmt-italic"><em>I</em></button>
          <button type="button" class="fmt-btn" id="fmt-dash">—</button>
          <button type="button" class="fmt-btn" id="fmt-hr">---</button>
        </div>
        <div class="writer-fmt-group">
          <button type="button" class="fmt-btn hidden" id="btn-writer-delete" style="color:var(--danger);">🗑️</button>
          <button type="button" class="btn btn-soft btn-sm" id="btn-writer-read">📖 Read</button>
        </div>
      </footer>
    </div>
  `);

  const manualBtn = $('#btn-open-manual-add');
  if (manualBtn) manualBtn.textContent = '✍️ Write / Paste Your Own Fic';

  function updateMeta(status = '') {
    const w = countWords($('#writer-body')?.value || '');
    $('#writer-word-meta').textContent = `${formatWords(w)} words${status ? ` · ${status}` : ''}`;
  }

  function openWriter(ficId, chIdx = null, fromReader = false) {
    const fic = state.fics.find((f) => f.id === ficId);
    if (!fic) return;
    writerFicId = ficId;
    writerChapterIndex = chIdx;
    writerFromReader = fromReader;
    writerDirty = false;
    clearTimeout(writerSaveTimer);
    clearTimeout(wordCountTimer);

    const isEdit = chIdx !== null && fic.chapters[chIdx];
    const ch = isEdit ? fic.chapters[chIdx] : null;
    $('#writer-fic-label').textContent = fic.title;
    $('#writer-title').value = isEdit ? ch.title : `Chapter ${fic.chapters.length + 1}`;
    const nTxt = isEdit ? toEditable(ch.notesBegin || '') : '';
    $('#writer-notes').value = nTxt;
    $('#writer-notes-details').open = !!nTxt;
    $('#writer-body').value = isEdit ? toEditable(ch.content || '') : '';
    $('#btn-writer-delete').classList.toggle('hidden', !(isEdit && fic.chapters.length > 1));

    $('#writer-view').classList.remove('hidden');
    $('#writer-body').scrollTop = 0;
    updateMeta(isEdit ? 'Saved' : 'Draft');
  }

  async function saveWriter(silent = false) {
    clearTimeout(writerSaveTimer);
    const fic = state.fics.find((f) => f.id === writerFicId);
    if (!fic) return false;
    const raw = $('#writer-body').value.trim();
    const title = $('#writer-title').value.trim();
    const notes = $('#writer-notes').value.trim();
    const isNew = writerChapterIndex === null;
    if (isNew && !raw) { if (!silent) showToast('Write or paste text first!'); return false; }

    const html = toHtml(raw) || '<p></p>';
    const notesHtml = toHtml(notes);

    if (!isNew && fic.chapters[writerChapterIndex]) {
      const ch = fic.chapters[writerChapterIndex];
      ch.title = title || `Chapter ${writerChapterIndex + 1}`;
      ch.notesBegin = notesHtml;
      ch.content = html;
      ch.wordCount = countWords(html);
    } else {
      fic.chapters.push({
        id: uid('ch'), title: title || `Chapter ${fic.chapters.length + 1}`,
        summary: '', notesBegin: notesHtml, notesEnd: '', content: html, wordCount: countWords(html)
      });
      writerChapterIndex = fic.chapters.length - 1;
      if (fic.chapters.length > 1) fic.isOneShot = false;
      $('#btn-writer-delete').classList.toggle('hidden', fic.chapters.length <= 1);
    }

    fic.wordCount = fic.chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
    fic.chapterProgressText = `${fic.chapters.length}/${fic.isComplete ? fic.chapters.length : '?'}`;
    fic.dateUpdated = Date.now();
    await DB.put('fics', fic);
    writerDirty = false;
    updateMeta('Saved ✓');
    if (!silent) showToast('Saved ♥');
    return true;
  }

  async function closeWriter() {
    if (writerDirty) await saveWriter(true);
    const ficId = writerFicId, fromReader = writerFromReader;
    $('#writer-view').classList.add('hidden');
    writerFicId = null; writerChapterIndex = null; writerDirty = false;
    renderAll();
    if (fromReader && state.readerFicId === ficId) renderReaderChapter(true);
    else if (state.detailFicId === ficId && !$('#modal-fic-detail').classList.contains('hidden')) openFicDetail(ficId);
  }

  function fmt(before, after = '', fallback = '') {
    const ta = $('#writer-body');
    const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? ta.value.length;
    const sel = ta.value.slice(s, e);
    const rep = `${before}${sel || fallback}${after}`;
    ta.setRangeText(rep, s, e, 'select');
    if (!sel && fallback) ta.setSelectionRange(s + before.length, s + before.length + fallback.length);
    else ta.setSelectionRange(s + rep.length, s + rep.length);
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Smooth debounced typing (NO height resizing, NO keyboard dismissals!)
  const onEdit = () => {
    writerDirty = true;
    clearTimeout(wordCountTimer);
    wordCountTimer = setTimeout(() => updateMeta('Unsaved'), 500);
    clearTimeout(writerSaveTimer);
    writerSaveTimer = setTimeout(() => saveWriter(true), 4000);
  };
  $('#writer-title').addEventListener('input', onEdit);
  $('#writer-notes').addEventListener('input', onEdit);
  $('#writer-body').addEventListener('input', onEdit);
  $('#btn-writer-save').addEventListener('click', () => saveWriter(false));
  $('#btn-writer-back').addEventListener('click', closeWriter);
  $('#btn-writer-read').addEventListener('click', async () => {
    const ficId = writerFicId;
    if (writerDirty) await saveWriter(true);
    const idx = writerChapterIndex ?? 0;
    $('#writer-view').classList.add('hidden');
    writerFicId = null; writerDirty = false;
    openReader(ficId, idx);
  });
  $('#btn-writer-delete').addEventListener('click', async () => {
    const fic = state.fics.find((f) => f.id === writerFicId);
    if (!fic || writerChapterIndex === null || fic.chapters.length <= 1) return;
    if (!confirm(`Delete “${fic.chapters[writerChapterIndex].title}”?`)) return;
    fic.chapters.splice(writerChapterIndex, 1);
    fic.wordCount = fic.chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
    fic.chapterProgressText = `${fic.chapters.length}/${fic.isComplete ? fic.chapters.length : '?'}`;
    if (fic.readingPos?.chapterIndex >= fic.chapters.length) { fic.readingPos.chapterIndex = Math.max(0, fic.chapters.length - 1); fic.readingPos.scrollRatio = 0; }
    fic.dateUpdated = Date.now();
    await DB.put('fics', fic);
    writerDirty = false;
    const fromR = writerFromReader;
    $('#writer-view').classList.add('hidden');
    writerFicId = null; renderAll();
    if (fromR && state.readerFicId === fic.id) { state.readerChapterIndex = Math.min(state.readerChapterIndex, fic.chapters.length - 1); renderReaderChapter(false); }
    else if (state.detailFicId === fic.id) openFicDetail(fic.id);
    showToast('Chapter deleted');
  });

  $('#fmt-bold').addEventListener('pointerdown', (e) => { e.preventDefault(); fmt('**', '**', 'bold'); });
  $('#fmt-italic').addEventListener('pointerdown', (e) => { e.preventDefault(); fmt('*', '*', 'italic'); });
  $('#fmt-dash').addEventListener('pointerdown', (e) => { e.preventDefault(); fmt('—'); });
  $('#fmt-hr').addEventListener('pointerdown', (e) => { e.preventDefault(); fmt('\n\n---\n\n'); });

  // Debounce heavy inputs across the rest of the app (fixes lag while typing!)
  let searchT = null, rSearchT = null, setT = null;
  $('#search-input')?.addEventListener('input', (e) => {
    e.stopImmediatePropagation();
    const val = e.target.value;
    $('#btn-clear-search')?.classList.toggle('hidden', !val);
    clearTimeout(searchT);
    searchT = setTimeout(() => { state.filters.search = val; renderLibrary(); }, 220);
  }, true);

  $('#reader-search-input')?.addEventListener('input', (e) => {
    e.stopImmediatePropagation();
    const val = e.target.value;
    clearTimeout(rSearchT);
    rSearchT = setTimeout(() => runInFicSearch(val), 250);
  }, true);

  $('#set-app-name')?.addEventListener('input', (e) => {
    e.stopImmediatePropagation();
    const val = e.target.value || DEFAULT_SETTINGS.appName;
    $('#header-app-name').textContent = val;
    clearTimeout(setT);
    setT = setTimeout(() => { state.settings.appName = val; saveSettings(); }, 400);
  }, true);

  $('#set-cover-stamp')?.addEventListener('input', (e) => {
    e.stopImmediatePropagation();
    const val = e.target.value || DEFAULT_SETTINGS.coverStamp;
    clearTimeout(setT);
    setT = setTimeout(() => { state.settings.coverStamp = val; saveSettings(); renderLibrary(); }, 400);
  }, true);

  // Separate New Fic metadata from Writing Page
  $('#btn-open-manual-add')?.addEventListener('click', () => {
    setTimeout(() => {
      $('#manual-paste-section')?.classList.add('hidden');
      $('#editor-modal-title').textContent = 'New Fic Details';
      const b = $('#fic-editor-form button[type="submit"]');
      if (b) b.textContent = 'Next: Open Writing Page →';
    }, 0);
  });
  $('#btn-detail-edit')?.addEventListener('click', () => {
    setTimeout(() => {
      const b = $('#fic-editor-form button[type="submit"]');
      if (b) b.textContent = 'Save Details ♥';
    }, 0);
  });

  $('#fic-editor-form')?.addEventListener('submit', async (e) => {
    if ($('#edit-fic-id').value) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ['fandoms', 'ships', 'characters', 'tags'].forEach((c) => { const v = $(`#input-${c}`).value.trim(); if (v) addEditorTag(c, v); });
    const title = $('#edit-title').value.trim();
    if (!title) return;
    const isOneShot = $('#edit-oneshot').checked;
    const fic = {
      id: uid('fic'), ao3Id: null, ao3Url: '', warnings: [], notesBegin: '', notesEnd: '',
      title, author: $('#edit-author').value.trim() || 'Anonymous', rating: $('#edit-rating').value,
      status: $('#edit-status').value, isOneShot,
      seriesName: $('#edit-series-name').value.trim(),
      seriesPart: parseInt($('#edit-series-part').value, 10) || ($('#edit-series-name').value.trim() ? 1 : null),
      summary: toHtml($('#edit-summary').value.trim()), cover: state.editorCover,
      fandoms: [...state.editorTags.fandoms], ships: [...state.editorTags.ships],
      characters: [...state.editorTags.characters], tags: [...state.editorTags.tags],
      chapters: [{ id: uid('ch'), title: isOneShot ? title : 'Chapter 1', summary: '', notesBegin: '', notesEnd: '', content: '', wordCount: 0 }],
      wordCount: 0, chapterProgressText: '1/1', isComplete: true, coverPalette: Math.floor(Math.random() * 8),
      favorite: false, hearts: 0, folders: state.filters.folderId ? [state.filters.folderId] : [],
      quotes: [], privateNotes: '', rereadCount: 0,
      readingPos: { chapterIndex: 0, scrollRatio: 0, updatedAt: 0 },
      dateAdded: Date.now(), dateUpdated: Date.now(), dateFinished: null
    };
    state.fics.push(fic); await DB.put('fics', fic); await learnTagsFromFic(fic);
    closeModal('#modal-fic-editor'); renderAll();
    openWriter(fic.id, 0, false);
  }, true);

  const detailBody = $('#detail-body');
  if (detailBody) {
    new MutationObserver(() => {
      const addBtn = $('#btn-detail-add-ch');
      if (addBtn) addBtn.textContent = '＋ Write Chapter';
      detailBody.querySelectorAll('.chapter-row[data-read-ch]').forEach((row) => {
        if (row.querySelector('[data-edit-ch], [data-writer-edit-ch]')) return;
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn btn-soft btn-sm';
        btn.dataset.writerEditCh = row.dataset.readCh;
        btn.style.cssText = 'min-height:30px;padding:4px 9px;margin-left:8px;';
        btn.textContent = '✎';
        row.appendChild(btn);
      });
    }).observe(detailBody, { childList: true });

    detailBody.addEventListener('click', (e) => {
      if (e.target.closest('#btn-detail-add-ch')) { e.preventDefault(); e.stopImmediatePropagation(); return openWriter(state.detailFicId, null, false); }
      const ed = e.target.closest('[data-writer-edit-ch], [data-edit-ch]');
      if (ed) { e.preventDefault(); e.stopImmediatePropagation(); return openWriter(state.detailFicId, Number(ed.dataset.writerEditCh ?? ed.dataset.editCh), false); }
    }, true);
  }

  $('#btn-reader-aa')?.addEventListener('click', () => {
    const body = $('#reader-aa-panel .popover-body');
    if (body && !$('#btn-reader-edit-ch')) {
      body.insertAdjacentHTML('beforeend', `<button type="button" class="btn btn-soft full-width" id="btn-reader-edit-ch">✏️ Edit This Chapter</button>`);
    }
  }, true);

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#btn-reader-edit-ch')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!state.readerFicId) return;
    saveReadingPos(); closeReaderPopovers();
    openWriter(state.readerFicId, state.readerChapterIndex, true);
  }, true);

  document.addEventListener('visibilitychange', () => { if (document.hidden && writerFicId && writerDirty) saveWriter(true); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && writerFicId) { e.stopImmediatePropagation(); closeWriter(); } }, true);
})();
/* ========== SILKY 120fps READER SCROLL & SCROLL LOCK ========== */
(() => {
  // Lock background scroll cleanly whenever a sheet, reader, or writer is open
  const syncScrollLock = () => {
    const open = !!document.querySelector('.modal:not(.hidden), #reader-view:not(.hidden), #writer-view:not(.hidden)');
    document.documentElement.classList.toggle('scroll-locked', open);
    document.body.classList.toggle('scroll-locked', open);
  };
  const obs = new MutationObserver(syncScrollLock);
  document.querySelectorAll('.modal, #reader-view, #writer-view').forEach((el) => {
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
  });

  // 120fps GPU progress bar (no more layout lag while scrolling long chapters!)
  let rafId = 0;
  let lastMetaText = '';
  window.updateReaderProgress = function () {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      const fic = state.fics.find((f) => f.id === state.readerFicId);
      if (!fic) return;
      const ch = fic.chapters[state.readerChapterIndex];
      const sc = $('#reader-scroll');
      const max = Math.max(1, sc.scrollHeight - sc.clientHeight);
      const ratio = Math.min(1, Math.max(0, sc.scrollTop / max));
      const fill = $('#reader-progress-fill');
      if (fill) fill.style.transform = `scaleX(${ratio})`;
      const mins = Math.max(1, Math.round(((ch?.wordCount || 0) * (1 - ratio)) / 230));
      const nextText = `Ch ${state.readerChapterIndex + 1}/${fic.chapters.length} · ${ratio > 0.96 ? 'End' : `~${mins}m left`}`;
      if (nextText !== lastMetaText) {
        lastMetaText = nextText;
        const pill = $('#reader-meta-pill');
        if (pill) pill.textContent = nextText;
      }
    });
  };

  // Skip unnecessary IndexedDB writes when scroll spot hasn't moved
  let lastSavedKey = '';
  const origSavePos = window.saveReadingPos;
  window.saveReadingPos = function () {
    const sc = $('#reader-scroll');
    if (!state.readerFicId || !sc) return;
    const max = Math.max(1, sc.scrollHeight - sc.clientHeight);
    const ratio = Number(Math.min(1, Math.max(0, sc.scrollTop / max)).toFixed(3));
    const key = `${state.readerFicId}:${state.readerChapterIndex}:${ratio}`;
    if (key === lastSavedKey) return;
    lastSavedKey = key;
    if (typeof origSavePos === 'function') origSavePos();
  };
})();
