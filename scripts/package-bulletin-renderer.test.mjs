import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {test} from 'node:test';

test('isolated renderer bundle preserves exact bytes and refuses existing output', {skip: !process.env.HHC_BULLETIN_TEMPLATE_DIR}, async () => {
  const temporary = await mkdtemp(join(tmpdir(),'hhc-renderer-bundle-'));
  const target = join(temporary,'new-parent','bundle');
  const args = ['scripts/package-bulletin-renderer.mjs',target,resolve(process.env.HHC_BULLETIN_TEMPLATE_DIR)];
  try {
    execFileSync(process.execPath,args,{stdio:'pipe'});
    for (const file of ['packages/ui/dist/bulletin-reader/artifact.js','packages/ui/dist/bulletin-reader/paper.css','scripts/measure-bulletin-layout.mjs','packages/ui/dist/bulletin-reader/v3/artifact.js','scripts/measure-bulletin-layout-v3.mjs','packages/ui/dist/bulletin-reader/v4/artifact.js','scripts/measure-bulletin-layout-v4.mjs','scripts/verify-bulletin-renderer-v4.mjs','packages/ui/dist/bulletin-reader/v5/artifact.js','scripts/measure-bulletin-layout-v5.mjs','scripts/verify-bulletin-renderer-v5.mjs']) {
      assert.deepEqual(await readFile(join(target,file)),await readFile(file));
    }
    for (const file of ['packages/ui/dist/bulletin-reader/v6/artifact.js', 'packages/ui/dist/bulletin-reader/v6/fixed.js', 'scripts/measure-bulletin-layout-v6.mjs', 'scripts/verify-bulletin-renderer-v6.mjs']) {
      assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    }
    const manifest = JSON.parse(await readFile(join(target,'package.json'),'utf8'));
    const v7Assets = JSON.parse(await readFile('packages/ui/src/bulletin-reader/v7/template-assets.json', 'utf8'));
    const bold = v7Assets.find(asset => asset.roles?.includes('emphasis'));
    assert.deepEqual(await readFile(join(target, 'assets', bold.url.split('/').at(-1))), await readFile(join(process.env.HHC_BULLETIN_TEMPLATE_DIR, bold.url.split('/').at(-1))));
    for (const file of ['packages/ui/dist/bulletin-reader/v7/artifact.js', 'packages/ui/dist/bulletin-reader/v7/fonts.js', 'packages/ui/dist/bulletin-reader/v7/paper.css', 'packages/ui/src/bulletin-reader/v7/template-assets.json', 'packages/ui/src/bulletin-reader/v7/font-coverage.json', 'scripts/measure-bulletin-layout-v7.mjs', 'scripts/verify-bulletin-renderer-v7.mjs']) {
      assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    }
    for (const file of ['packages/ui/dist/bulletin-reader/v8/artifact.js', 'packages/ui/dist/bulletin-reader/v8/BulletinDocumentRenderer.js', 'scripts/measure-bulletin-layout-v8.mjs', 'scripts/verify-bulletin-renderer-v8.mjs']) {
      assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    }
    for (const file of ['packages/ui/dist/bulletin-reader/v9/artifact.js', 'packages/ui/dist/bulletin-reader/v9/BulletinDocumentRenderer.js', 'packages/ui/dist/bulletin-reader/v9/fixed.js', 'scripts/measure-bulletin-layout-v9-base.mjs', 'scripts/measure-bulletin-layout-v9.mjs', 'scripts/verify-bulletin-renderer-v9.mjs']) {
      assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    }
    for (const file of ['packages/ui/dist/bulletin-reader/v10/artifact.js', 'packages/ui/dist/bulletin-reader/v10/BulletinDocumentRenderer.js', 'scripts/measure-bulletin-layout-v10.mjs', 'scripts/compose-dense-cover-v10.mjs', 'scripts/verify-bulletin-renderer-v10.mjs']) {
      assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    }
    for (const file of ['packages/ui/dist/bulletin-reader/v11/artifact.js', 'packages/ui/dist/bulletin-reader/v11/BulletinDocumentRenderer.js', 'packages/ui/dist/bulletin-reader/v11/illustrations.js', 'scripts/measure-bulletin-layout-v11.mjs', 'scripts/compose-body-v11.mjs', 'scripts/verify-bulletin-renderer-v11.mjs']) assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    for (const file of ['packages/ui/dist/bulletin-reader/v12/artifact.js', 'packages/ui/dist/bulletin-reader/v12/BulletinDocumentRenderer.js', 'scripts/measure-bulletin-layout-v12.mjs', 'scripts/verify-bulletin-renderer-v12.mjs']) assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    for (const file of ['packages/ui/dist/bulletin-reader/v13/artifact.js', 'packages/ui/dist/bulletin-reader/v13/BulletinDocumentRenderer.js', 'packages/ui/dist/bulletin-reader/v13/presentation.js', 'scripts/measure-bulletin-layout-v13.mjs', 'scripts/verify-bulletin-renderer-v13.mjs']) assert.deepEqual(await readFile(join(target, file)), await readFile(file));
    assert.equal(manifest.dependencies.react,'19.2.7');
    assert.equal(manifest.devDependencies.playwright,'1.63.0');
    const assets=JSON.parse(await readFile('packages/ui/src/bulletin-reader/template-assets.json','utf8'));
    for (const license of new Set(assets.map(asset=>asset.licenseUrl).filter(Boolean))) {
      assert.deepEqual(await readFile(join(target,'assets',license.split('/').at(-1))),await readFile(join(process.env.HHC_BULLETIN_TEMPLATE_DIR,license.split('/').at(-1))));
    }
    assert.throws(()=>execFileSync(process.execPath,args,{stdio:'pipe'}));
    assert.deepEqual(await readFile(join(target,'packages/ui/dist/bulletin-reader/artifact.js')),await readFile('packages/ui/dist/bulletin-reader/artifact.js'));
  } finally {await rm(temporary,{recursive:true,force:true});}
});
