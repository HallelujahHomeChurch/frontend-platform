import {render, cleanup, fireEvent} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import * as UI from '../index.js';

afterEach(cleanup);
it('exposes sentence tap targets without mutating stored anchors or partial highlights', () => {
  const document=fixture(),original=structuredClone(document);
  const metadata={title:'主題',subtitle:'',date:'2026-09-27',issueNumber:1740};
  const {container,rerender}=render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={metadata} selectable sentenceState={{'s-welcome':{selected:true}}}/>);
  const sentence=container.querySelector('[data-sentence-id="s-welcome"]')!;
  expect(sentence).toHaveAttribute('role','button');expect(sentence).toHaveAttribute('tabindex','0');expect(sentence).toHaveAttribute('aria-pressed','true');
  expect(sentence).toHaveAttribute('data-fragment-end','7');expect(document).toEqual(original);
  rerender(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={metadata}/>);
  expect(sentence).not.toHaveAttribute('role');expect(sentence).not.toHaveAttribute('tabindex');
});
const style = {fontSize: 16, lineHeight: 24, indent: 0, firstLineIndent: 2, spaceBefore: 0, spaceAfter: 0};
const block = (id: string, text = id): UI.BulletinBlock => ({id, style, sentences: [{id: `s-${id}`, spans: [{text, fontRole: 'scripture'}]}]});
function fixture(): UI.BulletinRenderableDocument {
  return {schemaVersion: '1', templateVersion: 'v1', contentLocale: 'zh-Hant', sourcePageCount: 4, pages: [],
    layoutManifest: {templateVersion: 'v1', rendererVersion: 'v1', rendererArtifactSha256: UI.BULLETIN_RENDERER_V1_DIGEST, assets: [], pages: [{pageId: 'p0', slots: [], fixedSlots: ['title', 'issueNumber', 'visionMission', 'pastor', 'masthead'].map(element => ({id: element, element: element as 'title', style, box: {x: 0, y: 0, width: 1, height: .1}}))}]},
    components: [
      {id: 'cover', type: 'cover', cover: {welcome: [block('welcome')], worship: [], work: [], wordQuestions: [], weeklyVerses: [block('verse')]}},
      {id: 'body', type: 'bodySection', bodySection: {kind: 'sermon', title: block('title'), contributors: [{role: 'speaker', name: block('speaker')}], header: {lectureDate: block('date'), contributors: [{role: 'editor', name: block('editor')}]}, blocks: [block('body')]}},
      {id: 'songs', type: 'hymnLyrics', hymnLyrics: {hymns: ['a', 'b'].map(id => ({id, title: block(`song-${id}`), sections: [{id, kind: 'verse', lines: [block(`lyric-${id}`, '𠮷安。')]}]}))}},
      {id: 'back', type: 'backSummary', items: [{id: 'summary', blocks: [block('summary')]}]},
    ]};
}

it('groups all semantic parts into four chapters and resolves hidden anchors without changing source', () => {
  const document = fixture();
  expect(UI.bulletinChapters(document).map(chapter => [chapter.id, chapter.componentIds])).toEqual([['cover', ['cover']], ['body', ['body']], ['worship', ['songs']], ['back', ['back']]]);
  expect(UI.bulletinChapterForAnchor(document, {kind: 'sentence', id: 's-editor'})).toBe('body');
  expect(UI.bulletinChapterForAnchor(document, {kind: 'sentence', id: 'canonical-title'})).toBe('cover');
  expect(UI.bulletinChapterForAnchor(document, {kind: 'component', id: 'songs'})).toBe('worship');
  expect(UI.bulletinChapterForAnchor(document, {kind: 'sentence', id: 'missing'})).toBeUndefined();
  expect(UI.bulletinMobileDetails(document).sentenceIds.has('s-editor')).toBe(true);
  expect(UI.bulletinMobileDetails(document).sentenceIds.has('s-speaker')).toBe(false);
});

