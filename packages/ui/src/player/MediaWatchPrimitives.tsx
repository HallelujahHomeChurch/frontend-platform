import {useState, type ComponentProps, type ReactNode, type Ref} from 'react';
import {ChevronsUpDown} from 'lucide-react';

function join(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(' ');
}

export type MediaCardVariant = 'grid' | 'feed' | 'compact' | 'responsive-recommendation';

export interface MediaCardProps extends Omit<ComponentProps<'article'>, 'title'> {
  variant?: MediaCardVariant;
  thumbnail: ReactNode;
  badge?: ReactNode;
  badgeTone?: 'live' | 'state';
  duration?: string | null;
  progress?: ReactNode;
  channelAvatar?: ReactNode;
  channelName?: string | null;
  title: ReactNode;
  meta?: ReactNode;
  summary?: string | null;
  action?: ReactNode;
}

export function MediaCard({
  variant = 'grid',
  thumbnail,
  badge,
  badgeTone = 'state',
  duration,
  progress,
  channelAvatar,
  channelName,
  title,
  meta,
  summary,
  action,
  className,
  ...props
}: MediaCardProps) {
  return (
    <article
      {...props}
      data-variant={variant}
      className={join('hhc-media-card', `hhc-media-card--${variant}`, className)}
    >
      <div className="hhc-media-card__thumb">
        {thumbnail}
        {badge ? (
          <span className={join('hhc-media-card__badge', `hhc-media-card__badge--${badgeTone}`)}>
            {badge}
          </span>
        ) : null}
        {progress}
        {duration ? <span className="hhc-media-card__duration">{duration}</span> : null}
      </div>
      <div className="hhc-media-card__body">
        {channelAvatar ? (
          <span className="hhc-media-card__avatar" aria-hidden="true">
            {channelAvatar}
          </span>
        ) : null}
        <div className="hhc-media-card__details">
          <h3 className="hhc-media-card__title">{title}</h3>
          {channelName ? <p className="hhc-media-card__channel">{channelName}</p> : null}
          {meta ? <div className="hhc-media-card__meta">{meta}</div> : null}
          {summary ? <p className="hhc-media-card__summary">{summary}</p> : null}
          {action}
        </div>
      </div>
    </article>
  );
}

export interface MediaChannelBarProps {
  channelName: string;
  channelAvatar?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function MediaChannelBar({channelName, channelAvatar, actions, className}: MediaChannelBarProps) {
  return (
    <div className={join('hhc-media-channel-bar', className)}>
      <div className="hhc-media-channel-bar__identity">
        {channelAvatar ? (
          <span className="hhc-media-channel-bar__avatar" aria-hidden="true">
            {channelAvatar}
          </span>
        ) : null}
        <strong className="hhc-media-channel-bar__name">{channelName}</strong>
      </div>
      {actions ? <div className="hhc-media-channel-bar__actions">{actions}</div> : null}
    </div>
  );
}

export interface MediaActionPillProps extends ComponentProps<'button'> {
  pressed?: boolean;
}

export function MediaActionPill({pressed, className, type = 'button', ...props}: MediaActionPillProps) {
  return (
    <button
      {...props}
      type={type}
      aria-pressed={pressed}
      className={join('hhc-media-action-pill', className)}
    />
  );
}

export interface MediaDescriptionCardProps {
  metadata?: ReactNode;
  description?: string;
  moreLabel: string;
  lessLabel: string;
  canExpand?: boolean;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  children?: ReactNode;
  className?: string;
}

export function MediaDescriptionCard({
  metadata,
  description = '',
  moreLabel,
  lessLabel,
  canExpand,
  expanded: controlledExpanded,
  defaultExpanded = false,
  onExpandedChange,
  children,
  className,
}: MediaDescriptionCardProps) {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? uncontrolledExpanded;
  const showToggle = canExpand ?? Boolean(description);

  const toggle = () => {
    const next = !expanded;
    if (controlledExpanded === undefined) setUncontrolledExpanded(next);
    onExpandedChange?.(next);
  };

  return (
    <div className={join('hhc-media-description', className)} data-expanded={expanded}>
      {metadata ? <div className="hhc-media-description__meta">{metadata}</div> : null}
      <div className={expanded ? 'hhc-media-description__body' : 'hhc-media-description__preview-row'}>
        {description ? (
          <p className={expanded ? 'hhc-media-description__text' : 'hhc-media-description__preview'}>
            {description.split(/(https?:\/\/[^\s<>]+)/g).map((part, index) =>
              /^https?:\/\//.test(part) ? (
                <a href={part} target="_blank" rel="noopener noreferrer" key={index}>
                  {part}
                </a>
              ) : (
                part
              ),
            )}
          </p>
        ) : null}
        {showToggle ? (
          <button
            className="hhc-media-description__toggle"
            type="button"
            aria-expanded={expanded}
            onClick={toggle}
          >
            {expanded ? lessLabel : moreLabel}
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export interface MediaTeaserCardProps {
  buttonRef?: Ref<HTMLButtonElement>;
  title: string;
  count?: ReactNode;
  avatar?: ReactNode;
  previewText: string;
  isPlaceholder?: boolean;
  ariaExpanded?: boolean;
  ariaLabel?: string;
  onClick: () => void;
  className?: string;
}

export function MediaTeaserCard({
  buttonRef,
  title,
  count,
  avatar,
  previewText,
  isPlaceholder = false,
  ariaExpanded,
  ariaLabel,
  onClick,
  className,
}: MediaTeaserCardProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={join('hhc-media-teaser', className)}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      <span className="hhc-media-teaser__header">
        <strong>{title}</strong>
        {count !== undefined && count !== null ? (
          <span className="hhc-media-teaser__count">{count}</span>
        ) : null}
        <ChevronsUpDown size={16} aria-hidden="true" className="hhc-media-teaser__chevron" />
      </span>
      <span className="hhc-media-teaser__row">
        {avatar ? (
          <span className="hhc-media-teaser__avatar" aria-hidden="true">
            {avatar}
          </span>
        ) : null}
        <span
          className={join(
            'hhc-media-teaser__preview',
            isPlaceholder && 'hhc-media-teaser__preview--placeholder',
          )}
        >
          {previewText}
        </span>
      </span>
    </button>
  );
}
