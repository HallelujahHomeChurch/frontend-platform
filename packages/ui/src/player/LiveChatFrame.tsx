import {useEffect, useRef, useState, type ReactNode, type RefObject} from 'react';
import {ArrowDown, MessageCircle, MoreVertical, SendHorizontal, Smile, Users, UserRound, X} from 'lucide-react';

const DEFAULT_EMOJIS = ['😀', '😊', '❤️', '🙏', '👏', '👍', '🎉', '🙌'] as const;

/**
 * Preserves the full 16:9 top video stage when a portrait mobile virtual
 * keyboard opens, degrading only on ultra-short landscape viewports where a
 * minimum 168px chat composer + header would otherwise overflow.
 */
export function computeLiveChatPlayerStrip(viewportWidth: number, viewportHeight: number) {
  const fullPlayerHeight = Math.round((viewportWidth * 9) / 16);
  const minChatHeight = 168;
  return viewportHeight - fullPlayerHeight >= minChatHeight
    ? fullPlayerHeight
    : Math.max(64, Math.round(viewportHeight - minChatHeight));
}

export interface LiveChatFrameLabels {
  title: string;
  open: string;
  close: string;
  latest: string;
  placeholder: string;
  send: string;
  pending: string;
  options: string;
  times: string;
  emoji: string;
}

export interface LiveChatFrameProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: LiveChatFrameLabels;
  viewerCountLabel?: string | null;
  showTimestamps: boolean;
  onShowTimestampsChange: (show: boolean) => void;
  isFrozen: boolean;
  onScrollStateChange: (atEnd: boolean) => void;
  onJumpToLatest: () => void;
  listRef: RefObject<HTMLDivElement | null>;
  draft: string;
  onDraftChange: (draft: string) => void;
  sending: boolean;
  onSubmit: () => void;
  statusMessage?: string;
  maxLength?: number;
  composerAvatar?: ReactNode;
  pinnedBanner?: ReactNode;
  collapsedPreview?: {
    avatar?: ReactNode;
    text?: string;
  };
  children: ReactNode;
  className?: string;
}

