import {RotateCw, RotateCcw, ZoomIn, ZoomOut} from 'lucide-react';
import {useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode} from 'react';
import {IconButton} from '../controls.js';
import {Dialog} from '../overlays.js';

const controls = {
  'zh-Hant': ['放大', '縮小', '向右旋轉', '重設檢視'],
  'zh-Hans': ['放大', '缩小', '向右旋转', '重置视图'],
  en: ['Zoom in', 'Zoom out', 'Rotate right', 'Reset view'],
  ja: ['拡大', '縮小', '右に回転', '表示をリセット'],
  ko: ['확대', '축소', '오른쪽으로 회전', '보기 초기화']
};

export type PassportPhotoPreviewProps = {
  source?: string | Blob;
  title: string;
  alt?: string;
  closeLabel: string;
  locale: keyof typeof controls;
  pending?: string;
  error?: string;
  onClose: () => void;
  onLoad?: () => void;
  onError?: () => void;
  actions?: ReactNode;
};

function previewUrl(source: string | Blob) {
  if (typeof source === 'string') {
    return /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(source) ? source : undefined;
  }
  if (source.type === 'image/jpeg' || source.type === 'image/png') return URL.createObjectURL(source);
}

/** Mount while open. The caller owns authorization, expiry and the in-memory source. */
export function PassportPhotoPreview({
  source, title, alt = title, closeLabel, locale, pending, error, onClose, onLoad, onError, actions
}: PassportPhotoPreviewProps) {
  const [zoomIn, zoomOut, rotate, reset] = controls[locale];
  const [url, setUrl] = useState<string>();
  const [aspect, setAspect] = useState<number>();
  const [zoom, setZoom] = useState(1);
  const [angle, setAngle] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, {x: number; y: number}>());
  const callbacks = useRef({onError, onClose});
  useLayoutEffect(() => { callbacks.current = {onError, onClose}; });
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) callbacks.current.onClose();
    }
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  useLayoutEffect(() => {
    pointers.current.clear();
    setAspect(undefined);
    setZoom(1);
    setAngle(0);
    if (source === undefined || pending || error) {
      setUrl(undefined);
      return;
    }
    let next: string | undefined;
    try {
      next = previewUrl(source);
    } catch {
      // Object URLs are unavailable in some restricted browser contexts.
    }
    setUrl(next);
    if (!next) callbacks.current.onError?.();
    return () => {
      if (next && typeof source !== 'string') URL.revokeObjectURL(next);
    };
  }, [source, pending, error]);

  function scale(next: number) {
    return Math.max(1, Math.min(4, next));
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const before = points.get(event.pointerId);
    if (!before) return;
    const {clientX: x, clientY: y, currentTarget: element} = event;
    points.set(event.pointerId, {x, y});
    if (points.size === 1) {
      element.scrollLeft += before.x - x;
      element.scrollTop += before.y - y;
      return;
    }
    const other = [...points.entries()].find(([id]) => id !== event.pointerId)![1];
    const distance = Math.hypot(before.x - other.x, before.y - other.y);
    if (distance > 0) {
      const factor = Math.hypot(x - other.x, y - other.y) / distance;
      setZoom(current => scale(current * factor));
    }
  }
  // Keep the point at the centre of the viewport stable across zoom steps.
  const previousZoom = useRef(1);
  useLayoutEffect(() => {
    const element = viewport.current;
    const factor = zoom / previousZoom.current;
    previousZoom.current = zoom;
    const frame = element?.firstElementChild;
    if (!element || !frame) return;
    function offset(scroll: number, size: number, content: number) {
      return content / factor <= size ? (content - size) / 2 : (scroll + size / 2) * factor - size / 2;
    }
    element.scrollLeft = offset(element.scrollLeft, element.clientWidth, frame.clientWidth);
    element.scrollTop = offset(element.scrollTop, element.clientHeight, frame.clientHeight);
  }, [zoom]);

  // Size the scrollable frame to the rotated photo, keeping all four edges reachable.
  const sideways = angle % 180 !== 0;
  const ratio = aspect && sideways ? 1 / aspect : aspect || 1;
  return (
    <Dialog isOpen title={title} closeLabel={closeLabel} onOpenChange={open => { if (!open) onClose(); }}>
      <div className="hhc-passport-preview" data-sentry-mask="" data-sentry-block="">
        {pending && <span role="status" aria-busy="true">{pending}</span>}
        {error && <span role="alert">{error}</span>}
        {url && <>
          <div className="hhc-passport-preview__scroll" ref={viewport} tabIndex={0} role="region" aria-label={alt}
            onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2)}
            onPointerDown={event => {
              if (event.button !== 0 || pointers.current.size >= 2) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              pointers.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
            }}
            onPointerMove={move}
            onLostPointerCapture={event => { pointers.current.delete(event.pointerId); }}>
            <div style={{aspectRatio: ratio, width: `min(${zoom * 100}%, ${100 * ratio * zoom}cqh)`}}>
              <img key={url} src={url} alt={alt} draggable={false}
                style={{width: sideways ? `${100 / ratio}%` : '100%', transform: `translate(-50%, -50%) rotate(${angle}deg)`}}
                onLoad={({currentTarget}) => {
                  setAspect(currentTarget.naturalWidth / currentTarget.naturalHeight || 1);
                  onLoad?.();
                }}
                onError={() => { setUrl(undefined); onError?.(); }} />
            </div>
          </div>
          <div className="hhc-passport-actions">
            <IconButton type="button" variant="ghost" icon={<ZoomIn />} aria-label={zoomIn}
              onPress={() => setZoom(scale(zoom + 0.5))} isDisabled={zoom >= 4} />
            <IconButton type="button" variant="ghost" icon={<ZoomOut />} aria-label={zoomOut}
              onPress={() => setZoom(scale(zoom - 0.5))} isDisabled={zoom <= 1} />
            <output>{Math.round(zoom * 100)}% · {angle}°</output>
            <IconButton type="button" variant="ghost" icon={<RotateCw />} aria-label={rotate}
              onPress={() => setAngle((angle + 90) % 360)} />
            <IconButton type="button" variant="ghost" icon={<RotateCcw />} aria-label={reset}
              onPress={() => { setZoom(1); setAngle(0); }} />
          </div>
          {aspect && actions && <div className="hhc-passport-actions">{actions}</div>}
        </>}
      </div>
    </Dialog>
  );
}
