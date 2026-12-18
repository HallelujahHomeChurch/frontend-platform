'use client';

import {Fragment, type ReactNode} from 'react';
import {bulletinBlocks, type BulletinBlock, type BulletinRenderableDocument, type BulletinSentence, type BulletinSentenceState} from './BulletinDocumentRenderer.js';
import {bulletinIllustrationURL} from './v11/illustrations.js';
import {getBulletinRendererCapabilities, requireBulletinRenderer} from './versions.js';
import {bulletinFixedText as traditionalFixedText, type BulletinCanonicalMetadata} from './fixed.js';
import {bulletinFixedText as simplifiedFixedText} from './v2/fixed.js';
import {bulletinFixedText as historicalFixedText} from './v6/fixed.js';
import {bulletinFramedTopics, bulletinV13ScriptureContext, bulletinV13SpanRole, scriptureEmphasisStyle} from './v13/presentation.js';
import {bulletinV7FontFamily} from './v7/fonts.js';
import {bulletinFixedText as snapshotText, readBulletinTemplateSnapshot} from './v9/fixed.js';

type Component = BulletinRenderableDocument['components'][number];
export type BulletinChapterId = 'cover' | 'body' | 'worship' | 'back';
const chapterForType: Record<Component['type'], BulletinChapterId> = {cover: 'cover', bodySection: 'body', hymnLyrics: 'worship', backSummary: 'back', announcements: 'back', victoriesAndPrayers: 'back'};
const chapterOrder: BulletinChapterId[] = ['cover', 'body', 'worship', 'back'];

export function bulletinChapters(document: Pick<BulletinRenderableDocument, 'components'>) {
  return chapterOrder.map(id => ({id, componentIds: document.components.filter(component => chapterForType[component.type] === id).map(component => component.id)})).filter(chapter => chapter.componentIds.length > 0);
}

export function bulletinChapterForAnchor(document: BulletinRenderableDocument, anchor: {kind: 'component' | 'sentence'; id: string}): BulletinChapterId | undefined {
  if (anchor.kind === 'sentence' && /^canonical-(title|subtitle|date|issueNumber)$/.test(anchor.id)) return bulletinChapters(document)[0]?.id;
  const componentId = anchor.kind === 'component' ? anchor.id : bulletinBlocks(document).find(entry => entry.block.sentences.some(sentence => sentence.id === anchor.id))?.componentId;
  const component = document.components.find(component => component.id === componentId);
  return component && chapterForType[component.type];
}

/** One presentation policy. Never remove details from canonical data or search indexes. */
export function bulletinMobileDetails(document: Pick<BulletinRenderableDocument, 'components'>) {
  return {
    fixedElements: new Set(['pastor', 'masthead']),
    sentenceIds: new Set(document.components.flatMap(component => {
      const header = component.type === 'bodySection' ? component.bodySection.header : undefined;
      return header ? [header.lectureDate, ...header.contributors.map(person => person.name)].flatMap(block => block.sentences.map(sentence => sentence.id)) : [];
    })),
  };
}

/** Break positions stay inside the existing sentence anchor so saved scalar offsets
 * and selections continue to address the original text, including styled spans. */
function hymnLineBreaks(document: BulletinRenderableDocument, chapter: BulletinChapterId) {
  const breaks = new Map<string, Map<number, boolean>>();
  const stanzaStarts = new Set<string>();
  if (chapter !== 'worship') return {breaks, stanzaStarts};
  const lyrics = new Set(document.components.flatMap(component => component.type === 'hymnLyrics'
    ? component.hymnLyrics.hymns.flatMap(hymn => hymn.sections.flatMap(section => section.lines.map(line => line.id))) : []));
  for (const page of document.layoutManifest.pages) {
    let previous: typeof page.slots[number] | undefined;
    for (const slot of page.slots) {
      const first = slot.fragments[0];
      if (previous && slot.sourceLine && first && lyrics.has(slot.blockId)) {
        const extraGap = slot.box.y - previous.box.y > 2 * Math.max(previous.box.height, slot.box.height);
        if (slot.blockId === previous.blockId) {
          const offsets = breaks.get(first.sentenceId) ?? new Map<number, boolean>();
          offsets.set(first.start, extraGap);
          breaks.set(first.sentenceId, offsets);
        } else if (extraGap && lyrics.has(previous.blockId)) {
          stanzaStarts.add(slot.blockId);
        }
      }
      previous = slot.sourceLine ? slot : undefined;
    }
  }
  return {breaks, stanzaStarts};
}

