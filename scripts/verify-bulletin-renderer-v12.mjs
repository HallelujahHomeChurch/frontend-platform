import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const baseIndex = process.argv.indexOf('--base-ref');
const baseRef = baseIndex === -1 ? undefined : process.argv[baseIndex + 1];
if (baseRef !== undefined) assert.match(baseRef, /^[A-Za-z0-9_./-]+$/);
execFileSync(process.execPath, ['scripts/verify-bulletin-renderer-v11.mjs', ...(baseRef ? ['--base-ref', baseRef] : [])], {cwd: root, stdio: 'pipe'});

const artifact = 'packages/ui/src/bulletin-reader/v12/artifact.ts';
const renderer = 'packages/ui/src/bulletin-reader/v12/BulletinDocumentRenderer.tsx';
const runner = 'scripts/measure-bulletin-layout-v12.mjs';
const files = ['packages/ui/src/bulletin-reader/v11/artifact.ts', 'packages/ui/dist/bulletin-reader/v12/BulletinDocumentRenderer.js', runner];
const hash = createHash('sha256');
for (const file of files) hash.update(file).update('\0').update(await readFile(resolve(root, file))).update('\0');
const expected = hash.digest('hex');
const contents = `// Generated from V12 source line composition and the verified immutable V11 renderer.\nexport const BULLETIN_RENDERER_V12_DIGEST = '${expected}';\n`;
if (process.argv.includes('--write')) await writeFile(resolve(root, artifact), contents);
else assert.equal(await readFile(resolve(root, artifact), 'utf8'), contents, 'Referenced V12 renderer is immutable');
if (baseRef && execFileSync('git', ['ls-tree', '--name-only', baseRef, artifact], {cwd: root, encoding: 'utf8'}).trim()) {
  for (const file of [artifact, renderer, runner]) {
    assert.deepEqual(await readFile(resolve(root, file)), execFileSync('git', ['show', `${baseRef}:${file}`], {cwd: root}), `Referenced V12 renderer is immutable: ${file}`);
  }
}
console.log(`Bulletin renderer V12: ${expected}`);
