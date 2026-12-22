import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const docsSdkDir = resolve(root, 'docs', 'sdk');

rmSync(distDir, { recursive: true, force: true });
rmSync(docsSdkDir, { recursive: true, force: true });

if (process.argv.includes('--clean')) {
  process.exit(0);
}

execSync('npx --no-install tsc -p tsconfig.json', { cwd: root, stdio: 'inherit' });
execSync('npx --no-install tsc -p tsconfig.cjs.json', { cwd: root, stdio: 'inherit' });

mkdirSync(resolve(distDir, 'cjs'), { recursive: true });
writeFileSync(
  resolve(distDir, 'cjs', 'package.json'),
  JSON.stringify({ type: 'commonjs' }, null, 2) + '\n',
  'utf8'
);

mkdirSync(resolve(distDir, 'esm'), { recursive: true });
writeFileSync(
  resolve(distDir, 'esm', 'package.json'),
  JSON.stringify({ type: 'module' }, null, 2) + '\n',
  'utf8'
);

cpSync(resolve(distDir, 'esm'), docsSdkDir, {
  recursive: true,
  filter: (src) => !src.endsWith('.map') && !src.endsWith('.d.ts') && !src.endsWith('package.json')
});

console.log('Built ESM, CJS, and browser playground SDK in ./dist and ./docs/sdk');
