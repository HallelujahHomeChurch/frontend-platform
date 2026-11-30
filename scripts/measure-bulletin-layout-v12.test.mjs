import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {composeBulletinLayout, measureBulletinLayout} from './measure-bulletin-layout-v12.mjs';
import {BULLETIN_RENDERER_V12_DIGEST as digest} from '../packages/ui/dist/bulletin-reader/v12/artifact.js';

const assetsDirectory = process.env.HHC_BULLETIN_TEMPLATE_DIR;
assert.ok(assetsDirectory, 'native acceptance requires immutable fonts');
const hash = text => createHash('sha256').update(text).digest('hex');
const style = {fontSize: 13, lineHeight: 20, indent: 0, firstLineIndent: 1, spaceBefore: 0, spaceAfter: 0};
const line = (x, y, right) => ({x: x/595.32, y: y/841.92, width: (right-x)/595.32, height: 13/841.92});

async function fixture() {
  const assets = JSON.parse(await readFile(new URL('../packages/ui/src/bulletin-reader/v7/template-assets.json', import.meta.url))).filter(a => a.kind === 'font').map(a => ({url: a.url, sha256: a.sha256, kind: 'font', fontRole: a.roles[0]}));
  const block = (id, text) => ({id, style: {...style}, sentences: [{id: `${id}-text`, spans: [{text, fontRole: 'body'}]}]});
  const hymns = Array.from({length: 5}, (_, i) => ({id: `hymn-${i}`, number: block(`number-${i}`, `${i+1}.`), title: block(`title-${i}`, '合成的歌'), sourceLabel: block(`book-${i}`, '(歌28)'), sections: [{id: `verse-${i}`, kind: 'verse', lines: [block(`lyric-${i}`, '一起唱歌再唱一行')]}]}));
  const slots = [];
  for (const [i, hymn] of hymns.entries()) {
    const left = i < 2 ? 75 : 332.5;
    const top = i < 2 ? 246.5 + i*180 : 245.3 + (i-2)*150;
    const right = i < 2 ? 292 : 553;
    for (const [index, entry] of [hymn.number, hymn.title, hymn.sourceLabel].entries()) {
      const offsets = [0, 20, 85];
      const x = left+offsets[index];
      slots.push({id: `${entry.id}-line`, componentId: 'songs', blockId: entry.id, sourceLine: true, box: line(x, top, right), fragments: [{sentenceId: entry.sentences[0].id, start: 0, end: Array.from(entry.sentences[0].spans[0].text).length}]});
    }
    const lyric = hymn.sections[0].lines[0];
    for (const [row, start, end] of [[0,0,4],[1,4,8]]) {
      slots.push({id: `${lyric.id}-line-${row}`, componentId: 'songs', blockId: lyric.id, sourceLine: true, ...(row ? {continuationOf: `${lyric.id}-line-0`} : {}),
        box: line(left + 12*row, top+14+14*row, right), fragments: [{sentenceId: lyric.sentences[0].id, start, end}]});
    }
  }
  return {canonicalMetadata: {title: '測試', subtitle: '', issueNumber: 1, date: '2026-11-30'}, document: {
    schemaVersion: '1', contentLocale: 'zh-Hant', templateVersion: 'v1', sourcePageCount: 1,
    templateSnapshot: {version: 1, visionMission: '福音', visionFellowship: '同行', visionCommitment: '愛'},
    pages: [{id: 'songs-page', width: 595.32, height: 841.92}], components: [{id: 'songs', type: 'hymnLyrics', hymnLyrics: {hymns}}],
    layoutManifest: {templateVersion: 'v1', rendererVersion: 'v12', rendererArtifactSha256: digest, assets, pages: [{pageId: 'songs-page', slots}]},
  }};
}
const input = submission => {
  const submissionJSON = JSON.stringify(submission);
  return {submissionJSON, expectedContentHash: hash(submissionJSON), assetsDirectory};
};

test('preserves all five heading rows and both columns, with one exact fragment per lyric line', async () => {
  const source = await fixture();
  const result = await composeBulletinLayout(input(source));
  assert.deepEqual(JSON.parse(result.submissionJSON).document, source.document);
  assert.equal(result.measurement.rendererArtifactSha256, digest);
  const measured = new Map(result.measurement.pages[0].slots.map(slot => [slot.slotId, slot]));
  const ink = id => measured.get(id).fragments[0].lines[0];
  for (let i=0; i<5; i++) {
    const heading = ['number', 'title', 'book'].map(id => ink(`${id}-${i}-line`));
    assert.ok(heading.every(part => Math.abs(part.y - heading[0].y) < .1));
    const a = ink(`lyric-${i}-line-0`), b = ink(`lyric-${i}-line-1`);
    assert.ok(Math.abs(b.y-a.y-14) < .1);
    assert.ok(Math.abs(b.x-a.x-12) < .1);
    assert.ok(a.x < 300 === (i < 2));
    assert.deepEqual(measured.get(`lyric-${i}-line-1`).fragments.map(({sentenceId,start,end})=>({sentenceId,start,end})), [{sentenceId: `lyric-${i}-text`, start: 4, end: 8}]);
  }
});

test('reports a source line that no longer fits without losing its text', async () => {
  const source = await fixture();
  source.document.layoutManifest.pages[0].slots.find(s=>s.id==='lyric-0-line-0').box.width = 15/595.32;
  const measured = await measureBulletinLayout(input(source));
  assert.ok(measured.overflow.some(issue=>issue.slotId==='lyric-0-line-0'));
  await assert.rejects(composeBulletinLayout(input(source)), /page_requires_edit/);
});

test('reflows an edited page locally when a retained source line shares its page', async () => {
  const source = await fixture();
  const document = source.document;
  const page = document.layoutManifest.pages[0];
  // Keep one short lyric line positioned on each page. An authored block
  // borrows a temporary box that overlaps the first page's source line.
  const [hymn] = document.components[0].hymnLyrics.hymns;
  const lyric = hymn.sections[0].lines[0];
  delete hymn.number;
  delete hymn.sourceLabel;
  document.components[0].hymnLyrics.hymns = [hymn];
  const first = page.slots.find(slot => slot.blockId === lyric.id && slot.fragments[0].start === 0);
  const second = page.slots.find(slot => slot.blockId === lyric.id && slot.fragments[0].start === 4);
  page.slots = [first, {...first, id: 'edited-title', blockId: hymn.title.id, sourceLine: undefined,
    fragments: [{sentenceId: hymn.title.sentences[0].id, start: 0, end: 4}]}];
  document.pages.push({...document.pages[0], id: 'another-page'});
  document.layoutManifest.pages.push({pageId: 'another-page', slots: [second]});
  const result = await composeBulletinLayout(input(source));
  const saved = JSON.parse(result.submissionJSON).document;
  assert.deepEqual(result.measurement.overflow, []);
  assert.deepEqual(saved.layoutManifest.pages[1], document.layoutManifest.pages[1]);
  assert.deepEqual(saved.layoutManifest.pages[0].slots.map(slot=>slot.fragments), page.slots.map(slot=>slot.fragments));
});
