# `@hallelujahhomechurch/ui` — Shared Media & Watch Primitives Data Flow

## Overview

The shared media primitives in `@hallelujahhomechurch/ui` and `@hallelujahhomechurch/ui/player` provide domain-agnostic, WCAG-compliant presentation components for YouTube-parity video libraries, watch pages, and live chat surfaces using the HHC Warm Editorial token system (`--hhc-*`).

Application repositories (`hhc-web`, `admin-fe`) retain ownership of routing, API calls, SSE streams, and playback authorization, passing plain data and callbacks into these presentation primitives.

## Component & Data Flow

```text
Application State (hhc-web / admin-fe)
  ├── Filter State (selectedKey, onSelectionChange)
  │     └──▶ FilterChipGroup (packages/ui/src/controls.tsx)
  │            Renders accessible horizontal pill filter bar (e.g., All / Live / VOD)
  │
  ├── Library / Recommendation Items
  │     └──▶ MediaCard (packages/ui/src/player/MediaWatchPrimitives.tsx)
  │            Variants: 'grid' (desktop 3-col), 'feed' (mobile full-width), 'compact' (sidebar row)
  │            Slots: thumbnail, live/state/duration badge, progress bar, channelAvatar, title, channelName, meta
  │
  ├── Active Video Identity & Actions
  │     ├──▶ MediaChannelBar (left: circular channel avatar + channelName; right: like/share pill buttons)
  │     ├──▶ MediaDescriptionCard (stats + date header, 2-line clamped linkified preview, expand/collapse toggle)
  │     └──▶ MediaTeaserCard (compact mobile entry card shared by VOD Comments and collapsed Live Chat)
  │
  └── Live Stream Chat State (open, viewerCount, messages, composer props)
        └──▶ LiveChatFrame + useVisualViewportChatLayout (packages/ui/src/player/LiveChatFrame.tsx)
               ├── Desktop: bordered sidebar panel aligned to player height (collapses to pill button)
               ├── Mobile Open: 100dvh split sheet below 16:9 top player
               ├── Mobile Keyboard Active: measures visualViewport and preserves full 16:9 player height
               │   while compressing message log above the virtual keyboard
               └── Mobile Closed: renders MediaTeaserCard with latest message preview to reopen chat
```

## Styling & Token Boundaries

- All colors, borders, radii, and focus rings derive exclusively from `@layer hhc.tokens` in `styles.css` (`--hhc-canvas`, `--hhc-surface`, `--hhc-surface-well`, `--hhc-text`, `--hhc-text-muted`, `--hhc-border`, `--hhc-primary-solid`, `--hhc-on-primary`), automatically supporting both Light and Dark (`[data-theme="dark"]`) modes.
- Coarse-pointer devices (`@media (pointer: coarse)`) enforce `44px` minimum interactive hit targets across chips, action pills, and chat controls.
