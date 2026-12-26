import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, it, vi} from 'vitest';
import {PassportPhotoField, PassportPhotoPreview, PassportScanReview} from './index.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const labels = {add: 'Choose', replace: 'Replace', drop: 'Drop photo', remove: 'Remove', tooManyFiles: 'One photo only'};
const file = new File(['test'], 'private-sample.jpg', {type: 'image/jpeg'});

it('preserves the input across camera handoff, cancellation, change and unmount', async () => {
  const user = userEvent.setup();
  const onFile = vi.fn();
  const onPicking = vi.fn();
  const view = (compact = false) =>
    <PassportPhotoField label="Photo" description="JPG or PNG" labels={labels} compact={compact}
      onFile={onFile} onPicking={value => onPicking(value)} />;
  const {rerender, unmount} = render(view());
  const input = screen.getByLabelText('Photo');
  expect(input).toHaveAttribute('accept', 'image/jpeg,image/png');
  expect(input).not.toHaveAttribute('multiple');
  const choose = screen.getByRole('button', {name: 'Choose'});
  expect(choose).toHaveAccessibleDescription('JPG or PNG');
  await user.click(choose);
  rerender(view(true));
  expect(screen.getByLabelText('Photo')).toBe(input);
  fireEvent(input, new Event('cancel'));
  expect(onFile).not.toHaveBeenCalled();
  await user.click(choose);
  fireEvent.change(input, {target: {files: [file]}});
  expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
  expect(input).toHaveValue('');
  await user.click(choose);
  unmount();
  expect(onPicking.mock.calls).toEqual([[true], [false], [true], [false], [true], [false]]);
});

it('accepts a single replacement, keeps selection on failure and restores focus on removal', async () => {
  const user = userEvent.setup();
  const onFile = vi.fn();
  const onRemove = vi.fn();
  const onPicking = vi.fn();
  const props = {label: 'Photo', labels, onFile, onRemove, onPicking};
  const {rerender} = render(<PassportPhotoField {...props} selected="Stored" />);
  const drop = (...files: File[]) => fireEvent.drop(screen.getByTestId('file-upload-dropzone'), {dataTransfer: {files}});
  drop(file, file);
  expect(screen.getByRole('alert')).toHaveTextContent('One photo only');
  expect(onFile).not.toHaveBeenCalled();
  drop(file);
  expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
  expect(onPicking).not.toHaveBeenCalled();
  expect(screen.queryByText(file.name)).toBeNull();
  rerender(<PassportPhotoField {...props} compact selected="Stored" error="Invalid" />);
  expect(screen.getByText('Stored')).toBeVisible();
  const replace = screen.getByRole('button', {name: 'Replace'});
  expect(replace).toHaveAccessibleDescription('Invalid');
  await user.click(screen.getByRole('button', {name: 'Remove'}));
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(replace).toHaveFocus();
  rerender(<PassportPhotoField {...props} pending status="Saving" isDisabled accept="image/*" />);
  expect(screen.getByText('Saving')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByLabelText('Photo')).toHaveAttribute('accept', 'image/*');
  drop(file);
  expect(onFile).toHaveBeenCalledTimes(1);
});

const preview = {title: 'Preview', alt: 'Photo', closeLabel: 'Close', locale: 'en'} as const;
const data = 'data:image/jpeg;base64,/9j/2Q==';

it('only offers actions after decode and resets preview controls, including on replacement', async () => {
  const user = userEvent.setup();
  const onLoad = vi.fn();
  const onClose = vi.fn();
  const view = (source: string) =>
    <PassportPhotoPreview {...preview} source={source} onLoad={onLoad} onClose={onClose} actions={<button>Use</button>} />;
  const {rerender} = render(view(data));
  expect(screen.getByRole('dialog', {name: 'Preview'})).toBeVisible();
  const image = screen.getByRole('img', {name: 'Photo'});
  expect(image.closest('[data-sentry-block][data-sentry-mask]')).not.toBeNull();
  expect(screen.queryByText('Use')).toBeNull();
  fireEvent.load(image);
  expect(onLoad).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Use')).toBeVisible();
  await user.click(screen.getByRole('button', {name: 'Zoom in'}));
  await user.click(screen.getByRole('button', {name: 'Rotate right'}));
  expect(screen.getByText('150% · 90°')).toBeVisible();
  await user.click(screen.getByRole('button', {name: 'Reset view'}));
  expect(screen.getByText('100% · 0°')).toBeVisible();
  rerender(view('data:image/png;base64,AAAA'));
  expect(screen.queryByText('Use')).toBeNull();
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('revokes each object URL and dismisses the preview on page hide', () => {
  const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {static createObjectURL = create; static revokeObjectURL = revoke});
  const onClose = vi.fn();
  const view = () => <PassportPhotoPreview {...preview} source={new Blob(['image'], {type: 'image/png'})} onClose={onClose} />;
  const {rerender, unmount} = render(view());
  expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:first');
  rerender(view());
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:first');
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  expect(onClose).toHaveBeenCalledTimes(1);
  unmount();
  expect(revoke).toHaveBeenLastCalledWith('blob:second');
});

it('rejects external or active content and reports decode failures without exposing actions', () => {
  const onError = vi.fn();
  const view = (source: string | Blob) =>
    <PassportPhotoPreview {...preview} source={source} onError={onError} onClose={vi.fn()} actions="Use" />;
  const {rerender} = render(view('https://example.invalid/photo'));
  expect(screen.queryByRole('img')).toBeNull();
  rerender(view(new Blob(['test'], {type: 'image/svg+xml'})));
  expect(screen.queryByRole('img')).toBeNull();
  rerender(view(data));
  fireEvent.error(screen.getByRole('img'));
  expect(onError).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('Use')).toBeNull();
});

