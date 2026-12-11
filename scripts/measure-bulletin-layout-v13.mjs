import {createHash} from 'node:crypto';
import {open, readFile} from 'node:fs/promises';
import {basename, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {BulletinDocumentRenderer, bulletinBlocks, requireBulletinRenderer} from '../packages/ui/dist/bulletin-reader/v13/BulletinDocumentRenderer.js';
import {bulletinV13ScriptureContext, bulletinV13SpanRole} from '../packages/ui/dist/bulletin-reader/v13/presentation.js';
import {composeBulletinLayout as composeV11, composeBulletinBodyLayout as composeBodyV11} from './measure-bulletin-layout-v11.mjs';
import {illustrationOverflow} from './compose-body-v11.mjs';
import {BULLETIN_RENDERER_V11_DIGEST} from '../packages/ui/dist/bulletin-reader/v11/artifact.js';
import {BULLETIN_RENDERER_V13_DIGEST} from '../packages/ui/dist/bulletin-reader/v13/artifact.js';
import {measureRenderedBulletin} from '../packages/ui/dist/bulletin-reader/v3/measure.js';
import {bulletinFixedText as fixedText, readBulletinTemplateSnapshot, bulletinFixedGraphic as fixedGraphic} from '../packages/ui/dist/bulletin-reader/v9/fixed.js';

const require = createRequire(new URL('../packages/ui/package.json', import.meta.url));
const {createElement} = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const backFrames = new Set(['summaryFrame', 'announcementsFrame', 'prayersFrame']);
const profiles = await Promise.all(['v7/','v2/'].map(async path=>{
  const assets=JSON.parse(await readFile(new URL(`../packages/ui/src/bulletin-reader/${path}template-assets.json`,import.meta.url),'utf8'));
  const coverage=JSON.parse(await readFile(new URL(`../packages/ui/src/bulletin-reader/${path}font-coverage.json`,import.meta.url),'utf8'));
  const css = await readFile(new URL(`../packages/ui/dist/bulletin-reader/${path}paper.css`,import.meta.url),'utf8');
  return {assets,css:path==='v7/' ? await readFile(new URL('../packages/ui/dist/bulletin-reader/paper.css',import.meta.url),'utf8') + css : css,fontPoints:new Map(assets.filter(asset=>asset.kind==='font').map(asset=>[asset.sha256,new Set(coverage[asset.sha256].flatMap(([start,end])=>Array.from({length:end-start+1},(_,index)=>start+index)))]))};
}));

function* presentationSpans(document) {
  const weeklyVerses = new Set(document.components.flatMap(component =>
    component.type === 'cover' ? component.cover.weeklyVerses : []));
  for (const {block} of bulletinBlocks(document)) {
    const weeklyVerse = weeklyVerses.has(block);
    for (const sentence of block.sentences) {
      const scripture = bulletinV13ScriptureContext(sentence, weeklyVerse || block.scriptureQuote);
      for (const span of sentence.spans) {
        yield {span, fontRole: bulletinV13SpanRole(span.fontRole, scripture, weeklyVerse)};
      }
    }
  }
}

/** Exact bytes are the worker submission identity; user-supplied URLs never execute. */
export async function measureBulletinLayout({submissionJSON, expectedContentHash, assetsDirectory, timeoutMs = 10000}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw new Error('invalid_timeout');
  if (typeof submissionJSON !== 'string' || Buffer.byteLength(submissionJSON) > 8 * 1024 * 1024 || hash(submissionJSON) !== expectedContentHash) throw new Error('stale_content');
  const {document, canonicalMetadata} = JSON.parse(submissionJSON);
  requireBulletinRenderer(document.layoutManifest);
  const profile = profiles[document.templateVersion === 'v2' ? 1 : 0];
  const fallback = document.templateVersion === 'v2' ? profiles[0].assets.filter(asset => asset.kind === 'font' && asset.roles.some(role => role === 'body' || role === 'emphasis')) : [];
  const assets = [...profile.assets, ...fallback];
  const css = fallback.length ? profiles[0].css + profile.css : profile.css;
  const fontPoints = new Map([...profile.fontPoints, ...profiles[0].fontPoints]);
  const locale = document.templateVersion === 'v2' ? 'zh-Hans' : 'zh-Hant';
  const snapshot = readBulletinTemplateSnapshot(document.templateSnapshot);
  const bulletinFixedText = (element, metadata, pageNumber, sourcePageCount) => fixedText(element, metadata, pageNumber, snapshot, sourcePageCount, locale);
  const bulletinFixedGraphic = element => fixedGraphic(element, locale);
  const fonts = assets.filter(asset => asset.kind === 'font');
  for (const font of fonts) {
    // Alias roles share a file; the domain requires unique immutable asset URLs.
    if (!document.layoutManifest.assets.some(asset => asset.fontRole === font.roles[0] && asset.url === font.url && asset.sha256 === font.sha256 && asset.kind === 'font')) throw new Error('missing_font');
  }
  if (document.layoutManifest.assets.some(asset => !assets.some(trusted => trusted.url === asset.url && trusted.sha256 === asset.sha256 && trusted.kind === asset.kind))) throw new Error('untrusted_asset');
  const spans = Array.from(presentationSpans(document), ({span, fontRole}) => ({text: span.text, fontRole}));
  const usedAssets = new Map(fonts.map(asset => [asset.url, asset]));
  for (const [index, page] of document.layoutManifest.pages.entries()) {
    for (const slot of page.fixedSlots ?? []) {
      spans.push(bulletinFixedText(slot.element, canonicalMetadata, index, document.sourcePageCount));
      const graphic = bulletinFixedGraphic(slot.element);
      if (graphic) {
        if (!document.layoutManifest.assets.some(asset => asset.url === graphic.url && asset.sha256 === graphic.sha256 && asset.kind === 'decoration')) throw new Error('missing_decoration');
        usedAssets.set(graphic.url, graphic);
      }
    }
  }
  for (const span of spans) {
    const choices = fonts.filter(font => font.roles.includes(span.fontRole)).map(font => fontPoints.get(font.sha256));
    if (!choices.length || Array.from(span.text).some(character => !['\n', '\r', '\t'].includes(character) && !choices.some(points => points?.has(character.codePointAt(0))))) throw new Error('missing_glyph');
  }
  const bytes = new Map();
  for (const asset of usedAssets.values()) {
    let data;
    try { data = await readFile(resolve(assetsDirectory ?? '', basename(asset.url))); } catch { throw new Error('missing_asset'); }
    if (hash(data) !== asset.sha256) throw new Error('asset_checksum');
    bytes.set(asset.url, {data, mime: asset.mime});
  }
  const html = renderToStaticMarkup(createElement(BulletinDocumentRenderer, {document, canonicalMetadata, mode: 'paper'}));
  const browser = await chromium.launch({headless: true, timeout: timeoutMs});
  let timer;
  try {
    if (browser.version() !== '153.0.8010.12') throw new Error('chromium_version_mismatch');
    const context = await browser.newContext({viewport: {width: 1600, height: 1200}, deviceScaleFactor: 1, locale: 'zh-TW', timezoneId: 'UTC', serviceWorkers: 'block'});
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://bulletin.invalid') return route.abort();
      if (bytes.has(url.pathname)) return route.fulfill({body: bytes.get(url.pathname).data, contentType: bytes.get(url.pathname).mime});
      if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'"><style>html,body{margin:0;padding:0}${css}</style>${html}`});
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto('http://bulletin.invalid/', {waitUntil: 'load', timeout: timeoutMs});
    // Function source is compiled code-owned code, never document text.
    const measurement = await Promise.race([
      page.evaluate(`(${measureRenderedBulletin.toString()})(document.querySelector('.hhc-bulletin-v1'),${JSON.stringify(fonts.map(({family, weight}) => ({family, weight})))},${Math.min(timeoutMs, 5000)})`),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('measurement_timeout')), timeoutMs); }),
    ]);
    const result = {contentHash: expectedContentHash, rendererArtifactSha256: BULLETIN_RENDERER_V13_DIGEST, chromiumVersion: browser.version(), fontHashes: fonts.map(font => font.sha256), ...measurement,
      overflow: [...measurement.overflow, ...illustrationOverflow(document, measurement)]};
    return {...result, layoutValidationHash: hash(JSON.stringify(result))};
  } finally { clearTimeout(timer); await browser.close(); }
}