it('renders only the requested chapter, hides cover details and uses colon-free headings', () => {
  const {container} = render(<UI.BulletinEbook document={fixture()} chapter="cover" canonicalMetadata={{title: '主題', subtitle: '', date: '2026-09-27', issueNumber: 1740}}/>);
  expect(container.querySelector('[data-fixed-element="pastor"]')).toBeNull();
  expect(container.querySelector('[data-fixed-element="masthead"]')).toBeNull();
  expect(container.querySelector('[data-fixed-element="issueNumber"]')).toHaveTextContent('1740');
  expect(container.querySelector('[data-fixed-element="welcomeLabel"]')).toHaveTextContent(/^一、Welcome$/);
  expect(container.querySelector('[data-sentence-id="s-body"]')).toBeNull();
});

it.each([['v6', 'zh-Hant'], ['v6', 'zh-Hans'], ['v7', 'zh-Hant'], ['v7', 'zh-Hans'], ['v8', 'zh-Hant'], ['v8', 'zh-Hans']] as const)('reflows %s historical %s rows without restoring hidden details or changing anchors', (rendererVersion, contentLocale) => {
  const document = fixture();
  document.contentLocale = contentLocale;
  document.templateVersion = contentLocale === 'zh-Hans' ? 'v2' : 'v1';
  const exports = UI as typeof UI & {BULLETIN_RENDERER_V6_DIGEST: string; BULLETIN_RENDERER_V7_DIGEST: string; BULLETIN_RENDERER_V8_DIGEST: string};
  Object.assign(document.layoutManifest, {templateVersion: document.templateVersion, rendererVersion, rendererArtifactSha256: rendererVersion === 'v8' ? exports.BULLETIN_RENDERER_V8_DIGEST : rendererVersion === 'v7' ? exports.BULLETIN_RENDERER_V7_DIGEST : exports.BULLETIN_RENDERER_V6_DIGEST});
  const elements = ['historicalVision', 'historicalGospelGoals', 'historicalActions', 'historicalCommitment'];
  document.layoutManifest.pages[0].fixedSlots!.push(...elements.map(element => ({id: element, element: element as 'visionMission', style, box: {x: .4, y: .14, width: .5, height: .02}})));
  const original = structuredClone(document);
  const {container, rerender} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={{title: '主題', subtitle: '', date: '2026-09-27', issueNumber: 1740}}/>);
  expect(container.querySelector('[data-fixed-element="historicalGospelGoals"]')).toHaveTextContent(contentLocale === 'zh-Hans' ? '两个目标：福音为华人、华人为福音' : '兩個目標：福音為華人、華人為福音');
  elements.forEach(element => expect(container.querySelector(`[data-fixed-element="${element}"]`)).toBeTruthy());
  expect(container.querySelector('[data-fixed-element="pastor"]')).toBeNull();
  expect(container.querySelector('[data-fixed-element="masthead"]')).toBeNull();
  for (const [element, title] of [['welcomeLabel', '一、Welcome'], ['worshipLabel', '二、Worship'], ['workLabel', '三、Work'], ['wordLabel', '四、Word']]) expect(container.querySelector(`[data-fixed-element="${element}"]`)).toHaveTextContent(title);
  rerender(<UI.BulletinEbook document={document} chapter="worship"/>);
  expect(container.querySelector('[data-sentence-id="s-lyric-a"]')).toHaveAttribute('data-fragment-end', '3');
  expect(document).toEqual(original);
});

it('preserves article speaker next to boxed title and reveals production details on demand', () => {
  const document = fixture(); const original = JSON.stringify(document);
  const {container, rerender} = render(<UI.BulletinEbook document={document} chapter="body"/>);
  expect(container.querySelector('.hhc-ebook-body-heading')).toHaveTextContent('title～ speaker');
  expect(container.querySelector('.hhc-ebook-body-heading [data-block-id="title"]')).toBeTruthy();
  expect(container.querySelector('[data-sentence-id="s-editor"]')).toBeNull();
  expect(container.querySelector('.hhc-bulletin-mobile-header')).toBeNull();
  rerender(<UI.BulletinEbook document={document} chapter="body" showDetails/>);
  expect(container.querySelector('[data-sentence-id="s-editor"]')).toHaveTextContent('editor');
  expect(JSON.stringify(document)).toBe(original);
});

