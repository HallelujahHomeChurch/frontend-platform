import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {useState} from 'react';
import {expect, it, vi} from 'vitest';
import {PhoneField} from './phone-field.js';
import {phoneDraft, type PhoneDraft} from './phone.js';

const labels = {
  countryCode: 'Country', noCountries: 'None', number: 'Phone', preview: 'Preview', hint: 'Paste with +',
  required: 'Missing', region: 'Select country', invalid: 'Invalid phone', extension: 'Remove extension'
};
function Example({changed, locale = 'en', disabled = false}: {changed: (draft: PhoneDraft) => void; locale?: string; disabled?: boolean}) {
  const [value, setValue] = useState(phoneDraft(null));
  return <PhoneField labels={labels} name="mobile" locale={locale} value={value} disabled={disabled}
    rules={{required: true, use: 'mobile'}} invalid onChange={draft => {changed(draft); setValue(draft);}} />;
}

it('separates keyboard search from edits and preserves keystrokes', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<Example changed={changed} />);
  await user.click(screen.getByRole('button', {name: /Country/}));
  const search = await screen.findByRole('searchbox');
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

it('previews paste before blur, preserves raw and updates the selector on blur', async () => {
  const user = userEvent.setup();
  const changed = vi.fn();
  render(<Example changed={changed} />);
  const input = screen.getByRole('textbox', {name: 'Phone'});
  expect(screen.getByLabelText('Phone')).toBe(input);
  expect(input).toHaveAttribute('required');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription(/Missing/);
  await user.click(input);
  await user.paste('＋８１ ９０ １２３４ ５６７８');
  expect(screen.getByText(/819012345678/)).toBeInTheDocument();
  await user.tab();
  expect(changed).toHaveBeenLastCalledWith({region: 'JP', raw: '＋８１ ９０ １２３４ ５６７８'});
});

it.each(['zh-TW', 'zh-CN', 'en', 'ja', 'ko'])('locks both controls in %s', locale => {
  render(<Example changed={vi.fn()} locale={locale} disabled />);
  expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.getByRole('button', {name: /Country/})).toBeDisabled();
});
