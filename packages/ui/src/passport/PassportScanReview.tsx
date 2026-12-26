import {Button} from '../controls.js';

export type PassportScanReviewProps = {
  title?: string;
  rows: readonly {label: string; before?: string; value?: string}[];
  applyLabel?: string;
  skipLabel?: string;
  onApply?: () => void;
  onSkip?: () => void;
  isDisabled?: boolean;
};

export function PassportScanReview({
  title, rows, applyLabel, skipLabel, onApply, onSkip, isDisabled
}: PassportScanReviewProps) {
  const suggestions = rows.filter(row => row.value);
  if (!suggestions.length) return null;
  return (
    <div className="hhc-passport-review" data-sentry-block="" data-sentry-mask="">
      {title && <strong role="status">{title}</strong>}
      <dl>
        {suggestions.map(({label, before, value}) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{before && <><bdi>{before}</bdi> → </>}<strong><bdi>{value}</bdi></strong></dd>
          </div>
        ))}
      </dl>
      <div className="hhc-passport-actions">
        {onApply && applyLabel && <Button type="button" isDisabled={isDisabled} onPress={() => onApply()}>{applyLabel}</Button>}
        {onSkip && skipLabel && <Button type="button" isDisabled={isDisabled} variant="ghost" onPress={() => onSkip()}>{skipLabel}</Button>}
      </div>
    </div>
  );
}
