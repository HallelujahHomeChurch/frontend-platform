import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it, vi} from 'vitest';
import {Checkbox, Radio, SearchableSelect, Textarea} from './index.js';

it('preserves browser form semantics and excludes disabled choices', async () => {
  const user = userEvent.setup();
  const {container} = render(<form>
    <Radio aria-label="A" name="room" value="A" defaultChecked />
    <Radio aria-label="B" name="room" value="B" />
    <Checkbox name="agree" />
    <Textarea name="note" />
    <fieldset disabled><Checkbox name="locked" defaultChecked /></fieldset>
  </form>);
  await user.click(screen.getByLabelText('B'));
  await user.click(screen.getAllByRole('checkbox')[0]!);
  await user.type(screen.getByRole('textbox'), 'note');
  expect(Object.fromEntries(new FormData(container.querySelector('form')!))).toEqual({room: 'B', agree: 'on', note: 'note'});
});

it('keeps a disabled search selection visible and closed', () => {
  render(<SearchableSelect label="Place" isDisabled selectedLabel="Taiwan" selectedKey="TW"
    inputValue="" items={[{id:'TW', label:'Taiwan'}]} emptyText="Empty" loadingText="Loading"
    onInputChange={vi.fn()} onSelectionChange={vi.fn()} />);
  expect(screen.getByRole('button')).toBeDisabled();
  expect(screen.getByText('Taiwan', {selector: 'button *'})).toBeVisible();
});
