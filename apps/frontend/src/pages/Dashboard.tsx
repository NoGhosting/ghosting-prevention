import { useCallback, useEffect, useState } from "react";
import { api, markContacted, runFollowUpCheck } from "../lib/api";

interface Overdue {
  id: string;
  responseDueAt: string;
  candidate: { name: string; email: string };
  pipeline: { name: string };
  stage: { name: string };
  assignedRecruiter: { name: string | null; email: string } | null;
}

interface Stats {
  total: number;
  active: number;
  ghosted: number;
  responseRate: number;
}

export function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [overdue, setOverdue] = useState<Overdue[]>([]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Stats>("/pipelines/stats")
      .then(setStats)
      .catch(() => setStats({ total: 0, active: 0, ghosted: 0, responseRate: 100 }));
    api<Overdue[]>("/reports/overdue")
      .then(setOverdue)
      .catch(() => setOverdue([]));
  }, []);

  useEffect(load, [load]);

  async function act(action: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await action());
      load();
    } catch (e) {
      setNotice(`Failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  const runCheck = () =>
    act(async () => {
      const { scheduled } = await runFollowUpCheck();
      if (scheduled === 0) return "Nothing to send right now.";
      // Emails go out from the queue worker; give it a moment before reloading.
      await new Promise((r) => setTimeout(r, 1500));
      return `${scheduled} notification${scheduled === 1 ? "" : "s"} queued.`;
    });

  const contacted = (o: Overdue) =>
    act(async () => {
      await markContacted(o.id);
      return `${o.candidate.name}: response deadline restarted.`;
    });

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
        <h2 style={{ fontSize: 24, marginRight: "auto" }}>Dashboard</h2>
        <span role="status" style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
          {notice}
        </span>
        <button
          onClick={runCheck}
          disabled={busy}
          style={{
            padding: "8px 16px",
            borderRadius: 6,
            border: "none",
            background: "var(--color-primary)",
            color: "#fff",
            fontSize: 14,
            cursor: "pointer",
            opacity: busy ? 0.5 : 1,
          }}
        >
          Run check now
        </button>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 16,
        }}
      >
        <StatCard label="Total Candidates" value={stats?.total ?? "..."} />
        <StatCard label="Active" value={stats?.active ?? "..."} color="var(--color-success)" />
        <StatCard label="Ghosted" value={stats?.ghosted ?? "..."} color="var(--color-danger)" />
        <StatCard
          label="Response Rate"
          value={stats ? `${stats.responseRate.toFixed(1)}%` : "..."}
          color="var(--color-primary)"
        />
      </div>

      <h3 style={{ fontSize: 16, fontWeight: 600, margin: "32px 0 12px" }}>
        Overdue now{" "}
        <span style={{ fontSize: 13, fontWeight: 400, color: "var(--color-text-muted)" }}>
          (past the response deadline)
        </span>
      </h3>
      {overdue.length === 0 ? (
        <div style={{ fontSize: 14, color: "var(--color-text-muted)" }}>
          Nobody is waiting past their deadline. 🎉
        </div>
      ) : (
        <div
          style={{
            background: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: 8,
          }}
        >
          {overdue.map((o, i) => {
            const days = Math.floor(
              (Date.now() - new Date(o.responseDueAt).getTime()) / (24 * 60 * 60 * 1000),
            );
            return (
              <div
                key={o.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "12px 16px",
                  borderTop: i ? "1px solid var(--color-border)" : undefined,
                  fontSize: 14,
                }}
              >
                <div style={{ marginRight: "auto" }}>
                  <div style={{ fontWeight: 500 }}>{o.candidate.name}</div>
                  <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                    {o.pipeline.name} · {o.stage.name}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ color: "var(--color-danger)" }}>
                    {days > 0 ? `${days}d overdue` : "due today"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                    {o.assignedRecruiter?.name ?? o.assignedRecruiter?.email ?? "no owner"}
                  </div>
                </div>
                <button
                  onClick={() => contacted(o)}
                  disabled={busy}
                  style={{
                    padding: "4px 12px",
                    borderRadius: 4,
                    border: "1px solid var(--color-border)",
                    background: "transparent",
                    color: "var(--color-text)",
                    fontSize: 12,
                    cursor: "pointer",
                    opacity: busy ? 0.5 : 1,
                  }}
                >
                  Mark contacted
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color?: string;
}) {
  return (
    <div
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: 8,
        padding: 20,
      }}
    >
      <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, color: color ?? "var(--color-text)" }}>
        {value}
      </div>
    </div>
  );
}
