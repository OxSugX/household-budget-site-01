// household-budget-site-01 — Hearth, a household budget site.
//
// Entrypoint: `node main.ts` (node22). Node built-ins only, no dependencies,
// no network, no clock, no randomness in what it writes.
//
// What it does:
//   Default (no flags): generate the site into the output directory and exit.
//     The output directory is MAKEFUN_OUTPUT_DIR when set (the grader sets it
//     to /output), else /output, else a repo-local `out/` fallback when the
//     first choice cannot be created. The only file written is index.html —
//     a single self-contained page (inline CSS + JS, no external assets),
//     so it renders anywhere, even with no network.
//     The output is deterministic: the same input file always produces the
//     same bytes (no timestamps, no random values are written).
//   --serve [--port N]: generate, then serve the site over HTTP on
//     localhost (default port 3000) for local viewing. Press Ctrl+C to stop.
//   --out <dir>: write the site to <dir> instead of the default.
//   --help: print usage.
//
// The site itself (index.html, next to this file) is a household budget
// tracker: income/expense tracking, categories, monthly summary, add / edit /
// delete transactions, balance + spending breakdown (donut + per-category
// bars), a 6-month income-vs-expenses trend, per-category monthly budgets,
// and localStorage persistence so data survives reloads.

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const SITE_FILE = join(REPO_ROOT, 'index.html');

// Markers the generated page must contain; if one is missing the build is
// refused rather than shipping a broken page.
const REQUIRED_MARKERS = [
  'hearth-budget-v1', // localStorage key
  'id="txForm"', // add/edit transaction form
  'id="donut"', // spending breakdown chart
  'id="trend"', // monthly trend chart
  'id="budgetList"', // per-category budgets
  'id="txList"', // transaction list
  'localStorage', // persistence
];

interface Args {
  serve: boolean;
  port: number;
  out: string | null;
  help: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { serve: false, port: 3000, out: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serve') args.serve = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--port') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('--port needs an integer 1-65535');
      args.port = n;
    } else if (a === '--out') {
      const d = argv[++i];
      if (!d) throw new Error('--out needs a directory');
      args.out = d;
    } else if (a.startsWith('--port=')) {
      const n = Number(a.slice('--port='.length));
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('--port needs an integer 1-65535');
      args.port = n;
    } else if (a.startsWith('--out=')) {
      args.out = a.slice('--out='.length);
    } else {
      throw new Error('unknown argument: ' + a);
    }
  }
  return args;
}

function usage(): string {
  return [
    'household-budget-site-01 — Hearth, a household budget site.',
    '',
    'Usage:',
    '  node main.ts                 generate index.html into the output dir and exit',
    '  node main.ts --serve         generate, then serve it at http://localhost:3000',
    '  node main.ts --serve --port 8080   serve on port 8080',
    '  node main.ts --out <dir>     write index.html to <dir>',
    '',
    'Output dir: --out, else $MAKEFUN_OUTPUT_DIR, else /output,',
    'else a repo-local out/ fallback when the first choice is not writable.',
  ].join('\n');
}

// Resolve the output directory, preferring the grader contract
// (MAKEFUN_OUTPUT_DIR, else /output) and falling back to a repo-local
// out/ directory when the preferred one cannot be created.
function resolveOutDir(preferred: string | null): string {
  const candidates: string[] = [];
  if (preferred) candidates.push(resolve(preferred));
  const env = process.env.MAKEFUN_OUTPUT_DIR;
  if (env) candidates.push(resolve(env));
  candidates.push('/output');
  candidates.push(join(REPO_ROOT, 'out'));
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true });
      return dir;
    } catch {
      // not writable here; try the next candidate
    }
  }
  throw new Error('no writable output directory found');
}

function generate(outDir: string): { path: string; bytes: number } {
  const html = readFileSync(SITE_FILE, 'utf8');
  for (const marker of REQUIRED_MARKERS) {
    if (!html.includes(marker)) {
      throw new Error('index.html is missing required marker: ' + marker);
    }
  }
  // Write new content to a fresh file (never copy: a copied file keeps the
  // read-only mode of the repo, and the output must stay writable).
  const outPath = join(outDir, 'index.html');
  writeFileSync(outPath, html, 'utf8');
  return { path: outPath, bytes: Buffer.byteLength(html, 'utf8') };
}

function serve(outDir: string, port: number): void {
  const server = createServer((req, res) => {
    // Ignore any query string (?...) so a link like /?ref=makefun still
    // serves the page instead of a 404.
    const pathname = (req.url || '/').split('?')[0];
    const url = pathname === '/' || pathname === '/index.html' ? '/index.html' : null;
    if (req.method !== 'GET' || url === null) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found\n');
      return;
    }
    const file = join(outDir, 'index.html');
    if (!existsSync(file)) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('index.html missing\n');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(readFileSync(file));
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Hearth is serving at http://localhost:' + port + '/');
    console.log('Press Ctrl+C to stop.');
  });
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  const outDir = resolveOutDir(args.out);
  const { path, bytes } = generate(outDir);
  console.log('Hearth — household budget site');
  console.log('generated: ' + path + ' (' + bytes + ' bytes)');
  console.log('features: income/expense tracking · categories · monthly summary ·');
  console.log('  add/edit/delete transactions · balance + spending breakdown ·');
  console.log('  6-month trend · per-category budgets · localStorage persistence');
  if (args.serve) serve(outDir, args.port);
}

main();
