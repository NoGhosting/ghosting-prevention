# ADR-0010: The source owns pipeline structure; No Ghosting owns a policy overlay

**Status:** Proposed · **Date:** 2026-12-01

## Context

Pipelines and stages are never created in No Ghosting. They come from the source of the data: an ATS adapter (`AtsSyncResult`), a CSV import, or webhook events. All of these go through `IngestionService` ([ADR-0004](0004-canonical-model-single-write-path.md)). On every snapshot, ingestion updates a pipeline's `name` and `atsId` and a stage's `order` (`apps/backend/src/ingestion/ingestion.service.ts`).

What *is* configured in No Ghosting is behaviour: the stage response SLA (`Stage.slaDays`), the reminder lead time (`Stage.remindBeforeHours`) and follow-up rules (`FollowUpRule`, per stage). Ingestion never writes these fields.

The question came up whether the dashboard should let users edit pipelines: create them, add, rename, reorder or delete stages. Looking at how the product is used, the real needs are elsewhere:

1. **Editing structure conflicts with the source of truth.** A stage added or renamed in No Ghosting doesn't exist in the ATS. The next sync either overwrites the edit or leaves the two diverged. A candidate the ATS moves to a stage we don't know is a conflict nobody can resolve. The PRD lists "Not an ATS" as a non-goal. Even CSV-only tenants should fix structure in the CSV, or the next import recreates the mistake.
2. **Configuration doesn't scale.** Enterprise ATSs (Taleo, Workday, iCIMS, SuccessFactors), our long-term segment, give every requisition its own pipeline with its own copy of the stages. A tenant with 300 open requisitions has 300 "Phone Screen" stages. SLA and rules are configured per `Stage.id`, so the admin repeats the same configuration hundreds of times. Every new requisition from a sync starts unconfigured and runs on the 3-day hard-coded default (`DEFAULT_SLA_DAYS`).
3. **There's no way to exclude a pipeline.** Internal hires, evergreen postings and requisitions on hold shouldn't produce nudges. `Pipeline.active` exists in the schema but nothing writes it, and the follow-up scan doesn't read it (`FollowUpsService` filters only on `CandidatePipeline.status`). Today the field has no meaning.

## Decision

### 1. Ownership split

Every configurable field belongs to exactly one side. Ingestion writes only **mirror** fields. The dashboard and the API write only **overlay** fields.

| Mirror (owned by the source, written only by `IngestionService`) | Overlay (owned by No Ghosting, never written by ingestion) |
|---|---|
| `Pipeline.name`, `atsId`, `atsSource`, `active` | `Pipeline.tracked` (new) |
| `Stage.name`, `order` | `Stage.slaDays`, `remindBeforeHours`, its `FollowUpRule`s |
| Candidates, processes, statuses, `StageEvent` | `StagePolicy` and its rules (new) |

- The dashboard has **no** endpoints or UI to create, rename, reorder or delete pipelines and stages. Structure is read-only there.
- `Pipeline.active` stays a mirror field, reserved for the source's open/closed state of a requisition (adapters may set it later). Whether *we* send notifications for a pipeline is a separate overlay flag, `Pipeline.tracked` (default `true`). Keeping them apart means a sync reporting "job open" can never re-enable a pipeline the admin turned off.
- The follow-up scan only picks up processes in pipelines that are `tracked`. Processes in untracked pipelines keep being ingested and stay in reports (with a filter), but get no notifications.

### 2. Stage policies: configuration by stage meaning, not by stage instance

A new per-tenant `StagePolicy` holds the same settings a stage can hold: `slaDays`, `remindBeforeHours`, and a set of `FollowUpRule`s. `FollowUpRule` gets an optional `stagePolicyId`. Each rule belongs to exactly one stage *or* one policy.

**Matching.** A policy lists the stage names it applies to (`matchNames`, e.g. `["Phone Screen", "Phone screen – EN", "Rozmowa telefoniczna"]`). A stage matches when the **normalised** names are equal. Normalisation: Unicode NFKD with diacritics removed, lower case, punctuation turned into spaces, whitespace collapsed and trimmed. There's no fuzzy or substring matching. A name may appear in only one policy per tenant, so matching is always unambiguous.

