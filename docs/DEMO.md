# Demo

A five-minute walkthrough on a throwaway local stack. It has its own Postgres, Redis and inbox ([Mailpit](https://mailpit.axllent.org)), so it never touches your dev database and no email leaves your machine.

## Run it

Needs Node 20.12+, Docker, `npm install` done once, and ports 3000 and 3001 free (stop `npm run dev` first).

```bash
npm run demo         # start everything with fresh data
npm run demo:reset   # fresh data again, while the app keeps running
npm run demo:down    # after Ctrl+C: remove the containers and their data
```

- Dashboard: http://localhost:3000
- Inbox: http://localhost:8025

All dates are relative to the last reset, so **reset right before presenting**. The 15-minute background scan is off in the demo (`FOLLOW_UP_CRON_ENABLED=false`): emails go out only when you click **Run check now**.

## Walkthrough

1. **Dashboard.** Three candidates are past their response deadline; each has a responsible recruiter.
2. **Import CSV.** Upload [`examples/demo-import.csv`](examples/demo-import.csv). The preview saves nothing and reports the one broken row by line number. Confirm the import.
3. **Dashboard → Run check now.** Three notifications are queued:

   | Candidate | State | What is sent |
   |---|---|---|
   | Anna Nowak | deadline in under 24h | reminder to the recruiter |
   | Ewa Kamińska | deadline passed | nudge #1 to the recruiter |
   | Piotr Mazur | two nudges ignored | escalation to the manager, flagged `GHOSTED` |

4. **Inbox.** The three emails are there.
5. **Dashboard → Mark contacted** on an overdue candidate. The deadline restarts and the candidate leaves the list. Running the check again sends nothing.
6. **Reports.** Time in stage, overdue candidates and workload per recruiter.

## Where to look in the code

- [`follow-ups.utils.ts`](../apps/backend/src/follow-ups/follow-ups.utils.ts): `decideNextAction`, the whole reminder → nudge → escalate → ghost decision as a pure function
- [`follow-ups.service.ts`](../apps/backend/src/follow-ups/follow-ups.service.ts): the scan, and the atomic claim that stops overlapping scans from sending twice
- [`follow-ups.processor.ts`](../apps/backend/src/follow-ups/follow-ups.processor.ts): the BullMQ worker that sends and logs
- [ADR-0006](adr/0006-response-deadline-separate-from-scheduler-cursor.md) and [ADR-0007](adr/0007-cron-scan-with-bullmq-workers.md): why it works this way
