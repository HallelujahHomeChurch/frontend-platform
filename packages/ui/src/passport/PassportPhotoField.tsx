import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {Button} from '../controls.js';
import {FileUploadField} from '../forms.js';

export type PassportPhotoFieldProps = {
  label: string;
  description?: string;
  labels: {add: string; drop: string; tooManyFiles: string; replace?: string; remove?: string};
  /** Localized selection status. Never supply a filename. */
  selected?: string;
  compact?: boolean;
  isDisabled?: boolean;
  pending?: boolean;
  status?: string;
  error?: string;
  actions?: ReactNode;
  accept?: 'image/jpeg,image/png' | 'image/*';
  onPicking?: (picking: boolean) => void;
  onFile: (file: File) => void;
  onRejected?: () => void;
  onRemove?: () => void;
};

export function PassportPhotoField({
  label, description, labels, selected, compact, isDisabled, pending, status, error, actions,
  accept = 'image/jpeg,image/png', onPicking, onFile, onRejected, onRemove
}: PassportPhotoFieldProps) {
  const [tooMany, setTooMany] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const notify = useRef(onPicking);
  useLayoutEffect(() => { notify.current = onPicking; });
  useLayoutEffect(() => {
    const element = picker.current!;
    let picking = false;
    function start(event: Event) {
      if (picking || !(event.target instanceof HTMLInputElement) || event.target.type !== 'file') return;
      picking = true;
      notify.current?.(true);
    }
    function finish() {
      if (picking) notify.current?.(false);
      picking = false;
    }
    // The camera can hide the page and cancel without bubbling. A drop does not open a picker.
    element.addEventListener('click', start, true);
    element.addEventListener('change', finish, true);
    element.addEventListener('cancel', finish, true);
    return () => {
      element.removeEventListener('click', start, true);
      element.removeEventListener('change', finish, true);
      element.removeEventListener('cancel', finish, true);
      finish();
    };
  }, []);

  return (
    <div className="hhc-passport-field" data-compact={compact || undefined} data-sentry-block="" data-sentry-mask="">
      {compact && selected && <strong>{label}</strong>}
      {selected && <span role="status">{selected}</span>}
      <div className="hhc-passport-field__controls">
        <div ref={picker} className="hhc-passport-field__picker">
          <FileUploadField label={label} description={description} accept={accept}
            maxFiles={1} items={[]} isDisabled={isDisabled} error={tooMany ? labels.tooManyFiles : error}
            labels={{...labels, add: selected && labels.replace ? labels.replace : labels.add,
              selectedFiles: label, totalSizeExceeded: labels.tooManyFiles,
              filesAdded: () => '', fileRemoved: () => ''}}
            removeLabel={() => labels.remove ?? ''} onRemove={() => {}}
            onFilesRejected={() => { setTooMany(true); onRejected?.(); }}
            onFilesAdded={files => { setTooMany(false); onFile(files[0]); }} />
        </div>
        {actions}
        {onRemove && labels.remove && (
          <Button type="button" variant="ghost" isDisabled={isDisabled} onPress={() => {
            setTooMany(false);
            picker.current?.querySelector('button')?.focus();
            onRemove();
          }}>{labels.remove}</Button>
        )}
      </div>
      <span role="status" aria-busy={pending}>{status}</span>
    </div>
  );
}
