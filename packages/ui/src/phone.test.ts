import examples from 'libphonenumber-js/examples.mobile.json';
import {getCountries, getExampleNumber} from 'libphonenumber-js/min';
import {expect, it} from 'vitest';
import {phoneDraft, resolvePhone} from './phone.js';

const mobile = {required: true, use: 'mobile'} as const;

it.each([
  ['TW', '０９１２３４５６７８', '+886912345678'],
  ['JP', '09012345678', '+819012345678'],
  ['MY', '0123456789', '+60123456789'],
  ['CN', '13800000000', '+8613800000000'],
  ['IT', '02 36618 300', '+390236618300'],
  ['GB', '020 7946 0018', '+442079460018'],
  ['US', '202-555-0123', '+12025550123'],
  ['TW', '＋８１ ９０ １２３４ ５６７８', '+819012345678'],
  [null, '+80012345678', '+80012345678']
] as const)('resolves and reopens %s (#%#)', (region, raw, value) => {
  expect(resolvePhone({region, raw}, mobile)).toEqual({ok: true, value});
  expect(resolvePhone(phoneDraft(value), mobile)).toEqual({ok: true, value});
});

it('keeps legacy and local text without inventing a region', () => {
  expect(phoneDraft(null)).toEqual({raw: '', region: null});
  expect(phoneDraft('+999123456789')).toEqual({raw: '+999123456789', region: null});
  expect(phoneDraft('+390236618300')).toEqual({raw: '0236618300', region: 'IT'});
  expect(resolvePhone(phoneDraft('09012345678'), mobile)).toEqual({ok: false, reason: 'region'});
  expect(resolvePhone(phoneDraft(null), {...mobile, required: false})).toEqual({ok: true, value: null});
});

it.each([
  [' ', 'required'], ['+', 'invalid'], ['+999123456789', 'invalid'], ['09', 'invalid'],
  ['call 0912345678', 'invalid'], ['+819012345678 ext.123', 'extension'], ['0912345678#123', 'extension']
])('rejects malformed input #%#', (raw, reason) => {
  expect(resolvePhone({raw, region: 'TW'}, mobile)).toEqual({ok: false, reason});
});

it('allows landlines and enforces the annual minimum', () => {
  expect(resolvePhone({region: 'TW', raw: '02 2345 6789'}, {...mobile, use: 'annualEmergency'}))
    .toEqual({ok: true, value: '+886223456789'});
  expect(resolvePhone(phoneDraft('+6831234'), {...mobile, use: 'annualEmergency'}).ok).toBe(true);
  expect(resolvePhone(phoneDraft('+431111'), {...mobile, use: 'emergency'}).ok).toBe(true);
  expect(resolvePhone(phoneDraft('+431111'), {...mobile, use: 'annualEmergency'}).ok).toBe(false);
});

it('round-trips mobile examples for every supported region', () => {
  for (const region of getCountries()) {
    const phone = getExampleNumber(region, examples);
    if (!phone) throw new Error('Missing mobile example for ' + region);
    const expected = {ok: true, value: phone.number};
    const international = {raw: phone.number, region: null};
    expect(resolvePhone({region, raw: phone.formatNational()}, mobile), region).toEqual(expected);
    expect(resolvePhone(international, mobile), region).toEqual(expected);
    expect(resolvePhone(phoneDraft(phone.number), mobile), region).toEqual(expected);
    expect(resolvePhone(international, {...mobile, use: 'annualEmergency'}), region).toEqual(expected);
  }
});

it('marks only stored input whose preview would differ', () => {
  expect(phoneDraft('+8860912345678')).toEqual({raw: '+8860912345678', region: null, nonRoundTrippable: true});
  expect(phoneDraft('+80012345678')).toEqual({raw: '+80012345678', region: null});
  expect(phoneDraft('+999123456789')).toEqual({raw: '+999123456789', region: null});
  expect(phoneDraft('+886912345678')).toEqual({raw: '912345678', region: 'TW'});
});
