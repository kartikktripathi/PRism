# PRism

<div align="center">

<p align="center">
  <strong>An Open Sourcerer's Playground to Track, Review, and Merge Pull Requests</strong>
</p>

<p align="center">
  A high-performance GitHub intelligence workspace built to monitor your repositories, pull request queues, code reviews, organization activity, and monthly developer analytics in real time.
</p>

<p align="center">
  <a href="https://prism.nstsdc.org/"><strong>Explore Live Demo »</strong></a>
  &nbsp;·&nbsp;
  <a href="https://prism-osdev.vercel.app/"><strong>Backup Demo »</strong></a>
</p>

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-blue?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![Framer Motion](https://img.shields.io/badge/Framer_Motion-12-black?style=flat-square&logo=framer)](https://www.framer.com/motion/)
[![Deployed on Vercel](https://img.shields.io/badge/Deploy-Vercel-black?style=flat-square&logo=vercel)](https://prism-osdev.vercel.app/)
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

</div>

---

## Overview

**PRism** is a full-stack GitHub developer workspace built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **NextAuth.js**, **React Three Fiber**, and **Chart.js**. Instead of jumping across scattered GitHub tabs and notification inboxes, PRism consolidates your active engineering workflow into five focused views powered by GitHub's **REST v3** and **GraphQL v4** APIs.

From a draggable terminal-inspired sign-in window floating over a live 3D WebGL ocean shader to a responsive desktop-and-mobile shell with a `⌘K` / `Ctrl+K` command palette, PRism balances tactile visual polish with practical developer telemetry.

---

## Core Views & Features

### 1. Dashboard (`components/pages/Dashboard.tsx`)
- **30-Day Snapshot Cards:** Displays animated counters (`AnimatedCounter`) for **Repositories Contributed To** (repositories pushed to or with PR activity in the past 30 days), **Commits in Last 30 Days** (via GraphQL `contributionsCollection`), and **Pull Requests Merged** (filtered by `merged_at` over the last 30 days).
- **Contribution Activity Chart:** Interactive `Chart.js` line chart (`react-chartjs-2`) with a switchable **week** (7 days), **month** (30 days), and **year** (365 days) window, timezone-safe local date labels, and custom tooltips.
- **Top Active Repositories:** Ranks your top 3 repositories by commit count across selectable **week**, **month**, or **year** intervals with proportional progress bars.
- **Unified 30-Day Notification & Activity Feed:** Aggregates GitHub inbox notifications (mentions, review requests, assignments, comments), repository stars/forks (`received_events`), opened PRs, and merged PRs into a single chronological feed.
- **Real-Time Contribution Streak:** Computed across a 3-year GraphQL contribution calendar (`app/page.tsx`) walking day-by-day in local calendar time, displayed as a streak badge in the header.

### 2. Issues & PRs (`components/pages/IssuesAndPRs.tsx`)
- **Unified Search & Triage:** Fetches paginated issues (`involves:`), pull requests (`involves:`), and pending review requests (`review-requested:`) via GitHub Search API and merges duplicates.
- **Multi-Dimensional Filtering:** Filter by type (**All**, **Issues**, **PRs**), status (**All**, **Open**, **Merged**, **Closed**), and role (**All**, **Created**, **Assigned**, **Review Requested**), plus trimmed keyword search across title, repository name, and issue/PR number.
- **Flexible Sorting & Summaries:** Sort by **Newest**, **Oldest**, **Most Commented**, or **Recently Updated**, with live summary cards and label pills.

### 3. Reviews & Comments (`components/pages/ReviewsAndComments.tsx`)
- **Pending Review Queue:** Lists open pull requests where your review is requested—including PRs where you were re-requested after a prior review.
- **Commented Pull Requests:** Tracks PR discussions where you have participated (`commenter:`), ordered by most recently updated.
- **Completed Reviews:** Displays pull requests you have already reviewed (`reviewed-by:`) alongside summary counters and quick links.

### 4. Organizations (`components/pages/Organizations.tsx`)
- **Multi-Org Contribution Breakdown:** Queries your GitHub organization memberships (with cursor pagination) alongside 1-year `contributionsCollection` data (`commitContributionsByRepository`, `issueContributionsByRepository`, `pullRequestContributionsByRepository`, `pullRequestReviewContributionsByRepository`) and paginated commenter activity.
- **Per-Organization Metrics:** Tracks commits, PRs, issues, reviews, comment threads, total contributions, and active repository counts per organization.
- **Search & Ranking:** Filter organizations by name/login and sort by total contributions, individual metric categories, or alphabetically.

### 5. GitStats / Developer Dossier (`components/pages/GitStats.tsx`)
- **6-Month Analytics Grid:** Queries 6 months of GraphQL `contributionsCollection` data (commits, PRs, issues, reviews, repositories created, daily contribution calendars, and repository primary languages) alongside batched REST Search API queries for commit and issue timestamps.
- **Developer Personas:** Profiles each month's coding schedule into one of five themed personas based on local commit/issue hour distribution:
  - **Early-Bird Engineer** (*Dawn Catalyst*, 5am–12pm)
  - **Post-Lunch Programmer** (*Midday Engine*, 12pm–5pm)
  - **Shadow Scripter** (*Twilight Architect*, 5pm–9pm)
  - **Nocturnal Developer** (*Midnight Alchemist*, 9pm–5am)
  - **Silent Achiever** (*Quiet Orbit*, 0-activity months)
- **Dedicated Monthly Dossier:** Clicking any month opens a detailed breakdown featuring a **Contribution Clock** bar, **2×2 metrics grid** (repositories worked on, repositories created, PRs opened, most used language), **Activity Pulse** daily bar chart (`MiniBarChart`), **Monthly Shift** percentage comparison against the prior month, and **Apex Day**.
- **Session Caching:** Stores validated 6-month results in `sessionStorage` (keyed by access token under `gitstats_v2_`) for instant tab revisits and browser reloads, while avoiding caching if any Search API batch encounters a rate limit.

---

## Shell, Navigation & Visual System

- **Command Menu (`components/ui/command-menu.tsx`):** Open with `⌘K` / `Ctrl+K` on desktop or the header search button on mobile. Supports full keyboard navigation (`←`, `↑`, `↓`, `→`, `Enter`, `Esc`) adapted to both the 2-column mobile and 3-column desktop grids.
- **Mobile-First Responsive Shell (`app/page.tsx`, `app/globals.css`):**
  - Fixed mobile bottom navigation bar with Primer Octicons and `env(safe-area-inset-bottom)` clearance.
  - Dynamic viewport sizing (`100dvh`), coarse-pointer `44px` minimum touch targets, and dedicated mobile header triggers for quick search and sign-out.
- **3D & Motion Layer:**
  - `LiquidOcean` (`components/ui/liquid-ocean.tsx`): Interactive React Three Fiber / Three.js ocean mesh shader on the sign-in screen.
  - `Dither` (`components/ui/dither.tsx`): Custom post-processing dither shader behind the desktop sidebar navigation.
  - `SpotlightCard` (`components/ui/spotlight-card.tsx`), `FolderPreview` (`components/ui/folder-preview.tsx`), `LineHoverLink` (`components/ui/line-hover-link.tsx`), and `Lenis` smooth scrolling.
- **Resilient Data Layer:** Exponential retry backoff (with `401`/`404` non-retryable detection, timer cleanup on sign-out/unmount, and `AbortController` request cancellation across subpages).

---

## Tech Stack

| Category            | Technology                                                                                | Description                                                 |
| :------------------ | :---------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| **Framework**       | [Next.js 16 (App Router)](https://nextjs.org/)                                            | Server Components, hybrid rendering & API routing           |
| **Language**        | [TypeScript 5](https://www.typescriptlang.org/)                                           | Strict static typing across entire application              |
| **Authentication**  | [NextAuth.js](https://next-auth.js.org/)                                                  | GitHub OAuth integration with secure session handling       |
| **Styling**         | [Tailwind CSS v4](https://tailwindcss.com/)                                               | Modern utility-first CSS engine with PostCSS                |
| **3D & Shaders**    | [React Three Fiber](https://r3f.docs.pmnd.rs/) / [Three.js](https://threejs.org/)         | Custom WebGL shaders and dynamic fluid mesh rendering       |
| **Post-Processing** | [Postprocessing](https://pmndrs.github.io/postprocessing/)                                | Custom retro dither filter pipelines                        |
| **Animation**       | [Framer Motion 12](https://www.framer.com/motion/)                                        | Layout animations, micro-interactions, and page transitions |
| **Smooth Scroll**   | [Lenis](https://lenis.darkroom.engineering/)                                              | Inertial smooth scrolling engine                            |
| **Data Viz**        | [Chart.js](https://www.chartjs.org/) & [React Chartjs 2](https://react-chartjs-2.js.org/) | Interactive contribution breakdown graphs and radar charts  |
| **Icons**           | [GitHub Primer Octicons](https://primer.style/foundations/icons/)                         | Native GitHub icon library                                  |

---

## Project Architecture

```text
PRism/
├── app/                           # Next.js App Router root
│   ├── api/auth/[...nextauth]/    # GitHub OAuth authentication endpoints
│   ├── globals.css                # Tailwind CSS imports & theme variables
│   ├── layout.tsx                 # Root layout & typography setup
│   ├── page.tsx                   # Main dashboard view controller
│   └── providers.tsx              # NextAuth session context provider
├── components/
│   ├── pages/                     # Primary feature modules & views
│   │   ├── Dashboard.tsx          # Real-time metrics, streaks & feeds
│   │   ├── GitStats.tsx           # Wrapped GraphQL analytics & charts
│   │   ├── IssuesAndPRs.tsx       # Searchable PR & issue tracker
│   │   ├── Organizations.tsx      # Multi-org contribution analyzer
│   │   └── ReviewsAndComments.tsx # Code review queues & comment activity
│   └── ui/                        # Reusable interface & visual elements
│       ├── animated-counter.tsx   # Number rolling interpolation
│       ├── command-menu.tsx       # Quick keyboard command palette
│       ├── dashboard-loader.tsx   # Visual loading skeleton sequences
│       ├── dither.tsx             # Custom shader dither effect component
│       ├── folder-preview.tsx     # Dynamic drag-and-drop workspace UI
│       ├── line-hover-link.tsx    # Magnetic link hover animation
│       ├── liquid-ocean.tsx       # 3D fluid water mesh rendering (R3F)
│       └── spotlight-card.tsx     # Mouse-tracking radial highlight cards
├── lib/                           # Core utilities
│   └── utils.ts                   # Class name merger (clsx + tailwind-merge)
└── types/                         # TypeScript interface & type declarations
```

---

## Getting Started

### 1. Prerequisites

- [Node.js](https://nodejs.org/) (version **18.x** or higher recommended)
- [npm](https://www.npmjs.com/) or [pnpm](https://pnpm.io/)
- A [GitHub Account](https://github.com/)

---

### 2. GitHub OAuth App Setup

To authenticate with GitHub and fetch user data:

1. Navigate to **GitHub** → **Settings** → **Developer Settings** → **OAuth Apps** → **[New OAuth App](https://github.com/settings/applications/new)**.
2. Fill in the following details:
   - **Application name**: `PRism Local`
   - **Homepage URL**: `http://localhost:3000`
   - **Authorization callback URL**: `http://localhost:3000/api/auth/callback/github`
3. Click **Register Application**, then generate a **Client Secret**.
4. Copy both the **Client ID** and **Client Secret**.

---

### 3. Installation

Clone the repository and install dependencies:

```bash
# Clone the repository
git clone https://github.com/kartikktripathi/PRism.git

# Navigate to project directory
cd PRism

# Install dependencies
npm install
```

---

### 4. Configure Environment Variables

Create a `.env.local` file in the root directory:

```bash
cp .env.example .env.local
```

Populate the required environment variables:

```env
GITHUB_CLIENT_ID=your_github_oauth_client_id
GITHUB_CLIENT_SECRET=your_github_oauth_client_secret
NEXTAUTH_SECRET=generate_a_random_32_character_secret_key
NEXTAUTH_URL=http://localhost:3000
```

> [!TIP]
> You can generate a secure `NEXTAUTH_SECRET` by running:
>
> ```bash
> openssl rand -base64 32
> ```

---

### 5. Running the Application

Start the local development server:

```bash
npm run dev
```

Visit [`http://localhost:3000`](http://localhost:3000) in your browser to view PRism.

---

## Scripts

| Command         | Description                                      |
| :-------------- | :----------------------------------------------- |
| `npm run dev`   | Runs the Next.js development server with Webpack |
| `npm run build` | Builds the production bundle                     |
| `npm run start` | Starts the production server                     |
| `npm run lint`  | Lints codebase using ESLint                      |

---

## Roadmap

- [ ] **Spotify-Style Git Wrapped Cards**: Downloadable, high-res visual summaries for sharing directly on social channels (X, LinkedIn, GitHub).
- [ ] **AI Pull Request Insights**: Automated standup updates and PR diff summaries powered by LLMs.
- [ ] **Team & Peer Benchmarking**: Anonymized team-level metrics for cycle time, review latency, and merge frequency.
- [ ] **Cross-Platform Support**: GitLab and Bitbucket integrations alongside GitHub.
- [ ] **Desktop Client**: Native desktop application with system tray notifications and local workspace hooks via Tauri.

---

## Contributing

Contributions are welcome! Please feel free to open an issue or submit a pull request:

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