it('uses V7 pinned serif fallbacks in Simplified ebook spans without replacing rare characters', () => {
  const document = fixture();
  document.contentLocale = 'zh-Hans';
  document.templateVersion = 'v2';
  Object.assign(document.layoutManifest, {templateVersion: 'v2', rendererVersion: 'v7', rendererArtifactSha256: UI.BULLETIN_RENDERER_V7_DIGEST});
  const cover = document.components.find(component => component.type === 'cover');
  if (cover?.type !== 'cover') throw new Error('cover fixture missing');
  cover.cover.welcome[0].sentences[0].spans = [{text: '在𥚃面。', fontRole: 'body'}, {text: '保留重點', fontRole: 'emphasis'}];
  const original = structuredClone(document);
  const {container} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={{title: '信息', subtitle: '', date: '2026-01-01', issueNumber: 1700}}/>);
  const welcome = container.querySelector(`[data-block-id="${cover.cover.welcome[0].id}"]`)!;
  expect(welcome).toHaveTextContent('在𥚃面。保留重點');
  expect(welcome.querySelector('[data-font-role="body"]')).toHaveStyle({fontFamily: "'HHC Weekly Serif SC', 'HHC Weekly Serif'"});
  expect(welcome.querySelector('[data-font-role="emphasis"]')).toHaveStyle({fontFamily: "'HHC Weekly Serif SC', 'HHC Weekly Serif'"});
  expect(document).toEqual(original);
});

it('separates songs while retaining Unicode offsets and scripture font roles for annotations', () => {
  const {container} = render(<UI.BulletinEbook document={fixture()} chapter="worship"/>);
  expect(container.querySelectorAll('.hhc-ebook-song')).toHaveLength(2);
  expect(container.querySelector('[data-sentence-id="s-lyric-a"]')).toHaveAttribute('data-fragment-end', '3');
  expect(container.querySelector('[data-sentence-id="s-lyric-a"] [data-font-role="scripture"]')).toHaveTextContent('𠮷安。');
});

it('scales mixed font sizes relative to their block rather than the paper point size', () => {
  const document = fixture();
  const body = document.components.find(component => component.type === 'bodySection')!;
  body.bodySection.blocks[0].style.fontSize = 20;
  body.bodySection.blocks[0].sentences[0].spans[0].fontSize = 20;
  const {container} = render(<UI.BulletinEbook document={document} chapter="body"/>);
  expect(container.querySelector('[data-sentence-id="s-body"] [data-font-role]')).toHaveStyle({fontSize: '1em'});
});

it('omits the weekly verse heading only when the original cover has no verse', () => {
  const metadata = {title: '主題', subtitle: '', date: '2012-01-01', issueNumber: 971};
  const document = fixture();
  const {container, rerender} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={metadata}/>);
  expect(container.querySelectorAll('[data-fixed-element="verseLabel"]')).toHaveLength(1);
  expect(container.querySelector('[data-sentence-id="s-verse"]')).toBeInTheDocument();

  const archive = fixture();
  const historicalCover = archive.components[0];
  if (historicalCover.type !== 'cover') throw new Error('fixture');
  historicalCover.cover.weeklyVerses = [];
  rerender(<UI.BulletinEbook document={archive} chapter="cover" canonicalMetadata={metadata}/>);
  expect(container.querySelector('[data-fixed-element="verseLabel"]')).toBeNull();
  expect(container.querySelector('[data-fixed-element="wordLabel"]')).toBeInTheDocument();
  expect(container.querySelector('[data-sentence-id="s-welcome"]')).toBeInTheDocument();
});

