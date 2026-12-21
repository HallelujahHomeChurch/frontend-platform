import {expect, it} from 'vitest';
import {passportCountries, passportCountryName} from './passport-country.js';

it.each(['zh-Hant','zh-Hans','en','ja','ko'])('uses the same ISO labels for selection, review and export in %s', locale => {
  const rows = passportCountries(locale);
  expect(rows).toHaveLength(249);
  for (const {id, alpha3, label} of rows) {
    expect(passportCountryName(locale, id)).toBe(label);
    expect(passportCountryName(locale, alpha3)).toBe(label);
  }
});

it('preserves unrecognized input and resolves current and legacy codes', () => {
  expect(['TW',' twn ','JP','MYS','CHN'].map(v => passportCountryName('zh-Hant', v)))
    .toEqual(['中華民國','中華民國','日本','馬來西亞','中國']);
  expect(passportCountryName('en', 'TWN')).toBe('Republic of China');
  for (const v of ['', 'XX', 'ZZZ', 'XK', 'ROC', '舊資料', ' TW / JP ']) expect(passportCountryName('zh-Hant',v)).toBe(v);
});
