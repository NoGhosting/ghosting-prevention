import { useEffect, useState } from "react";
import { api } from "../lib/api";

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

  useEffect(() => {
    api<Stats>("/pipelines/stats")
      .then(setStats)
      .catch(() => setStats({ total: 0, active: 0, ghosted: 0, responseRate: 100 }));
    api<Overdue[]>("/reports/overdue")
      .then(setOverdue)
      .catch(() => setOverdue([]));
  }, []);

  return (
    <div>
      <h2 style={{ fontSize: 24, marginBottom: 24 }}>Dashboard</h2>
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
                  justifyContent: "space-between",
                  gap: 16,
                  padding: "12px 16px",
                  borderTop: i ? "1px solid var(--color-border)" : undefined,
                  fontSize: 14,
                }}
              >
                <div>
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
