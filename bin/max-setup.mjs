#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_ROOT = path.resolve(SCRIPT_DIR, '..', 'template');
const TARGET_ROOT = path.resolve(process.cwd());

const CORE_DEPS = {
  react: '^19.3.1',
  'react-dom': '^19.3.1',
};

const CORE_DEV_DEPS = {
  '@types/node': '^26.6.11',
  '@types/react': '^19.3.3',
  '@types/react-dom': '^19.3.0',
  '@vitejs/plugin-react': '^6.3.0',
  oxlint: '^1.94.0',
  prettier: '^3.10.2',
  sass: '^1.108.2',
  typescript: '~7.0.2',
  vite: '^8.4.0',
  'vite-plugin-svgr': '^5.2.0',
};

const ADDON_DEV_DEPS = ['sass', 'vite-plugin-svgr', 'prettier', 'oxlint'];

function printHelp() {
  console.log(`
max-setup - Richtet nur die Grund-Thematik ein (custom-jsx, SVGR, Sass, TypeScript, oxlint, Prettier).
Unterstuetzt normale Vite-Projekte (src/) sowie Electron-Vite-Projekte (src/renderer/src/).

Verwendung:
  max-setup [Optionen]

Optionen:
  --force       Vorhandene Configs (Prettier, oxlint, custom-jsx) ueberschreiben
  --no-install  Kein automatisches npm install ausfuehren
  -h, --help    Diese Hilfe anzeigen
`);
}

async function fileExists(filePath) {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function sanitizePackageName(folderName) {
  const sanitized = folderName
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return sanitized || 'my-app';
}

function stripJsonCommentsAndTrailingCommas(raw) {
  let output = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        output += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inString) {
      output += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      output += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }

    output += ch;
  }

  return output.replace(/,\s*([}\]])/g, '$1');
}

async function ensureDir(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
}

async function copyFileSafe(sourceRel, targetRel, force, summary) {
  const sourcePath = path.join(TEMPLATE_ROOT, sourceRel);
  const targetPath = path.join(TARGET_ROOT, targetRel);
  if (!(await fileExists(sourcePath))) {
    return;
  }

  const exists = await fileExists(targetPath);
  if (exists && !force) {
    summary.skipped.push(targetRel);
    return;
  }

  await ensureDir(targetPath);
  await copyFile(sourcePath, targetPath);
  if (exists) {
    summary.updated.push(targetRel);
  } else {
    summary.created.push(targetRel);
  }
}

async function writeTextSafe(targetRel, content, overwrite, summary) {
  const targetPath = path.join(TARGET_ROOT, targetRel);
  const exists = await fileExists(targetPath);
  if (exists && !overwrite) {
    summary.skipped.push(targetRel);
    return;
  }

  await ensureDir(targetPath);
  await writeFile(targetPath, content, 'utf8');
  if (exists) {
    summary.updated.push(targetRel);
  } else {
    summary.created.push(targetRel);
  }
}

async function detectLayout() {
  const isElectronVite =
    (await fileExists(path.join(TARGET_ROOT, 'src/renderer/src'))) ||
    (await fileExists(path.join(TARGET_ROOT, 'electron.vite.config.ts'))) ||
    (await fileExists(path.join(TARGET_ROOT, 'electron.vite.config.mjs'))) ||
    (await fileExists(path.join(TARGET_ROOT, 'electron.vite.config.js')));

  const rendererSrcRel = isElectronVite ? 'src/renderer/src' : 'src';
  return { isElectronVite, rendererSrcRel };
}

