<div align="center">

<img src="apps/web/app/icon.svg" alt="REVALANCHE logo" width="72" />

# EduRev · REVALANCHE

**From training to real client work, without putting studies at risk.**

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/API_tests-288-2ea44f)
[![CI](https://github.com/ItsShivam05/edRev/actions/workflows/ci.yml/badge.svg)](https://github.com/ItsShivam05/edRev/actions/workflows/ci.yml)

**Live demo:** [edrev.vercel.app](https://edrev.vercel.app) · API: [edrev.onrender.com](https://edrev.onrender.com/api/health)

[About](#about) · [Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Quick start](#quick-start) · [Deployment](#deployment) · [Contributing](#contributing)

</div>

---

## Table of contents

- [About](#about)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Workflows](#workflows)
  - [Student journey](#student-journey) · [Sign-up and approval](#sign-up-and-approval) · [Tiers](#tiers) · [Academic safeguards](#academic-safeguards)
  - [Allocation and suggested order](#allocation-and-suggested-order) · [Delivery and deadlines](#delivery-and-deadlines) · [Earnings](#earnings) · [Messages and notifications](#messages-and-notifications)
- [Trust, security and privacy](#trust-security-and-privacy)
- [Data model](#data-model)
- [Roles](#roles)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Testing and CI](#testing-and-ci)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Roadmap](#roadmap)
- [Contributing](#contributing)

## About

EduRev (REVALANCHE) is a role-based college workspace. Students train, bid on curated client projects and get work allocated to them, but only when academic safeguards allow it. They record the money they earn from freelance work, and staff verify it against proof. The institution sees aggregate reporting only.

> The institution takes **no commission**, there is **no payment gateway**, platform passwords or API keys are **never stored**, and there is **no public earnings leaderboard**.

## Features

### For students
| | |
| --- | --- |
| 🎓 **Sign-up and onboarding** | College-email sign-up with a 6-digit email code, course → program list (or "not listed"), the year of study calculated from the admission year, coordinator approval, first-login wizard |
| 📚 **Training and tiers** | Four tiers (Starter → Skilled → Advanced → Elite). Students ask a mentor to confirm finished training; the system *suggests* a tier and only an Administrator changes it, always with a reason |
| 💼 **Find work and bid** | Curated opportunities with tier, skills and a bid countdown; "Before you bid" shows whether you could be allocated and why; one bid per opportunity, optional PDF proposal |
| 🚀 **Deliver** | Milestones per deliverable, kick-off clock, optional work timer, submissions, extension or hand-back requests, live deadline status |
| 💰 **Earnings** | Log earnings in 8 currencies; the rupee value uses the institution's exchange rates; a corrected copy can be sent after a rejection |
| 🔔 **Stay informed** | Messages when work is allocated, an earning is decided or a tier changes; a notification bell |

### For staff and the institution
| | |
| --- | --- |
| ⚖️ **Fair allocation** | Atomic claim, so exactly one student gets each project; a **Suggested order** ranks bidders by skills, on-time record, current load and price, and explains every score |
| 🛡️ **Academic safeguards** | Official CGPA, weekly hour cap, attendance, exam blackouts, projects at once, cool-down after repeated lateness. Hard rules are never overridden; soft rules only with a reason and an expiry |
| 🧾 **Earnings verification** | Proof screenshots, rate correction, reject with reason, reopen with reason, and fraud hints (the same screenshot used twice, an unusually large amount) |
| 🗂️ **Opportunity lifecycle** | Publish, edit or close before allocation (bidders are told), reassign with a reason |
| 📜 **Activity log** | Who changed what, when and why: tiers, overrides, CGPA, decisions, allocations, sign-ups, settings. Filter, page and export as CSV |
| 📊 **Analytics and reports** | Placement rate, win rate, time to allocate, on-time delivery, time to verify; a downloadable report that hides any group smaller than 5 students |
| ⚙️ **Institution settings** | Course and program list, exchange rates, safeguard limits, sign-up domains, and a system status card, all without code changes |

## Screenshots

| Student dashboard | Suggested order of bidders |
| --- | --- |
| <img src="assets/screenshots/student-dashboard.png" alt="Student dashboard" width="100%" /> | <img src="assets/screenshots/suggested-order.png" alt="Suggested order of bidders with reasons" width="100%" /> |
| **Earning verification with a fraud hint** | **Programme analytics** |
| <img src="assets/screenshots/earning-verification.png" alt="Earning verification drawer with a same-screenshot hint" width="100%" /> | <img src="assets/screenshots/analytics.png" alt="Programme analytics" width="100%" /> |

## Architecture

<p align="center">
  <img src="assets/diagrams/architecture.png" alt="Architecture: web app, API, MongoDB and shared packages" width="100%" />
</p>

A TypeScript monorepo with npm workspaces. Role permissions, tier rules, safeguard rules, deadline (SLA) rules, earnings rules and the bidder ranking are defined **once** in `@edurev/types` and used by both the web app and the API, so the screen and the server always agree.

### Request flow

<p align="center">
  <img src="assets/diagrams/request-flow.png" alt="Request flow through the API middleware" width="100%" />
</p>

Every route except login, health and the public sign-up / password-reset routes goes through `authenticate`, then `requirePermission(...)`. Write routes are rate-limited per user. Sensitive routes also pass through `recordActivity(...)`, which writes the activity log only after the request succeeded. Each service works against MongoDB, or against in-memory demo data when the database is down (development only).

## Workflows

### Student journey

<p align="center">
  <img src="assets/diagrams/student-journey.png" alt="Student journey from sign-up to verified earnings" width="100%" />
</p>

### Sign-up and approval

<p align="center">
  <img src="assets/diagrams/signup.png" alt="Sign-up and approval flow" width="100%" />
</p>

1. The student signs up with a college email (`@lpu.in`), picks a course and program (or types one that isn't listed) and the year they joined.
2. A 6-digit code verifies the email. Codes are hashed, expire after 10 minutes and allow 5 tries. Codes are used instead of links because college Outlook scans links and would use them up.
3. A Cell Coordinator reviews the request ("Check program" tags), corrects details if needed and approves. Approval claims the request first, so two staff can't approve and reject it at once.
4. The student starts at TIER 1 with a restricted academic record until a Faculty Director records the official CGPA. A CGPA typed by the student is only a *claim*.

### Tiers

<p align="center">
  <img src="assets/diagrams/tiers.png" alt="Tier ladder from Starter to Elite" width="100%" />
</p>

<p align="center">
  <img src="assets/diagrams/tier-suggestion.png" alt="Tier suggestion and approval flow" width="100%" />
</p>

Training (confirmed by a mentor), the official CGPA, skills and on-time deliveries can lead to a tier **suggestion**. Only an Administrator changes an official tier, with a reason that the student sees and that the activity log keeps. Rules live in [`packages/types/src/tiers.ts`](packages/types/src/tiers.ts).

### Academic safeguards

<p align="center">
  <img src="assets/diagrams/safeguards.png" alt="Academic safeguard checks before allocation" width="100%" />
</p>

Agreed limits: 10 h a week in term (20 h in breaks), 75% attendance, projects at once by tier (1 · 1 · 2 · 3), one extension of at most 30%, two overdue projects in 60 days → 14-day cool-down, no new work in the 2 days before exams. An Administrator edits the limits on the settings page. Rules live in [`packages/types/src/safeguards.ts`](packages/types/src/safeguards.ts).

### Allocation and suggested order

<p align="center">
  <img src="assets/diagrams/allocation.png" alt="Allocation flow with atomic claim" width="100%" />
</p>

- **Suggested order:** live bids are ranked by skills (45 points), on-time record (25), current load (15) and price (15), minus 5 per safeguard warning. A blocked student scores 0, is listed last with the reason and is never recommended. It only suggests; staff decide ([`packages/types/src/recommend.ts`](packages/types/src/recommend.ts)).
- **Atomic claim:** if two staff members click **Allocate** at the same moment, only one database update can match the open status; the other gets `409`.
- No bids after the client's deadline; students only see their own allocations.

### Delivery and deadlines

The deadline state (not started, on track, at risk, overdue, submitted, paused, waiting for a decision, delivered) is **calculated when read, never stored**, so it can't go stale. Reminders (48 h, 24 h, at risk, overdue) are sent once each. If a student asked for an extension or to hand the work back *before* the deadline, the project shows **Waiting for a decision** instead of overdue and doesn't count toward the cool-down until staff decide. Rules live in [`packages/types/src/sla.ts`](packages/types/src/sla.ts).

### Earnings

<p align="center">
  <img src="assets/diagrams/earnings.png" alt="Earnings recording and verification" width="100%" />
</p>

- 8 currencies; the rupee value always uses the **institution's exchange rates** (a rate sent by a student is ignored). A verifier may correct the rate, and the old one is kept.
- Every earning starts `PENDING`; only verifier roles decide. A rejected earning can be corrected and sent again; a decision can be reopened with a reason.
- Each screenshot is fingerprinted (SHA-256 of its bytes). The same proof used twice, or an amount far above the student's usual earnings, is flagged for the verifier. Students never see the flags.
- The student's verified total is recalculated from the ledger in one update.

### Messages and notifications

<p align="center">
  <img src="assets/diagrams/messages.png" alt="Messaging audiences and replies" width="100%" />
</p>

Staff message selected students, a tier, a program or everyone; students only reply. The system messages students about allocations, earning decisions and tier changes. The notification bell shows role-aware **"Waiting for you"** counts (earnings to verify, bids to allocate, training to confirm, extension decisions, overdue work) worked out on the server in one small request.

### Status lifecycles

<p align="center">
  <img src="assets/diagrams/lifecycles.png" alt="Opportunity and bid status lifecycles" width="720" />
</p>

Every status change is a conditional update (`findOneAndUpdate({ …, status: expected })`), never "read, then save".

## Trust, security and privacy

| Area | What the project does |
| --- | --- |
| Access control | One permission map ([`permissions.ts`](packages/types/src/permissions.ts)) enforced by the API and used by the UI; students only ever see their own records |
| Sessions | 1-day tokens with a version number; a password change or **Sign out of all devices** ends every session |
| Live-server safety | Production refuses to start without a strong `JWT_SECRET`, MongoDB and an email setup; demo accounts aren't created and the public demo password is refused unless explicitly allowed |
| Login | Rate-limited; the reply time doesn't reveal which emails have accounts |
| Uploads | Images and PDFs are checked by their bytes, not their file name; size limits per route |
| Errors | Responses never show database internals |
| Accountability | Activity log for every sensitive change (who, when, before → after, why) |
| Privacy | No earnings leaderboard; analytics are aggregate; groups smaller than 5 students are hidden in reports; money is never written to the activity log |

## Data model

<p align="center">
  <img src="assets/diagrams/data-model.png" alt="Entity relationship diagram" width="100%" />
</p>

- One bid per student per opportunity (unique index), one allocation per opportunity.
- One live copy of an earning (partial unique index; a rejected one doesn't block a corrected resubmission).
- Unique email and registration number per account.
- `PlatformAccount` stores **identifiers only**, never passwords or tokens.
- `Activity` records the activity log; `OneTimeCode` stores hashed email codes that expire on their own.

## Roles

| Role | Main responsibilities |
| --- | --- |
| Student | Onboarding, training requests, bidding, delivering, earnings, replying to messages (own records only) |
| Bid Desk Analyst | Publish and edit opportunities, review bids, allocate, confirm delivery |
| Proposal Editor | Review bids and proposals |
| Guild Lead | Mentor students, confirm training, answer help requests, message students |
| Cell Coordinator | Approve sign-ups, allocate and reassign, override soft safeguards, decide extensions, verify earnings, message all students |
| Faculty Director | Record official CGPA, override soft safeguards, verify earnings, confirm training |
| Placement Office | Aggregate reporting and the earnings ledger (read only) |
| Dean | Verify earnings, reporting, programme report, activity log |
| Administrator | Everything, plus official tier changes, institution settings, exchange rates, activity log and system status |

Permissions are defined in [`packages/types/src/permissions.ts`](packages/types/src/permissions.ts). Step-by-step instructions for every role are in [USER_GUIDE.md](USER_GUIDE.md).

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 3, Inter + JetBrains Mono |
| Backend | Express 5, Mongoose, JWT, helmet, bcrypt |
| Database | MongoDB Atlas (falls back to in-memory demo data in development) |
| Email | Brevo HTTPS API on the live site; Nodemailer + Gmail on a laptop |
| Hosting | Vercel (web), Render (API), MongoDB Atlas (database) |
| Testing | `node:test` against MongoDB and again in demo data mode; GitHub Actions |

## Quick start

**Prerequisites:** Node.js 20.9+, npm 10+. MongoDB at `127.0.0.1:27017` is optional; without it the API runs in demo data mode.

```bash
git clone https://github.com/ItsShivam05/edRev.git
cd edRev
npm install
cp .env.example .env   # defaults work for local development
npm run dev            # web → http://localhost:3000 · API → http://localhost:4000
```

In development, email codes are printed in the API terminal (no email account needed).

## Demo accounts

Password for every demo account: `Password123!`

| Role | Email |
| --- | --- |
| Student (Rohan Patel) | `student@revalanche.local` |
| Bid Desk Analyst | `analyst@revalanche.local` |
| Proposal Editor | `editor@revalanche.local` |
| Guild Lead | `guild@revalanche.local` |
| Cell Coordinator | `coordinator@revalanche.local` |
| Faculty Director | `faculty@revalanche.local` |
| Placement Office | `placement@revalanche.local` |
| Dean | `dean@revalanche.local` |
| Administrator | `admin@revalanche.local` |

> On a **production** server the shared demo password is refused unless `ALLOW_DEMO_LOGINS=true` is set (useful for a demo day). For real use, create your own Administrator with `npm run create-admin --workspace @edurev/api` and give accounts their own passwords with `npm run set-password --workspace @edurev/api`.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api` | API address used by the browser |
| `API_PORT` | `4000` | API port |
| `WEB_ORIGIN` | `http://localhost:3000` | Allowed browser origin(s), comma-separated |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/edurev` | Database connection |
| `JWT_SECRET` | dev value | Token secret (32+ characters required in production) |
| `JWT_EXPIRES_IN` | `1d` | Session length |
| `REQUIRE_DB` / `ALLOW_DEMO_MODE` | `false` | Refuse to start without MongoDB / allow demo data in production |
| `SEED_DEMO_DATA` | `false` in production | Create the demo accounts and records on an empty production database |
| `ALLOW_DEMO_LOGINS` | `false` in production | Accept the shared demo password on a production server |
| `BREVO_API_KEY`, `MAIL_FROM` | – | Email codes on the live site (Brevo; `MAIL_FROM` = verified sender) |
| `SMTP_USER`, `SMTP_PASS` | – | Email codes from a laptop (Gmail App password) |
| `RATE_LIMIT_*`, `OTP_*_RATE_LIMIT` | see `.env.example` | Per-user and per-device limits |

Keep real values in your own `.env` (never committed). See [`.env.example`](.env.example) for the full list.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start web and API together |
| `npm run typecheck` | Type-check all workspaces |
| `npm test` | API tests against MongoDB |
| `npm run test:mock --workspace @edurev/api` | Same tests in demo data mode |
| `npm run build` | Production build of web and API |
| `npm run create-admin --workspace @edurev/api` | Create the first real Administrator (asks for name, email, password) |
| `npm run set-password --workspace @edurev/api` | Set a new password for any account (ends its sessions) |
| `npm run refresh-demo --workspace @edurev/api` | Move the demo records' dates to today (add `-- --confirm` for a database that isn't local) |

The account and demo scripts use `MONGODB_URI`, so point it at the database you want to change.

## Testing and CI

- **288 API tests** run twice: against MongoDB and in demo data mode. They cover access control (401 / 403 / allowed) for every endpoint, race conditions (simultaneous allocations, decisions and sign-up approvals), safeguards, deadlines, earnings integrity, the activity log and more. Tests clean up every record they create.
- **GitHub Actions** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the type check, both test runs and both builds on every pull request and every push to `main`.

## Deployment

| Part | Where | Notes |
| --- | --- | --- |
| Web | Vercel, root `apps/web` | `NEXT_PUBLIC_API_URL=https://<api>/api` |
| API | Render (Node), `npm run build` → `npm start` | Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `WEB_ORIGIN`, `BREVO_API_KEY`, `MAIL_FROM` |
| Database | MongoDB Atlas | Allow Render's outbound addresses in the IP access list |

On Render's free plan the API sleeps when idle; the web app shows a **"Waking up the server…"** bar until it answers. A new production database starts empty: create the first Administrator with `npm run create-admin`.

## Project structure

```text
edRev/
├── .github/workflows/ci.yml   checks on every pull request
├── apps/
│   ├── api/                   Express API: routes → middleware → controllers → services → models
│   │   └── src/
│   │       ├── scripts/       create-admin, set-password, refresh-demo
│   │       └── tests/         node:test suites (MongoDB and demo data mode)
│   └── web/                   Next.js app: pages in app/(workspace)/, screens in components/
├── packages/
│   ├── types/                 shared types and rules: permissions, tiers, safeguards, sla,
│   │                          earnings-rules, recommend, activity, signup-catalog
│   └── mock-data/             seed and demo data (dates relative to today)
├── assets/
│   ├── diagrams/              README diagrams (.png) and their Mermaid sources (.mmd)
│   └── screenshots/           README screenshots
└── USER_GUIDE.md              step-by-step guide for every role
```

## Roadmap

<p align="center">
  <img src="assets/diagrams/roadmap.png" alt="Roadmap" width="100%" />
</p>

**Done:** security hardening, bids and allocation, new look, safeguards and deadline engine, email codes, sign-up details, and the trust features (activity log, smart allocation, notification centre, earnings fraud checks, reports, system status).

**Next:** pagination for large lists, files in object storage instead of the database, shared validation schemas, browser (end-to-end) tests, public holidays in working-day counts.

## Contributing

1. Create a branch from `main` (for example `yourname/short-description`) and open a pull request. Don't push straight to `main`: every push to `main` redeploys the live site.
2. Keep changes additive: don't rename or remove existing fields, routes or exports. Responses are `{ data }`, errors `{ message }`.
3. Put new permissions in `packages/types/src/permissions.ts` and add an access-control test (401 / 403 / allowed) for every new endpoint.
4. Status changes use conditional updates; tests clean up what they create.
5. Before opening a PR, run `npm run typecheck`, `npm test` and `npm run test:mock --workspace @edurev/api`. CI runs them again on the pull request.

### Editing diagrams

Diagram sources are the `.mmd` files in [`assets/diagrams/`](assets/diagrams/). After editing one, regenerate its image:

```bash
npx @mermaid-js/mermaid-cli -i assets/diagrams/<name>.mmd -o assets/diagrams/<name>.png -s 2 -b white
```
