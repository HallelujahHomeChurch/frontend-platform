'use client';

import {useEffect, useRef, useState, type ComponentProps} from 'react';
import {BulletinEbook, bulletinChapters, type BulletinChapterId} from './BulletinEbook.js';

type Props = Omit<ComponentProps<typeof BulletinEbook>, 'chapter' | 'continuous'> & {
  canonicalMetadata: NonNullable<ComponentProps<typeof BulletinEbook>["canonicalMetadata"]>;
  onNavigate?: (chapter: BulletinChapterId) => void;
};
const labels = {
  'zh-Hant': {cover:'封面', body:'信息', worship:'詩歌', back:'封底'},
  'zh-Hans': {cover:'封面', body:'信息', worship:'诗歌', back:'封底'},
};

/** Only receives an already authorized edition. No cross-account persistence. */
export function ReadingEdition({onNavigate, ...props}: Props) {
  const chapters = bulletinChapters(props.document);
  const language = props.document.contentLocale === 'zh-Hans' ? 'zh-Hans' : 'zh-Hant';
  const [current, setCurrent] = useState<BulletinChapterId | undefined>(chapters[0]?.id);
  const nav = useRef<HTMLElement>(null);
  const panels = useRef(new Map<BulletinChapterId, HTMLElement>());
  const jump = (id: BulletinChapterId) => {
    const node = panels.current.get(id);
    if (!node) return;
    setCurrent(id);
    node.focus({preventScroll:true});
    node.scrollIntoView?.({block:'start'});
    onNavigate?.(id);
  };
  useEffect(() => {
    const bar = nav.current;
    if (!bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let visible: BulletinChapterId | undefined;
      const edge = bar.getBoundingClientRect().bottom + 24;
      for (const {id} of bulletinChapters(props.document)) {
        const rect = panels.current.get(id)?.getBoundingClientRect();
        if (rect && rect.height && (rect.top <= edge || !visible)) visible = id;
      }
      if (visible) setCurrent(visible);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [props.document]);
  return <article className="hhc-reading-edition" lang={language}>
    <nav ref={nav} aria-label={language === 'zh-Hant' ? '週報目錄' : '周报目录'}>
      {chapters.map(({id}) => <button key={id} type="button" aria-current={current === id ? 'location' : undefined}
        onClick={() => jump(id)}>{labels[language][id]}</button>)}
    </nav>
    {chapters.map(({id}) => <section key={id} ref={node => {
      if (node) panels.current.set(id,node);
      else panels.current.delete(id);
    }} tabIndex={-1} aria-label={labels[language][id]}>
      <BulletinEbook {...props} chapter={id} continuous />
    </section>)}
  </article>;
}
