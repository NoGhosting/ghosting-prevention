import { useEffect, useState } from "react";
import { api, downloadFile } from "../lib/api";

interface StageReport {
  id: string;
  name: string;
  slaDays: number | null;
  active: number;
  overdueNow: number;
  ghosted: number;
  completedStays: number;
  medianDaysInStage: number | null;
  avgDaysInStage: number | null;
  withinSlaRate: number | null;
}

interface PipelineReport {
  id: string;
  name: string;
  totals: Record<
    | "active" | "overdueNow" | "ghosted" | "hired" | "rejected" | "withdrawn"
    | "reminders" | "nudges" | "escalations",
    number
  >;
  stages: StageReport[];
}

interface RecruiterReport {
  id: string;
  name: string | null;
  email: string;
  active: number;
  overdueNow: number;
  ghosted: number;
  nudges: number;
  escalations: number;
}

interface ProcessReport {
  from: string;
  to: string;
  pipelines: PipelineReport[];
  recruiters: RecruiterReport[];
}

const PERIODS = [7, 30, 90];

const card: React.CSSProperties = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 8,
  padding: 20,
  marginBottom: 16,
  overflowX: "auto",
};
const th: React.CSSProperties = {
  textAlign: "left",
  fontWeight: 500,
  color: "var(--color-text-muted)",
  padding: "6px 12px 6px 0",
  fontSize: 12,
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = { padding: "6px 12px 6px 0", fontSize: 14 };
const num: React.CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const numTh: React.CSSProperties = { ...th, textAlign: "right" };
const control: React.CSSProperties = {
  padding: "6px 10px",
  borderRadius: 6,
  border: "1px solid var(--color-border)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  fontSize: 14,
};

const fmt = (v: number | null, suffix = "") => (v === null ? "–" : `${v}${suffix}`);

/** Process report: where candidates wait, who is behind, how often we had to nudge. */
export function Reports() {
  const [days, setDays] = useState(30);
  const [pipelineId, setPipelineId] = useState("");
  const [allPipelines, setAllPipelines] = useState<Array<{ id: string; name: string }>>([]);
  const [report, setReport] = useState<ProcessReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = () => {
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    return `?from=${encodeURIComponent(from)}${pipelineId ? `&pipelineId=${pipelineId}` : ""}`;
  };

  useEffect(() => {
    api<Array<{ id: string; name: string }>>("/pipelines")
      .then(setAllPipelines)
      .catch(() => setAllPipelines([]));
  }, []);

  useEffect(() => {
    setError(null);
    api<ProcessReport>(`/reports/process${query()}`)
      .then(setReport)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, pipelineId]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 24, marginRight: "auto" }}>Process report</h2>
        <select value={pipelineId} onChange={(e) => setPipelineId(e.target.value)} style={control}>
          <option value="">All pipelines</option>
          {allPipelines.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} style={control}>
          {PERIODS.map((d) => (
            <option key={d} value={d}>Last {d} days</option>
          ))}
        </select>
        <button
          style={{ ...control, cursor: "pointer" }}
          onClick={() => downloadFile(`/reports/process.csv${query()}`, "process-report.csv")}
        >
          Export CSV
        </button>
      </div>

      {error && <div style={{ ...card, color: "var(--color-danger)" }}>{error}</div>}
      {!report && !error && <div>Loading…</div>}

      {report?.pipelines.map((p) => (
        <div key={p.id} style={card}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>{p.name}</h3>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginBottom: 16 }}>
            {p.totals.active} active · <span style={{ color: p.totals.overdueNow ? "var(--color-danger)" : undefined }}>{p.totals.overdueNow} overdue now</span> ·{" "}
            {p.totals.ghosted} ghosted · {p.totals.hired} hired · {p.totals.rejected} rejected ·{" "}
            {p.totals.withdrawn} withdrawn — sent {p.totals.reminders} reminders, {p.totals.nudges} nudges,{" "}
            {p.totals.escalations} escalations
          </div>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={th}>Stage</th>
                <th style={numTh}>SLA</th>
                <th style={numTh}>Active</th>
                <th style={numTh}>Overdue now</th>
                <th style={numTh}>Ghosted</th>
                <th style={numTh} title="Candidates who left the stage in this period">Completed</th>
                <th style={numTh}>Median days</th>
                <th style={numTh}>Avg days</th>
                <th style={numTh} title="Completed stays where the recruiter needed no nudge">Within SLA</th>
              </tr>
            </thead>
            <tbody>
              {p.stages.map((s) => (
                <tr key={s.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={td}>{s.name}</td>
                  <td style={num}>{fmt(s.slaDays, "d")}</td>
                  <td style={num}>{s.active}</td>
                  <td style={{ ...num, color: s.overdueNow ? "var(--color-danger)" : undefined }}>{s.overdueNow}</td>
                  <td style={num}>{s.ghosted}</td>
                  <td style={num}>{s.completedStays}</td>
                  <td style={num}>{fmt(s.medianDaysInStage)}</td>
                  <td style={num}>{fmt(s.avgDaysInStage)}</td>
                  <td style={num}>{fmt(s.withinSlaRate, "%")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {report && report.recruiters.length > 0 && (
        <div style={card}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Recruiters</h3>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={th}>Recruiter</th>
                <th style={numTh}>Active</th>
                <th style={numTh}>Overdue now</th>
                <th style={numTh}>Ghosted</th>
                <th style={numTh}>Nudges</th>
                <th style={numTh}>Escalations</th>
              </tr>
            </thead>
            <tbody>
              {report.recruiters.map((r) => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={td}>
                    {r.name ?? r.email}
                    <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{r.email}</div>
                  </td>
                  <td style={num}>{r.active}</td>
                  <td style={{ ...num, color: r.overdueNow ? "var(--color-danger)" : undefined }}>{r.overdueNow}</td>
                  <td style={num}>{r.ghosted}</td>
                  <td style={num}>{r.nudges}</td>
                  <td style={num}>{r.escalations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
