# Product Requirements Document: No Ghosting

**Status:** Living document · **Last updated:** 2026-12-01 · **Owner:** maintainer (see [README](../README.md#-built-by))

What we build, for whom, and how we know it works. *How* it's built is in the [ADRs](adr/README.md); *when* is in the [ROADMAP](../ROADMAP.md).

---

## 1. Problem

Candidates apply, interview, and then hear nothing. Usually it isn't bad intent: recruiters juggle dozens of processes, and most ATSs, legacy enterprise ones in particular, don't enforce response times. The cost:

- **Candidates** drop out or accept other offers while waiting.
- **Employer brand** suffers in reviews and word of mouth.
- **Hiring managers and talent leads** can't see where processes stall until it's too late.

The tool doesn't replace the human touch. It makes sure the recruiter remembers to reply.

## 2. Goals and success metrics

### Product goals

1. Every active candidate has a **known response deadline** and a **responsible person**.
2. Recruiters are reminded **before** a deadline passes and nudged **after** it; ignored nudges reach a **manager**.
3. Talent leads can **see** process health: time in stage, overdue candidates, workload per recruiter.
4. A company can **start in a day, without an ATS integration** (CSV or webhooks).

### Metrics

All of these can be computed from data the product already stores ([process report](process-report.md)).

| Metric | Definition | Source |
|---|---|---|
| **Within-SLA rate** | Share of completed stage stays that needed no nudge | `withinSlaRate` in the process report |
| **Overdue now** | Active processes past `responseDueAt` | `GET /api/reports/overdue` |
| **Ghosting rate** | Processes flagged `GHOSTED` / all processes in the period | `CandidatePipeline.status` |
| **Median time in stage** | Per stage, from `StageEvent` | process report |
| **Time to first value** | From first contact with a company to its first reminder being sent | pilot log (manual) |

### Pilot success criteria (proposed, agreed per pilot)

- Data flowing (CSV schedule or webhooks) within **1 working day** of kickoff.
- After **30 days**: within-SLA rate improves vs. the first week's baseline, and ghosting rate goes down.
- The talent lead uses the report at least weekly and would keep the tool after the pilot.

## 3. Users

| Persona | Needs | Touchpoints |
|---|---|---|
| **Recruiter** (process owner) | Not to forget anyone; few, clear, actionable messages | Reminder / nudge emails; "contacted" in the dashboard; replying in the ATS (via webhook) |
| **Talent lead / Head of Talent** (escalation owner) | Know when a process stalls; see team workload and SLA compliance | Escalation emails; process report; overdue list |
| **Admin / RecOps** (sets it up) | Get data in without IT projects; set SLAs and rules once, not per requisition; exclude pipelines that shouldn't be nudged | CSV import, API keys, webhook integration, stage policies, rules & SLA settings, tracking toggle |
| **Candidate** (indirect beneficiary) | A timely answer, even a negative one | None in the MVP (see non-goals) |

### Target segments

- **Pilot phase:** companies of any size that can export candidates to CSV or send webhooks. Mid-market EU / PL companies on modern ATSs with public APIs are the fastest path, and are also the audience for the first ATS adapter.
- **Long-term:** large organisations on legacy ATSs (Taleo, iCIMS, Workday, SuccessFactors), where ghosting is most common and integrations are built with design partners.

## 4. Key scenarios

1. **Onboarding without an ATS.** The admin downloads the CSV template, maps an ATS export, runs a dry run, fixes reported rows, imports. Re-importing next week updates stages without duplicates.
2. **Live updates.** The admin creates an API key and connects a Zapier / Make flow or ATS webhook to `POST /api/webhooks/events`. Stage changes restart deadlines automatically.
3. **Reminder before the deadline.** 24 h (configurable) before a candidate's deadline, the recruiter gets an email with the candidate, stage and due date.
4. **Nudges after the deadline.** If the recruiter doesn't act, follow-up rules send nudges every N days. Contacting the candidate (button, `recruiter.replied` event, or stage change) stops them.
5. **Escalation.** After `maxAttempts` ignored nudges, the recruiter's manager (or the company escalation address) is notified and the process is flagged `GHOSTED`. A later contact reopens it.
6. **Weekly review.** The talent lead opens the report: time in stage, SLA compliance, overdue list per recruiter; exports CSV for a meeting.
7. **Configuring hundreds of requisitions once.** The ATS has 300 open requisitions, each with its own copy of "Phone Screen". The admin creates one stage policy for "Phone Screen" (SLA 2 days, two nudge rules) with aliases for the localised names, and a default policy for everything else. Requisitions arriving in the next sync are configured automatically. One requisition needs a longer SLA, so the admin overrides it on that stage only. An internal-hire pipeline is switched to *not tracked*.

## 5. Functional requirements

Status: ✅ done · 🔜 next · 💡 later. Details and order: [ROADMAP](../ROADMAP.md).

### Data in

| ID | Requirement | Status |
|---|---|---|
| F-1 | Import candidates, pipelines, stages, recruiters and managers from CSV, with dry-run preview and per-row errors ([docs](csv-import.md)) | ✅ |
| F-2 | Re-imports are idempotent and never reopen closed processes | ✅ |
| F-3 | Webhook / REST API for candidate, stage, status and reply events, with per-event results ([docs](webhooks.md)) | ✅ |
| F-4 | Pluggable ATS adapters (sync / webhooks / audit) | ✅ interface · 🔜 first real ATS |
| F-5 | Scheduled sync per configured adapter, with stored per-tenant credentials | 🔜 |

### Deadlines and notifications

| ID | Requirement | Status |
|---|---|---|
| F-10 | Response SLA per stage (days) and reminder lead time (hours) | ✅ |
| F-11 | Deadline restarts on contact or stage change | ✅ |
| F-12 | Reminder before the deadline (once per deadline) | ✅ |
| F-13 | Rule-based nudges after it, with templates and max attempts | ✅ |
| F-14 | Escalation to the manager or company address, then `GHOSTED` | ✅ |
| F-15 | Email delivery via SMTP | ✅ (configured via env; no UI yet) |
| F-16 | Slack / SMS / ATS messaging channels | 💡 |
| F-17 | Per-tenant template editing, EN / PL templates | 💡 |

### Configuration (policy overlay)

Pipeline and stage **structure** comes from the source (ATS, CSV, webhooks) and is read-only in the dashboard. No Ghosting configures **behaviour** on top of it ([ADR-0010](adr/0010-ats-owns-structure-policy-overlay.md)).

| ID | Requirement | Status |
|---|---|---|
| F-40 | Pipelines and stages are read-only in the dashboard: no create / rename / reorder / delete. Structure changes come from the source | ✅ (by design; documented in ADR-0010) |
| F-41 | **Stage policies** per tenant: SLA, reminder lead time and follow-up rules, applied to every stage whose normalised name matches one of the policy's names / aliases | 🔜 |
| F-42 | One **default policy** per tenant for stages no policy matches | 🔜 |
| F-43 | Stage-level values override the policy (SLA and reminder per field; rules as a whole set) | 🔜 (stage-level settings ✅ today) |
| F-44 | For each stage, the dashboard shows its **effective** SLA, reminder and rules, and where each came from (stage / policy / default / fallback) | 🔜 |
| F-45 | List of **unmatched stages** (running on the default policy or the hard-coded fallback), grouped by stage name, so aliases can be added in one place | 🔜 |
| F-46 | **Tracking toggle** per pipeline: untracked pipelines are still ingested and reported (with a filter) but get no notifications | 🔜 |
| F-47 | Recompute open deadlines after a policy change (explicit admin action) | 💡 |

### Visibility

| ID | Requirement | Status |
|---|---|---|
| F-20 | Process report: time in stage, within-SLA rate, overdue, recruiter workload; CSV export ([docs](process-report.md)) | ✅ |
| F-21 | Dashboard: overview, overdue list, pipelines, candidates, rules & SLAs, import, reports, API keys | ✅ |
| F-22 | Weekly digest email for managers | 💡 |
| F-23 | Trends and analytics over time | 💡 |
| F-24 | ATS configuration audit (e.g. auto-replies disabled, no rejection templates) | 💡 |

### Optional candidate messaging

| ID | Requirement | Status |
|---|---|---|
| F-30 | Drafted status updates to candidates, sent **only after recruiter approval**; off by default per tenant | 💡 |

## 6. Non-functional requirements

| ID | Requirement | Status |
|---|---|---|
| N-1 | **Tenant isolation**: no data visible or writable across tenants ([ADR-0003](adr/0003-shared-schema-multi-tenancy.md)) | ✅ scoping in every query |
| N-2 | **Authentication**: external callers use revocable API keys ([ADR-0008](adr/0008-per-tenant-api-keys.md)); dashboard users log in with real accounts and roles | ✅ API keys · ❌ dashboard auth (placeholder; blocks production use) |
| N-3 | **No duplicate notifications** under concurrent scans or retries ([ADR-0006](adr/0006-response-deadline-separate-from-scheduler-cursor.md)) | ✅ |
| N-4 | **Personal data (GDPR)**: store only what's needed (name, email, optional phone); support deletion of a candidate's data and a retention period per tenant | ⚠️ minimal data stored · ❌ deletion / retention not implemented |
| N-5 | **Self-hostable** with `docker compose up` on one machine; no cloud-only dependencies | ✅ |
| N-6 | **Scale (pilot)**: up to ~10k active processes per tenant; CSV files up to 10 MB; notifications within 15 minutes of becoming due ([ADR-0007](adr/0007-cron-scan-with-bullmq-workers.md)) | ✅ by design · not load-tested |
| N-7 | **Safe schema changes**: versioned migrations for deployments with real data | ❌ uses `db:push` today |
| N-8 | **Quality**: CI builds and tests every PR; core logic (ingestion, deadlines, decisions) covered by unit tests | ✅ |
| N-9 | **Security reporting**: private vulnerability reporting ([SECURITY.md](../SECURITY.md)) | ✅ |
| N-10 | **Sync never overwrites configuration**: ingestion writes only source-owned fields; SLA, reminders, rules, policies and the tracking flag survive every sync and import ([ADR-0010](adr/0010-ats-owns-structure-policy-overlay.md)) | ✅ today for stage settings · 🔜 test-enforced with policies |

N-2 (dashboard auth), N-4 (deletion / retention) and N-7 (migrations) must be met **before any deployment exposed to the internet or holding real candidate data outside a supervised pilot**.

## 7. Non-goals

- **Not an ATS.** No job posting, CV parsing, scheduling or offer management. No Ghosting sits next to the ATS.
- **No automatic messages to candidates.** Notifications go to recruiters and managers. Candidate messaging (F-30) is opt-in and always approved by a recruiter.
- **No recruiter performance scoring or ranking.** Reports show workload and overdue counts to help teams, not to rank individuals.
- **No AI decisions about candidates.** The product tracks time and responsibility, never candidate quality.
- **Not a general workflow / iPaaS tool.** Integrations exist only to feed the canonical model.

## 8. Assumptions, risks and open questions

### Assumptions

- Most ghosting is a process problem (forgetting, overload), not intent, so reminders and visibility change behaviour.
- Companies can export candidates to CSV regularly, or have someone who can set up a Zapier / Make flow.
- Recruiters accept a small number of well-timed emails; too many would get filtered.

### Risks

| Risk | Mitigation |
|---|---|
| Notification fatigue: recruiters ignore or filter emails | One reminder per deadline; SLA per stage; escalation only after ignored nudges; digest and Slack later |
| Stale data from infrequent CSV imports causes wrong nudges | Contact button, webhook events; document recommended import frequency; real adapters |
| Enterprise ATS access takes months | MVP works without it ([integration diagnosis](integration-diagnosis.md)); adapters built with design partners |
| Configuration effort grows with the number of requisitions (every enterprise requisition has its own stages) | Stage policies matched by stage name, default policy, unmatched-stage list (F-41–F-45) |
| A policy matches the wrong stage and gives candidates the wrong deadline | Exact matching on normalised names only (no fuzzy); effective settings and their origin visible per stage (F-44) |
| Personal data handling blocks pilots (DPA, GDPR) | Minimal data; self-hosting option; deletion / retention (N-4) before wider rollout |
| One-maintainer bus factor | Open source, ADRs, adapter guide in [CONTRIBUTING](../CONTRIBUTING.md) |

### Open questions

1. **First ATS adapter**: which one (criteria and shortlist in [ROADMAP 2.1](../ROADMAP.md#21-first-ats-with-a-public-api-))?
2. **Dashboard auth**: build in-house (email + password / magic link) or integrate an identity provider? SSO priority for enterprise?
3. **Hosting model for pilots**: self-hosted at the customer, or a hosted instance run by the maintainer (with a DPA)?
4. **Retention default**: how long to keep data of closed processes?
5. **Pricing / licensing** beyond the MIT core (hosted plan, support), if any.
6. **Stage matching key**: are stage names (with aliases) enough for design partners' ATSs, or do we need the ATS's stage category / type as a match key ([ADR-0010](adr/0010-ats-owns-structure-policy-overlay.md))?
7. **Untracked pipelines in reports**: excluded by default, or included with a filter?
