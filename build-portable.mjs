import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const outDir = new URL('./dist/', import.meta.url);
const bundle = new URL('./dist/quest-deck.cjs', import.meta.url);
const config = new URL('./dist/sea-config.json', import.meta.url);
const blob = new URL('./dist/quest-deck.blob', import.meta.url);
const executable = new URL('./dist/Discord-Quest-Local.exe', import.meta.url);
const postject = new URL('./node_modules/postject/dist/cli.js', import.meta.url);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir);

await build({
  entryPoints: ['gui-server.mjs'],
  outfile: fileURLToPath(bundle),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node24',
  minify: true,
  logOverride: { 'empty-import-meta': 'silent' }
});

writeFileSync(config, JSON.stringify({
  main: fileURLToPath(bundle),
  output: fileURLToPath(blob),
  assets: { 'gui.html': fileURLToPath(new URL('./gui.html', import.meta.url)) },
  useCodeCache: true,
  disableExperimentalSEAWarning: true
}, null, 2));

execFileSync(process.execPath, ['--experimental-sea-config', fileURLToPath(config)], { stdio: 'inherit' });
copyFileSync(process.execPath, executable);
execFileSync(process.execPath, [
  fileURLToPath(postject),
  fileURLToPath(executable),
  'NODE_SEA_BLOB',
  fileURLToPath(blob),
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'
], { stdio: 'inherit' });
rmSync(bundle);
rmSync(config);
rmSync(blob);
console.log('Built dist/Discord-Quest-Local.exe');
