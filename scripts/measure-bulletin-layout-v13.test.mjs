import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {composeBulletinLayout, measureBulletinLayout} from './measure-bulletin-layout-v13.mjs';
import {BULLETIN_RENDERER_V13_DIGEST as digest} from '../packages/ui/dist/bulletin-reader/v13/artifact.js';

const assetsDirectory = process.env.HHC_BULLETIN_TEMPLATE_DIR;
assert.ok(assetsDirectory, 'native acceptance requires immutable fonts');
const catalog = JSON.parse(await readFile(new URL('../packages/ui/src/bulletin-reader/v7/template-assets.json', import.meta.url)));
const assets = catalog.filter(asset => asset.kind === 'font').map(({url, sha256, roles}) => ({url, sha256, kind: 'font', fontRole: roles[0]}));

function fixture(text, scriptureQuote, sourceLine = true) {
  const style = {fontSize: 14, lineHeight: 18, indent: 0, firstLineIndent: 0, spaceBefore: 0, spaceAfter: 0};
  const block = {id: 'quote', scriptureQuote, style, sentences: [{id: 'sentence', spans: [{text, fontRole: 'emphasis'}]}]};
  const document = {
    schemaVersion: '1', contentLocale: 'zh-Hant', templateVersion: 'v1', sourcePageCount: 1,
    templateSnapshot: {version: 1, visionMission: '福音', visionFellowship: '同行', visionCommitment: '愛'},
    pages: [{id: 'page', width: 595.32, height: 841.92}],
    components: [{id: 'article', type: 'backSummary', items: [{id: 'item', blocks: [block]}]}],
    layoutManifest: {templateVersion: 'v1', rendererVersion: 'v13', rendererArtifactSha256: digest, assets,
      pages: [{pageId: 'page', slots: [{id: 'slot', componentId: 'article', blockId: 'quote', sourceLine,
        box: {x: .1, y: .2, width: .8, height: .04}, fragments: [{sentenceId: 'sentence', start: 0, end: Array.from(text).length}]}]}]},
  };
  return input({canonicalMetadata: {title: '測試', subtitle: '', issueNumber: 1, date: '2026-12-11'}, document});
}

function input(submission) {
  const submissionJSON = JSON.stringify(submission);
  return {submissionJSON, expectedContentHash: createHash('sha256').update(submissionJSON).digest('hex'), assetsDirectory};
}

test('source and reflowed scripture preserve emphasis and use the scripture face for coverage', async () => {
  // 为 is present in the pinned Scripture face but absent from traditional Serif Bold.
  for (const sourceLine of [true, false]) {
    const result = await composeBulletinLayout(fixture('为', true, sourceLine));
    assert.deepEqual(result.measurement.overflow, []);
    assert.equal(result.measurement.rendererArtifactSha256, digest);
    const {document} = JSON.parse(result.submissionJSON);
    assert.deepEqual(document.components[0].items[0].blocks[0].sentences[0].spans, [{text: '为', fontRole: 'emphasis'}]);
  }
  await assert.rejects(measureBulletinLayout(fixture('为', false)), /missing_glyph/);
});

test('rejects scripture glyphs that exist only in the emphasis font', async () => {
  await assert.rejects(measureBulletinLayout(fixture('龦', true)), /missing_glyph/);
});

test('weekly verse body and reference spans validate against the scripture face', async () => {
  const submission = JSON.parse(fixture('龦', false).submissionJSON);
  const block = submission.document.components[0].items[0].blocks[0];
  submission.document.components = [{id: 'article', type: 'cover', cover: {
    welcome: [], worship: [], work: [], wordQuestions: [], weeklyVerses: [block],
  }}];
  for (const role of ['body', 'reference']) {
    block.sentences[0].spans[0].fontRole = role;
    await assert.rejects(measureBulletinLayout(input(submission)), /missing_glyph/);
  }
});
