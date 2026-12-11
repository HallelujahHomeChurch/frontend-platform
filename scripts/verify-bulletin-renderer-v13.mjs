import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const baseIndex = process.argv.indexOf('--base-ref');
const baseRef = baseIndex === -1 ? undefined : process.argv[baseIndex + 1];
if (baseRef !== undefined) assert.match(baseRef, /^[A-Za-z0-9_./-]+$/);
execFileSync(process.execPath, ['scripts/verify-bulletin-renderer-v12.mjs', ...(baseRef ? ['--base-ref', baseRef] : [])], {cwd: root, stdio: 'pipe'});

const artifact = 'packages/ui/src/bulletin-reader/v13/artifact.ts';
const presentation = 'packages/ui/src/bulletin-reader/v13/presentation.ts';
const renderer = 'packages/ui/src/bulletin-reader/v13/BulletinDocumentRenderer.tsx';
const runner = 'scripts/measure-bulletin-layout-v13.mjs';
const files = ['packages/ui/src/bulletin-reader/v12/artifact.ts', 'packages/ui/dist/bulletin-reader/v13/BulletinDocumentRenderer.js', 'packages/ui/dist/bulletin-reader/v13/presentation.js', runner];
const hash = createHash('sha256');
for (const file of files) hash.update(file).update('\0').update(await readFile(resolve(root, file))).update('\0');
const expected = hash.digest('hex');
const contents = `// Generated from V13 topic and scripture presentation and the verified immutable V12 renderer.\nexport const BULLETIN_RENDERER_V13_DIGEST = '${expected}';\n`;
if (process.argv.includes('--write')) await writeFile(resolve(root, artifact), contents);
else assert.equal(await readFile(resolve(root, artifact), 'utf8'), contents, 'Referenced V13 renderer is immutable');
if (baseRef && execFileSync('git', ['ls-tree', '--name-only', baseRef, artifact], {cwd: root, encoding: 'utf8'}).trim()) {
  for (const file of [artifact, renderer, presentation, runner]) {
    assert.deepEqual(await readFile(resolve(root, file)), execFileSync('git', ['show', `${baseRef}:${file}`], {cwd: root}), `Referenced V13 renderer is immutable: ${file}`);
  }
}
console.log(`Bulletin renderer V13: ${expected}`);
