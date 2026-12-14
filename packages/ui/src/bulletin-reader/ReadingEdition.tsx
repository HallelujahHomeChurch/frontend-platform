'use client';

import {useLayoutEffect, useEffect, useRef, useState, type ComponentProps} from 'react';
import {BulletinEbook, bulletinChapters, type BulletinChapterId} from './BulletinEbook.js';

type Props = Omit<ComponentProps<typeof BulletinEbook>, 'chapter' | 'continuous' | 'solo' | 'onSing'> & {
  canonicalMetadata: NonNullable<ComponentProps<typeof BulletinEbook>["canonicalMetadata"]>;
  onNavigate?: (chapter: BulletinChapterId) => void;
};
const labels = {
  'zh-Hant': {cover:'封面', body:'信息', worship:'詩歌', back:'封底'},
  'zh-Hans': {cover:'封面', body:'信息', worship:'诗歌', back:'封底'},
};

function scrollContainer(node: HTMLElement) {
  let parent = node.parentElement;
  while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent ?? document.scrollingElement;
}

/** Only receives an already authorized edition. No cross-account persistence. */
export function ReadingEdition({onNavigate, ...props}: Props) {
  const chapters = bulletinChapters(props.document);
  const language = props.document.contentLocale === 'zh-Hans' ? 'zh-Hans' : 'zh-Hant';
  const [current, setCurrent] = useState<BulletinChapterId | undefined>(chapters[0]?.id);
  const nav = useRef<HTMLElement>(null);
  const songs = props.document.components.flatMap(c => c.type === 'hymnLyrics' ? c.hymnLyrics.hymns : []);
  const [position, setPosition] = useState<number>();
  const solo = position === undefined ? undefined : songs[position]?.id;
  const origin = useRef<{button: HTMLButtonElement; top: number} | null>(null);
  const panels = useRef(new Map<BulletinChapterId, HTMLElement>());
  const closeSong = () => setPosition(undefined);
  const startSong = (id: string, button: HTMLButtonElement) => {
    const index = songs.findIndex(song => song.id === id);
    if (index < 0) return;
    origin.current = {button, top: button.getBoundingClientRect().top};
    setPosition(index);
  };
  useLayoutEffect(() => {
    if (solo !== undefined) {
      const section = panels.current.get('worship');
      section?.focus({preventScroll:true});
      section?.scrollIntoView?.({block:'start'});
    } else if (origin.current) {
      const {button, top} = origin.current;
      origin.current = null;
      if (!button.isConnected) return;
      button.focus({preventScroll:true});
      const scroll = scrollContainer(button);
      if (scroll) scroll.scrollTop += button.getBoundingClientRect().top - top;
    }
  }, [solo]);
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
    const scroll = scrollContainer(bar);
    let frame = 0;
    const update = () => {
      frame = 0;
      let visible: BulletinChapterId | undefined;
      // A short final chapter may never reach the sticky navigation.
      const atEnd = scroll && scroll.scrollTop > 0 && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
      const edge = bar.getBoundingClientRect().bottom + 24;
      for (const {id} of bulletinChapters(props.document)) {
        const rect = panels.current.get(id)?.getBoundingClientRect();
        if (rect && rect.height && (rect.top <= edge || !visible || atEnd)) visible = id;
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
  return <article className="hhc-reading-edition" lang={language} data-singing={solo !== undefined || undefined}
    onKeyDown={event => {if (solo !== undefined && event.key === 'Escape') {event.stopPropagation(); closeSong();}}}>
    <nav ref={nav} aria-label={language === 'zh-Hant' ? '週報目錄' : '周报目录'}>
      {position !== undefined && solo !== undefined ? <>
        <button type="button" onClick={closeSong}>{language === 'zh-Hans' ? '返回周报' : '返回週報'}</button>
        <button type="button" disabled={position === 0} onClick={() => setPosition(position-1)}>上一首</button>
        <span aria-live="polite">{position+1} / {songs.length}</span>
        <button type="button" disabled={position === songs.length-1} onClick={() => setPosition(position+1)}>下一首</button>
      </> : chapters.map(({id}) => <button key={id} type="button" aria-current={current === id ? 'location' : undefined}
        onClick={() => jump(id)}>{labels[language][id]}</button>)}
    </nav>
    {chapters.map(({id}) => <section key={id} ref={node => {
      if (node) panels.current.set(id,node);
      else panels.current.delete(id);
    }} hidden={solo !== undefined && id !== 'worship'} tabIndex={-1} aria-label={labels[language][id]}>
      <BulletinEbook {...props} chapter={id} continuous solo={solo} onSing={startSong} />
    </section>)}
  </article>;
}