async function setupPackageJson(summary) {
  const pkgPath = path.join(TARGET_ROOT, 'package.json');
  const exists = await fileExists(pkgPath);

  if (!exists) {
    const freshPkg = {
      name: sanitizePackageName(path.basename(TARGET_ROOT)),
      private: true,
      version: '0.0.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'tsc -b && vite build',
        lint: 'oxlint',
        preview: 'vite preview',
        prettier: 'prettier --write .',
      },
      dependencies: CORE_DEPS,
      devDependencies: CORE_DEV_DEPS,
    };
    await writeFile(pkgPath, `${JSON.stringify(freshPkg, null, 2)}\n`, 'utf8');
    summary.created.push('package.json');
    return;
  }

  const raw = (await readFile(pkgPath, 'utf8')).replace(/^\uFEFF/, '');
  const pkg = JSON.parse(raw);
  const deps = { ...(pkg.dependencies ?? {}) };
  const devDeps = { ...(pkg.devDependencies ?? {}) };
  const scripts = { ...(pkg.scripts ?? {}) };

  if (!deps.react && !devDeps.react) {
    deps.react = CORE_DEPS.react;
  }
  if (!deps['react-dom'] && !devDeps['react-dom']) {
    deps['react-dom'] = CORE_DEPS['react-dom'];
  }

  for (const name of ADDON_DEV_DEPS) {
    if (!deps[name] && !devDeps[name]) {
      devDeps[name] = CORE_DEV_DEPS[name];
    }
  }

  if (!scripts.lint) {
    scripts.lint = 'oxlint';
  }
  if (!scripts.prettier) {
    scripts.prettier = 'prettier --write .';
  }

  const nextPkg = {
    ...pkg,
    scripts,
    dependencies: deps,
    devDependencies: devDeps,
  };

  await writeFile(pkgPath, `${JSON.stringify(nextPkg, null, 2)}\n`, 'utf8');
  summary.updated.push('package.json');
}

async function ensureEnvDts(rendererSrcRel, summary) {
  const candidates = [`${rendererSrcRel}/vite-env.d.ts`, `${rendererSrcRel}/env.d.ts`];
  let targetRel = null;

  for (const rel of candidates) {
    if (await fileExists(path.join(TARGET_ROOT, rel))) {
      targetRel = rel;
      break;
    }
  }

  if (!targetRel) {
    targetRel = `${rendererSrcRel}/vite-env.d.ts`;
    const freshContent = `/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

declare namespace React {
  interface Attributes {
    className?: string;
  }
}
`;
    await writeTextSafe(targetRel, freshContent, true, summary);
    return;
  }

  const targetPath = path.join(TARGET_ROOT, targetRel);
  let content = await readFile(targetPath, 'utf8');
  let changed = false;

  if (!content.includes('vite-plugin-svgr/client')) {
    content = `/// <reference types="vite-plugin-svgr/client" />\n${content}`;
    changed = true;
  }

  if (!content.includes('interface Attributes')) {
    content = `${content.trimEnd()}\n\ndeclare namespace React {\n  interface Attributes {\n    className?: string;\n  }\n}\n`;
    changed = true;
  }

  if (changed) {
    await writeFile(targetPath, content, 'utf8');
    summary.updated.push(targetRel);
  } else {
    summary.skipped.push(targetRel);
  }
}

async function patchTsconfigFile(relPath, rendererSrcRel, summary) {
  const fullPath = path.join(TARGET_ROOT, relPath);
  if (!(await fileExists(fullPath))) {
    return false;
  }

  const raw = (await readFile(fullPath, 'utf8')).replace(/^\uFEFF/, '');
  let parsed;
  try {
    parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(raw));
  } catch {
    return false;
  }

  if (!parsed || typeof parsed !== 'object') {
    return false;
  }

  if (Array.isArray(parsed.references) && !parsed.compilerOptions) {
    return false;
  }

  const compilerOptions = { ...(parsed.compilerOptions ?? {}) };
  compilerOptions.jsx = 'react-jsx';
  compilerOptions.jsxImportSource = 'custom-jsx';

  if (Array.isArray(compilerOptions.types) && !compilerOptions.types.includes('vite-plugin-svgr/client')) {
    compilerOptions.types = [...compilerOptions.types, 'vite-plugin-svgr/client'];
  }

  const relFromConfig = path.posix.relative(path.posix.dirname(relPath), `${rendererSrcRel}/jsx`).replace(/^\.\//, '');
  const jsxGlob = `./${relFromConfig}/*`;
  compilerOptions.paths = {
    ...(compilerOptions.paths ?? {}),
    'custom-jsx/*': [jsxGlob],
  };

  const nextJson = {
    ...parsed,
    compilerOptions,
  };

  await writeFile(fullPath, `${JSON.stringify(nextJson, null, 2)}\n`, 'utf8');
  summary.updated.push(relPath);
  return true;
}

