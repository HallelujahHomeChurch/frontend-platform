import {getCountryCallingCode, parsePhoneNumberFromString, type CountryCode} from 'libphonenumber-js/min';

export type PhoneDraft = {
  region: CountryCode | null;
  raw: string;
  /** Suppress a misleading normalized preview until the user edits the stored number. */
  nonRoundTrippable?: true;
};
export type PhoneRules = {required: boolean; use: 'mobile' | 'emergency' | 'annualEmergency'};
export type PhoneResult =
  | {ok: true; value: string | null}
  | {ok: false; reason: 'region' | 'invalid' | 'extension' | 'required'};

/** Split only stored international numbers that round-trip without changing their value. */
export function phoneDraft(value: string | null): PhoneDraft {
  const raw = value ?? '';
  if (/^\+[1-9]\d{1,14}$/.test(raw)) {
    const phone = parsePhoneNumberFromString(raw, {extract: false});
    if (phone?.country && phone.isPossible() && phone.number === raw) {
      const draft = {region: phone.country, raw: phone.nationalNumber};
      const result = resolvePhone(draft, {required: true, use: 'mobile'});
      if (result.ok && result.value === raw) return draft;
    }
  }
  const stored = {region: null, raw};
  const preview = resolvePhone(stored, {required: false, use: 'mobile'});
  return preview.ok && preview.value && preview.value !== raw
    ? {...stored, nonRoundTrippable: true}
    : stored;
}

/** For new or edited values only. Possible length does not verify reachability or mobile service. */
export function resolvePhone({region, raw}: PhoneDraft, rules: PhoneRules): PhoneResult {
  const input = raw.normalize('NFKC').trim();
  if (!input) return rules.required ? {ok: false, reason: 'required'} : {ok: true, value: null};
  const international = input.startsWith('+');
  if (/(?:ext\.?|x|#|;|,|分機|分机)\s*\d+$/i.test(input)) return {ok: false, reason: 'extension'};
  if (!/^\+?[\d ().-]+$/.test(input)) return {ok: false, reason: 'invalid'};
  if (!international && !region) return {ok: false, reason: 'region'};
  const phone = parsePhoneNumberFromString(input, {
    defaultCountry: international ? undefined : region ?? undefined,
    extract: false
  });
  if (phone?.ext) return {ok: false, reason: 'extension'};
  if (!phone?.isPossible() || !/^\+[1-9]\d{1,14}$/.test(phone.number)
    || (!international && region && phone.countryCallingCode !== getCountryCallingCode(region))
    || (rules.use === 'annualEmergency' && phone.number.length < 8)) {
    return {ok: false, reason: 'invalid'};
  }
  return {ok: true, value: phone.number};
}