it('shows only available suggestions, masks private details and keeps review controlled', async () => {
  const user = userEvent.setup();
  const onApply = vi.fn();
  const onSkip = vi.fn();
  const rows = [{label: 'Family'}, {label: 'Expiry', before: '2030', value: '2031'}];
  const {rerender} = render(<PassportScanReview title="Review" rows={rows} applyLabel="Apply"
    skipLabel="Skip" onApply={onApply} onSkip={onSkip} />);
  expect(screen.queryByText('Family')).toBeNull();
  const row = screen.getByRole('definition');
  expect(row).toHaveTextContent('2030 → 2031');
  expect(row.closest('[data-sentry-block][data-sentry-mask]')).not.toBeNull();
  await user.click(screen.getByRole('button', {name: 'Apply'}));
  await user.click(screen.getByRole('button', {name: 'Skip'}));
  expect(onApply).toHaveBeenCalledTimes(1);
  expect(onSkip).toHaveBeenCalledTimes(1);
  rerender(<PassportScanReview rows={rows} />);
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<PassportScanReview rows={[{label: 'Family'}]} />);
  expect(screen.queryByRole('definition')).toBeNull();
});

it('clears a rejected drop on removal without replacing the camera input', async () => {
  const user = userEvent.setup();
  render(<PassportPhotoField label="Photo" labels={labels} selected="Selected" onFile={vi.fn()} onRemove={vi.fn()} />);
  const input = screen.getByLabelText('Photo');
  fireEvent.drop(screen.getByTestId('file-upload-dropzone'), {dataTransfer: {files: [file, file]}});
  expect(screen.getByRole('alert')).toHaveTextContent(labels.tooManyFiles);
  await user.click(screen.getByRole('button', {name:'Remove'}));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Photo')).toBe(input);
  expect(screen.getByRole('button', {name:'Replace'})).toHaveFocus();
});

it('supports a double click to enlarge and return to fit without changing the orientation', () => {
  render(<PassportPhotoPreview {...preview} source={data} onClose={vi.fn()} />);
  const image = screen.getByRole('img');
  fireEvent.load(image);
  fireEvent.doubleClick(image);
  expect(screen.getByText('200% · 0°')).toBeVisible();
  fireEvent.doubleClick(image);
  expect(screen.getByText('100% · 0°')).toBeVisible();
});

it('limits pinch zoom and stops panning when capture ends', () => {
  render(<PassportPhotoPreview {...preview} source={data} onClose={vi.fn()} />);
  const region = screen.getByRole('region');
  region.setPointerCapture = vi.fn();
  const touch = (pointerId: number, clientX: number) => ({pointerId, clientX, clientY: 80, button: 0, pointerType:'touch'});
  fireEvent.pointerDown(region, touch(1, 50));
  fireEvent.pointerDown(region, touch(2, 100));
  fireEvent.pointerMove(region, touch(2, 150));
  expect(screen.getByText('200% · 0°')).toBeVisible();
  fireEvent.pointerMove(region, touch(2, 300));
  expect(screen.getByText('400% · 0°')).toBeVisible();
  fireEvent.lostPointerCapture(region, touch(2, 300));
  fireEvent.pointerMove(region, touch(1, 35));
  expect(region.scrollLeft).toBe(15);
  fireEvent.lostPointerCapture(region, touch(1, 35));
  fireEvent.pointerMove(region, touch(1, 10));
  expect(region.scrollLeft).toBe(15);
});