async function setupTsconfigs(layout, summary) {
  const candidates = layout.isElectronVite
    ? ['tsconfig.web.json', 'tsconfig.app.json', 'tsconfig.json']
    : ['tsconfig.app.json', 'tsconfig.json'];

  let patchedAny = false;
  for (const rel of candidates) {
    if (await patchTsconfigFile(rel, layout.rendererSrcRel, summary)) {
      patchedAny = true;
      break;
    }
  }

  if (!patchedAny) {
    await copyFileSafe('tsconfig.json', 'tsconfig.json', false, summary);
    await copyFileSafe('tsconfig.app.json', 'tsconfig.app.json', false, summary);
    await copyFileSafe('tsconfig.node.json', 'tsconfig.node.json', false, summary);
  }
}

function getStandaloneViteConfig(rendererSrcRel) {
  return `import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';

const resolvePath = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [
    svgr(),
    react({
      jsxImportSource: 'custom-jsx',
    }),
  ],
  resolve: {
    alias: {
      'custom-jsx/jsx-runtime': resolvePath('./${rendererSrcRel}/jsx/jsx-runtime.ts'),
      'custom-jsx/jsx-dev-runtime': resolvePath('./${rendererSrcRel}/jsx/jsx-dev-runtime.ts'),
      '@': resolvePath('./${rendererSrcRel}'),
    },
  },
}));
`;
}