it('normalizes weekly verse roles and removes mobile announcement emphasis without mutating source', () => {
  const document = fixture();
  const cover = document.components[0];
  if (cover.type !== 'cover') throw new Error('fixture');
  cover.cover.weeklyVerses[0].sentences[0].spans = [{text: '經文', fontRole: 'body'}, {text: '重點', fontRole: 'emphasis'}];
  for (const type of ['backSummary', 'announcements', 'victoriesAndPrayers'] as const) {
    const value = block(type);
    value.sentences[0].spans = [{text: '重點𠮷', fontRole: 'emphasis'}];
    document.components.push({id: type, type, items: [{id: type, blocks: [value]}]});
  }
  const original = JSON.stringify(document);
  const {container, rerender} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={{title: '主題', subtitle: '', date: '2026-09-27', issueNumber: 1740}}/>);
  expect(container.querySelector('[data-sentence-id="s-verse"] [data-font-role="scripture"]')).toHaveTextContent('經文');
  expect(container.querySelector('[data-sentence-id="s-verse"] [data-font-role="scripture"][data-scripture-emphasis]')).toHaveTextContent('重點');
  rerender(<UI.BulletinEbook document={document} chapter="back"/>);
  expect(container.querySelector('[data-sentence-id="s-backSummary"] [data-font-role="emphasis"]')).toHaveTextContent('重點𠮷');
  for (const id of ['announcements', 'victoriesAndPrayers']) {
    expect(container.querySelector(`[data-sentence-id="s-${id}"] [data-font-role="body"]`)).toHaveTextContent('重點𠮷');
    expect(container.querySelector(`[data-sentence-id="s-${id}"]`)).toHaveAttribute('data-fragment-end', '3');
  }
  expect(JSON.stringify(document)).toBe(original);
});

it.each([
  ['v1', 'zh-Hant', UI.BULLETIN_RENDERER_V1_DIGEST],
  ['v2', 'zh-Hans', UI.BULLETIN_RENDERER_V2_DIGEST],
  ...(['v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'] as const).flatMap(version => {
    const digests = {v3: UI.BULLETIN_RENDERER_V3_DIGEST, v4: UI.BULLETIN_RENDERER_V4_DIGEST, v5: UI.BULLETIN_RENDERER_V5_DIGEST, v6: UI.BULLETIN_RENDERER_V6_DIGEST, v7: UI.BULLETIN_RENDERER_V7_DIGEST, v8: UI.BULLETIN_RENDERER_V8_DIGEST, v9: UI.BULLETIN_RENDERER_V9_DIGEST, v10: UI.BULLETIN_RENDERER_V10_DIGEST};
    return (['zh-Hant', 'zh-Hans'] as const).map(locale => [version, locale, digests[version]] as const);
  }),
] as const)('retains %s %s ebook anchors, canonical text and font roles', (version, locale, digest) => {
  const document = fixture();
  document.contentLocale = locale;
  document.templateVersion = locale === 'zh-Hans' ? 'v2' : 'v1';
  Object.assign(document.layoutManifest, {templateVersion: document.templateVersion, rendererVersion: version, rendererArtifactSha256: digest});
  if (version === 'v9' || version === 'v10') document.templateSnapshot = {version: 1, visionMission: '福音同行', visionFellowship: '彼此成全', visionCommitment: '愛中服事'};
  const cover = document.components.find(component => component.type === 'cover');
  if (cover?.type !== 'cover') throw new Error('cover fixture missing');
  cover.cover.welcome[0].sentences[0].spans = [{text: 'wel', fontRole: 'body'}, {text: 'come', fontRole: 'emphasis'}];
  const before = structuredClone(document);
  const {container} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={{title: '主題😀', subtitle: '', date: '2026-10-13', issueNumber: 1739}}/>);
  expect(container.querySelector('[data-sentence-id="canonical-title"]')).toHaveTextContent('主題😀');
  expect(container.querySelector('[data-sentence-id="s-welcome"]')).toHaveAttribute('data-fragment-end', '7');
  const span = container.querySelector('[data-sentence-id="s-welcome"] [data-font-role="body"]') as HTMLElement;
  expect(span).not.toBeNull();
  expect(span).toHaveStyle({fontFamily: ['v7', 'v8', 'v9', 'v10'].includes(version) && locale === 'zh-Hans' ? "'HHC Weekly Serif SC', 'HHC Weekly Serif'" : ''});
  expect(container.querySelector('[data-sentence-id="s-welcome"] [data-font-role="emphasis"]')).toHaveStyle({fontFamily: ['v7', 'v8', 'v9', 'v10'].includes(version) ? (locale === 'zh-Hans' ? "'HHC Weekly Serif SC', 'HHC Weekly Serif'" : "'HHC Weekly Serif'") : ''});
  if (version === 'v9' || version === 'v10') expect(container.querySelector('[data-fixed-element="visionMission"]')).toHaveTextContent('福音同行');
  expect(document).toEqual(before);
});

