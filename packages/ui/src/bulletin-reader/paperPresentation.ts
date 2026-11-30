import type {BulletinLayoutManifest, BulletinRenderableDocument} from './BulletinDocumentRenderer.js';
import {getBulletinRendererCapabilities} from './versions.js';
import {bulletinBackPanelPresentation} from './backPanelPresentation.js';

/** Presentation-only translation keeps frozen renderer proofs and source-page breaks intact. */
export function bulletinPaperPresentation(document: BulletinRenderableDocument): BulletinLayoutManifest {
  if (getBulletinRendererCapabilities(document.layoutManifest.rendererVersion).ownsPaperGeometry) return document.layoutManifest;
  const manifest = bulletinBackPanelPresentation(document);
  return {...manifest, pages: manifest.pages.map(page => {
    const pictures = document.layoutManifest.rendererVersion === 'v11' ? document.components.flatMap(component => component.illustrations ?? []).filter(picture => picture.pageId === page.pageId) : [];
    if (pictures.length) page = document.layoutManifest.pages.find(value => value.pageId === page.pageId)!;
    const retainedFixed = (page.fixedSlots ?? []).filter(slot => slot.element !== 'pageNumber' && slot.element !== 'backgroundLogo');
    const boxes = [...page.slots, ...retainedFixed, ...pictures].map(slot => slot.box);
    if (!boxes.length) return page;
    const left = Math.min(...boxes.map(box => box.x));
    const right = Math.max(...boxes.map(box => box.x + box.width));
    const shift = (1 - left - right) / 2;
    if (Math.abs(shift) < 1e-10) return page;
    return {...page,
      slots: page.slots.map(slot => ({...slot, box: {...slot.box, x: slot.box.x + shift}})),
      fixedSlots: page.fixedSlots?.map(slot => retainedFixed.includes(slot) ? {...slot, box: {...slot.box, x: slot.box.x + shift}} : slot),
    };
  })};
}
