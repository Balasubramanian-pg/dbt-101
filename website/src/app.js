const STORAGE_KEY = 'dbt101_progress_v2';

const state = {
  index: null,
  completedTopics: new Set(), // keys: "<chapterId>/<topicId>" or "<chapterId>/__full__"
  lastRead: null, // { chapterId, topicId }
  activeModuleFilter: 'all',
  chapterCache: new Map(),
  topicCache: new Map(),
};

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.completedTopics)) {
      state.completedTopics = new Set(parsed.completedTopics);
    }
    if (parsed.lastRead) {
      state.lastRead = parsed.lastRead;
    }
  } catch {
    // Ignore storage errors
  }
}

function saveProgress() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        completedTopics: [...state.completedTopics],
        lastRead: state.lastRead,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function folderIconSvg() {
  return `
    <svg class="folder-icon" viewBox="0 0 48 38" fill="currentColor" aria-hidden="true">
      <path d="M4 6a4 4 0 0 1 4-4h10.3a4 4 0 0 1 2.8 1.2L24.5 6.5A2 2 0 0 0 25.9 7H40a4 4 0 0 1 4 4v21a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6z" opacity="0.92"/>
      <path d="M4 12h40v2H4z" fill="#171717" opacity="0.28"/>
    </svg>
  `;
}

function getChapterProgress(ch) {
  if (ch.topics && ch.topics.length > 0) {
    const done = ch.topics.filter((t) => state.completedTopics.has(t.key)).length;
    return {
      done,
      total: ch.topics.length,
      pct: Math.round((done / ch.topics.length) * 100),
    };
  }
  const done = state.completedTopics.has(`${ch.id}/__full__`) ? 1 : 0;
  return { done, total: 1, pct: done ? 100 : 0 };
}

function getModuleProgress(mod) {
  const chById = new Map(state.index.chapters.map((c) => [c.id, c]));
  let done = 0;
  let total = 0;
  for (const id of mod.chapters) {
    const ch = chById.get(id);
    if (!ch) continue;
    const p = getChapterProgress(ch);
    done += p.done;
    total += p.total;
  }
  return total ? Math.round((done / total) * 100) : 0;
}

function getOverallProgress() {
  let done = 0;
  let total = 0;
  for (const ch of state.index.chapters) {
    const p = getChapterProgress(ch);
    done += p.done;
    total += p.total;
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

function updateHeaderStats() {
  const { stats } = state.index;
  const statEl = document.getElementById('header-stat');
  if (statEl) {
    const hrs = Math.max(1, Math.round(stats.totalMinutes / 60));
    const topicLabel = stats.topics ? ` · ${stats.topics} Topics` : '';
    statEl.textContent = `${stats.modules} Modules · ${stats.chapters} Chapters${topicLabel} · ~${hrs}h`;
  }
  const { pct } = getOverallProgress();
  const pctEl = document.getElementById('overall-pct');
  const fillEl = document.getElementById('overall-fill');
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fillEl) fillEl.style.width = `${pct}%`;
}

function setActiveNav(key) {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === key);
  });
}

function renderFolderCard(ch) {
  const { done, total, pct } = getChapterProgress(ch);
  const allDone = done === total && total > 0;
  const countText =
    ch.topicCount > 0 ? `${ch.topicCount} sub-topics` : `${ch.sectionCount || 0} sections`;

  return `
    <a class="folder-card" href="#/chapter/${ch.id}">
      <div class="folder-card-top">
        <span class="folder-num">${escapeHtml(ch.number)}</span>
        ${allDone ? '<span class="folder-check">DONE</span>' : done > 0 ? `<span class="folder-partial">${done}/${total}</span>` : ''}
        ${folderIconSvg()}
      </div>
      <div class="folder-card-body">
        <div class="folder-title">${escapeHtml(ch.shortTitle)}</div>
        <div class="folder-module">${escapeHtml(ch.moduleName)}</div>
        <div class="folder-meta">
          <span>${countText}</span>
          <span>~${ch.readMinutes} min</span>
        </div>
        <div class="folder-progress-bar">
          <span class="folder-progress-fill" style="width:${pct}%"></span>
        </div>
      </div>
    </a>
  `;
}