it('renders a verified internal topic and a physical page break without changing selection targets', () => {
  const document = {...fixture(), topicBlockIds: ['body'], pdfPageStarts: {'s-body': 3}};
  const {container} = render(<UI.BulletinEbook document={document} chapter="body" selectable/>);
  const heading = container.querySelector('h3[data-framed-topic]');
  expect(heading).toHaveTextContent('body');
  expect(heading?.previousElementSibling).toHaveAccessibleName('PDF 第 3 頁');
  expect(heading?.querySelector('[data-sentence-id="s-body"]')).toHaveAttribute('data-fragment-end','4');
});

it('orders canonical metadata and fills the cover mission section when paper slots are absent', () => {
  const document = fixture();
  document.layoutManifest.pages[0].fixedSlots = [];
  const {container} = render(<UI.BulletinEbook document={document} chapter="cover" canonicalMetadata={{title: '主標', subtitle: '副標', date: '2026-11-28', issueNumber: 1750}}/>);
  expect(Array.from(container.querySelectorAll('header [data-fixed-element]'), node => node.getAttribute('data-fixed-element'))).toEqual([
    'title', 'subtitle', 'issueNumber', 'date', 'visionMission', 'visionFellowship', 'visionCommitment',
  ]);
  expect(container.querySelector('.hhc-ebook-issue-date')?.children).toHaveLength(2);
  expect(container.querySelector('.hhc-ebook-divider > [data-fixed-element="verseLabel"]')).toBeTruthy();
});

it('shows PDF transitions only between interior pages, including within a paragraph', () => {
  const document = {...fixture(), pdfPageStarts: {'s-title': 2, 'next-page': 3, 's-welcome': 1, 's-song-b': 4, 's-summary': 5}};
  const body = document.components.find(component => component.type === 'bodySection')!;
  body.bodySection.blocks[0].sentences.push({id: 'next-page', spans: [{text: '下一頁', fontRole: 'body'}]});
  const metadata = {title: '主題', subtitle: '', date: '2026-11-28', issueNumber: 1750};
  const {container, rerender} = render(<UI.BulletinEbook document={document} chapter="body"/>);
  expect(container.querySelectorAll('[role="separator"]')).toHaveLength(1);
  expect(container.querySelector('[data-sentence-id="next-page"]')?.previousElementSibling).toHaveAccessibleName('PDF 第 3 頁');
  for (const chapter of ['cover', 'worship', 'back'] as const) {
    rerender(<UI.BulletinEbook document={document} chapter={chapter} canonicalMetadata={metadata}/>);
    expect(container.querySelector('[role="separator"]')).toBeNull();
  }
});

it('keeps a coverless edition limited to its existing first-page header slots', () => {
  const document = fixture();
  document.components = document.components.filter(component => component.type === 'backSummary');
  document.layoutManifest.pages[0].fixedSlots = [];
  const {container} = render(<UI.BulletinEbook document={document} chapter="back" canonicalMetadata={{title: '主題', subtitle: '', date: '2026-11-28', issueNumber: 1750}}/>);
  expect(container.querySelector('header')).toBeNull();
  expect(container.querySelector('[data-sentence-id="s-summary"]')).toBeTruthy();
});