async function patchViteConfig(relPath, rendererSrcRel, summary) {
  const fullPath = path.join(TARGET_ROOT, relPath);
  if (!(await fileExists(fullPath))) {
    return false;
  }

  let content = await readFile(fullPath, 'utf8');
  const original = content;

  if (!content.includes('vite-plugin-svgr')) {
    const importMatches = [...content.matchAll(/^import\s.+$/gm)];
    const svgrImport = `import svgr from 'vite-plugin-svgr';`;
    if (importMatches.length > 0) {
      const last = importMatches[importMatches.length - 1];
      const idx = last.index + last[0].length;
      content = `${content.slice(0, idx)}\n${svgrImport}${content.slice(idx)}`;
    } else {
      content = `${svgrImport}\n${content}`;
    }
  }

  if (!content.includes('node:url')) {
    content = `import { fileURLToPath, URL } from 'node:url';\n${content}`;
  }

  if (!content.includes('jsxImportSource')) {
    if (/\breact\s*\(\s*\)/.test(content)) {
      content = content.replace(/\breact\s*\(\s*\)/, `react({ jsxImportSource: 'custom-jsx' })`);
    } else if (/\breact\s*\(\s*\{/.test(content)) {
      content = content.replace(/\breact\s*\(\s*\{/, `react({\n      jsxImportSource: 'custom-jsx',`);
    }
  }

  if (!content.includes('svgr(')) {
    if (/\breact\s*\(/.test(content)) {
      content = content.replace(/\breact\s*\(/, `svgr(), react(`);
    } else {
      content = content.replace(/\bplugins\s*:\s*\[/, `plugins: [\n      svgr(),`);
    }
  }

  if (!content.includes('custom-jsx/jsx-runtime')) {
    const runtimeLine = `'custom-jsx/jsx-runtime': fileURLToPath(new URL('./${rendererSrcRel}/jsx/jsx-runtime.ts', import.meta.url)),`;
    const devRuntimeLine = `'custom-jsx/jsx-dev-runtime': fileURLToPath(new URL('./${rendererSrcRel}/jsx/jsx-dev-runtime.ts', import.meta.url)),`;

    if (/\balias\s*:\s*\{/.test(content)) {
      content = content.replace(/\balias\s*:\s*\{/, `alias: {\n        ${runtimeLine}\n        ${devRuntimeLine}`);
    } else if (/\brenderer\s*:\s*\{/.test(content)) {
      content = content.replace(
        /\brenderer\s*:\s*\{/,
        `renderer: {\n    resolve: {\n      alias: {\n        ${runtimeLine}\n        ${devRuntimeLine}\n      },\n    },`
      );
    } else if (/\bdefineConfig\s*\(\s*\{/.test(content)) {
      content = content.replace(
        /\bdefineConfig\s*\(\s*\{/,
        `defineConfig({\n  resolve: {\n    alias: {\n      ${runtimeLine}\n      ${devRuntimeLine}\n    },\n  },`
      );
    }
  }

  if (content !== original) {
    await writeFile(fullPath, content, 'utf8');
    summary.updated.push(relPath);
  } else {
    summary.skipped.push(relPath);
  }
  return true;
}

async function setupViteConfig(layout, summary) {
  const candidates = layout.isElectronVite
    ? ['electron.vite.config.ts', 'electron.vite.config.mts', 'electron.vite.config.js', 'vite.config.ts']
    : ['vite.config.ts', 'vite.config.mts', 'vite.config.js'];

  for (const rel of candidates) {
    if (await patchViteConfig(rel, layout.rendererSrcRel, summary)) {
      return;
    }
  }

  await writeTextSafe('vite.config.ts', getStandaloneViteConfig(layout.rendererSrcRel), false, summary);
}

async function setupStarterIfFreshProject(layout, summary) {
  if (layout.isElectronVite) {
    return;
  }

  const hasApp =
    (await fileExists(path.join(TARGET_ROOT, 'src/App.tsx'))) ||
    (await fileExists(path.join(TARGET_ROOT, 'src/App.jsx')));

  if (hasApp) {
    return;
  }

  await writeTextSafe(
    'index.html',
    `<!doctype html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    false,
    summary
  );

  await writeTextSafe(
    'src/index.css',
    `* {
  box-sizing: border-box;
}

html,
body,
#root {
  margin: 0;
  width: 100%;
  height: 100%;
}
`,
    false,
    summary
  );

  await writeTextSafe(
    'src/App.tsx',
    `function App() {
  return <main />;
}

export default App;
`,
    false,
    summary
  );

  await writeTextSafe(
    'src/main.tsx',
    `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`,
    false,
    summary
  );
}

function runNpmInstall() {
  console.log('\nInstalliere Pakete mit npm install...\n');
  const result =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install'], {
          cwd: TARGET_ROOT,
          stdio: 'inherit',
        })
      : spawnSync('npm', ['install'], {
          cwd: TARGET_ROOT,
          stdio: 'inherit',
        });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('-h') || args.has('--help')) {
    printHelp();
    return;
  }

  const force = args.has('--force');
  const skipInstall = args.has('--no-install');
  const layout = await detectLayout();
  const summary = {
    created: [],
    updated: [],
    skipped: [],
  };

  await setupPackageJson(summary);

  await copyFileSafe('jsx/classNameFallthrough.ts', `${layout.rendererSrcRel}/jsx/classNameFallthrough.ts`, force, summary);
  await copyFileSafe('jsx/jsx-runtime.ts', `${layout.rendererSrcRel}/jsx/jsx-runtime.ts`, force, summary);
  await copyFileSafe('jsx/jsx-dev-runtime.ts', `${layout.rendererSrcRel}/jsx/jsx-dev-runtime.ts`, force, summary);

  await ensureEnvDts(layout.rendererSrcRel, summary);
  await setupTsconfigs(layout, summary);
  await setupViteConfig(layout, summary);

  await copyFileSafe('dot.oxlintrc.json', '.oxlintrc.json', force, summary);
  await copyFileSafe('dot.prettierrc', '.prettierrc', force, summary);
  await copyFileSafe('dot.prettierignore', '.prettierignore', force, summary);
  await copyFileSafe('dot.gitignore', '.gitignore', false, summary);

  await setupStarterIfFreshProject(layout, summary);

  if (!skipInstall) {
    runNpmInstall();
  }

  console.log(`\nmax-setup abgeschlossen (${layout.isElectronVite ? 'Electron-Vite' : 'Standard-Vite'}).`);
  console.log(`Erstellt: ${summary.created.length}`);
  console.log(`Aktualisiert: ${summary.updated.length}`);
  console.log(`Uebersprungen: ${summary.skipped.length}`);
}

main().catch(error => {
  console.error('Fehler bei max-setup:', error);
  process.exit(1);
});