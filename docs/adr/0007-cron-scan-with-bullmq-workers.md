# ADR-0007: Cron scan with BullMQ workers for notifications

**Status:** Accepted (recorded retroactively, updated for the MVP) · **Date:** 2026-12-01

## Context

Notifications depend on time (a deadline passes) and on data that changes from outside (a stage change, a reply, a CSV re-import). Sending must survive restarts, retry on SMTP failures, and never send the same notification twice.

## Decision

- A **cron job every 15 minutes** (`@nestjs/schedule`) runs `scheduleOverdueFollowUps()`. It finds `ACTIVE` processes whose cursor `nextFollowUpAt` has passed, asks `decideNextAction` what to do, claims the row ([ADR-0006](0006-response-deadline-separate-from-scheduler-cursor.md)) and enqueues a job.
- **BullMQ on Redis** runs the jobs (`FollowUpsProcessor`). The processor picks the recipient (recruiter, or the manager / tenant escalation address for escalations), renders the template, sends via the channel, writes a `FollowUpLog` and moves the cursor forward.
- `POST /api/follow-ups/trigger` runs the same scan on demand (demos, testing).

## Alternatives considered

- **A delayed job per candidate at the deadline**: precise timing, but every contact or stage change would have to find and cancel or reschedule jobs. Snapshots that touch thousands of rows make that fragile. The database stays the source of truth with a scan.
- **Cron only, sending inline**: simpler, but no retries or concurrency control, and a slow SMTP server blocks the scan.
- **A managed scheduler (cloud tasks)**: doesn't fit self-hosting with `docker compose up`.

## Consequences

- Up to 15 minutes of latency, which is fine for SLAs measured in days.
- Redis is a required runtime dependency.
- The scan does one count query per due process (ignored nudges). Fine at pilot scale; can be batched if scans get slow.
