# Domain model

No Ghosting has one canonical internal model. CSV import, the webhook/REST API, and ATS adapters all map their data onto it through the backend's `IngestionService`. Everything else (deadlines, reminders, escalation, reports) only reads this model.

Schema: [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma).

## Concepts

| Concept | Model | Notes |
|---|---|---|
| **Candidate** | `Candidate` | Unique per tenant by email; `atsId` keeps the external ID. |
| **Process** | `Pipeline` + `CandidatePipeline` | `Pipeline` is a job/requisition. `CandidatePipeline` is one candidate's process in it: current stage, status, timestamps. |
| **Stage** | `Stage` | Ordered steps of a pipeline. `slaDays` is the response deadline for the stage; `remindBeforeHours` controls the early reminder. |
| **Response deadline** | `CandidatePipeline.responseDueAt` | When the recruiter must contact the candidate at the latest. Recomputed on every contact and stage change. |
| **Owner** | `CandidatePipeline.assignedRecruiter` | The recruiter who is reminded and nudged. |
| **Escalation owner** | `Recruiter.manager`, then `Tenant.escalationEmail` | Who hears about it when nudges are ignored. |
| **History** | `StageEvent` | Append-only log of stage/status changes with their source (`SYNC`, `CSV`, `WEBHOOK`, `MANUAL`). Powers time-in-stage reporting. |
| **Notifications** | `FollowUpLog` | Every reminder, nudge and escalation, with `kind`, recipient, and delivery result. |

## Deadline lifecycle

```
           contact / stage change
                    │
                    ▼
 lastContactAt ─────────────── responseDueAt = lastContactAt + slaDays
                    │                          │
       nextFollowUpAt = responseDueAt − remindBeforeHours
                    │                          │
                    ▼                          ▼
              REMINDER (once)            NUDGE #1 … #maxAttempts
                                         (every rule.delayDays)
                                               │ still ignored
                                               ▼
                                    ESCALATION (if rule.escalate)
                                               │
                                               ▼
                                     status = GHOSTED
```

- **SLA fallback:** if a stage has no `slaDays`, the shortest active rule `delayDays` is used, then 3 days.
- **`nextFollowUpAt` is only a scheduler cursor.** The cron scan picks up rows where it's in the past and decides what to do next (`decideNextAction` in `apps/backend/src/follow-ups/follow-ups.utils.ts`).
- **A recruiter reply resets everything:** `lastContactAt`, `responseDueAt`, the reminder flag, and the ignored-nudge counter (only nudges sent after `lastContactAt` count).

## Statuses

`ACTIVE`, then one of `HIRED` / `REJECTED` / `WITHDRAWN` (closed by the source) or `GHOSTED` (closed by No Ghosting after ignored nudges). Only `ACTIVE` processes get notifications.

## Canonical input formats

Defined in [`packages/shared/src/types.ts`](../packages/shared/src/types.ts):

- **`AtsSyncResult`**: a full snapshot (pipelines + stages, recruiters, candidates). Produced by pull adapters and by the CSV parser.
- **`AtsEvent`**: a delta (`candidate.upserted`, `stage.changed`, `status.changed`, `recruiter.replied`). Produced by webhooks and by adapters' `parseWebhook()`.