function renderOverview(app) {
  setActiveNav('overview');
  const { modules, chapters } = state.index;
  const chById = new Map(chapters.map((c) => [c.id, c]));

  const modulesHtml = modules
    .map((mod) => {
      const pct = getModuleProgress(mod);
      const previewChapters = mod.chapters
        .slice(0, 3)
        .map((id) => chById.get(id))
        .filter(Boolean);

      return `
        <article class="module-card">
          <a href="#/module/${mod.id}" class="module-cover-wrap">
            <img class="module-cover" src="${escapeHtml(mod.cover)}" alt="${escapeHtml(mod.name)}" loading="lazy" />
            <span class="module-num-badge">${escapeHtml(mod.number)}</span>
          </a>
          <div class="module-body">
            <a href="#/module/${mod.id}" class="module-title">${escapeHtml(mod.name)}</a>
            <div class="module-progress-row">
              <span>${pct}%</span>
              <span class="progress-track"><span class="progress-fill" style="width:${pct}%"></span></span>
              <span>${mod.chapterCount} ch</span>
            </div>
            <p class="module-tagline">${escapeHtml(mod.tagline)}</p>
            <ul class="module-links">
              ${previewChapters
                .map(
                  (c) => `
                <li>
                  <a href="#/chapter/${c.id}">
                    <span class="bullet-num">${escapeHtml(c.number)}</span>
                    <span>${escapeHtml(c.shortTitle)}</span>
                  </a>
                </li>`
                )
                .join('')}
            </ul>
          </div>
        </article>
      `;
    })
    .join('');

  // Study Queue: last read + next 4 incomplete chapters
  const queueItems = [];
  if (state.lastRead?.chapterId && chById.has(state.lastRead.chapterId)) {
    const ch = chById.get(state.lastRead.chapterId);
    const p = getChapterProgress(ch);
    queueItems.push({
      ch,
      status: p.done === p.total ? 'completed' : 'in-progress',
      href: state.lastRead.topicId
        ? `#/chapter/${ch.id}/${state.lastRead.topicId}`
        : `#/chapter/${ch.id}`,
    });
  }
  for (const ch of chapters) {
    if (queueItems.length >= 5) break;
    if (queueItems.some((q) => q.ch.id === ch.id)) continue;
    const p = getChapterProgress(ch);
    if (p.done < p.total) {
      queueItems.push({
        ch,
        status: queueItems.length === 0 ? 'in-progress' : p.done > 0 ? 'in-progress' : 'todo',
        href: `#/chapter/${ch.id}`,
      });
    }
  }
  if (!queueItems.length && chapters.length) {
    queueItems.push({ ch: chapters[0], status: 'completed', href: `#/chapter/${chapters[0].id}` });
  }

  const queueHtml = queueItems
    .map(({ ch, status, href }) => {
      const p = getChapterProgress(ch);
      const label =
        status === 'completed'
          ? 'Completed'
          : status === 'in-progress'
            ? p.done > 0
              ? `In progress · ${p.done}/${p.total}`
              : 'In progress'
            : 'Up next';
      return `
        <a href="${href}" class="queue-card">
          <div class="queue-title">${escapeHtml(ch.shortTitle)}</div>
          <div class="queue-module">${escapeHtml(ch.moduleNumber)} · ${escapeHtml(ch.moduleName)}</div>
          <div class="queue-footer">
            <span class="status-pill status-${status}">${label}</span>
            <span class="queue-time">~${ch.readMinutes} min</span>
          </div>
        </a>
      `;
    })
    .join('');

  const filteredChapters =
    state.activeModuleFilter === 'all'
      ? chapters
      : chapters.filter((c) => c.moduleId === state.activeModuleFilter);

  const filterChips = [
    `<button type="button" class="filter-chip ${state.activeModuleFilter === 'all' ? 'is-active' : ''}" data-filter="all">All (${chapters.length})</button>`,
    ...modules.map(
      (m) =>
        `<button type="button" class="filter-chip ${state.activeModuleFilter === m.id ? 'is-active' : ''}" data-filter="${m.id}">${escapeHtml(m.number)} ${escapeHtml(m.name)}</button>`
    ),
  ].join('');

  app.innerHTML = `
    <section class="modules-section" id="modules-anchor">
      <div class="section-head">
        <h2 class="section-label">▣ AREAS / MODULES</h2>
        <span class="section-meta">${modules.length} core tracks · Learn in order</span>
      </div>
      <div class="modules-grid">
        ${modulesHtml}
      </div>
    </section>

    <section class="dashboard-split" id="chapters-anchor">
      <aside>
        <div class="section-head">
          <h2 class="section-label section-label-lg">◉ STUDY QUEUE</h2>
        </div>
        <div class="queue-list">
          ${queueHtml}
        </div>
      </aside>

      <div>
        <div class="section-head">
          <h2 class="section-label section-label-lg">▤ CHAPTERS</h2>
          <span class="section-meta">${filteredChapters.length} shown · Click any chapter to open sub-topics</span>
        </div>
        <div class="filter-bar">${filterChips}</div>
        <div class="chapters-grid">
          ${filteredChapters.map(renderFolderCard).join('')}
        </div>
      </div>
    </section>
  `;

  app.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeModuleFilter = btn.dataset.filter;
      renderOverview(app);
    });
  });
}

