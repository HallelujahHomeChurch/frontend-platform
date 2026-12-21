import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {useState} from 'react';
import {expect, it, vi} from 'vitest';
import {PhoneField} from './phone-field.js';
import {phoneDraft, resolvePhone, type PhoneDraft} from './phone.js';

const labels = {
  countryCode: 'Country', noCountries: 'None', number: 'Phone', preview: 'Preview', hint: 'Paste with +',
  required: 'Missing', region: 'Select country', invalid: 'Invalid phone', extension: 'Remove extension'
};
function Example({changed, locale = 'en', disabled = false, initial = phoneDraft(null)}: {initial?: PhoneDraft; changed: (draft: PhoneDraft) => void; locale?: string; disabled?: boolean}) {
  const [value, setValue] = useState(initial);
  return <PhoneField labels={labels} name="mobile" locale={locale} value={value} disabled={disabled}
    rules={{required: true, use: 'mobile'}} invalid onChange={draft => {changed(draft); setValue(draft);}} />;
}

it('separates keyboard search from edits and preserves keystrokes', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<Example changed={changed} />);
  await user.click(screen.getByRole('button', {name: /Country/}));
  const search = await screen.findByRole('searchbox');
  const options = Array.from(document.querySelectorAll('[role="option"]'), option => option.textContent ?? '');
  expect(options.length).toBeGreaterThan(200);
  expect(options).toEqual([...options].sort(new Intl.Collator('en').compare));
  search.focus();
  fireEvent.change(search, {target: {value: '日本'}});
  expect(changed).not.toHaveBeenCalled();
  await user.keyboard('{ArrowDown}{Enter}');
  const input = screen.getByRole('textbox', {name: 'Phone'});
  await user.type(input, '09012345678');
  expect(input).toHaveValue('09012345678');
  expect(screen.getByText(/819012345678/)).toBeInTheDocument();
  expect(changed).toHaveBeenLastCalledWith({region: 'JP', raw: '09012345678'});
});

it('previews and submits the explicit prefix before blur regardless of the previous region', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  const submitted = vi.fn();
  render(<form aria-label="Contact" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    submitted(data.get('mobileCountry'), resolvePhone(changed.mock.lastCall![0], {required: true, use: 'mobile'}));
  }}><Example initial={{region: 'TW', raw: ''}} changed={changed} /></form>);
  const input = screen.getByRole('textbox', {name: 'Phone'});
  expect(screen.getByLabelText('Phone')).toBe(input);
  expect(input).toHaveAttribute('required');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription(/Missing/);
  await user.click(input);
  await user.paste('＋８１ ９０ １２３４ ５６７８');
  expect(screen.getByText(/819012345678/)).toBeInTheDocument();
  const selector = screen.getByRole('button', {name: /Japan.*81/});
  expect(selector).toBeDisabled();
  expect(input).toHaveFocus();
  fireEvent.submit(screen.getByRole('form'));
  expect(submitted).toHaveBeenCalledWith('JP', {ok: true, value: '+819012345678'});
  await user.tab();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(input).toHaveValue('＋８１ ９０ １２３４ ５６７８');
  await user.clear(input);
  expect(selector).toBeEnabled();
});

it('never edits a stored formatted international number on focus and blur', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  const initial = phoneDraft('+81 90 1234 5678');
  render(<Example initial={initial} changed={changed} />);
  const input = screen.getByRole('textbox');
  await user.click(input);
  await user.tab();
  expect(changed).not.toHaveBeenCalled();
  expect(input).toHaveValue(initial.raw);
});

it.each(['zh-TW', 'zh-CN', 'en', 'ja', 'ko'])('locks both controls in %s', locale => {
  render(<Example changed={vi.fn()} locale={locale} disabled />);
  expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.getByRole('button', {name: /Country/})).toBeDisabled();
});

it.each([false, true])('requires a fresh region after international input (interrupted: %s)', async interrupted => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<Example initial={{region: 'TW', raw: ''}} changed={changed} />);
  const input = screen.getByRole('textbox');
  await user.click(input);
  await user.paste(interrupted ? ' ＋８１ ９０ １２３４ ５６７８' : '+819012345678');
  await user.tab();
  expect(screen.getByRole('button', {name: /Japan.*81/})).toBeDisabled();
  if (interrupted) fireEvent.change(input, {target: {value: '+8'}});
  fireEvent.change(input, {target: {value: '09012345678'}});
  const draft = changed.mock.lastCall![0];
  expect(draft).toEqual({region: null, raw: '09012345678'});
  expect(resolvePhone(draft, {required: true, use: 'mobile'})).toEqual({ok: false, reason: 'region'});
  expect(screen.getByRole('alert')).toHaveTextContent(labels.region);
  expect(screen.getByRole('button', {name: /Country/})).toBeEnabled();
});

it('does not preview a changed number for untouched stored digits', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  const initial = phoneDraft('+8860912345678');
  render(<Example initial={initial} changed={changed} />);
  const input = screen.getByRole('textbox');
  await user.click(input);
  await user.tab();
  expect(input).toHaveValue(initial.raw);
  expect(changed).not.toHaveBeenCalled();
  expect(screen.queryByText(labels.preview)).not.toBeInTheDocument();
  fireEvent.change(input, {target: {value: '+8860912345679'}});
  expect(changed).toHaveBeenLastCalledWith({region: null, raw: '+8860912345679'});
  expect(screen.getByText(/886912345679/)).toBeInTheDocument();
});