it('keeps mixed sermon text distinct from scripture emphasis in the reflow reader', () => {
  const document = fixture();
  const body = document.components[1];
  if (body.type !== 'bodySection') throw new Error('fixture');
  const mixed = block('mixed');
  mixed.sentences[0].spans = [{text: '講解', fontRole: 'body'}, {text: '經文', fontRole: 'scripture'}, {text: '重點', fontRole: 'emphasis'}];
  const quote = block('quote');
  quote.sentences[0].spans.push({text: '重點', fontRole: 'emphasis'});
  body.bodySection.blocks.push(mixed, quote);
  const {container} = render(<UI.BulletinEbook document={document} chapter="body"/>);
  expect(container.querySelector('[data-block-id="mixed"] [data-font-role="emphasis"]')).toHaveTextContent('重點');
  expect(container.querySelector('[data-block-id="quote"] [data-scripture-emphasis]')).toHaveTextContent('重點');
});

it.each(['zh-Hant', 'zh-Hans'] as const)('preserves %s paper selection while framing only verified topic text and styling scripture emphasis', locale => {
  const document: UI.BulletinRenderableDocument & {topicBlockIds?: string[]} = fixture();
  const cover = document.components[0], body = document.components[1];
  if (cover.type !== 'cover' || body.type !== 'bodySection') throw new Error('fixture');
  const topic = block('topic', '篇內小標');
  const box = {x: .1, y: .2, width: .75, height: .04};
  topic.sentences[0].source = {page: 1, box, framedTopic: true};
  topic.sentences.push({id: 's-topic-tail', spans: [{text: '續', fontRole: 'emphasis'}]});
  const quote = block('quote');
  quote.scriptureQuote = true;
  quote.sentences[0].spans = [{text: '引文', fontRole: 'emphasis'}];
  const prose = block('prose');
  prose.sentences[0].spans = [{text: '講章', fontRole: 'emphasis'}];
  body.bodySection.blocks = [topic, quote, prose];
  const verse = cover.cover.weeklyVerses[0];
  verse.sentences[0].spans = [{text: '我若不信', fontRole: 'body'}, {text: '恩惠', fontRole: 'emphasis'}, {text: '（詩）', fontRole: 'reference'}];
  const templateVersion = locale === 'zh-Hans' ? 'v2' : 'v1';
  document.contentLocale = locale;
  document.templateVersion = templateVersion;
  document.templateSnapshot = {version: 1, visionMission: '福音', visionFellowship: '同行', visionCommitment: '愛'};
  document.pages = [{id: 'p0', width: 595, height: 842}];
  document.layoutManifest = {templateVersion, rendererVersion: 'v12', rendererArtifactSha256: UI.BULLETIN_RENDERER_V12_DIGEST, assets: [], pages: [{
    pageId: 'p0', slots: [verse, body.bodySection.title, topic, quote, prose].map((entry, index) => ({
      id: 'slot-' + entry.id, componentId: entry === verse ? cover.id : body.id, blockId: entry.id, box: {...box, y: index * .1},
      fragments: entry.sentences.map(sentence => ({sentenceId: sentence.id, start: 0, end: sentence.spans.reduce((sum, span) => sum + Array.from(span.text).length, 0)})),
    })),
  }]};
  const onSentenceActivate = vi.fn();
  const paper = () => <UI.BulletinDocumentRenderer document={document} mode="paper" onSentenceActivate={onSentenceActivate}/>;
  const {container, rerender} = render(paper());
  expect(container.querySelector('[data-framed-topic]')).toBeNull();
  expect(container.querySelector('[data-slot-id="slot-verse"] [data-font-role="emphasis"]')).toHaveTextContent('恩惠');

  document.layoutManifest.rendererVersion = 'v13';
  document.layoutManifest.rendererArtifactSha256 = UI.BULLETIN_RENDERER_V13_DIGEST;
  rerender(paper());
  const frame = () => container.querySelector('[data-slot-id="slot-topic"] > span[data-framed-topic]');
  expect(frame()).toHaveTextContent(/^篇內小標續$/);
  expect(container.querySelectorAll('[data-framed-topic]')).toHaveLength(1);
  expect(container.querySelector('[data-slot-id="slot-title"]')).toHaveAttribute('data-body-title', 'true');
  expect(container.querySelector('[data-slot-id="slot-quote"] [data-scripture-emphasis]')).toHaveStyle({fontWeight: '700', fontSynthesis: 'weight'});
  expect(container.querySelector('[data-slot-id="slot-prose"] [data-font-role="emphasis"]')).toHaveTextContent('講章');
  const weekly = container.querySelector('[data-slot-id="slot-verse"]')!;
  expect(weekly.querySelectorAll('[data-font-role="scripture"]')).toHaveLength(3);
  expect(weekly.querySelector('[data-scripture-emphasis]')).toHaveTextContent(/^恩惠$/);
  expect(weekly.textContent).toBe('我若不信恩惠（詩）');

  delete topic.sentences[0].source;
  document.topicBlockIds = [topic.id, verse.id, body.bodySection.title.id];
  rerender(paper());
  expect(container.querySelectorAll('[data-framed-topic]')).toHaveLength(1);
  const target = frame()?.querySelector('[data-sentence-id="s-topic-tail"]')!;
  expect(target).toHaveAttribute('data-fragment-end', '1');
  fireEvent.click(target);
  expect(onSentenceActivate).toHaveBeenCalledWith('s-topic-tail');
});

