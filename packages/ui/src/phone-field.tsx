import {getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString} from 'libphonenumber-js/min';
import {useId, useMemo, useState} from 'react';
import {Input, Label, SearchableSelect, TextField} from './forms.js';
import {resolvePhone, type PhoneDraft, type PhoneRules} from './phone.js';

export type PhoneFieldLabels = {
  number: string;
  countryCode: string;
  noCountries: string;
  hint: string;
  preview: string;
  region: string;
  invalid: string;
  extension: string;
  required: string;
};

export type PhoneFieldProps = {
  labels: PhoneFieldLabels;
  locale: string;
  disabled?: boolean;
  invalid?: boolean;
  name: string;
  id?: string;
  value: PhoneDraft;
  rules: PhoneRules;
  onChange: (value: PhoneDraft) => void;
};

function hasInternationalPrefix(raw: string) {
  return raw.normalize('NFKC').trimStart().startsWith('+');
}

function searchTerm(text: string) {
  return text.normalize('NFKC').trim().toLowerCase();
}

function countries(locale: string) {
  const names = new Intl.DisplayNames([locale], {type: 'region'});
  const english = new Intl.DisplayNames(['en'], {type: 'region'});
  const aliases: Record<string, string> = {
    TW: '台灣 臺灣 台湾', CN: '中國 中国', MY: 'Malaysia 馬來西亞 马来西亚', JP: '日本'
  };
  const collator = new Intl.Collator(locale);
  return getCountries().map(id => {
    const label = `${names.of(id) ?? id} +${getCountryCallingCode(id)}`;
    return {id, label, search: searchTerm(`${label} ${english.of(id)} ${id} ${aliases[id] ?? ''}`)};
  }).sort((a, b) => a.id === 'TW' ? -1 : b.id === 'TW' ? 1 : collator.compare(a.label, b.label));
}

export function PhoneField({labels, locale, disabled, invalid, name, id, value, rules, onChange}: PhoneFieldProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  const items = useMemo(() => countries(locale), [locale]);
  const term = searchTerm(query);
  const result = resolvePhone(value, rules);
  // Derive the effective prefix for display and FormData without editing a stored value.
  const explicit = result.ok && result.value && hasInternationalPrefix(value.raw)
    ? parsePhoneNumberFromString(result.value, {extract: false})
    : undefined;
  const region = explicit ? explicit.country ?? null : value.region;
  const selected = items.find(item => item.id === region);
  const error = invalid && !result.ok ? labels[result.reason] : null;
  return (
    <div className="hhc-phone">
      <input type="hidden" name={name + 'Country'} value={region ?? ''} disabled={disabled} />
      <div onChange={event => event.stopPropagation()}>
        <SearchableSelect
          label={labels.countryCode}
          isDisabled={disabled || Boolean(explicit)}
          inputValue={query}
          onInputChange={setQuery}
          onOpenChange={setOpen}
          selectedKey={region}
          selectedLabel={selected?.label ?? (explicit ? '+' + explicit.countryCallingCode : undefined)}
          emptyText={labels.noCountries}
          loadingText={labels.countryCode}
          items={open ? items.filter(item => item.search.includes(term)) : selected ? [selected] : []}
          onSelectionChange={key => {
            if (!explicit && isSupportedCountry(key) && key !== value.region) onChange({raw: value.raw, region: key});
          }}
        />
      </div>
      <TextField
        id={id}
        name={name}
        type="tel"
        autoComplete="off"
        isDisabled={disabled}
        isRequired={rules.required}
        isInvalid={Boolean(error)}
        aria-describedby={descriptionId}
        value={value.raw}
        onChange={raw => onChange({raw, region: hasInternationalPrefix(raw) ? null : value.region})}
      >
        <Label>{labels.number}</Label>
        <Input inputMode="tel" />
      </TextField>
      <div id={descriptionId} className="hhc-phone__description">
        {labels.hint}
        {!value.nonRoundTrippable && result.ok && result.value && <div>{labels.preview} <bdi dir="ltr">{result.value}</bdi></div>}
        {error && <div className="hhc-field__error" role="alert">{error}</div>}
      </div>
    </div>
  );
}