function encode(input, submission) {
  const submissionJSON = JSON.stringify(submission);
  return {...input, submissionJSON, expectedContentHash: hash(submissionJSON)};
}

async function composeFallbackPages(input, submission, sourcePages, composeFallback) {
  const {document} = submission;
  if (sourcePages.size < document.pages.length) {
    const fallback = structuredClone(submission);
    const manifest = fallback.document.layoutManifest;
    Object.assign(manifest, {rendererVersion: 'v11', rendererArtifactSha256: BULLETIN_RENDERER_V11_DIGEST});
    manifest.pages = manifest.pages.map(page => {
      if (sourcePages.has(page.pageId)) return {pageId: page.pageId, slots: []};
      for (const slot of page.fixedSlots ?? []) delete slot.sourcePosition;
      return page;
    });
    for (const component of fallback.document.components) {
      if (component.illustrations) component.illustrations = component.illustrations.filter(picture => !sourcePages.has(picture.pageId));
    }
    // The fallback composer measures its own renderer. Give it the same faces
    // as V13, then copy only its measured typography back to the authored spans.
    for (const {span, fontRole} of presentationSpans(fallback.document)) span.fontRole = fontRole;
    const composed = JSON.parse((await composeFallback(encode(input, fallback))).submissionJSON).document;
    const sourceBlocks = new Set([...sourcePages.values()].flatMap(page => page.slots.map(slot => slot.blockId)));
    const composedBlocks = new Map(bulletinBlocks(composed).map(({block}) => [block.id, block]));
    for (const {block} of bulletinBlocks(document)) {
      if (sourceBlocks.has(block.id)) continue;
      const sized = composedBlocks.get(block.id);
      block.style = sized.style;
      for (const [i, sentence] of block.sentences.entries()) {
        for (const [j, span] of sentence.spans.entries()) {
          const size = sized.sentences[i].spans[j].fontSize;
          if (size != null) span.fontSize = size;
        }
      }
    }
    const originalPages = new Map(document.layoutManifest.pages.map(page => [page.pageId, page]));
    document.layoutManifest.pages = composed.layoutManifest.pages.map(page => {
      if (sourcePages.has(page.pageId)) return sourcePages.get(page.pageId);
      const original = originalPages.get(page.pageId);
      const fallbackIds = new Set((page.fixedSlots ?? []).map(slot => slot.id));
      const positions = new Map((original.fixedSlots ?? [])
        .filter(slot => slot.sourcePosition && (!backFrames.has(slot.element) || fallbackIds.has(slot.id)))
        .map(slot => [slot.id, slot]));
      if (!positions.size) return page;
      page.fixedSlots = (page.fixedSlots ?? []).map(slot => {
        const position = positions.get(slot.id);
        if (!position) return slot;
        positions.delete(slot.id);
        // A reflowed panel can outgrow its source frame. Retain the frame
        // measured around the reflowed text when the source frame is too short.
        if (backFrames.has(slot.element) &&
            (position.box.y > slot.box.y || position.box.y + position.box.height < slot.box.y + slot.box.height)) return slot;
        return position;
      });
      page.fixedSlots.push(...positions.values());
      return page;
    });
  }
  return encode(input, submission);
}

