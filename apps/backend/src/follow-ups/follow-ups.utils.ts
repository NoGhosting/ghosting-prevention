const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Whole days elapsed since `since` (never negative). Null → 0. */
export function daysSince(since: Date | null, now: Date = new Date()): number {
  if (!since) return 0;
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / MS_PER_DAY));
}

/** Replace `{{var}}` placeholders. Unknown variables render as empty string. */
export function renderTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : "",
  );
}

export interface DecisionRule {
  id: string;
  maxAttempts: number;
  escalate: boolean;
}

export type NextAction =
  | { type: "REMINDER" }
  | { type: "NUDGE"; rule: DecisionRule; attemptNumber: number }
  | { type: "ESCALATE"; rule: DecisionRule }
  | { type: "GHOST" }
  | { type: "WAIT"; until: Date }
  | { type: "NONE" };

/**
 * What the scheduler should do for an ACTIVE process whose cursor has come up.
 *
 *   before deadline ── REMINDER (once) ── WAIT until deadline
 *   after deadline  ── NUDGE #1..maxAttempts (rule picked by attempt index)
 *                   ── ESCALATE (if the rule says so, once) ── GHOST
 *
 * `rules` are the stage's active rules sorted by delayDays. `ignoredNudges`
 * counts delivered nudges since the last recruiter contact. A stage with
 * neither an explicit SLA nor rules isn't monitored at all.
 */
export function decideNextAction(input: {
  now: Date;
  responseDueAt: Date | null;
  reminderSentAt: Date | null;
  escalatedAt: Date | null;
  stageHasSla: boolean;
  rules: DecisionRule[];
  ignoredNudges: number;
}): NextAction {
  const { now, responseDueAt, rules } = input;
  if (!input.stageHasSla && rules.length === 0) return { type: "NONE" };

  if (responseDueAt && now < responseDueAt) {
    return input.reminderSentAt
      ? { type: "WAIT", until: responseDueAt }
      : { type: "REMINDER" };
  }

  // Past the deadline: nudges need rules (they define channel, cadence, template).
  if (rules.length === 0) return { type: "NONE" };

  const rule = rules[Math.min(input.ignoredNudges, rules.length - 1)];
  if (input.ignoredNudges < rule.maxAttempts) {
    return { type: "NUDGE", rule, attemptNumber: input.ignoredNudges + 1 };
  }
  if (rule.escalate && !input.escalatedAt) return { type: "ESCALATE", rule };
  return { type: "GHOST" };
}
