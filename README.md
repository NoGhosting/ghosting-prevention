# No Ghosting

[![CI](https://github.com/noghosting/ghosting-prevention/actions/workflows/ci.yml/badge.svg)](https://github.com/noghosting/ghosting-prevention/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Status: Early Access.** The core engine works end-to-end **without any ATS integration** (CSV import + webhook API). Dedicated ATS adapters and additional channels are under active development. Looking for **3 pilot companies**. [See the offer ↓](#-pilot-program-3-spots)

Open-source platform that keeps recruiters from going silent on candidates. When a candidate has waited too long at any pipeline stage, No Ghosting **automatically nudges the responsible recruiter** and flags the candidate if the nudges keep being ignored.

---

## 🚀 Pilot Program: 3 spots

No Ghosting is in an early stage, and I want to shape it around real recruiting teams rather than assumptions.

**The first 3 companies that join get a free, hands-on implementation, done personally by the author:**

- ✅ Analysis of your current recruitment process and where candidate communication breaks down
- ✅ Setup and configuration of No Ghosting (self-hosted or hosted)
- ✅ Integration with your ATS: if an adapter doesn't exist yet, I'll build it
- ✅ Follow-up rules tailored to your pipeline stages and SLAs
- ✅ Direct line to the developer during the pilot, with no support-ticket queue

**In return:** honest feedback, and (optionally) permission to publish an anonymized case study.

👉 **Interested?** Get in touch: see [Contact](#-built-by) below or take the free audit on [noghosting.org](https://noghosting.org/en/).

> 🇵🇱 **W skrócie:** aplikacja jest we wczesnej fazie rozwoju. **Pierwsze 3 firmy otrzymają bezpłatne wdrożenie bezpośrednio od twórcy**: analizę procesu, konfigurację, integrację z ATS i bezpośredni kontakt w trakcie pilotażu. W zamian proszę o feedback. Bezpłatny audyt procesu: [noghosting.org](https://noghosting.org).

---

## The problem

Candidates apply, interview, and then hear nothing. Usually it isn't bad intent: recruiters juggle dozens of processes, and legacy ATS systems (Taleo, iCIMS, Workday, SuccessFactors) don't enforce communication SLAs. The result is lost candidates, negative employer reviews, and damaged employer branding.

## How it works

1. **Get candidate data in.** No ATS integration needed to start:
   - **CSV import**: upload an export from your ATS or a spreadsheet ([format](docs/csv-import.md))
   - **Webhook / REST API**: push stage and status changes from any system, e.g. Zapier, Make, a script, or an ATS webhook ([events](docs/webhooks.md))
   - **ATS adapters**: plugins that sync directly with an ATS (see [Roadmap](ROADMAP.md))
2. **Deadlines per stage.** Every stage has a response SLA ("reply within 3 days"). Each contact or stage change restarts the clock.
3. **Reminder before the deadline.** The assigned recruiter gets a heads-up (default 24h before).
4. **Nudges after it.** Follow-up rules per stage nudge the recruiter until they respond.
5. **Escalation.** When nudges are ignored, the recruiter's manager is notified and the candidate is flagged `GHOSTED`.
6. **Process report.** See time in stage, overdue candidates, and per-recruiter workload; export to CSV.

The tool doesn't replace the human touch. It makes sure the recruiter remembers to reply. Messages go to recruiters, never to candidates (candidate-facing messaging is planned as an opt-in module with recruiter approval).

## Preview

![Dashboard with overdue candidates](docs/images/dashboard.png)

| Emails to recruiters and managers (local test inbox) | CSV import preview |
| --- | --- |
| ![Inbox with a reminder, a nudge and an escalation](docs/images/inbox.png) | ![CSV import preview with one rejected row](docs/images/csv-import.png) |

![Process report](docs/images/report.png)

**Try it:** `npm install && npm run demo` starts the app with sample data and a local inbox (needs Docker). Walkthrough: [docs/DEMO.md](docs/DEMO.md).

## What works today

| Area | |
| --- | --- |
| Multi-tenant domain model: candidates, processes, stages with SLAs, owners and managers, stage history ([docs](docs/domain-model.md)) | ✅ |
| CSV import with dry-run preview, per-row validation, safe re-imports ([docs](docs/csv-import.md)) | ✅ |
| Webhook / REST API for candidate, stage and status changes, secured with per-tenant API keys ([docs](docs/webhooks.md)) | ✅ |
| Adapter plugin interface (`sync` / `webhooks` / `audit` capabilities) + demo adapter | ✅ |
| Reminders before the deadline, rule-based nudges after it | ✅ |
| Escalation to the recruiter's manager (or a company-wide address), then `GHOSTED` flag | ✅ |
| Process report (time in stage, overdue, within-SLA rate, recruiter workload) + CSV export ([docs](docs/process-report.md)) | ✅ |
| Dashboard: overview + overdue list, pipelines, candidates, rules & SLAs, import, reports, API keys | ✅ |
| Email delivery (SMTP) | ✅ |

## Planned

- **First ATS adapter** for an ATS with a public API and a trial, then adapters for design partners' ATSs (Taleo, iCIMS, Workday, SuccessFactors)
- **ATS configuration audit**: e.g. auto-replies disabled, missing rejection templates
- **Candidate-facing messages** (optional, every message approved by the recruiter)
- Real authentication & user roles, Slack/SMS channels, weekly digest

Details, priorities and status: **[ROADMAP.md](ROADMAP.md)**. Background on why the MVP starts without an ATS: [docs/integration-diagnosis.md](docs/integration-diagnosis.md). Product requirements and non-goals: [docs/PRD.md](docs/PRD.md). Why it's built this way: [architecture decision records](docs/adr/README.md).

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Docker Compose                    │
├─────────────┬─────────────┬────────────┬────────────┤
│apps/frontend│apps/backend │ PostgreSQL │   Redis    │
│ React+Vite  │   NestJS    │   (data)   │  (queues)  │
├─────────────┴─────────────┴────────────┴────────────┤
│  packages/                                          │
│  ├── db        — Prisma schema & client             │
│  ├── adapters  — ATS adapter plugins                │
│  ├── channels  — Delivery channels (email/SMS)      │
│  └── shared    — Types & DTOs                       │
└─────────────────────────────────────────────────────┘
```

## Quick start

```bash
# Prerequisites: Node 20+, Docker

# 1. Clone & install
git clone https://github.com/noghosting/ghosting-prevention.git
cd ghosting-prevention
npm install

# 2. Start infrastructure
cp .env.example .env
docker compose up -d postgres redis

# 3. Create schema and (optionally) seed demo data
#    (the seed prints an API key for the demo tenant)
npm run db:push
npm run db:seed

# 4. Start dev servers
npm run dev
```

Dashboard: http://localhost:3000
API: http://localhost:3001/api/health

Full deployment: `docker compose up -d`

> [!TIP]
> **Ports 5432 / 6379 already taken** (e.g. by another project's Postgres or Redis)? Set different host ports in `.env` before `docker compose up`: `POSTGRES_PORT=5433` and `REDIS_PORT=6380`, and change the port in `DATABASE_URL` to match. Each project keeps its own containers and volumes.

> [!WARNING]
> **Not production-ready yet.** Dashboard authentication is currently a placeholder: tenants are resolved from the `x-tenant-id` header and the dashboard uses a hardcoded demo tenant. (Webhooks already require per-tenant API keys.) Run it locally or in a private network only, and don't expose it to the internet until real auth lands (see [ROADMAP.md](ROADMAP.md)). Pilot deployments get proper auth set up as part of the implementation.

## Key concepts

### Getting data in

Every source maps onto the same internal model and goes through one ingestion path, so deadlines and history work identically for all of them:

- **CSV import**: dashboard → *Import CSV*, or `POST /api/import/csv` ([docs/csv-import.md](docs/csv-import.md))
- **Webhook / REST API**: `POST /api/webhooks/events` with `candidate.upserted`, `stage.changed`, `status.changed`, `recruiter.replied` events ([docs/webhooks.md](docs/webhooks.md))
- **ATS adapters**: plugins that translate one ATS into the same format:

```typescript
import type { AtsAdapter } from "@no-ghosting/adapters";

export const myAtsAdapter: AtsAdapter = {
  id: "my-ats",
  name: "My ATS",
  capabilities: { sync: true, webhooks: true },
  async testConnection(config) { /* ... */ },
  async sync(config) { /* → AtsSyncResult snapshot */ },
  async parseWebhook(webhook, config) { /* → AtsEvent[] */ },
};
```

Built-in: `demo`. See [CONTRIBUTING.md](CONTRIBUTING.md#adding-an-ats-adapter) to write one.

### Deadlines and follow-up rules

Each **stage** has a response SLA (*reply within N days*, *remind H hours before*), set on the *Follow-up Rules* page. If no SLA is set, the shortest rule delay is used. Reminders and nudges start once a stage has an SLA or a rule.

**Follow-up rules** per stage define what happens after the deadline:

- **delayDays**: days between nudges
- **channelType**: `EMAIL` (`SMS`, `ATS_MESSAGE` planned)
- **templateSubject / templateBody**: support `{{recruiterName}}`, `{{candidateName}}`, `{{stageName}}`, `{{daysSilent}}`, `{{attemptNumber}}`, `{{dueDate}}` and more
- **maxAttempts**: after N delivered nudges without a recruiter reply, the candidate is flagged as `GHOSTED`. A reply resets the counter.
- **escalate**: before flagging, email the recruiter's manager (or the company's escalation address)

A recruiter reply (the *contacted* button, a `recruiter.replied` event, or a stage change) restarts the deadline and reopens a `GHOSTED` process. The full lifecycle is in [docs/domain-model.md](docs/domain-model.md).

## Tech stack

- **Monorepo**: Turborepo + npm workspaces
- **Backend**: NestJS, BullMQ, Prisma 7
- **Frontend**: React + Vite
- **Database**: PostgreSQL (local Docker or Neon serverless)
- **Queue**: Redis + BullMQ
- **Deployment**: Docker Compose (self-hosted), multi-tenant ready for SaaS

---

## 👋 Built by

**Oskar Trapczyński**, Full-stack Developer (TypeScript · React · NestJS · PostgreSQL)

I build software that removes friction from business processes: automations, integrations between systems that weren't designed to talk to each other, and internal tools that save teams hours every week. No Ghosting started from a simple observation: most candidate ghosting is a process problem, and process problems can be solved with good engineering.

**I'm open to full-time roles and freelance projects**, especially in process automation, system integrations and full-stack product development.

- 💼 LinkedIn: [oskar-trapczynski](https://www.linkedin.com/in/oskar-trapczynski/)
- ✉️ Email: [oskar.trapczynski@gmail.com](mailto:oskar.trapczynski@gmail.com)
- 🐙 GitHub: [@oskartrapczynski](https://github.com/oskartrapczynski)

If your team is dealing with a process that could run smoother, let's talk, whether it's about No Ghosting or something else entirely.

## Contributing

Issues, feedback and pull requests are welcome, especially new ATS adapters. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
