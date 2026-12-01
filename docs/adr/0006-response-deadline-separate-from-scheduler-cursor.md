# ADR-0006: Response deadline separate from the scheduler cursor

**Status:** Accepted · **Date:** 2026-11-30

## Context

In v0.1, `CandidatePipeline.nextFollowUpAt` meant two things: "when the recruiter must reply" and "don't re-enqueue before this time" (a 60-minute lock written by the cron scan). Every lock overwrote the deadline, so we couldn't remind *before* a deadline or report against it.

## Decision

- **`responseDueAt`** is the business deadline: `from + slaDays`, where `from` is the last contact or stage entry.
  - SLA fallback: `stage.slaDays`, then the shortest active rule `delayDays`, then 3 days (`deadline.utils.ts`).
- **`nextFollowUpAt`** is only the **scheduler cursor**: when the scan should look at this process again.
  - Initially `responseDueAt − remindBeforeHours`, clamped to `from`.
- A pure function, **`decideNextAction`** (`follow-ups.utils.ts`), decides what happens when the cursor comes up: `REMINDER`, `WAIT`, `NUDGE`, `ESCALATE`, `GHOST` or `NONE`.
  - Inputs: the deadline, the flags (`reminderSentAt`, `escalatedAt`), the rules, and the number of **ignored nudges** (delivered `NUDGE` logs since `lastContactAt`).
- **Concurrency**: the scan claims a row with `updateMany(where: { id, nextFollowUpAt: <old value> })` and sets a 60-minute lock before enqueueing. If another tick already moved the cursor, the claim matches nothing and is skipped (optimistic locking).
- A stage is monitored only if it has an SLA or at least one active rule.

## Alternatives considered

- **Keep one field**: the original bug.
- **A separate lock table or Redis locks**: works, but the conditional update gets the same guarantee in one statement on the row we already read.
- **Decision logic inside the service**: hard to test. As a pure function, every branch is unit-tested with fixed dates.

## Consequences

- Reminders before the deadline, nudges after it, escalation and reporting (`withinSlaRate`, overdue lists) all use one clear deadline.
- Any code that records contact or a stage change must recompute both fields. That's why it lives only in `IngestionService` (`recordContact`, `placeCandidate`).
- If a send fails, the lock stays and the scan retries after it expires. No double sends, at the cost of up to 60 minutes of delay.
