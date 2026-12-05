import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it} from 'vitest';
import * as UI from '../index.js';

it('renders score lines at source coordinates with stable scalar ranges and a continuous mobile paragraph', () => {
  const sentence = {id: 'lyric', spans: [{text: '再唱𠮷', fontRole: 'body' as const}, {text: '再唱', fontRole: 'emphasis' as const}]};
  const style = {fontSize: 13, lineHeight: 28, indent: 0, firstLineIndent: 1, spaceBefore: 0, spaceAfter: 0};
  const track = {id: 'lyric-block', style, sentences: [sentence]};
  const document: UI.BulletinRenderableDocument = {
    schemaVersion: '1', templateVersion: 'v1', contentLocale: 'zh-Hant', sourcePageCount: 4,
    templateSnapshot: {version: 1, visionMission: '福音', visionFellowship: '同行', visionCommitment: '愛'},
    components: [{id: 'songs', type: 'hymnLyrics', hymnLyrics: {hymns: [{id: 'song', title: {id: 'title', style, sentences: [{id: 'title-text', spans: [{text: '詩歌', fontRole: 'body'}]}]}, sections: [{id: 'verse', kind: 'verse', lines: [track]}]}]}}],
    pages: [{id: 'songs-page', width: 595.32, height: 841.92}],
    layoutManifest: {templateVersion: 'v1', rendererVersion: 'v12', rendererArtifactSha256: UI.BULLETIN_RENDERER_V12_DIGEST, assets: [], pages: [{
      pageId: 'songs-page',
      slots: [
        {id: 'line-1', componentId: 'songs', blockId: 'lyric-block', sourceLine: true, box: {x: .5585, y: .372, width: .35, height: .016}, fragments: [{sentenceId: 'lyric', start: 0, end: 3}]},
        {id: 'line-2', componentId: 'songs', blockId: 'lyric-block', sourceLine: true, continuationOf: 'line-1', box: {x: .5785, y: .389, width: .33, height: .016}, fragments: [{sentenceId: 'lyric', start: 3, end: 5}]},
      ],
    }]},
  };
  expect(UI.bulletinPaperPresentation(document)).toEqual(document.layoutManifest);
  const paper = renderToStaticMarkup(<UI.BulletinDocumentRenderer document={document} mode="paper"/>);
  expect(paper).toContain('data-bulletin-renderer="v12"');
  expect(paper).toContain('white-space:pre');
  expect(paper).toContain('left:55.85%');
  expect(paper).toContain('data-sentence-id="lyric" data-fragment-start="0" data-fragment-end="3"');
  expect(paper).toContain('data-sentence-id="lyric" data-fragment-start="3" data-fragment-end="5"');
  const ebook = renderToStaticMarkup(<UI.BulletinEbook document={document} chapter="worship"/>);
  expect(ebook).toMatch(/再唱𠮷<\/span><span[^>]*><br\/>再唱/);
  expect(ebook).toContain('data-sentence-id="lyric" data-fragment-start="0" data-fragment-end="5"');
  const mobile = renderToStaticMarkup(<UI.BulletinDocumentRenderer document={document} mode="mobile"/>);
  expect(mobile).toContain('data-sentence-id="lyric" data-fragment-start="0" data-fragment-end="5"');
  expect(mobile).not.toContain('white-space:pre');
});
