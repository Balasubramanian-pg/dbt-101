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
    .replace(/[`'"()[\]]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function transformAlerts(md) {
  // Convert GitHub-style alert blockquotes (> [!Tip], > [!Important], etc.) into styled callouts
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
    if (trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('```')) {
      if (para.length) break;
      continue;
    }
    para.push(trimmed);
  }
  const raw = para.join(' ').replace(/[`*_]/g, '');
  return raw.length > 165 ? raw.slice(0, 162).replace(/\s+\S*$/, '') + '…' : raw;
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
  await fs.mkdir(path.join(DIST_DIR, 'data'), { recursive: true });

  // Copy static assets and source files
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
      let mdPath = null;
      let fileBase = null;
      let subTopics = [];

      if (child.isFile() && child.name.endsWith('.md') && child.name.toLowerCase() !== 'readme.md') {
        mdPath = path.join(modPath, child.name);
        fileBase = child.name.replace(/\.md$/i, '');
      } else if (child.isDirectory() && NUMBERED_RE.test(child.name)) {
        // Supports split-chapter folder layout (if split_chapters.py was run)
        const folderPath = path.join(modPath, child.name);
        const subFiles = (await fs.readdir(folderPath, { withFileTypes: true }))
          .filter((s) => s.isFile() && s.name.endsWith('.md'))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

        const original = subFiles.find((s) => s.name.replace(/\.md$/i, '') === child.name);
        const readme = subFiles.find((s) => s.name.toLowerCase() === 'readme.md');
        const target = original || readme || subFiles[0];
        if (!target) continue;

        mdPath = path.join(folderPath, target.name);
        fileBase = child.name;
        subTopics = subFiles
          .filter((s) => s !== original && s.name.toLowerCase() !== 'readme.md')
          .map((s) => s.name.replace(/\.md$/i, ''));
      } else {
        continue;
      }

      const rawMd = await fs.readFile(mdPath, 'utf-8');
      const cMatch = fileBase.match(NUMBERED_RE);
      const chNum = cMatch ? cMatch[1].padStart(2, '0') : String(globalOrder + 1).padStart(2, '0');
      const fallbackTitle = cMatch ? cMatch[2].trim() : fileBase;
      const title = extractTitle(rawMd, fallbackTitle);
      const slug = `${chNum}-${slugify(fallbackTitle)}`;
      const summary = extractSummary(rawMd);
      const readMinutes = estimateMinutes(rawMd);
      const { html, headings } = extractHeadingsAndRender(rawMd);

      globalOrder++;
      const chapterMeta = {
        id: slug,
        number: chNum,
        order: globalOrder,
        title,
        shortTitle: fallbackTitle,
        moduleId: modSlug,
        moduleNumber: modNum,
        moduleName: modName,
        summary,
        readMinutes,
        sectionCount: headings.filter((h) => h.depth === 2).length,
        subTopics,
        searchText: `${title} ${modName} ${headings.map((h) => h.text).join(' ')} ${summary}`.toLowerCase(),
      };

      // Write individual chapter JSON for fast lazy loading
      const chapterFull = {
        ...chapterMeta,
        headings,
        html,
      };
      await fs.mkdir(path.join(DIST_DIR, 'data', 'chapters'), { recursive: true });
      await fs.writeFile(
        path.join(DIST_DIR, 'data', 'chapters', `${slug}.json`),
        JSON.stringify(chapterFull),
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
      totalMinutes: allChapters.reduce((sum, c) => sum + c.readMinutes, 0),
    },
    modules,
    chapters: allChapters,
  };

  await fs.writeFile(
    path.join(DIST_DIR, 'data', 'index.json'),
    JSON.stringify(indexData),
    'utf-8'
  );

  console.log(
    `Built ${modules.length} modules and ${allChapters.length} chapters into ${DIST_DIR}`
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
