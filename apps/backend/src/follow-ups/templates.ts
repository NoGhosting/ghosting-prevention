import type { NotificationKind } from "@no-ghosting/db";

/**
 * Built-in templates for notifications that aren't tied to a follow-up rule.
 * NUDGE uses the rule's own template. Variables: see renderTemplate callers in
 * follow-ups.processor.ts (recruiterName, managerName, candidateName,
 * candidateEmail, pipelineName, stageName, daysSilent, attemptNumber, dueDate).
 */
export const DEFAULT_TEMPLATES: Record<
  Exclude<NotificationKind, "NUDGE">,
  { subject: string; body: string }
> = {
  REMINDER: {
    subject: "Reminder: get back to {{candidateName}} by {{dueDate}}",
    body: [
      "Hi {{recruiterName}},",
      "",
      "{{candidateName}} ({{candidateEmail}}) is at the {{stageName}} stage of {{pipelineName}}.",
      "Your response deadline is {{dueDate}}. A short update now keeps the candidate from feeling ghosted.",
      "",
      "— No Ghosting",
    ].join("\n"),
  },
  ESCALATION: {
    subject: "Escalation: {{candidateName}} has waited {{daysSilent}} days",
    body: [
      "Hi {{managerName}},",
      "",
      "{{recruiterName}} hasn't contacted {{candidateName}} ({{candidateEmail}}) for {{daysSilent}} days",
      "at the {{stageName}} stage of {{pipelineName}}, despite {{attemptNumber}} reminder(s).",
      "The response deadline was {{dueDate}}.",
      "",
      "Please make sure someone gets back to the candidate. The process is now flagged as ghosted",
      "in No Ghosting; it reopens automatically when the recruiter makes contact.",
      "",
      "— No Ghosting",
    ].join("\n"),
  },
};

export function formatDate(d: Date | null): string {
  return d ? d.toISOString().slice(0, 10) : "-";
}
