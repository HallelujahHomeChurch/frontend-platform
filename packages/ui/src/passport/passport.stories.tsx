import type {Meta, StoryObj} from '@storybook/react-vite';
import {useState} from 'react';
import {Button} from '../controls.js';
import {PassportPhotoField, PassportPhotoPreview, PassportScanReview} from './index.js';
import '../styles.css';

export default {title: 'HHC/Passport', parameters: {layout: 'centered'}} satisfies Meta;
const labels = {add: '選擇照片', drop: '或拖曳照片到這裡', replace: '更換照片', remove: '移除照片', tooManyFiles: '請一次選擇一張照片。'};

function Picker() {
  const [selected, select] = useState(false);
  return <PassportPhotoField label="護照資料頁" description={selected ? undefined : '僅供測試，請使用合成 JPG 或 PNG。'}
    labels={labels} selected={selected ? '已選取照片' : undefined} compact={selected}
    onFile={() => select(true)} onRemove={selected ? () => select(false) : undefined} />;
}

export const ChooseAndReplace: StoryObj = {render: () => <Picker />};
export const InvalidReplacement: StoryObj = {
  render: () => <PassportPhotoField label="護照資料頁" labels={labels} compact selected="已保留原照"
    error="請選擇 JPG 或 PNG。" onFile={() => {}} />
};
export const Pending: StoryObj = {
  render: () => <PassportPhotoField label="護照資料頁" labels={labels} pending status="正在準備照片…" isDisabled onFile={() => {}} />
};

function Review() {
  const [status, setStatus] = useState('');
  return status ? <span role="status">{status}</span> :
    <PassportScanReview title="請依護照核對辨識建議" rows={[
      {label: '護照英文姓'}, {label: '效期', before: '2029-01-01', value: '2034-01-01'},
      {label: '核發國家', value: '日本'}
    ]} applyLabel="採用" skipLabel="略過" onApply={() => setStatus('已採用')} onSkip={() => setStatus('已略過')} />;
}

export const PartialReading: StoryObj = {render: () => <Review />};

function Preview() {
  const [source, setSource] = useState<string>();
  function open() {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 540;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#f4ece0';
    context.fillRect(0, 0, 900, 540);
    context.fillStyle = '#372d2b';
    context.font = 'bold 48px sans-serif';
    context.fillText('SAMPLE', 50, 90);
    context.font = '24px monospace';
    context.fillText('TEST  •  2034-01-01', 50, 180);
    context.fillText('0 1 2 3 4 5 6 7 8 9', 50, 465);
    setSource(canvas.toDataURL());
  }
  return <>
    <Button onPress={open}>預覽合成照片</Button>
    {source && <PassportPhotoPreview source={source} locale="zh-Hant" title="預覽合成照片" closeLabel="關閉"
      onClose={() => setSource(undefined)} actions={<Button onPress={() => setSource(undefined)}>採用照片</Button>} />}
  </>;
}

export const MemoryPreview: StoryObj = {render: () => <Preview />};
