import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(__dirname, 'src');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DIST_DIR = path.join(__dirname, 'dist');

const MODULE_META = {
  '01': {
    cover: 'covers/01.jpg',
    tagline: 'Core concepts, architecture & Databricks setup',
  },
  '02': {
    cover: 'covers/02.jpg',
    tagline: 'SELECT models, DAG, sources, seeds & layering',
  },
  '03': {
    cover: 'covers/03.jpg',
    tagline: 'Testing, contracts, freshness & documentation',
  },
  '04': {
    cover: 'covers/04.jpg',
    tagline: 'Jinja templates, macros, packages & hooks',
  },
  '05': {
    cover: 'covers/05.jpg',
    tagline: 'Incrementals, snapshots, Python & Delta tuning',
  },
  '06': {
    cover: 'covers/06.jpg',
    tagline: 'Selection, environments, CI/CD & cost control',
  },
  '07': {
    cover: 'covers/07.jpg',
    tagline: 'Mesh, versions, governance & semantic layer',
  },
};

const NUMBERED_RE = /^(\d+)\.?\s+(.+)$/;

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[`'"()[\]&]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripSplitChrome(md) {
  // Remove the generated breadcrumb blockquote and trailing Previous/Next nav bar
  // so our SPA renders native interactive breadcrumbs and pager cards cleanly.
  let cleaned = md.replace(/\r\n/g, '\n');
  cleaned = cleaned.replace(/^>\s*\*\*Part\s+\d+\s+of\s+\d+\*\*.*$/m, '');
  cleaned = cleaned.replace(/\n---\s*\n\s*(?:\[← Previous:[^\n]+\]\([^)]+\)\s*\|\s*)?\[Chapter README\]\(README\.md\)(?:\s*\|\s*\[Next:[^\n]+\]\([^)]+\))?\s*$/m, '\n');
  return cleaned.trim() + '\n';
}

function transformAlerts(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const match = lines[i].match(/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
    if (match) {
      const kind = match[1].toLowerCase();
      const bodyLines = [];
      i++;
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        bodyLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      const renderedBody = marked.parse(bodyLines.join('\n'));
      const label = kind.charAt(0).toUpperCase() + kind.slice(1);
      out.push(
        `\n<div class="callout callout-${kind}"><div class="callout-title">${label}</div>${renderedBody}</div>\n`
      );
      continue;
    }
    out.push(lines[i]);
    i++;
  }
  return out.join('\n');
}

function extractHeadingsAndRender(md) {
  const headings = [];
  const renderer = new marked.Renderer();

  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const plain = text.replace(/<[^>]+>/g, '').trim();
    const id = slugify(plain);
    if (depth === 2 || depth === 3) {
      headings.push({ depth, text: plain, id });
    }
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };

  renderer.code = function ({ text, lang }) {
    const language = (lang || 'text').trim().split(/\s+/)[0].toLowerCase();
    return (
      `<div class="code-block">` +
      `<div class="code-header">` +
      `<span class="code-lang">${escapeHtml(language)}</span>` +
      `<button type="button" class="copy-btn" data-copy>Copy</button>` +
      `</div>` +
      `<pre><code class="language-${escapeHtml(language)}">${escapeHtml(text)}</code></pre>` +
      `</div>\n`
    );
  };

  renderer.table = function (token) {
    const headerCells = token.header
      .map((cell, idx) => {
        const align = token.align[idx] ? ` style="text-align:${token.align[idx]}"` : '';
        return `<th${align}>${this.parser.parseInline(cell.tokens)}</th>`;
      })
      .join('');
    const bodyRows = token.rows
      .map((row) => {
        const cells = row
          .map((cell, idx) => {
            const align = token.align[idx] ? ` style="text-align:${token.align[idx]}"` : '';
            return `<td${align}>${this.parser.parseInline(cell.tokens)}</td>`;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');
    return `<div class="table-wrap"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`;
  };

  const processed = transformAlerts(md);
  const html = marked.parse(processed, { renderer, gfm: true, breaks: false });
  return { html, headings };
}

function extractSummary(md) {
  const lines = md.split('\n');
  let passedH1 = false;
  const para = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!passedH1) {
      if (trimmed.startsWith('# ')) passedH1 = true;
      continue;
    }
    if (!trimmed) {
      if (para.length) break;
      continue;
    }
    if (trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('```') || trimmed.startsWith('|')) {
      if (para.length) break;
      continue;
    }
    para.push(trimmed);
  }
  const raw = para.join(' ').replace(/[`*_]/g, '');
  return raw.length > 175 ? raw.slice(0, 172).replace(/\s+\S*$/, '') + '…' : raw;
}

function extractTitle(md, fallback) {
  const match = md.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

function estimateMinutes(md) {
  const words = md.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function build() {
  console.log('Building dbt-101 Second Brain site...');
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(path.join(DIST_DIR, 'data', 'chapters'), { recursive: true });
  await fs.mkdir(path.join(DIST_DIR, 'data', 'topics'), { recursive: true });

  await copyDir(PUBLIC_DIR, DIST_DIR);
  await fs.copyFile(path.join(SRC_DIR, 'index.html'), path.join(DIST_DIR, 'index.html'));
  await fs.copyFile(path.join(SRC_DIR, 'styles.css'), path.join(DIST_DIR, 'styles.css'));
  await fs.copyFile(path.join(SRC_DIR, 'app.js'), path.join(DIST_DIR, 'app.js'));
  await fs.writeFile(path.join(DIST_DIR, '.nojekyll'), '');

  const topEntries = await fs.readdir(REPO_ROOT, { withFileTypes: true });
  const moduleDirs = topEntries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && NUMBERED_RE.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const modules = [];
  const allChapters = [];
  const allTopics = [];
  let globalOrder = 0;

  for (const modEntry of moduleDirs) {
    const mMatch = modEntry.name.match(NUMBERED_RE);
    const modNum = mMatch[1].padStart(2, '0');
    const modName = mMatch[2].trim();
    const modSlug = `${modNum}-${slugify(modName)}`;
    const modPath = path.join(REPO_ROOT, modEntry.name);
    const meta = MODULE_META[modNum] || {
      cover: 'covers/01.jpg',
      tagline: 'dbt on Databricks curriculum module',
    };

    const childEntries = await fs.readdir(modPath, { withFileTypes: true });
    childEntries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const moduleChapters = [];

    for (const child of childEntries) {
      let fullMdPath = null;
      let fileBase = null;
      let topicFiles = [];
      let readmeSummary = null;

      if (child.isFile() && child.name.endsWith('.md') && child.name.toLowerCase() !== 'readme.md') {
        fullMdPath = path.join(modPath, child.name);
        fileBase = child.name.replace(/\.md$/i, '');
      } else if (child.isDirectory() && NUMBERED_RE.test(child.name)) {
        const folderPath = path.join(modPath, child.name);
        const subFiles = (await fs.readdir(folderPath, { withFileTypes: true }))
          .filter((s) => s.isFile() && s.name.endsWith('.md'))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

        const original = subFiles.find((s) => s.name.replace(/\.md$/i, '') === child.name);
        const readme = subFiles.find((s) => s.name.toLowerCase() === 'readme.md');

        if (readme) {
          const readmeMd = await fs.readFile(path.join(folderPath, readme.name), 'utf-8');
          readmeSummary = extractSummary(readmeMd);
        }

        topicFiles = subFiles
          .filter((s) => s !== original && s.name.toLowerCase() !== 'readme.md')
          .map((s) => ({
            name: s.name,
            path: path.join(folderPath, s.name),
          }));

        const target = original || readme || subFiles[0];
        if (!target) continue;

        fullMdPath = path.join(folderPath, target.name);
        fileBase = child.name;
      } else {
        continue;
      }

      const rawFullMd = await fs.readFile(fullMdPath, 'utf-8');
      const cMatch = fileBase.match(NUMBERED_RE);
      const chNum = cMatch ? cMatch[1].padStart(2, '0') : String(globalOrder + 1).padStart(2, '0');
      const fallbackTitle = cMatch ? cMatch[2].trim() : fileBase;
      const title = extractTitle(rawFullMd, fallbackTitle);
      const chSlug = `${chNum}-${slugify(fallbackTitle)}`;
      const summary = readmeSummary || extractSummary(rawFullMd);
      const { html: fullHtml, headings: fullHeadings } = extractHeadingsAndRender(rawFullMd);

      globalOrder++;

      // Build individual sub-topic JSON pages if split files exist
      const topics = [];
      if (topicFiles.length > 0) {
        const topicOutDir = path.join(DIST_DIR, 'data', 'topics', chSlug);
        await fs.mkdir(topicOutDir, { recursive: true });

        for (let tIdx = 0; tIdx < topicFiles.length; tIdx++) {
          const tf = topicFiles[tIdx];
          const tfBase = tf.name.replace(/\.md$/i, '');
          const tMatch = tfBase.match(NUMBERED_RE);
          const tNum = tMatch ? tMatch[1].padStart(2, '0') : String(tIdx + 1).padStart(2, '0');
          const tFallback = tMatch ? tMatch[2].trim() : tfBase;
          const rawTopicMd = await fs.readFile(tf.path, 'utf-8');
          const cleanedMd = stripSplitChrome(rawTopicMd);
          const tTitle = extractTitle(cleanedMd, tFallback);
          const tSlug = `${tNum}-${slugify(tFallback)}`;
          const tSummary = extractSummary(cleanedMd);
          const tMinutes = estimateMinutes(cleanedMd);
          const { html: tHtml, headings: tHeadings } = extractHeadingsAndRender(cleanedMd);
          const h2Covers = tHeadings.filter((h) => h.depth === 2).map((h) => h.text);

          const topicMeta = {
            id: tSlug,
            key: `${chSlug}/${tSlug}`,
            number: tNum,
            order: tIdx + 1,
            title: tTitle,
            chapterId: chSlug,
            chapterNumber: chNum,
            chapterTitle: title,
            chapterShortTitle: fallbackTitle,
            moduleId: modSlug,
            moduleNumber: modNum,
            moduleName: modName,
            summary: tSummary,
            covers: h2Covers,
            readMinutes: tMinutes,
            sectionCount: h2Covers.length,
            searchText: `${tTitle} ${fallbackTitle} ${modName} ${h2Covers.join(' ')} ${tSummary}`.toLowerCase(),
          };

          await fs.writeFile(
            path.join(topicOutDir, `${tSlug}.json`),
            JSON.stringify({ ...topicMeta, headings: tHeadings, html: tHtml }),
            'utf-8'
          );

          topics.push(topicMeta);
          allTopics.push(topicMeta);
        }
      }

      const readMinutes = topics.length
        ? topics.reduce((sum, t) => sum + t.readMinutes, 0)
        : estimateMinutes(rawFullMd);

      const chapterMeta = {
        id: chSlug,
        number: chNum,
        order: globalOrder,
        title,
        shortTitle: fallbackTitle,
        moduleId: modSlug,
        moduleNumber: modNum,
        moduleName: modName,
        summary,
        readMinutes,
        sectionCount: fullHeadings.filter((h) => h.depth === 2).length,
        topicCount: topics.length,
        topics,
        searchText: `${title} ${modName} ${fullHeadings.map((h) => h.text).join(' ')} ${summary}`.toLowerCase(),
      };

      await fs.writeFile(
        path.join(DIST_DIR, 'data', 'chapters', `${chSlug}.json`),
        JSON.stringify({
          ...chapterMeta,
          headings: fullHeadings,
          html: fullHtml,
        }),
        'utf-8'
      );

      moduleChapters.push(chapterMeta);
      allChapters.push(chapterMeta);
    }

    modules.push({
      id: modSlug,
      number: modNum,
      name: modName,
      cover: meta.cover,
      tagline: meta.tagline,
      chapterCount: moduleChapters.length,
      topicCount: moduleChapters.reduce((sum, c) => sum + c.topicCount, 0),
      totalMinutes: moduleChapters.reduce((sum, c) => sum + c.readMinutes, 0),
      chapters: moduleChapters.map((c) => c.id),
    });
  }

  const indexData = {
    title: 'dbt-101',
    subtitle: 'Databricks Analytics Engineering Second Brain',
    generatedAt: new Date().toISOString(),
    stats: {
      modules: modules.length,
      chapters: allChapters.length,
      topics: allTopics.length,
      totalMinutes: allChapters.reduce((sum, c) => sum + c.readMinutes, 0),
    },
    modules,
    chapters: allChapters,
    topics: allTopics,
  };

  await fs.writeFile(
    path.join(DIST_DIR, 'data', 'index.json'),
    JSON.stringify(indexData),
    'utf-8'
  );

  console.log(
    `Built ${modules.length} modules, ${allChapters.length} chapters, and ${allTopics.length} sub-topics into ${DIST_DIR}`
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