function renderModuleView(app, modId) {
  setActiveNav('modules');
  const mod = state.index.modules.find((m) => m.id === modId);
  if (!mod) {
    renderOverview(app);
    return;
  }
  const chapters = state.index.chapters.filter((c) => c.moduleId === mod.id);
  const pct = getModuleProgress(mod);

  app.innerHTML = `
    <a href="#/" class="back-link">← Back to Overview</a>
    <section class="module-hero">
      <img src="${escapeHtml(mod.cover)}" alt="${escapeHtml(mod.name)}" />
      <div>
        <div class="folder-module" style="margin-bottom:6px">MODULE ${escapeHtml(mod.number)}</div>
        <h1 class="module-hero-title">${escapeHtml(mod.name)}</h1>
        <p class="module-hero-desc">${escapeHtml(mod.tagline)}</p>
        <div class="module-progress-row" style="max-width:340px">
          <span>${pct}% complete</span>
          <span class="progress-track"><span class="progress-fill" style="width:${pct}%"></span></span>
          <span>${chapters.length} ch · ~${mod.totalMinutes} min</span>
        </div>
      </div>
    </section>

    <div class="section-head">
      <h2 class="section-label">CHAPTERS IN THIS MODULE</h2>
      <span class="section-meta">${chapters.length} chapters · ${mod.topicCount || 0} sub-topics</span>
    </div>
    <div class="chapters-grid">
      ${chapters.map(renderFolderCard).join('')}
    </div>
  `;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderChapterCanvas(app, chapterId) {
  setActiveNav('chapters');
  const ch = state.index.chapters.find((c) => c.id === chapterId);
  if (!ch) {
    renderOverview(app);
    return;
  }

  // If chapter has no split sub-topics, open full reader directly
  if (!ch.topics || ch.topics.length === 0) {
    renderFullChapterReader(app, chapterId);
    return;
  }

  const allCh = state.index.chapters;
  const chIdx = allCh.findIndex((c) => c.id === ch.id);
  const prevCh = chIdx > 0 ? allCh[chIdx - 1] : null;
  const nextCh = chIdx < allCh.length - 1 ? allCh[chIdx + 1] : null;
  const { done, total, pct } = getChapterProgress(ch);

  const topicCardsHtml = ch.topics
    .map((t) => {
      const isDone = state.completedTopics.has(t.key);
      const coversList = t.covers && t.covers.length
        ? t.covers.slice(0, 3).map((h) => `<li>${escapeHtml(h)}</li>`).join('')
        : `<li>${escapeHtml(t.summary || 'Focused lesson')}</li>`;

      return `
        <a href="#/chapter/${ch.id}/${t.id}" class="topic-card ${isDone ? 'is-completed' : ''}">
          <div class="topic-card-top">
            <span class="topic-num">PART ${escapeHtml(t.number)} OF ${String(ch.topics.length).padStart(2, '0')}</span>
            <span class="status-pill ${isDone ? 'status-completed' : 'status-todo'}">
              ${isDone ? 'Completed' : `~${t.readMinutes} min`}
            </span>
          </div>
          <h3 class="topic-card-title">${escapeHtml(t.title)}</h3>
          <ul class="topic-card-covers">${coversList}</ul>
          <div class="topic-card-footer">
            <span>Open guide →</span>
            <span>${t.sectionCount || 1} section${t.sectionCount === 1 ? '' : 's'}</span>
          </div>
        </a>
      `;
    })
    .join('');

  app.innerHTML = `
    <div class="canvas-crumbs">
      <a href="#/">dbt-101</a>
      <span>/</span>
      <a href="#/module/${ch.moduleId}">${escapeHtml(ch.moduleNumber)} ${escapeHtml(ch.moduleName)}</a>
      <span>/</span>
      <span>Chapter ${escapeHtml(ch.number)}</span>
    </div>

    <section class="canvas-hero">
      <div class="canvas-hero-body">
        <div class="folder-module" style="margin-bottom:6px">
          CHAPTER ${escapeHtml(ch.number)} · ${ch.topics.length} SUB-TOPICS · ~${ch.readMinutes} MIN TOTAL
        </div>
        <h1 class="canvas-title">${escapeHtml(ch.title)}</h1>
        ${ch.summary ? `<p class="canvas-summary">${escapeHtml(ch.summary)}</p>` : ''}
        <div class="canvas-actions">
          <a href="#/chapter/${ch.id}/${ch.topics[0].id}" class="btn-primary">
            ${done > 0 && done < total ? 'Continue Chapter →' : 'Start Reading →'}
          </a>
          <a href="#/chapter/${ch.id}/full" class="btn-secondary">
            View Full Original Guide
          </a>
        </div>
      </div>
      <div class="canvas-progress-card">
        <div class="canvas-progress-label">CHAPTER PROGRESS</div>
        <div class="canvas-progress-value">${pct}%</div>
        <div class="progress-track" style="height:6px">
          <span class="progress-fill" style="width:${pct}%"></span>
        </div>
        <div class="canvas-progress-meta">${done} of ${total} sub-topics completed</div>
      </div>
    </section>

    <div class="section-head">
      <h2 class="section-label">▣ SUB-TOPIC SEQUENCE</h2>
      <span class="section-meta">Read in order · Click any card to study</span>
    </div>

    <div class="topics-canvas-grid">
      ${topicCardsHtml}
    </div>

    <nav class="chapter-pager" aria-label="Chapter navigation">
      ${
        prevCh
          ? `<a href="#/chapter/${prevCh.id}" class="pager-card">
              <span class="pager-dir">← Previous Chapter</span>
              <span class="pager-title">${escapeHtml(prevCh.number)}. ${escapeHtml(prevCh.shortTitle)}</span>
            </a>`
          : `<div></div>`
      }
      ${
        nextCh
          ? `<a href="#/chapter/${nextCh.id}" class="pager-card pager-next">
              <span class="pager-dir">Next Chapter →</span>
              <span class="pager-title">${escapeHtml(nextCh.number)}. ${escapeHtml(nextCh.shortTitle)}</span>
            </a>`
          : `<div></div>`
      }
    </nav>
  `;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function loadChapterFull(slug) {
  if (state.chapterCache.has(slug)) return state.chapterCache.get(slug);
  const res = await fetch(`data/chapters/${encodeURIComponent(slug)}.json`);
  if (!res.ok) throw new Error(`Failed to load chapter ${slug}`);
  const data = await res.json();
  state.chapterCache.set(slug, data);
  return data;
}

async function loadTopic(chapterSlug, topicSlug) {
  const key = `${chapterSlug}/${topicSlug}`;
  if (state.topicCache.has(key)) return state.topicCache.get(key);
  const res = await fetch(`data/topics/${encodeURIComponent(chapterSlug)}/${encodeURIComponent(topicSlug)}.json`);
  if (!res.ok) throw new Error(`Failed to load topic ${key}`);
  const data = await res.json();
  state.topicCache.set(key, data);
  return data;
}

function wireReaderInteractions(app, completionKey, onToggleDone) {
  app.querySelectorAll('[data-scroll-to]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(link.dataset.scrollTo);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  const toggleBtn = document.getElementById('toggle-complete');
  toggleBtn?.addEventListener('click', () => {
    const isNowDone = !state.completedTopics.has(completionKey);
    if (isNowDone) {
      state.completedTopics.add(completionKey);
      toggleBtn.classList.add('is-done');
      toggleBtn.textContent = '✓ Completed';
    } else {
      state.completedTopics.delete(completionKey);
      toggleBtn.classList.remove('is-done');
      toggleBtn.textContent = '○ Mark Completed';
    }
    saveProgress();
    updateHeaderStats();
    if (onToggleDone) onToggleDone(isNowDone);
  });

  app.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.closest('.code-block')?.querySelector('code')?.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => (btn.textContent = orig), 1400);
      } catch {
        btn.textContent = 'Press ⌘C';
      }
    });
  });
}

