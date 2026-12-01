# Roadmap

No Ghosting is built around one idea: **a pilot should start without waiting for an ATS integration.** Integrations are valuable, but they're gated by API access we only get through customers (see [docs/integration-diagnosis.md](docs/integration-diagnosis.md)). So the core works on CSV and webhooks first, and ATS adapters come in where a customer needs them.

Priorities are shaped with pilot companies. Want to influence them? [Get in touch](README.md#-built-by).

Legend: ✅ done · 🚧 in progress · 🔜 next · 💡 later

---

## 1. MVP without an ATS ✅

Everything needed to run a pilot on exported data.

| Module | Status |
|---|---|
| Canonical domain model: candidate, process, stage, response deadline, owner, escalation owner, stage history ([docs](docs/domain-model.md)) | ✅ |
| Adapter layer: `AtsAdapter` with `sync` / `webhooks` / `audit` capabilities, shared `IngestionService` | ✅ |
| CSV import: dry-run preview, per-row errors, idempotent re-imports ([docs](docs/csv-import.md)) | ✅ |
| Webhook / REST API: `candidate.upserted`, `stage.changed`, `status.changed`, `recruiter.replied` ([docs](docs/webhooks.md)) | ✅ |
| Per-tenant API keys (hashed, revocable) | ✅ |
| Reminder before the deadline, nudges after it, escalation to the manager | ✅ |
| Process report + CSV export ([docs](docs/process-report.md)) | ✅ |

## 2. Integrations

### 2.1 First ATS with a public API 🔜

The first real adapter proves the adapter contract against a live API and gives self-serve users a no-CSV path.

**Selection criteria** (must have all):

1. Public, documented REST API (no partner programme needed to get credentials)
2. Self-serve **trial or sandbox** with API access on the trial plan
3. **Webhooks** for stage/status changes, so we don't depend only on polling
4. Popular with EU / PL mid-market companies (the pilot audience)

**Shortlist:** Recruitee, Teamtailor, Workable, SmartRecruiters.

**Verification checklist** (fill in before choosing; vendor terms change, so check the current docs and signup):

| | Recruitee | Teamtailor | Workable | SmartRecruiters |
|---|---|---|---|---|
| Trial length | ? | ? | ? | ? |
| API available on trial | ? | ? | ? | ? |
| Webhook events for stage changes | ? | ? | ? | ? |
| Webhook signatures | ? | ? | ? | ? |
| Rate limits | ? | ? | ? | ? |
| Recruiter / owner per candidate in API | ? | ? | ? | ? |

**Decision:** _to be recorded here_ (date, choice, reason).

**Scope of the adapter:** `testConnection`, `sync` (jobs → pipelines, stages, recruiters, candidates), `parseWebhook` (with signature verification), fixture-based tests, `docs/adapters/<id>.md`.

**Prerequisites in core** (part of this milestone):
- Persistent per-tenant adapter configuration (credentials, webhook secret). Today `sync` receives config in the request body and `parseWebhook` gets an empty config.
- Raw request body access for webhook signature verification.
- Scheduled sync (cron) per configured adapter.

### 2.2 Adapters for design partners' ATSs 💡

Built when a pilot company uses that ATS and provides API access to its tenant. Expected order follows pilot demand:

- Oracle Taleo
- iCIMS
- Workday Recruiting
- SAP SuccessFactors

Each one is just a mapping onto `AtsSyncResult` / `AtsEvent` (see [CONTRIBUTING.md](CONTRIBUTING.md#adding-an-ats-adapter)). Community contributions are very welcome.

### 2.3 ATS configuration audit 💡

A separate module that inspects how an ATS is configured and points out gaps that cause ghosting. It uses the adapter's `audit()` capability, which returns `AuditFinding[]` (`code`, `severity`, `message`).

Example checks:
- Candidate auto-acknowledgements disabled
- No rejection email templates, or templates never used
- Stages without an owner or without a time limit
- Recruiters without an email address
- Jobs open for months with candidates stuck in early stages

Output: an audit report in the dashboard, plus suggested stage SLAs to import into No Ghosting.

### 2.4 Configuration at scale: stage policies 🔜

Integrations bring requisitions in by the hundred, each with its own copy of the stages. Configuring SLA and rules per stage doesn't scale, so configuration moves to **stage policies**: per-tenant settings matched by stage name (with aliases), plus a default policy. Pipeline structure stays owned by the source and read-only in the dashboard ([ADR-0010](docs/adr/0010-ats-owns-structure-policy-overlay.md), PRD F-40–F-47).

- `StagePolicy` (SLA, reminder lead time, rules) with name aliases and a tenant default
- One resolver for effective settings: process override → stage → policy → default policy → fallback
- Dashboard: policies, effective settings with their origin per stage, unmatched-stage list
- `Pipeline.tracked` toggle; the follow-up scan skips untracked pipelines
- Versioned migration for the schema change (`Stage.remindBeforeHours` becomes nullable)

## 3. Candidate-facing messages (optional) 💡

By default No Ghosting only talks to recruiters. This opt-in module (off by default per tenant) adds messages to candidates, **always approved by the recruiter**:

1. When a deadline is about to pass, No Ghosting drafts a status update for the candidate ("we're still reviewing, expect news by …").
2. The recruiter sees the draft in the reminder (email / dashboard) and can **approve, edit or discard** it.
3. Only approved messages are sent, via email or the ATS's messaging (`ATS_MESSAGE` channel).
4. A sent message counts as contact and restarts the deadline.

Needs: `CandidateMessage` model (draft → approved → sent), approval UI, audit trail, per-tenant templates and language.

## 4. Platform 💡

- 🚧 **Real authentication & roles** (replace the `x-tenant-id` placeholder; SSO for enterprises)
- **Channels:** Slack DMs to recruiters, SMS, ATS messaging
- **Weekly digest** of the process report for managers
- **Analytics:** trends over time, SLA compliance by job / team, ghosting rate
- Per-tenant template editing for reminders and escalations
- Multi-language templates (EN / PL first)
