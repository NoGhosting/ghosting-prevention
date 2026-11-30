/** Used when a stage has neither `slaDays` nor an active follow-up rule. */
export const DEFAULT_SLA_DAYS = 3;

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Response deadline (in days) for a stage: explicit `slaDays`, then the
 * shortest active rule's `delayDays`, then DEFAULT_SLA_DAYS. The rule fallback
 * keeps the pre-SLA behaviour for stages configured only with rules.
 */
export function resolveSlaDays(
  stage: { slaDays?: number | null },
  rules: Array<{ delayDays: number; active?: boolean }>,
): number {
  if (stage.slaDays != null) return stage.slaDays;
  const delays = rules
    .filter((r) => r.active !== false)
    .map((r) => r.delayDays);
  return delays.length > 0 ? Math.min(...delays) : DEFAULT_SLA_DAYS;
}

/**
 * Compute the response deadline and the scheduler cursor from a point in time
 * (last contact or stage entry).
 *
 * `nextFollowUpAt` is set `remindBeforeHours` before the deadline so the
 * cron scan sends the reminder first. It's never earlier than `from`.
 */
export function computeDeadline(opts: {
  from: Date;
  slaDays: number;
  remindBeforeHours?: number | null;
}): { responseDueAt: Date; nextFollowUpAt: Date } {
  const responseDueAt = new Date(opts.from.getTime() + opts.slaDays * MS_PER_DAY);
  const remindAt = new Date(
    responseDueAt.getTime() - (opts.remindBeforeHours ?? 0) * MS_PER_HOUR,
  );
  const nextFollowUpAt = remindAt < opts.from ? new Date(opts.from) : remindAt;
  return { responseDueAt, nextFollowUpAt };
}