async function renderTopicReader(app, chapterId, topicId) {
  setActiveNav('chapters');
  app.innerHTML = `<div class="loading-state">Loading sub-topic…</div>`;

  const chMeta = state.index.chapters.find((c) => c.id === chapterId);
  if (!chMeta) {
    renderOverview(app);
    return;
  }

  let topic;
  try {
    topic = await loadTopic(chapterId, topicId);
  } catch {
    renderChapterCanvas(app, chapterId);
    return;
  }

  state.lastRead = { chapterId, topicId };
  saveProgress();

  const idx = chMeta.topics.findIndex((t) => t.id === topicId);
  const prev = idx > 0 ? chMeta.topics[idx - 1] : null;
  const next = idx < chMeta.topics.length - 1 ? chMeta.topics[idx + 1] : null;
  const isDone = state.completedTopics.has(topic.key);

  const siblingNavHtml = chMeta.topics
    .map((t) => {
      const active = t.id === topicId;
      const done = state.completedTopics.has(t.key);
      return `
        <li>
          <a href="#/chapter/${chMeta.id}/${t.id}" class="sibling-link ${active ? 'is-active' : ''}" data-sibling-key="${escapeHtml(t.key)}">
            <span class="sibling-num">${done ? '✓' : escapeHtml(t.number)}</span>
            <span>${escapeHtml(t.title)}</span>
          </a>
        </li>
      `;
    })
    .join('');

  const tocHtml = topic.headings
    .filter((h) => h.depth === 2 || h.depth === 3)
    .map(
      (h) =>
        `<li><a href="#/chapter/${chMeta.id}/${topicId}" data-scroll-to="${escapeHtml(h.id)}" class="${h.depth === 3 ? 'toc-h3' : ''}">${escapeHtml(h.text)}</a></li>`
    )
    .join('');

  app.innerHTML = `
    <div class="reader-layout">
      <aside class="reader-sidebar">
        <a href="#/chapter/${chMeta.id}" class="back-link">← Chapter Canvas</a>

        <div class="toc-heading">SUB-TOPICS (${chMeta.topics.length})</div>
        <ul class="sibling-list">${siblingNavHtml}</ul>

        ${
          tocHtml
            ? `<div class="toc-heading" style="margin-top:22px">ON THIS PAGE</div>
               <ul class="toc-list">${tocHtml}</ul>`
            : ''
        }
      </aside>

      <article class="reader-article">
        <div class="reader-top-bar">
          <div class="reader-crumbs">
            <a href="#/">dbt-101</a>
            <span>/</span>
            <a href="#/module/${chMeta.moduleId}">${escapeHtml(chMeta.moduleNumber)} ${escapeHtml(chMeta.moduleName)}</a>
            <span>/</span>
            <a href="#/chapter/${chMeta.id}">Ch ${escapeHtml(chMeta.number)}</a>
            <span>/</span>
            <span>Part ${escapeHtml(topic.number)} of ${chMeta.topics.length} · ~${topic.readMinutes} min</span>
          </div>
          <button type="button" class="complete-btn ${isDone ? 'is-done' : ''}" id="toggle-complete">
            ${isDone ? '✓ Completed' : '○ Mark Completed'}
          </button>
        </div>

        <div class="prose" id="chapter-prose">${topic.html}</div>

        <nav class="chapter-pager" aria-label="Sub-topic navigation">
          ${
            prev
              ? `<a href="#/chapter/${chMeta.id}/${prev.id}" class="pager-card">
                  <span class="pager-dir">← Previous Sub-Topic</span>
                  <span class="pager-title">${escapeHtml(prev.number)}. ${escapeHtml(prev.title)}</span>
                </a>`
              : `<a href="#/chapter/${chMeta.id}" class="pager-card">
                  <span class="pager-dir">← Back to Chapter</span>
                  <span class="pager-title">${escapeHtml(chMeta.shortTitle)} Canvas</span>
                </a>`
          }
          ${
            next
              ? `<a href="#/chapter/${chMeta.id}/${next.id}" class="pager-card pager-next">
                  <span class="pager-dir">Next Sub-Topic →</span>
                  <span class="pager-title">${escapeHtml(next.number)}. ${escapeHtml(next.title)}</span>
                </a>`
              : `<a href="#/chapter/${chMeta.id}" class="pager-card pager-next">
                  <span class="pager-dir">Finished Chapter →</span>
                  <span class="pager-title">Return to Chapter Canvas</span>
                </a>`
          }
        </nav>
      </article>
    </div>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });

  wireReaderInteractions(app, topic.key, (isNowDone) => {
    const activeLink = app.querySelector(`[data-sibling-key="${topic.key}"] .sibling-num`);
    if (activeLink) activeLink.textContent = isNowDone ? '✓' : topic.number;
  });
}

async function renderFullChapterReader(app, chapterId) {
  setActiveNav('chapters');
  app.innerHTML = `<div class="loading-state">Loading full chapter…</div>`;

  let chapter;
  try {
    chapter = await loadChapterFull(chapterId);
  } catch {
    renderOverview(app);
    return;
  }

  state.lastRead = { chapterId, topicId: null };
  saveProgress();

  const completionKey = `${chapter.id}/__full__`;
  const isDone = state.completedTopics.has(completionKey);
  const tocHtml = chapter.headings
    .filter((h) => h.depth === 2 || h.depth === 3)
    .map(
      (h) =>
        `<li><a href="#/chapter/${chapter.id}/full" data-scroll-to="${escapeHtml(h.id)}" class="${h.depth === 3 ? 'toc-h3' : ''}">${escapeHtml(h.text)}</a></li>`
    )
    .join('');

  app.innerHTML = `
    <div class="reader-layout">
      <aside class="reader-sidebar">
        <a href="#/chapter/${chapter.id}" class="back-link">← Chapter Canvas</a>
        <div class="toc-heading">ON THIS PAGE</div>
        <ul class="toc-list">${tocHtml}</ul>
      </aside>

      <article class="reader-article">
        <div class="reader-top-bar">
          <div class="reader-crumbs">
            <a href="#/">dbt-101</a>
            <span>/</span>
            <a href="#/module/${chapter.moduleId}">${escapeHtml(chapter.moduleNumber)} ${escapeHtml(chapter.moduleName)}</a>
            <span>/</span>
            <span>Full Original Guide · ~${chapter.readMinutes} min</span>
          </div>
          <button type="button" class="complete-btn ${isDone ? 'is-done' : ''}" id="toggle-complete">
            ${isDone ? '✓ Completed' : '○ Mark Completed'}
          </button>
        </div>

        <div class="prose">${chapter.html}</div>
      </article>
    </div>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });
  wireReaderInteractions(app, completionKey);
}