it('reads the entire issue continuously and keeps one copy of each annotated sentence', () => {
  const doc = fixture();
  const original = structuredClone(doc);
  const onNavigate = vi.fn();
  const {container, getByRole} = render(<UI.ReadingEdition document={doc} canonicalMetadata={{title:'主題',subtitle:'副標',date:'2026-12-13',issueNumber:1751}} onNavigate={onNavigate}/>);
  expect([...container.querySelectorAll('[data-chapter]')].map(el => el.getAttribute('data-chapter'))).toEqual(['cover','body','worship','back']);
  expect(container.querySelectorAll('[data-sentence-id="s-welcome"]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-sentence-id="s-lyric-b"]')).toHaveLength(1);
  const song = getByRole('button', {name:'詩歌'});
  fireEvent.click(song);
  expect(onNavigate).toHaveBeenCalledWith('worship');
  expect(song).toHaveAttribute('aria-current','location');
  expect(doc).toEqual(original);
});

it('supports bounded single song reading with focus return and no duplicate anchors', () => {
  const {container, getByRole} = render(<UI.ReadingEdition document={fixture()} canonicalMetadata={{title:'主題',subtitle:'',date:'2026-12-13',issueNumber:1751}}/>);
  const open = getByRole('button',{name:'跟唱 song-a'});
  fireEvent.click(open);
  expect(getByRole('button',{name:'上一首'})).toBeDisabled();
  fireEvent.click(getByRole('button',{name:'下一首'}));
  expect(getByRole('button',{name:'下一首'})).toBeDisabled();
  expect(container.querySelector('[data-song-id="a"]')).toHaveAttribute('hidden');
  expect(container.querySelectorAll('[data-sentence-id="s-lyric-b"]')).toHaveLength(1);
  fireEvent.click(getByRole('button',{name:'返回週報'}));
  expect(open).toHaveFocus();
  expect(container.querySelector('[data-song-id="a"]')).not.toHaveAttribute('hidden');
});

it('marks a short back cover current at the bottom of a nested reader', async () => {
  const {container, getByRole} = render(<div style={{overflowY:'auto'}}>
    <UI.ReadingEdition document={fixture()} canonicalMetadata={{title:'主題',subtitle:'',date:'2026-12-13',issueNumber:1751}}/>
  </div>);
  const reader = container.firstElementChild!;
  Object.defineProperties(reader, {clientHeight:{value:800}, scrollHeight:{value:1800}, scrollTop:{value:1000}});
  const back = container.querySelector('[data-chapter="back"]')!.parentElement!;
  vi.spyOn(back, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 300, 600, 500));
  vi.spyOn(back.previousElementSibling!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -600, 600, 900));
  fireEvent.scroll(reader);
  await vi.waitFor(() => expect(getByRole('button',{name:'封底'})).toHaveAttribute('aria-current','location'));
});
