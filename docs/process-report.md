# Process report

`GET /api/reports/process?pipelineId=…&from=ISO&to=ISO`. Defaults: all pipelines, last 30 days.
`GET /api/reports/process.csv`: the same data as CSV. In the dashboard: **Reports**.
`GET /api/reports/overdue`: active processes past their deadline, most overdue first (Dashboard "Overdue now").

## Metrics

Per **pipeline** (`totals`):

| Metric | Definition |
|---|---|
| `active`, `ghosted`, `hired`, `rejected`, `withdrawn` | Current number of processes in each status |
| `overdueNow` | Active processes whose `responseDueAt` has passed |
| `reminders`, `nudges`, `escalations` | Delivered notifications sent in the period |

Per **stage**:

| Metric | Definition |
|---|---|
| `active`, `overdueNow`, `ghosted` | Current processes at this stage |
| `completedStays` | Stays that **ended** in the period: the candidate moved to another stage or the process was closed |
| `medianDaysInStage`, `avgDaysInStage` | Duration of those completed stays, in days |
| `withinSlaRate` | % of completed stays during which the recruiter received **no nudge**, i.e. never missed the deadline |

Per **recruiter** (owner): current `active` / `overdueNow` / `ghosted` processes, plus `nudges` and `escalations` in the period. Recruiters with nothing to show are omitted; the list is sorted by overdue work.

Time-in-stage comes from `StageEvent` history, which is recorded from v0.2 on. Processes imported before that only start contributing once they move.
