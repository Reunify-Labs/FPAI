# First Principle AI — Frontend

## Overview

Frontend codebase for **First Principle AI**, an ed-tech platform that explains concepts from first principles using a block interface. Built for premium UX, zero-latency rendering, and streaming-ready AI interactions.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | [Next.js 16](https://nextjs.org/) (App Router, Turbopack) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS + inline styles (design-token driven) |
| State | React Context + `useReducer` (app shell) |
| Deployment | AWS S3 + CloudFront (static export) |
| Export | `output: "export"` with `trailingSlash: true` |

## Project Structure

```
src/
├── app/                         # Next.js App Router pages
│   ├── layout.tsx               # Root layout (fonts, metadata, OG, favicon)
│   ├── page.tsx                 # Landing page (/)
│   ├── about/page.tsx           # About page (/about)
│   ├── team/page.tsx            # Team page (/team)
│   └── app/page.tsx             # Explore/chat app (/app) — full-screen shell
│
├── components/
│   ├── landing/                 # Landing page sections
│   │   ├── Hero.tsx             # Hero section + chatbox + parallax background
│   │   ├── Mission.tsx          # Mission statement with scroll-triggered light-up
│   │   ├── FundamentalBlocks.tsx # Feature showcase + stars + shooting stars
│   │   ├── Inspiration.tsx      # Inspiration belt + spotlight + statues
│   │   ├── UniverseBackground.tsx # Canvas star field with parallax
│   │   └── NoiseTexture.tsx     # Noise overlay texture
│   │
│   ├── app/                     # Explore app components
│   │   ├── Sidebar.tsx          # Expandable sidebar (memoized MenuItem + RecentItem)
│   │   ├── ChatInput.tsx        # Memoized chat input (typewriter, mic, web search, send)
│   │   ├── MessageList.tsx      # Streaming-ready message renderer + auto-scroll
│   │   ├── GoldenGuideModal.tsx # Lazy-loaded onboarding popup
│   │   ├── SearchModal.tsx      # Lazy-loaded block search dialog
│   │   ├── ErrorBoundary.tsx    # Graceful crash recovery with retry
│   │   └── Icons.tsx            # All SVG icons (React.memo wrapped)
│   │
│   ├── layout/                  # Global layout
│   │   ├── Navbar.tsx           # Responsive navbar with scroll-based logo animation
│   │   ├── Footer.tsx           # Fixed footer (contact, socials, music, glass UI)
│   │   └── PageIndicator.tsx    # Left-side vertical page indicator
│   │
│   └── ui/                      # Shared UI primitives
│       ├── IcebergBottom.tsx     # Reusable iceberg drip pattern
│       └── HexagonBackground.tsx # Interactive hexagon grid
│
├── context/
│   └── ChatContext.tsx           # Central state: useReducer + action creators
│                                 # Manages: conversations, sidebar, modals, input
│
├── hooks/
│   ├── useTypewriter.ts         # Cycling placeholder animation
│   ├── useAutoResize.ts         # Textarea auto-height with max lines
│   ├── useSpeechRecognition.ts  # Browser speech-to-text toggle
│   └── useEscapeKey.ts          # Escape key listener
│
├── types/
│   └── chat.ts                  # All chat interfaces: Message, Conversation,
│                                 # ChatState, ChatAction (discriminated union)
│
├── lib/
│   ├── constants.ts             # Design tokens, colors, fonts, placeholders,
│   │                            # sidebar dimensions, ID generator
│   └── utils.ts                 # Tailwind cn() utility
│
public/
├── assets/                      # Static assets (logos, icons, images, music)
│   ├── logo.svg                 # First Principle logo
│   ├── Card.png                 # OG link preview card (1512x982)
│   ├── MUSIC.mp3                # Background music
│   ├── Statues/                 # Inspiration section statue PNGs
│   └── ...
└── icon.svg                     # Favicon
```

## Architecture — App Shell (/app)

The `/app` page is a full-screen chat interface (like ChatGPT/Claude/Grok) built with a production-grade architecture:

### State Management

All state flows through a single `useReducer` in `ChatContext`:

```
ChatProvider (page.tsx)
  └── useReducer(chatReducer, initialState)
       ├── conversations[]     # All block/chat sessions
       ├── activeView          # Current sidebar selection
       ├── sidebarExpanded     # Sidebar open/closed
       ├── guideOpen           # Golden Guide modal
       ├── searchOpen          # Search modal
       ├── inputValue          # Persists across view switches
       └── inputFeatures       # Web search toggle, etc.
```

**Actions** are a TypeScript discriminated union — every state transition is explicit and traceable. No prop drilling; all components use `useChat()` hook.

### Performance Strategy

| Technique | Where | Why |
|-----------|-------|-----|
| `React.memo` | Icons, MenuItem, RecentItem, MessageBubble, ChatInput | Prevent cascade re-renders |
| `React.lazy` | GoldenGuideModal, SearchModal | Code-split modals (not loaded until opened) |
| Custom memo comparator | MessageBubble | Only re-render on content/streamStatus change |
| Smart auto-scroll | MessageList | Only scroll if user is near bottom (<150px) |
| Design tokens | `lib/constants.ts` | Avoid inline object recreation |
| `useCallback` everywhere | All event handlers | Stable references for memoized children |

### Streaming Architecture (Backend-Ready)

Messages have a `streamStatus` field: `idle` → `streaming` → `complete` → `error`.

When backend is wired:
1. User sends message → `ADD_MESSAGE` action with `role: "user"`
2. Create assistant placeholder → `ADD_MESSAGE` with `streamStatus: "idle"`
3. SSE stream opens → `UPDATE_MESSAGE` with `streamStatus: "streaming"`, append tokens
4. Stream ends → `UPDATE_MESSAGE` with `streamStatus: "complete"`
5. Error → `UPDATE_MESSAGE` with `streamStatus: "error"`

The `MessageBubble` component renders a streaming cursor when `streamStatus === "streaming"`.

### Security

- React's built-in XSS protection for all text rendering (no `dangerouslySetInnerHTML`)
- When markdown rendering is added: DOMPurify sanitization required
- File input resets after each selection (`e.target.value = ""`)
- External links open in `_blank` with implied `noopener`

### Accessibility

- ARIA roles: `menu`, `menuitem`, `dialog`, `log`, `button`
- `aria-label` on every interactive element
- `aria-pressed` for toggle buttons (web search)
- `aria-current="page"` for active nav items
- `aria-live="polite"` on message list for screen readers
- Keyboard: Escape closes modals, Enter selects recents

## Pages

| Route | Description | Key Features |
|-------|-------------|-------------|
| `/` | Landing page | Parallax star field, chatbox with typewriter, scroll animations, inspiration belt with spotlight |
| `/about` | About page | Hexagon background, scroll-reveal sections, iceberg bottom |
| `/team` | Team page | Profile cards, hexagon background, social links |
| `/app` | Explore (chat) | Full-screen shell, expandable sidebar, chat interface, search, golden guide |

## Getting Started

### Prerequisites
- Node.js 20+ (LTS)
- npm 10+

### Install & Run

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Build for Production

```bash
npm run build    # Generates static export in /out
```

### Lint

```bash
npm run lint
```

## Deployment

Static export deployed to **AWS S3 + CloudFront**.

- `next.config.ts` has `output: "export"` and `trailingSlash: true`
- `trailingSlash` ensures `/about` generates `about/index.html` (required for S3 default document resolution)
- Push to `main` triggers deployment pipeline

### Custom Domain (CloudFront)

This repo deploys the frontend to **S3 + CloudFront** via GitHub Actions. To attach a custom domain (e.g. `app.example.com` or `example.com`):

1. Create an **ACM certificate in `us-east-1`** (CloudFront requirement) that covers every domain you want (e.g. `example.com` and `www.example.com`).
2. Validate the certificate via DNS (Route 53 is easiest, otherwise copy the CNAME validation records to your DNS provider).
3. Set GitHub **Repository Variables**:
   - `FRONTEND_SITE_URL`: `https://app.example.com` (include `https://`; used for `metadataBase` + smoke test)
   - `FRONTEND_CUSTOM_DOMAINS`: `app.example.com` (or `example.com,www.example.com`)
   - `FRONTEND_ACM_CERT_ARN`: ACM cert ARN in `us-east-1`
4. Create DNS records pointing to the CloudFront distribution:
   - For subdomains (e.g. `app.` or `www.`): `CNAME` → `<distribution>.cloudfront.net`
   - For apex/root (`example.com`): use Route 53 `A/AAAA ALIAS` (or an `ANAME/ALIAS` feature at your DNS provider)
5. Trigger a deploy (push to `main` or run the workflow) to apply the CloudFront alias + cert update.

### OG / Link Preview

- `metadataBase` in `layout.tsx` is driven by `NEXT_PUBLIC_SITE_URL` (or falls back to the CloudFront domain).
- Card image: `public/assets/Card.png` (1512x982)

## Design System

| Token | Value | Usage |
|-------|-------|-------|
| Background | `#000000` | All page backgrounds |
| Sidebar BG | `#0A0A0A` | App sidebar |
| Accent | `#C47500` | Gold — mic active, guide icons, spotlight |
| Text Primary | `#FFFFFF` | Headings, active items |
| Text Secondary | `rgba(255,255,255,0.6)` | Body text, recent titles |
| Text Muted | `rgba(255,255,255,0.55)` | Inactive sidebar items |
| Border | `rgba(255,255,255,0.06)` | Subtle dividers |
| Font Sans | Source Sans 3 | Body text, inputs |
| Font Mono | AR One Sans | Nav links, sidebar labels, buttons |
| Font Indicator | Overpass Mono | Page indicator |

## Key Internal Notes

- **Music**: Plays on page load (or first interaction if autoplay blocked). Pauses when entering `/app`, stays paused on return. Only restarts on full page refresh.
- **Hydration**: `FundamentalBlocks.tsx` StarField/ShootingStars use `useState` + `useEffect` (not `useRef`) for random generation to avoid SSR/client mismatch.
- **Navbar scroll**: Logo slides to center and nav buttons fade out on scroll down; reverses on scroll up.
- **Inspiration timing**: 7s cycle — name arrives at t=0, spotlight on at t=0.5s, light off at t=6s, switch at t=7s.

## Contact

- **Justin Liao** — CEO, Product & Design
- **Thomas Suen** — CTO, Engineering
- **Manish Ram** — CSO, Research

## Resources

- **Design**: Figma (ask Justin for access)
- **Internal docs**: `.ai_context/` directory
- **Discord**: https://discord.gg/Wej5NcxNFK