async function compose(input, composeFallback) {
  if (typeof input.submissionJSON !== 'string' || Buffer.byteLength(input.submissionJSON) > 8 * 1024 * 1024 || hash(input.submissionJSON) !== input.expectedContentHash) throw new Error('stale_content');
  const submission = JSON.parse(input.submissionJSON);
  const {document} = submission;
  requireBulletinRenderer(document.layoutManifest);
  const sourcePages = new Map(document.layoutManifest.pages.filter(page => page.slots.some(slot => slot.sourceLine)).map(page => [page.pageId, page]));
  let next = await composeFallbackPages(input, structuredClone(submission), sourcePages, composeFallback);
  let measurement = await measureBulletinLayout(next);
  const mixedPages = new Set(measurement.overflow.map(issue => issue.pageId).filter(id =>
    sourcePages.get(id)?.slots.some(slot => !slot.sourceLine)));
  if (mixedPages.size) {
    for (const id of mixedPages) sourcePages.delete(id);
    next = await composeFallbackPages(input, submission, sourcePages, composeFallback);
    measurement = await measureBulletinLayout(next);
  }
  if (measurement.overflow.length) throw new Error('page_requires_edit', {cause: {findings: measurement.overflow}});
  return {submissionJSON: next.submissionJSON, expectedContentHash: next.expectedContentHash, measurement};
}

// Source-bound pages keep their rows. Only pages needing fallback are reflowed.
export const composeBulletinLayout = input => compose(input, composeV11);
export const composeBulletinBodyLayout = input => compose(input, composeBodyV11);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), compose = args[0] === '--compose';
    if (compose) args.shift();
    if (args.length !== 2) throw new Error('invalid_arguments');
    const [inputPath, assetsDirectory] = args;
    const file = await open(inputPath, 'r');
    let input;
    try {
      if (!(await file.stat()).isFile()) throw new Error('invalid_input');
      const bytes = Buffer.alloc(16 * 1024 * 1024 + 1);
      const {bytesRead} = await file.read(bytes, 0, bytes.length, 0);
      if (bytesRead === bytes.length) throw new Error('input_too_large');
      input = JSON.parse(bytes.subarray(0, bytesRead).toString('utf8'));
    } finally {await file.close();}
    process.stdout.write(JSON.stringify(await (compose ? composeBulletinLayout : measureBulletinLayout)({...input, assetsDirectory})) + '\n');
  } catch {process.stderr.write('layout_runner_failed\n'); process.exitCode = 1;}
}