export function LiveChatFrame({
  open,
  onOpenChange,
  labels,
  viewerCountLabel,
  showTimestamps,
  onShowTimestampsChange,
  isFrozen,
  onScrollStateChange,
  onJumpToLatest,
  listRef,
  draft,
  onDraftChange,
  sending,
  onSubmit,
  statusMessage,
  maxLength = 200,
  composerAvatar,
  pinnedBanner,
  collapsedPreview,
  children,
  className,
}: LiveChatFrameProps) {
  const [menu, setMenu] = useState<'options' | 'emoji' | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const closerRef = useRef<HTMLButtonElement>(null);
  const dragStart = useRef<number | null>(null);
  const userToggled = useRef(false);

  useEffect(() => {
    if (userToggled.current) {
      (open ? closerRef : openerRef).current?.focus({preventScroll: true});
    }
  }, [open]);

  useEffect(() => {
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport;
    const element = panelRef.current;
    if (!open || !element || !viewport) return;

    const measure = () => {
      const focused = element.contains(document.activeElement);
      const keyboard =
        (focused || element.hasAttribute('data-keyboard')) && window.innerHeight - viewport.height > 100;
      element.toggleAttribute('data-keyboard', keyboard);
      if (keyboard) {
        const playerStrip = computeLiveChatPlayerStrip(viewport.width, viewport.height);
        element.style.setProperty('--chat-viewport-top', `${viewport.offsetTop}px`);
        element.style.setProperty('--chat-viewport-left', `${viewport.offsetLeft}px`);
        element.style.setProperty('--chat-viewport-height', `${viewport.height}px`);
        element.style.setProperty('--chat-viewport-width', `${viewport.width}px`);
        element.style.setProperty('--chat-player-strip', `${playerStrip}px`);
      }
    };

    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, [open]);

  const toggle = (next: boolean) => {
    setMenu(null);
    userToggled.current = true;
    onOpenChange(next);
  };

  const trimmedLength = [...draft.trim()].length;

  return (
    <aside
      data-live-chat
      data-open={open ? 'true' : 'false'}
      aria-label={labels.title}
      className={['hhc-live-chat', className].filter(Boolean).join(' ')}
    >
      {!open ? (
        <button
          ref={openerRef}
          type="button"
          className="hhc-live-chat__opener"
          onClick={() => toggle(true)}
          aria-expanded={false}
          aria-label={labels.open}
        >
          <span className="hhc-live-chat__opener-pill">
            <MessageCircle size={18} aria-hidden="true" />
            <strong>{labels.open}</strong>
          </span>
          <span className="hhc-live-chat__opener-card">
            <span className="hhc-live-chat__opener-head">
              <strong>{labels.title}</strong>
              {viewerCountLabel ? (
                <span className="hhc-live-chat__viewer-pill">
                  <Users size={13} aria-hidden="true" />
                  {viewerCountLabel}
                </span>
              ) : null}
            </span>
            <span className="hhc-live-chat__opener-preview">
              {collapsedPreview?.avatar ? (
                <span className="hhc-live-chat__opener-avatar" aria-hidden="true">
                  {collapsedPreview.avatar}
                </span>
              ) : (
                <MessageCircle size={16} aria-hidden="true" />
              )}
              <span>{collapsedPreview?.text || labels.placeholder}</span>
            </span>
          </span>
        </button>
      ) : (
        <div
          ref={panelRef}
          className="hhc-live-chat__panel"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.stopPropagation();
              if (menu) setMenu(null);
              else toggle(false);
            }
          }}
        >
          <div
            className="hhc-live-chat__grip"
            aria-hidden="true"
            onPointerDown={(event) => {
              dragStart.current = event.clientY;
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerUp={(event) => {
              if (dragStart.current !== null && event.clientY - dragStart.current > 48) toggle(false);
              dragStart.current = null;
            }}
            onPointerCancel={() => {
              dragStart.current = null;
            }}
          >
            <div className="hhc-live-chat__handle" />
          </div>
          <header className="hhc-live-chat__header">
            <div className="hhc-live-chat__title-group">
              <strong>{labels.title}</strong>
              {viewerCountLabel ? (
                <span className="hhc-live-chat__viewer-pill">
                  <Users size={13} aria-hidden="true" />
                  {viewerCountLabel}
                </span>
              ) : null}
            </div>
            <div className="hhc-live-chat__header-actions">
              <button
                type="button"
                aria-label={labels.options}
                aria-expanded={menu === 'options'}
                onClick={() => setMenu(menu === 'options' ? null : 'options')}
              >
                <MoreVertical size={18} />
              </button>
              <button ref={closerRef} type="button" aria-label={labels.close} onClick={() => toggle(false)}>
                <X size={20} />
              </button>
            </div>
          </header>
          {menu === 'options' ? (
            <div className="hhc-live-chat__options">
              <label>
                <input
                  type="checkbox"
                  checked={showTimestamps}
                  onChange={(event) => {
                    onShowTimestampsChange(event.target.checked);
                    setMenu(null);
                  }}
                />
                {labels.times}
              </label>
            </div>
          ) : null}
          {pinnedBanner ? <div className="hhc-live-chat__pinned">{pinnedBanner}</div> : null}
          <div
            ref={listRef}
            className="hhc-live-chat__list"
            role="log"
            aria-live={isFrozen ? 'off' : 'polite'}
            aria-label={labels.title}
            tabIndex={0}
            onScroll={(event) => {
              const el = event.currentTarget;
              const atEnd = el.scrollHeight - el.clientHeight - el.scrollTop < 12;
              onScrollStateChange(atEnd);
            }}
          >
            {children}
          </div>
          {isFrozen ? (
            <button type="button" className="hhc-live-chat__jump" onClick={onJumpToLatest}>
              <ArrowDown size={16} />
              {labels.latest}
            </button>
          ) : null}
          {trimmedLength > maxLength ? (
            <div role="status" className="hhc-live-chat__status">
              {trimmedLength} / {maxLength}
            </div>
          ) : null}
          {statusMessage ? (
            <div role="status" className="hhc-live-chat__status">
              {statusMessage}
            </div>
          ) : null}
          <form
            className="hhc-live-chat__composer"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <span className="hhc-live-chat__composer-avatar" aria-hidden="true">
              {composerAvatar ?? <UserRound size={17} />}
            </span>
            <div className="hhc-live-chat__input-shell">
              <input
                ref={inputRef}
                aria-label={labels.placeholder}
                placeholder={labels.placeholder}
                value={draft}
                readOnly={sending}
                onChange={(event) => onDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) {
                    event.preventDefault();
                  }
                }}
              />
              <button
                type="button"
                className="hhc-live-chat__emoji-trigger"
                aria-label={labels.emoji}
                aria-expanded={menu === 'emoji'}
                onClick={() => setMenu(menu === 'emoji' ? null : 'emoji')}
              >
                <Smile size={19} />
              </button>
            </div>
            {menu === 'emoji' ? (
              <div className="hhc-live-chat__emoji-popover">
                {DEFAULT_EMOJIS.map((symbol) => (
                  <button
                    type="button"
                    key={symbol}
                    onClick={() => {
                      onDraftChange(draft + symbol);
                      setMenu(null);
                      inputRef.current?.focus();
                    }}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            ) : null}
            <button
              type="submit"
              className="hhc-live-chat__send"
              aria-label={sending ? labels.pending : labels.send}
              disabled={sending || !draft.trim() || trimmedLength > maxLength}
            >
              <SendHorizontal size={18} />
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}

export interface LiveChatMessageRowProps {
  id: string;
  avatar?: ReactNode;
  authorName: string;
  authorKind?: 'member' | 'official';
  timestamp?: string | null;
  text: string;
}

export function LiveChatMessageRow({
  id,
  avatar,
  authorName,
  authorKind = 'member',
  timestamp,
  text,
}: LiveChatMessageRowProps) {
  return (
    <div className="hhc-live-chat__row" data-chat-id={id}>
      {avatar ? <span className="hhc-live-chat__portrait">{avatar}</span> : null}
      <p>
        {timestamp ? <time>{timestamp}</time> : null}
        <b className={authorKind === 'official' ? 'hhc-live-chat__author--official' : undefined}>
          {authorName}
        </b>
        {text}
      </p>
    </div>
  );
}