One policy per tenant may be marked **default**. It applies to every stage no other policy matches.

**Resolution is derived at read time.** The match isn't stored on `Stage`. It's computed when a deadline is computed (`clockReset`) and when the scan picks rules, through one shared resolver. Ingestion reads policies through that resolver but never writes them, and a policy edit or a new alias applies immediately to every stage it matches, including stages that arrive in later syncs.

### 3. Precedence

The SLA is resolved field by field, from most to least specific:

1. A per-process override (the "contacted, next check in N days" action, `slaDaysOverride`)
2. The stage's own value (`Stage.slaDays`, `Stage.remindBeforeHours`)
3. The matched stage policy
4. The tenant's default policy
5. The shortest `delayDays` among the effective rules (SLA only; this is today's fallback)
6. The hard default: 3 days SLA, 24 h reminder lead time

**Rules are resolved as a whole set, never merged.** If the stage has any active rules of its own, those are used. Otherwise the matched policy's rules are used, then the default policy's, then none. Nudges pick a rule by attempt index (`decideNextAction`), so mixing rules from two levels would produce an order nobody configured.

To make "not set" expressible, `Stage.remindBeforeHours` becomes nullable. Today it's `NOT NULL DEFAULT 24`. Existing values of 24 are migrated to `null` (inherit), which resolves to the same 24 h unless a policy says otherwise.

### 4. When changes take effect

This keeps the existing rule (`PipelinesService.updateStageSla`): SLA and reminder changes apply to deadlines computed **from now on**, at the next contact or stage change. Open deadlines aren't rewritten. Rule changes apply at the next scan, because rules are read at scan time. An explicit "recompute open deadlines" action is a possible follow-up. It isn't part of this decision.

## Alternatives considered

- **Editable pipeline structure in the dashboard.** Covers CSV-only tenants who want to fix structure without re-importing. Rejected: it creates a second writer for mirror data, needs conflict rules for every sync, and turns the product toward being an ATS (a PRD non-goal).
- **Copy configuration between pipelines ("apply to all Phone Screens").** Easy to build, but it's a one-off copy. New requisitions from the next sync start unconfigured again, and a later change has to be copied again.
- **Store the matched policy on `Stage` (`Stage.policyId`), set at ingestion.** Faster lookups and an explicit link. But ingestion would then write an overlay field, which breaks the ownership split, and every policy edit would need a backfill. The number of policies per tenant is small, so matching at read time is cheap.
- **Match by the ATS's stage category or type instead of the name.** More robust where the ATS has categories, but many ATSs and every CSV don't. Name matching works everywhere. A category could become an extra match key later, if adapters expose one.
- **Fuzzy matching (similarity, substrings).** Fewer aliases to type, but a wrong match silently gives a candidate the wrong deadline. Exact matching on normalised names, with unmatched stages listed in the dashboard, is predictable.
- **A pipeline-level policy layer between stage and tenant.** No concrete need yet. Stage-level values already cover one-off exceptions.

## Consequences

- Sync can never overwrite configuration, and configuration can never desync structure. A test on `IngestionService` checks that snapshots leave overlay fields untouched.
- A new requisition from a sync is configured on arrival when its stage names match a policy. This is what makes the enterprise segment manageable.
- The admin needs visibility: each stage shows its **effective** SLA, reminder and rules, and where each came from (stage, policy, default policy, fallback). Stages running on the default policy or the hard default are listed, so missing aliases get noticed.
- New schema: `StagePolicy`, `FollowUpRule.stagePolicyId` (with a rule that it's set *xor* `stageId`), `Pipeline.tracked`, and a nullable `Stage.remindBeforeHours`. This is the first schema change that migrates existing data. It's another reason for versioned migrations (PRD N-7).
- `resolveSlaDays` and the rule lookup in `FollowUpsService` and `clockReset` move behind a single resolver. That resolver becomes core logic and needs unit tests like `decideNextAction` has.
- CSV-only tenants fix structural mistakes (typos, duplicate stages) in their CSV, not in the dashboard.
- Revisit if design partners show a real need to model stages the source doesn't have (e.g. a "waiting for hiring manager" sub-state), or if an ATS's stage categories turn out to be a better match key than names.
