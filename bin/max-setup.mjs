#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_ROOT = path.resolve(SCRIPT_DIR, '..', 'template');
const TARGET_ROOT = path.resolve(process.cwd());

const FRAMEWORK_FILES = [
  ['vite.config.ts', 'vite.config.ts'],
  ['tsconfig.json', 'tsconfig.json'],
  ['tsconfig.app.json', 'tsconfig.app.json'],
  ['tsconfig.node.json', 'tsconfig.node.json'],
  ['dot.oxlintrc.json', '.oxlintrc.json'],
  ['dot.prettierrc', '.prettierrc'],
  ['dot.prettierignore', '.prettierignore'],
  ['dot.gitignore', '.gitignore'],
  ['dot.d.ts', '.d.ts'],
  ['src/vite-env.d.ts', 'src/vite-env.d.ts'],
  ['src/jsx/classNameFallthrough.ts', 'src/jsx/classNameFallthrough.ts'],
  ['src/jsx/jsx-runtime.ts', 'src/jsx/jsx-runtime.ts'],
  ['src/jsx/jsx-dev-runtime.ts', 'src/jsx/jsx-dev-runtime.ts'],
  ['src/ha/DashboardProvider.tsx', 'src/ha/DashboardProvider.tsx'],
  ['src/ha/connectionConfig.ts', 'src/ha/connectionConfig.ts'],
  ['src/ha/dashboardContext.ts', 'src/ha/dashboardContext.ts'],
  ['src/ha/mockData.ts', 'src/ha/mockData.ts'],
  ['src/ha/types.ts', 'src/ha/types.ts'],
  ['scripts/deploy.ts', 'scripts/deploy.ts'],
  ['scripts/sync-types.ts', 'scripts/sync-types.ts'],
];

const STARTER_FILES = [
  ['index.html', 'index.html'],
  ['src/main.tsx', 'src/main.tsx'],
  ['src/index.css', 'src/index.css'],
  ['public/favicon.svg', 'public/favicon.svg'],
];

function printHelp() {
  console.log(`
max-setup - Richtet das React + Vite + custom-jsx + SVGR + @hakit Framework im aktuellen Ordner ein.

Verwendung:
  max-setup [Optionen]

Optionen:
  --force       Bestehende Framework- und Config-Dateien ueberschreiben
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
  return sanitized || 'ha-dashboard';
}

async function ensureDirectory(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
}

async function copyTemplateFile(sourceRel, targetRel, force, summary) {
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

  await ensureDirectory(targetPath);
  await copyFile(sourcePath, targetPath);

  if (exists) {
    summary.updated.push(targetRel);
  } else {
    summary.created.push(targetRel);
  }
}

async function writeIfMissing(relativePath, content, summary) {
  const targetPath = path.join(TARGET_ROOT, relativePath);
  if (await fileExists(targetPath)) {
    summary.skipped.push(relativePath);
    return;
  }

  await ensureDirectory(targetPath);
  await writeFile(targetPath, content, 'utf8');
  summary.created.push(relativePath);
}

async function setupPackageJson(summary) {
  const templatePkgRaw = await readFile(path.join(TEMPLATE_ROOT, 'package.json'), 'utf8');
  const templatePkg = JSON.parse(templatePkgRaw);

  const targetPkgPath = path.join(TARGET_ROOT, 'package.json');
  const hasTargetPkg = await fileExists(targetPkgPath);
  const folderName = sanitizePackageName(path.basename(TARGET_ROOT));

  let nextPkg;
  if (hasTargetPkg) {
    const existingRaw = await readFile(targetPkgPath, 'utf8');
    const existingPkg = JSON.parse(existingRaw);
    nextPkg = {
      ...existingPkg,
      type: existingPkg.type ?? 'module',
      scripts: {
        ...(templatePkg.scripts ?? {}),
        ...(existingPkg.scripts ?? {}),
      },
      dependencies: {
        ...(templatePkg.dependencies ?? {}),
        ...(existingPkg.dependencies ?? {}),
      },
      devDependencies: {
        ...(templatePkg.devDependencies ?? {}),
        ...(existingPkg.devDependencies ?? {}),
      },
    };
    summary.updated.push('package.json');
  } else {
    nextPkg = {
      ...templatePkg,
      name: folderName,
    };
    summary.created.push('package.json');
  }

  await writeFile(targetPkgPath, `${JSON.stringify(nextPkg, null, 2)}\n`, 'utf8');
}

function getStarterAppTsx() {
  return `import { DashboardProvider } from './ha/DashboardProvider';
import Dashboard from './Dashboard';

function App() {
  return (
    <DashboardProvider>
      <Dashboard />
    </DashboardProvider>
  );
}

export default App;
`;
}

function getStarterDashboardTsx() {
  return `import { useDashboard } from './ha/dashboardContext';

function Dashboard() {
  const { mode, connectionStatus, entityCount } = useDashboard();

  return (
    <main>
      <h1>Home Assistant Dashboard</h1>
      <p>
        Mode: {mode} | Status: {connectionStatus} | Entities: {entityCount}
      </p>
    </main>
  );
}

export default Dashboard;
`;
}

function getStarterEnv(folderName) {
  return `VITE_FOLDER_NAME=${folderName}
VITE_HA_URL=
VITE_SSH_USERNAME=
VITE_SSH_PASSWORD=
VITE_SSH_HOSTNAME=
`;
}

function getStarterEnvDev() {
  return `VITE_HA_TOKEN=
`;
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
  const folderName = sanitizePackageName(path.basename(TARGET_ROOT));
  const summary = {
    created: [],
    updated: [],
    skipped: [],
  };

  await setupPackageJson(summary);

  for (const [srcRel, destRel] of FRAMEWORK_FILES) {
    await copyTemplateFile(srcRel, destRel, force, summary);
  }

  for (const [srcRel, destRel] of STARTER_FILES) {
    await copyTemplateFile(srcRel, destRel, false, summary);
  }

  await writeIfMissing('src/App.tsx', getStarterAppTsx(), summary);
  await writeIfMissing('src/Dashboard.tsx', getStarterDashboardTsx(), summary);
  await writeIfMissing('.env', getStarterEnv(folderName), summary);
  await writeIfMissing('.env.development', getStarterEnvDev(), summary);

  if (!skipInstall) {
    runNpmInstall();
  }

  console.log('\nmax-setup abgeschlossen.');
  console.log(`Erstellt: ${summary.created.length}`);
  console.log(`Aktualisiert: ${summary.updated.length}`);
  console.log(`Uebersprungen (bereits vorhanden): ${summary.skipped.length}`);
  console.log('\nNaechste Schritte:');
  if (skipInstall) {
    console.log('  npm install');
  }
  console.log('  npm run dev');
  console.log('  npm run build');
}

main().catch(error => {
  console.error('Fehler bei max-setup:', error);
  process.exit(1);
});
