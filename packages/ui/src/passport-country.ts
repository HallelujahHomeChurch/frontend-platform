import iso from 'i18n-iso-countries';

const names = { 'zh-Hant': '中華民國', 'zh-Hans': '中华民国', en: 'Republic of China', ja: '中華民国', ko: '중화민국' };
const codes = Object.entries(iso.getAlpha2Codes()).filter(([id]) => id !== 'XK');
const lists = new Map<string, ReturnType<typeof buildCountries>>();

function buildCountries(locale: string) {
  const local = new Intl.DisplayNames([locale], {type: 'region'});
  const english = new Intl.DisplayNames(['en'], {type: 'region'});
  const collator = new Intl.Collator(locale);
  const rows = codes.map(([id, alpha3]) => {
    const label = id === 'TW' ? names[locale as keyof typeof names] ?? names.en : local.of(id) ?? id;
    const aliases = id === 'TW' ? '台灣 臺灣 台湾 中華民國 Taiwan 대만' : '';
    return {id, alpha3, label, english: id === 'TW' ? names.en : english.of(id),
      search: [id, alpha3, label, english.of(id), aliases].join(' ').normalize('NFKC').toLowerCase()};
  }).sort((a, b) => collator.compare(a.label, b.label));
  const labels = new Map<string, string>();
  for (const row of rows) {
    labels.set(row.id, row.label);
    labels.set(row.alpha3, row.label);
  }
  return {rows, labels};
}

// Cache public ISO metadata only. Never normalize or store a participant's input.
function countries(locale: string) {
  let list = lists.get(locale);
  if (!list) {
    list = buildCountries(locale);
    lists.set(locale, list);
  }
  return list;
}

export function passportCountries(locale: string) {
  return countries(locale).rows;
}

export function passportCountryName(locale: string, value: string) {
  const code = value.trim();
  return /^[a-zA-Z]{2,3}$/.test(code) ? countries(locale).labels.get(code.toUpperCase()) ?? value : value;
}
