import type {BulletinRenderableDocument, BulletinSentence} from '../BulletinDocumentRenderer.js';

type FontRole = BulletinSentence['spans'][number]['fontRole'];

export function bulletinV13ScriptureContext(sentence: BulletinSentence, explicit = false) {
  return explicit || (sentence.spans.some(span => span.fontRole === 'scripture')
    && sentence.spans.every(span => ['scripture', 'emphasis', 'reference', 'symbol'].includes(span.fontRole)));
}

export function bulletinV13SpanRole(role: FontRole, scriptureContext: boolean, weeklyVerse = false): FontRole {
  if (role === 'emphasis' && scriptureContext) return 'scripture';
  if (weeklyVerse && (role === 'body' || role === 'reference')) return 'scripture';
  return role;
}

export const scriptureEmphasisStyle = {fontWeight: 700, fontSynthesis: 'weight'} as const;

export function bulletinFramedTopics(document: BulletinRenderableDocument & {topicBlockIds?: string[]}) {
  const projected = new Set(document.topicBlockIds);
  return new Set(document.components.flatMap(component => component.type === 'bodySection'
    ? component.bodySection.blocks.filter(block => projected.has(block.id) || block.sentences[0]?.source?.framedTopic).map(block => block.id)
    : []));
}