function setupSearch() {
  const dialog = document.getElementById('search-dialog');
  const input = document.getElementById('search-input');
  const resultsEl = document.getElementById('search-results');
  const closeBtn = document.getElementById('search-close');

  function renderResults(query) {
    if (!state.index) return;
    const q = query.trim().toLowerCase();

    const chMatches = q
      ? state.index.chapters.filter((c) => c.searchText.includes(q)).slice(0, 6)
      : state.index.chapters.slice(0, 8);

    const topicMatches = q && state.index.topics
      ? state.index.topics.filter((t) => t.searchText.includes(q)).slice(0, 14)
      : [];

    if (!chMatches.length && !topicMatches.length) {
      resultsEl.innerHTML = `<div class="search-empty">No chapters or sub-topics match “${escapeHtml(query)}”.</div>`;
      return;
    }

    const htmlParts = [];
    if (chMatches.length) {
      htmlParts.push(`<div class="search-group-label">CHAPTERS</div>`);
      htmlParts.push(
        ...chMatches.map(
          (c) => `
          <a href="#/chapter/${c.id}" class="search-item" data-search-pick>
            <span class="search-item-title">${escapeHtml(c.number)}. ${escapeHtml(c.title)}</span>
            <span class="search-item-meta">${escapeHtml(c.moduleNumber)} ${escapeHtml(c.moduleName)} · ${c.topicCount || 0} sub-topics</span>
          </a>`
        )
      );
    }

    if (topicMatches.length) {
      htmlParts.push(`<div class="search-group-label">SUB-TOPICS</div>`);
      htmlParts.push(
        ...topicMatches.map(
          (t) => `
          <a href="#/chapter/${t.chapterId}/${t.id}" class="search-item" data-search-pick>
            <span class="search-item-title">${escapeHtml(t.title)}</span>
            <span class="search-item-meta">Ch ${escapeHtml(t.chapterNumber)} · Part ${escapeHtml(t.number)} · ~${t.readMinutes} min</span>
          </a>`
        )
      );
    }

    resultsEl.innerHTML = htmlParts.join('');
    resultsEl.querySelectorAll('[data-search-pick]').forEach((el) => {
      el.addEventListener('click', () => dialog.close());
    });
  }

  function openSearch() {
    if (!dialog.open) dialog.showModal();
    input.value = '';
    renderResults('');
    setTimeout(() => input.focus(), 20);
  }

  document.querySelectorAll('[data-open-search]').forEach((btn) => {
    btn.addEventListener('click', openSearch);
  });
  closeBtn?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  input?.addEventListener('input', () => renderResults(input.value));
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    }
  });
}