function withLyricBreaks(text: string, start: number, breaks?: Map<number, boolean>) {
  if (!breaks?.size) return text;
  const points = Array.from(text);
  const nodes: ReactNode[] = [];
  let from = 0;
  for (let i = 0; i < points.length; i++) {
    const extraGap = breaks.get(start + i);
    if (extraGap === undefined) continue;
    nodes.push(points.slice(from, i).join(''));
    nodes.push(<br key={i}/>);
    if (extraGap) nodes.push(<br key={`gap-${i}`}/>);
    from = i;
  }
  nodes.push(points.slice(from).join(''));
  return nodes;
}

/** Reflow presentation is independent of the immutable source-paper layout artifact. */
export function BulletinEbook({document, chapter, canonicalMetadata, showDetails = false, sentenceState, continuous = false, solo, onSing, selectable = false}: {
  document: BulletinRenderableDocument & {topicBlockIds?: string[]; pdfPageStarts?: Record<string, number>};
  chapter: BulletinChapterId;
  canonicalMetadata?: BulletinCanonicalMetadata;
  showDetails?: boolean;
  sentenceState?: Readonly<Record<string, BulletinSentenceState>>;
  continuous?: boolean;
  solo?: string;
  onSing?: (id: string, button: HTMLButtonElement) => void;
  selectable?: boolean;
}) {
  requireBulletinRenderer(document.layoutManifest);
  const capabilities = getBulletinRendererCapabilities(document.layoutManifest.rendererVersion);
  const snapshot = capabilities.usesTemplateSnapshot ? readBulletinTemplateSnapshot(document.templateSnapshot) : undefined;
  const bulletinFixedText = snapshot
    ? (element: Parameters<typeof historicalFixedText>[0], metadata: BulletinCanonicalMetadata | undefined, pageNumber: number, sourcePageCount = document.sourcePageCount) => snapshotText(element, metadata, pageNumber, snapshot, sourcePageCount, document.contentLocale === 'zh-Hans' ? 'zh-Hans' : 'zh-Hant')
    : capabilities.fixedTextFamily === 'historical'
    ? (element: Parameters<typeof historicalFixedText>[0], metadata: BulletinCanonicalMetadata | undefined, pageNumber: number, sourcePageCount = document.sourcePageCount) => historicalFixedText(element, metadata, pageNumber, sourcePageCount, document.contentLocale === 'zh-Hans' ? 'zh-Hans' : 'zh-Hant')
    : document.contentLocale === 'zh-Hans' ? simplifiedFixedText : traditionalFixedText;
  if (document.schemaVersion !== '1' || document.templateVersion !== document.layoutManifest.templateVersion) throw new Error('update_required');
  const details = bulletinMobileDetails(document);
  const fontStyle = (role: string) => capabilities.fontFamily === 'v7' ? {fontFamily: bulletinV7FontFamily(role, document.contentLocale)} : {};
  const {breaks: lyricBreaks, stanzaStarts} = hymnLineBreaks(document, chapter);
  const sentence = (value: BulletinSentence, fontSize: number, presentation?: 'verse' | 'plain', scriptureQuote = false) => {
    const weeklyVerse = presentation === 'verse';
    const scripture = bulletinV13ScriptureContext(value, weeklyVerse || scriptureQuote);
    let offset = 0;
    return <span key={value.id} role={selectable?'button':undefined} tabIndex={selectable?0:undefined} aria-pressed={selectable?!!sentenceState?.[value.id]?.selected:undefined} data-sentence-id={value.id} data-fragment-start={0} data-fragment-end={value.spans.reduce((sum, span) => sum + Array.from(span.text).length, 0)} data-selected={sentenceState?.[value.id]?.selected || undefined} data-highlight={sentenceState?.[value.id]?.highlight}>
    {value.spans.map((span, index) => {
      const role = presentation === 'plain' && span.fontRole !== 'symbol' ? 'body' : bulletinV13SpanRole(span.fontRole, scripture, weeklyVerse);
      const bold = role === 'scripture' && span.fontRole === 'emphasis';
      const content = withLyricBreaks(span.text, offset, lyricBreaks.get(value.id));
      offset += Array.from(span.text).length;
      return <span key={index} data-font-role={role} data-scripture-emphasis={bold || undefined} style={{...fontStyle(role), ...(bold && scriptureEmphasisStyle), ...(span.fontSize == null ? {} : {fontSize: `${span.fontSize / fontSize}em`})}}>{content}</span>;
    })}
  </span>;
  };
  const topics = bulletinFramedTopics(document);
  const pageMarker = (sentenceId?: string) => {
    const page = sentenceId && document.pdfPageStarts?.[sentenceId];
    if (chapter !== 'body' || !page || page <= 2) return null;
    const label = `PDF 第 ${page} ${document.contentLocale === 'zh-Hans' ? '页' : '頁'}`;
    return <span className="hhc-ebook-page-break" role="separator" aria-label={label}>{label}</span>;
  };
  const pictures = (componentId: string, afterBlockId?: string) => document.components.find(component => component.id === componentId)?.illustrations?.filter(picture => picture.afterBlockId === afterBlockId || !afterBlockId && !picture.afterBlockId).map(picture => <figure key={picture.id}>{bulletinIllustrationURL(picture) ? <img src={bulletinIllustrationURL(picture)} alt={picture.alt} style={{maxWidth: '100%', height: 'auto'}} /> : <span role="img" aria-label={picture.alt} data-illustration-unavailable>{picture.alt}</span>}</figure>);
  const block = (value: BulletinBlock, componentId: string, Tag: 'p' | 'h2' | 'h3' | 'span' = 'p', prefix?: ReactNode, presentation?: 'verse' | 'plain') => <Fragment key={value.id}>{pageMarker(value.sentences[0]?.id)}<Tag data-lyric-gap={stanzaStarts.has(value.id) || undefined} data-framed-topic={topics.has(value.id) || undefined} data-component-id={componentId} data-block-id={value.id} style={Tag === 'p' ? {textAlign: value.style.align, paddingInlineStart: `${Math.min(2, value.style.indent)}em`, textIndent: `${Math.min(2, value.style.firstLineIndent)}em`, marginBlockStart: `${Math.min(2, value.style.spaceBefore)}em`, marginBlockEnd: `${Math.min(2, Math.max(.6, value.style.spaceAfter))}em`} : undefined}>
    {prefix}{value.sentences.map((entry, index) => <Fragment key={entry.id}>{index > 0 && pageMarker(entry.id)}{sentence(entry, value.style.fontSize, presentation, value.scriptureQuote)}</Fragment>)}
  </Tag>{pictures(componentId, value.id)}</Fragment>;
  type Fixed = Parameters<typeof bulletinFixedText>[0];
  const label = (element: Fixed) => bulletinFixedText(element, canonicalMetadata, 0).text;
  const items = (list: Extract<Component, {type: 'backSummary' | 'announcements' | 'victoriesAndPrayers'}>['items'], id: string, plain = false) => list.flatMap(item => [...(item.title ? [block(item.title, id, plain ? 'p' : 'h3', undefined, plain ? 'plain' : undefined)] : []), ...item.blocks.map(value => block(value, id, 'p', undefined, plain ? 'plain' : undefined))]);
  const coverSlots = document.layoutManifest.pages[0]?.fixedSlots ?? [];
  const fixedRow = (element: Fixed) => {
    const current = document.contentLocale === 'zh-Hans' ? simplifiedFixedText : traditionalFixedText;
    const value = continuous && (element === 'masthead' || element === 'contact' || element.startsWith('vision'))
      ? current(element as Parameters<typeof traditionalFixedText>[0], canonicalMetadata, 0, document.sourcePageCount)
      : bulletinFixedText(element, canonicalMetadata, 0, document.sourcePageCount);
    const slot = coverSlots.find(entry => entry.element === element);
    return <p key={element} data-fixed-element={element}>{value.annotatable
      ? sentence({id: `canonical-${element}`, spans: [{text: value.text, fontRole: value.fontRole}]}, slot?.style.fontSize ?? 16)
      : <span data-font-role={value.fontRole} style={fontStyle(value.fontRole)}>{value.text}</span>}</p>;
  };
  const visionSlots = coverSlots.filter(({element}) => element === 'vision' || element.startsWith('historical'));
  const visionElements: Fixed[] = !continuous && visionSlots.length ? visionSlots.map(slot => slot.element) : ['visionMission', 'visionFellowship', 'visionCommitment'];
  const legacyHeader = chapter !== 'cover' && chapter === bulletinChapters(document)[0]?.id
    ? coverSlots.filter(({element}) => ['title', 'subtitle', 'issueNumber', 'date', 'vision', 'visionMission', 'visionFellowship', 'visionCommitment'].includes(element)
      || element.startsWith('historical') || (showDetails && details.fixedElements.has(element)))
    : [];
  const metadataRow = (element: Fixed) => (canonicalMetadata || coverSlots.some(slot => slot.element === element)) && fixedRow(element);
  return <div className={`hhc-bulletin-v1 hhc-bulletin-ebook${document.templateVersion === 'v2' ? ' hhc-bulletin-v2' : ''}`} data-bulletin-renderer={document.layoutManifest.rendererVersion} data-bulletin-mode="mobile" data-chapter={chapter} lang={document.contentLocale}>
    {chapter === 'cover' && <header className="hhc-bulletin-mobile-header">
      {continuous && fixedRow('masthead')}
      {metadataRow('title')}{metadataRow('subtitle')}
      <div className="hhc-ebook-issue-date">{metadataRow('issueNumber')}{metadataRow('date')}</div>
      <div className="hhc-ebook-divider">{visionElements.map(fixedRow)}
        {showDetails && coverSlots.filter(slot => details.fixedElements.has(slot.element) && (!continuous || slot.element !== 'masthead')).map(slot => fixedRow(slot.element))}
      </div>
    </header>}
    {legacyHeader.length > 0 && <header className="hhc-bulletin-mobile-header">{legacyHeader.map(slot => fixedRow(slot.element))}</header>}
    {document.components.filter(component => chapterForType[component.type] === chapter).map(component => {
      const id = component.id;
      switch (component.type) {
        case 'cover': return <div key={id} data-component-id={id}>{pictures(id)}{([
          ['welcomeLabel', component.cover.welcome.map(value => block(value, id))], ['worshipLabel', items(component.cover.worship, id)], ['workLabel', items(component.cover.work, id)], ['wordLabel', items(component.cover.wordQuestions, id)], ['verseLabel', component.cover.weeklyVerses.map(value => block(value, id, 'p', undefined, 'verse'))],
        ] as [Fixed, ReactNode][])
          .filter(([element]) => element !== 'verseLabel' || component.cover.weeklyVerses.length > 0)
          .map(([element, content]) => <section key={element} className={element === 'verseLabel' ? 'hhc-ebook-divider' : undefined}><h2 data-fixed-element={element}>{label(element).replace(/[：:]\s*$/, '')}</h2>{content}</section>)}</div>;
        case 'bodySection': {
          const body = component.bodySection;
          return <section key={id} data-component-id={id}>{pictures(id)}
            {body.header && (showDetails
              ? <div className="hhc-ebook-production">{block(body.header.lectureDate, id)}{body.header.contributors.map(person => block(person.name, id, 'p', label(({speaker: 'speakerLabel', transcriber: 'transcriberLabel', editor: 'editorLabel'} as const)[person.role])))}</div>
              : <>{pictures(id, body.header.lectureDate.id)}{body.header.contributors.map(person => pictures(id, person.name.id))}</>)}
            <div className="hhc-ebook-body-heading">{block(body.title, id, 'h2')}{body.contributors?.map(person => block(person.name, id, 'span', `${label('speakerSeparator')} `))}</div>
            {body.subtitle && block(body.subtitle, id)}
            {body.blocks.map(value => block(value, id, topics.has(value.id) ? 'h3' : 'p'))}
          </section>;
        }
        case 'hymnLyrics': return <section key={id} data-component-id={id}>{pictures(id)}<h2>{label('hymnLabel')}</h2>{component.hymnLyrics.hymns.map(hymn => <section className="hhc-ebook-song" key={hymn.id} data-song-id={continuous ? hymn.id : undefined} hidden={solo !== undefined && solo !== hymn.id}>
          {onSing && <button type="button" className="hhc-sing" hidden={solo !== undefined}
            aria-label={`跟唱 ${hymn.title.sentences.flatMap(s => s.spans.map(v => v.text)).join('')}`}
            onClick={event => onSing(hymn.id, event.currentTarget)}>跟唱</button>}
          <div className="hhc-ebook-song-heading">{hymn.number && block(hymn.number, id, 'span')}{block(hymn.title, id, 'h3')}{hymn.sourceLabel && block(hymn.sourceLabel, id, 'span')}</div>
          {hymn.sections.map(section => <div className="hhc-ebook-stanza" key={section.id}>{section.lines.map(value => block(value, id))}</div>)}
        </section>)}</section>;
        default: return <section key={id} data-component-id={id}>{pictures(id)}<h2>{label(({backSummary: 'summaryLabel', announcements: 'announcementsLabel', victoriesAndPrayers: 'prayersLabel'} as const)[component.type])}</h2>{items(component.items, id, component.type !== 'backSummary')}</section>;
      }
    })}
    {continuous && chapter === 'back' && <footer>{fixedRow('contact')}</footer>}
  </div>;
}
