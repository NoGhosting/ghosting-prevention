# Integration diagnosis: API access or data model?

**Status:** decided · **Date:** 2026-11-30

## Problem

Pilot companies run legacy ATS systems (Taleo, iCIMS, Workday, SuccessFactors). Until v0.1, No Ghosting could only get data by **pulling** it through an ATS adapter (`AtsAdapter.sync()`), and the only adapter was `demo`. So no pilot could start until its ATS integration existed.

The question was whether the blocker is **access to ATS APIs** or **our own data model**.

## Evidence

### API access: the primary blocker

- Enterprise ATS APIs are not self-serve. Credentials are provisioned **inside the customer's tenant** (for example a Workday Integration System User, Taleo API user, or SuccessFactors OData client), often through the customer's IT department.
- Several vendors require a **partner programme** membership or paid sandbox before an external developer can build an integration.
- APIs are heterogeneous (SOAP, OData, REST with custom fields), and every customer configures stages differently. An adapter can't be validated without real customer data.
- Result: **we can't build or test an enterprise adapter before a customer signs up**, and customers want to see value before they open their ATS to us.

### Data model: a secondary but real blocker

A code review of v0.1 found gaps that would have hurt any integration, push or pull:

| Gap | Where | Consequence |
|---|---|---|
| No explicit response deadline | `CandidatePipeline.nextFollowUpAt` is both "when the recruiter must reply" and the cron re-enqueue lock (`REENQUEUE_LOCK_MINUTES`) | Impossible to remind *before* a deadline; deadline is overwritten by the lock |
| No stage history | only `currentStageId` | No time-in-stage or SLA reporting |
| No escalation owner | `FollowUpRule.escalate` exists but is never read; `Recruiter` has no manager | Escalation can't be delivered |
| Ingestion locked inside pull-sync | upsert logic lives in `AdaptersService.sync()` | CSV / webhook sources can't reuse it |
| Webhooks trust a header | `TenantGuard` reads `x-tenant-id` | Any caller can write into any tenant |

## Conclusion

The primary blocker is **API access**. It's outside our control and gets solved per customer. The data model gaps are within our control and must be fixed first.

So we **decouple the product from ATS access**:

1. A **canonical internal model** (see [domain-model.md](domain-model.md)) that every source maps onto.
2. **ATS-agnostic inputs** that work on day one: CSV import ([csv-import.md](csv-import.md)) and a webhook/REST API for status changes ([webhooks.md](webhooks.md)), secured with per-tenant API keys.
3. **ATS adapters become just another input.** Each one maps the ATS's data to the same snapshot (`AtsSyncResult`) or event (`AtsEvent`) format and goes through the shared `IngestionService`.

## Consequences

- A pilot can start with a weekly CSV export, or a small script or iPaaS flow (Zapier, Make, Power Automate) that calls `/api/webhooks/events`.
- Real ATS adapters are built afterwards, starting with one ATS that has a public API and a trial, then the design partners' systems. See [ROADMAP.md](../ROADMAP.md).
- Adapter contributors only need to map data. Deadlines, reminders, escalation and reporting are shared.