function route() {
  const app = document.getElementById('app');
  if (!state.index || !app) return;

  const hash = location.hash || '#/';
  if (hash.startsWith('#/chapter/')) {
    const rest = hash.slice('#/chapter/'.length).split('/').filter(Boolean);
    const chapterId = decodeURIComponent(rest[0] || '');
    const subId = rest[1] ? decodeURIComponent(rest[1]) : null;
    if (subId === 'full') {
      renderFullChapterReader(app, chapterId);
    } else if (subId) {
      renderTopicReader(app, chapterId, subId);
    } else {
      renderChapterCanvas(app, chapterId);
    }
  } else if (hash.startsWith('#/module/')) {
    renderModuleView(app, decodeURIComponent(hash.slice('#/module/'.length)));
  } else {
    renderOverview(app);
  }
}

async function init() {
  loadProgress();
  setupSearch();

  document.querySelectorAll('[data-nav="overview"]').forEach((b) =>
    b.addEventListener('click', () => {
      location.hash = '#/';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    })
  );
  document.querySelectorAll('[data-nav="modules"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (location.hash !== '#/') location.hash = '#/';
      setTimeout(() => document.getElementById('modules-anchor')?.scrollIntoView({ behavior: 'smooth' }), 60);
    })
  );
  document.querySelectorAll('[data-nav="chapters"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (location.hash !== '#/') location.hash = '#/';
      setTimeout(() => document.getElementById('chapters-anchor')?.scrollIntoView({ behavior: 'smooth' }), 60);
    })
  );

  try {
    const res = await fetch('data/index.json');
    if (!res.ok) throw new Error('Could not load index.json');
    state.index = await res.json();
    updateHeaderStats();
    route();
    window.addEventListener('hashchange', route);
  } catch (err) {
    document.getElementById('app').innerHTML =
      `<div class="loading-state">Failed to load site data: ${escapeHtml(err.message)}</div>`;
  }
}

init();
