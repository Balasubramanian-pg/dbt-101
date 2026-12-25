const STORAGE_KEY = 'dbt101_progress_v1';

const state = {
  index: null,
  completed: new Set(),
  lastRead: null,
  activeModuleFilter: 'all',
  chapterCache: new Map(),
};

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.completed)) {
      state.completed = new Set(parsed.completed);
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
        completed: [...state.completed],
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

function getModuleProgress(mod) {
  if (!mod.chapters.length) return 0;
  const done = mod.chapters.filter((id) => state.completed.has(id)).length;
  return Math.round((done / mod.chapters.length) * 100);
}

function updateHeaderStats() {
  const { stats } = state.index;
  const statEl = document.getElementById('header-stat');
  if (statEl) {
    const hrs = Math.max(1, Math.round(stats.totalMinutes / 60));
    statEl.textContent = `${stats.modules} Modules · ${stats.chapters} Chapters · ~${hrs}h Read`;
  }
  const pct = stats.chapters ? Math.round((state.completed.size / stats.chapters) * 100) : 0;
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
  const done = state.completed.has(ch.id);
  return `
    <a class="folder-card" href="#/chapter/${ch.id}">
      <div class="folder-card-top">
        <span class="folder-num">${escapeHtml(ch.number)}</span>
        ${done ? '<span class="folder-check">DONE</span>' : ''}
        ${folderIconSvg()}
      </div>
      <div class="folder-card-body">
        <div class="folder-title">${escapeHtml(ch.shortTitle)}</div>
        <div class="folder-module">${escapeHtml(ch.moduleName)}</div>
        <div class="folder-meta">
          <span>${ch.sectionCount || 0} sections</span>
          <span>~${ch.readMinutes} min</span>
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

  // Build Study Queue (last read + next 4 unread chapters)
  const queueItems = [];
  if (state.lastRead && chById.has(state.lastRead)) {
    queueItems.push({ ch: chById.get(state.lastRead), status: state.completed.has(state.lastRead) ? 'completed' : 'in-progress' });
  }
  for (const ch of chapters) {
    if (queueItems.length >= 5) break;
    if (queueItems.some((q) => q.ch.id === ch.id)) continue;
    if (!state.completed.has(ch.id)) {
      queueItems.push({ ch, status: queueItems.length === 0 ? 'in-progress' : 'todo' });
    }
  }
  if (queueItems.length === 0 && chapters.length > 0) {
    queueItems.push({ ch: chapters[0], status: 'completed' });
  }

  const queueHtml = queueItems
    .map(({ ch, status }) => {
      const label =
        status === 'completed'
          ? 'Completed'
          : status === 'in-progress'
            ? 'In progress'
            : 'Up next';
      return `
        <a href="#/chapter/${ch.id}" class="queue-card">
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
          <span class="section-meta">${filteredChapters.length} shown</span>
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
        <div class="module-progress-row" style="max-width:300px">
          <span>${pct}% complete</span>
          <span class="progress-track"><span class="progress-fill" style="width:${pct}%"></span></span>
          <span>${chapters.length} chapters · ~${mod.totalMinutes} min</span>
        </div>
      </div>
    </section>

    <div class="section-head">
      <h2 class="section-label">CHAPTERS IN THIS MODULE</h2>
      <span class="section-meta">${chapters.length} guides</span>
    </div>
    <div class="chapters-grid">
      ${chapters.map(renderFolderCard).join('')}
    </div>
  `;
}

async function loadChapter(slug) {
  if (state.chapterCache.has(slug)) {
    return state.chapterCache.get(slug);
  }
  const res = await fetch(`data/chapters/${encodeURIComponent(slug)}.json`);
  if (!res.ok) throw new Error(`Failed to load chapter ${slug}`);
  const data = await res.json();
  state.chapterCache.set(slug, data);
  return data;
}

async function renderChapterView(app, slug) {
  setActiveNav('chapters');
  app.innerHTML = `<div class="loading-state">Loading chapter…</div>`;

  let chapter;
  try {
    chapter = await loadChapter(slug);
  } catch {
    app.innerHTML = `<div class="loading-state">Chapter not found. <a href="#/">Return to Overview</a></div>`;
    return;
  }

  state.lastRead = chapter.id;
  saveProgress();

  const all = state.index.chapters;
  const idx = all.findIndex((c) => c.id === chapter.id);
  const prev = idx > 0 ? all[idx - 1] : null;
  const next = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;
  const isDone = state.completed.has(chapter.id);

  const tocHtml = chapter.headings
    .filter((h) => h.depth === 2 || h.depth === 3)
    .map(
      (h) =>
        `<li><a href="#/chapter/${chapter.id}" data-scroll-to="${escapeHtml(h.id)}" class="${h.depth === 3 ? 'toc-h3' : ''}">${escapeHtml(h.text)}</a></li>`
    )
    .join('');

  app.innerHTML = `
    <div class="reader-layout">
      <aside class="reader-sidebar">
        <a href="#/module/${chapter.moduleId}" class="back-link">← ${escapeHtml(chapter.moduleName)}</a>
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
            <span>Chapter ${escapeHtml(chapter.number)} · ~${chapter.readMinutes} min</span>
          </div>
          <button type="button" class="complete-btn ${isDone ? 'is-done' : ''}" id="toggle-complete">
            ${isDone ? '✓ Completed' : '○ Mark Completed'}
          </button>
        </div>

        <div class="prose" id="chapter-prose">${chapter.html}</div>

        <nav class="chapter-pager" aria-label="Chapter navigation">
          ${
            prev
              ? `<a href="#/chapter/${prev.id}" class="pager-card">
                  <span class="pager-dir">← Previous</span>
                  <span class="pager-title">${escapeHtml(prev.number)}. ${escapeHtml(prev.shortTitle)}</span>
                </a>`
              : `<div></div>`
          }
          ${
            next
              ? `<a href="#/chapter/${next.id}" class="pager-card pager-next">
                  <span class="pager-dir">Next →</span>
                  <span class="pager-title">${escapeHtml(next.number)}. ${escapeHtml(next.shortTitle)}</span>
                </a>`
              : `<div></div>`
          }
        </nav>
      </article>
    </div>
  `;

  window.scrollTo({ top: 0, behavior: 'instant' });

  // TOC smooth scroll without clobbering hash route
  app.querySelectorAll('[data-scroll-to]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(link.dataset.scrollTo);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Mark completed toggle
  const toggleBtn = document.getElementById('toggle-complete');
  toggleBtn?.addEventListener('click', () => {
    if (state.completed.has(chapter.id)) {
      state.completed.delete(chapter.id);
      toggleBtn.classList.remove('is-done');
      toggleBtn.textContent = '○ Mark Completed';
    } else {
      state.completed.add(chapter.id);
      toggleBtn.classList.add('is-done');
      toggleBtn.textContent = '✓ Completed';
    }
    saveProgress();
    updateHeaderStats();
  });

  // Copy code buttons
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

function setupSearch() {
  const dialog = document.getElementById('search-dialog');
  const input = document.getElementById('search-input');
  const resultsEl = document.getElementById('search-results');
  const closeBtn = document.getElementById('search-close');

  function renderResults(query) {
    if (!state.index) return;
    const q = query.trim().toLowerCase();
    const matches = q
      ? state.index.chapters.filter((c) => c.searchText.includes(q))
      : state.index.chapters.slice(0, 12);

    if (!matches.length) {
      resultsEl.innerHTML = `<div class="search-empty">No chapters match “${escapeHtml(query)}”.</div>`;
      return;
    }

    resultsEl.innerHTML = matches
      .slice(0, 20)
      .map(
        (c) => `
      <a href="#/chapter/${c.id}" class="search-item" data-search-pick>
        <span class="search-item-title">${escapeHtml(c.number)}. ${escapeHtml(c.title)}</span>
        <span class="search-item-meta">${escapeHtml(c.moduleNumber)} ${escapeHtml(c.moduleName)} · ~${c.readMinutes} min</span>
      </a>`
      )
      .join('');

    resultsEl.querySelectorAll('[data-search-pick]').forEach((el) => {
      el.addEventListener('click', () => dialog.close());
    });
  }

  function openSearch() {
    if (!dialog.open) {
      dialog.showModal();
    }
    input.value = '';
    renderResults('');
    setTimeout(() => input.focus(), 20);
  }

  document.querySelectorAll('[data-open-search]').forEach((btn) => {
    btn.addEventListener('click', openSearch);
  });

  closeBtn?.addEventListener('click', () => dialog.close());

  // Light dismiss on backdrop click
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
    const slug = decodeURIComponent(hash.slice('#/chapter/'.length));
    renderChapterView(app, slug);
  } else if (hash.startsWith('#/module/')) {
    const modId = decodeURIComponent(hash.slice('#/module/'.length));
    renderModuleView(app, modId);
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
