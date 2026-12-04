import {createRef, useState} from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import {FilterChipGroup} from '../controls';
import {
  MediaActionPill,
  MediaCard,
  MediaChannelBar,
  MediaDescriptionCard,
  MediaTeaserCard,
} from './MediaWatchPrimitives';
import {
  LiveChatFrame,
  LiveChatMessageRow,
  computeLiveChatPlayerStrip,
  type LiveChatFrameLabels,
} from './LiveChatFrame';

const chatLabels: LiveChatFrameLabels = {
  title: '即時聊天',
  open: '顯示聊天室',
  close: '關閉聊天室',
  latest: '跳到最新',
  placeholder: '聊天…',
  send: '送出',
  pending: '傳送中…',
  options: '聊天室選項',
  times: '顯示時間戳記',
  emoji: '選擇表情符號',
};

describe('FilterChipGroup', () => {
  it('switches selection and supports roving arrow-key focus', () => {
    const onSelectionChange = vi.fn();
    render(
      <FilterChipGroup
        label="影片分類"
        selectedKey="all"
        onSelectionChange={onSelectionChange}
        items={[
          {id: 'all', label: '全部'},
          {id: 'live', label: '直播'},
          {id: 'vod', label: '錄影'},
        ]}
      />,
    );

    const allBtn = screen.getByRole('button', {name: '全部'});
    const liveBtn = screen.getByRole('button', {name: '直播'});
    const vodBtn = screen.getByRole('button', {name: '錄影'});

    expect(allBtn).toHaveAttribute('aria-pressed', 'true');
    expect(liveBtn).toHaveAttribute('aria-pressed', 'false');

    allBtn.focus();
    fireEvent.keyDown(screen.getByRole('toolbar', {name: '影片分類'}), {key: 'ArrowRight'});
    expect(document.activeElement).toBe(liveBtn);

    fireEvent.keyDown(screen.getByRole('toolbar', {name: '影片分類'}), {key: 'End'});
    expect(document.activeElement).toBe(vodBtn);

    fireEvent.click(liveBtn);
    expect(onSelectionChange).toHaveBeenCalledWith('live');
  });
});

describe('MediaCard & MediaChannelBar', () => {
  it('renders channel lockup, badges, duration, and aligned action pills', () => {
    const onLike = vi.fn();
    render(
      <div>
        <MediaCard
          variant="grid"
          thumbnail={<div data-testid="thumb" />}
          badge="● 直播中"
          badgeTone="live"
          duration="1:24:15"
          channelAvatar={<span>HHC</span>}
          channelName="哈利路亞家教會"
          title={<a href="/video/abc">主日聚會｜信心的腳步與應許</a>}
          meta="312 次觀看 · 5 天前"
        />
        <MediaChannelBar
          channelName="哈利路亞家教會"
          channelAvatar={<span>Logo</span>}
          actions={
            <>
              <MediaActionPill pressed onClick={onLike}>
                48
              </MediaActionPill>
              <MediaActionPill>分享</MediaActionPill>
            </>
          }
        />
      </div>,
    );

    expect(screen.getByRole('heading', {name: '主日聚會｜信心的腳步與應許'})).toBeInTheDocument();
    expect(screen.getAllByText('哈利路亞家教會')).toHaveLength(2);
    expect(screen.getByText('1:24:15')).toBeInTheDocument();
    const likePill = screen.getByRole('button', {name: '48'});
    expect(likePill).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(likePill);
    expect(onLike).toHaveBeenCalledOnce();
  });
});

describe('MediaDescriptionCard & MediaTeaserCard', () => {
  it('linkifies URLs, toggles expanded state, and renders teaser card', () => {
    const onOpenComments = vi.fn();
    render(
      <div>
        <MediaDescriptionCard
          metadata={<span>312 次觀看 · 5 天前</span>}
          description="經文連結 https://alive.org.tw/news 請參閱"
          moreLabel="顯示更多"
          lessLabel="收合"
        />
        <MediaTeaserCard
          title="留言"
          count={12}
          previewText="新增留言…"
          isPlaceholder
          onClick={onOpenComments}
        />
      </div>,
    );

    const link = screen.getByRole('link', {name: 'https://alive.org.tw/news'});
    expect(link).toHaveAttribute('href', 'https://alive.org.tw/news');

    const toggle = screen.getByRole('button', {name: '顯示更多'});
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', {name: '收合'})).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', {name: /留言/}));
    expect(onOpenComments).toHaveBeenCalledOnce();
  });
});

describe('LiveChatFrame & computeLiveChatPlayerStrip', () => {
  it('preserves full 16:9 top player height on portrait mobile keyboards and degrades safely on ultra-short viewports', () => {
    // Portrait iPhone (390px wide, visualViewport 510px tall with keyboard open):
    // 16:9 player is 219px -> 510 - 219 = 291px >= 168px -> full 219px preserved!
    expect(computeLiveChatPlayerStrip(390, 510)).toBe(219);
    // Short landscape viewport (640px wide, 260px tall): falls back to 260 - 168 = 92px
    expect(computeLiveChatPlayerStrip(640, 260)).toBe(92);
  });

  it('toggles open/close with focus restoration, displays viewer count, and sets keyboard CSS variables', () => {
    const listeners = new Map<string, () => void>();
    const fakeViewport = {
      width: 390,
      height: 844,
      offsetTop: 0,
      offsetLeft: 0,
      addEventListener: (event: string, cb: () => void) => listeners.set(event, cb),
      removeEventListener: (event: string) => listeners.delete(event),
    };
    Object.defineProperty(window, 'innerHeight', {configurable: true, value: 844});
    Object.defineProperty(window, 'visualViewport', {configurable: true, value: fakeViewport});

    function Harness() {
      const [open, setOpen] = useState(true);
      const [draft, setDraft] = useState('');
      const [times, setTimes] = useState(false);
      return (
        <LiveChatFrame
          open={open}
          onOpenChange={setOpen}
          labels={chatLabels}
          viewerCountLabel="128"
          showTimestamps={times}
          onShowTimestampsChange={setTimes}
          isFrozen={false}
          onScrollStateChange={() => {}}
          onJumpToLatest={() => {}}
          listRef={createRef()}
          draft={draft}
          onDraftChange={setDraft}
          sending={false}
          onSubmit={() => {}}
          collapsedPreview={{text: '平安！願神賜福今天的聚會'}}
        >
          <LiveChatMessageRow
            id="m1"
            authorName="哈利路亞家教會"
            authorKind="official"
            text="歡迎來到主日線上直播"
          />
        </LiveChatFrame>
      );
    }

    const {container} = render(<Harness />);
    expect(screen.getByText('128')).toBeInTheDocument();
    expect(screen.getByText('歡迎來到主日線上直播')).toBeInTheDocument();

    const input = screen.getByLabelText('聊天…');
    input.focus();
    fakeViewport.height = 500;
    act(() => {
      listeners.get('resize')?.();
    });

    const panel = container.querySelector('.hhc-live-chat__panel') as HTMLElement;
    expect(panel).toHaveAttribute('data-keyboard');
    expect(panel.style.getPropertyValue('--chat-player-strip')).toBe('219px');

    fireEvent.click(screen.getByRole('button', {name: '關閉聊天室'}));
    const opener = screen.getByRole('button', {name: '顯示聊天室'});
    expect(opener).toHaveFocus();
    expect(screen.getByText('平安！願神賜福今天的聚會')).toBeInTheDocument();
  });
});
