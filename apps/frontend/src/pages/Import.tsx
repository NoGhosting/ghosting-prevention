import { useState } from "react";
import { importCsv, type ImportSummary } from "../lib/api";

const card: React.CSSProperties = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 8,
  padding: 20,
  marginBottom: 16,
};

const button: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 6,
  border: "none",
  background: "var(--color-primary)",
  color: "white",
  fontWeight: 600,
  cursor: "pointer",
};

/**
 * CSV import: pick a file, preview the changes (dry run), then confirm.
 * This is the "adapter" for teams without an ATS integration.
 */
export function Import() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [saved, setSaved] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    setPreview(null);
    setSaved(null);
    setError(null);
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setCsv(text);
    await run(text, true);
  }

  async function run(text: string, dryRun: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await importCsv(text, dryRun);
      if (dryRun) setPreview(result);
      else {
        setSaved(result);
        setPreview(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const fileLevelError = preview?.errors.some((e) => e.entity === "csv");

  return (
    <div>
      <h2 style={{ fontSize: 24, marginBottom: 8 }}>Import candidates (CSV)</h2>
      <p style={{ color: "var(--color-text-muted)", fontSize: 14, marginBottom: 24 }}>
        No ATS integration needed: export candidates from your ATS or spreadsheet and upload
        the file. Re-importing the same file is safe; changed stages restart the response
        deadline. <a href="/api/import/csv/template">Download the template</a>.
      </p>

      <div style={card}>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        {fileName && (
          <div style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 8 }}>
            {fileName}
          </div>
        )}
      </div>

      {error && (
        <div style={{ ...card, color: "var(--color-danger)" }}>Import failed: {error}</div>
      )}

      {preview && (
        <div style={card}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>
            Preview ({preview.rowCount ?? 0} rows): nothing saved yet
          </h3>
          <SummaryTable summary={preview} />
          <Errors summary={preview} />
          <button
            style={{ ...button, marginTop: 16, opacity: busy || fileLevelError ? 0.5 : 1 }}
            disabled={busy || fileLevelError || !csv}
            onClick={() => csv && run(csv, false)}
          >
            {busy ? "Importing…" : "Confirm import"}
          </button>
        </div>
      )}

      {saved && (
        <div style={card}>
          <h3
            style={{
              fontSize: 16,
              fontWeight: 600,
              marginBottom: 12,
              color: "var(--color-success)",
            }}
          >
            Imported {saved.rowCount ?? 0} rows
          </h3>
          <SummaryTable summary={saved} />
          <Errors summary={saved} />
        </div>
      )}
    </div>
  );
}

function SummaryTable({ summary }: { summary: ImportSummary }) {
  const rows: Array<[string, string]> = [
    ["Candidates", `${summary.candidates.created} new, ${summary.candidates.updated} updated`],
    [
      "Processes",
      `${summary.processes.created} new, ${summary.processes.stageChanges} stage changes, ` +
        `${summary.processes.closed} closed, ${summary.processes.updated} updated`,
    ],
    ["Pipelines", `${summary.pipelines.created} new, ${summary.pipelines.updated} updated`],
    ["Stages", `${summary.stages.created} new, ${summary.stages.updated} updated`],
    ["Recruiters", `${summary.recruiters.created} new, ${summary.recruiters.updated} updated`],
  ];
  return (
    <table style={{ fontSize: 14, borderCollapse: "collapse" }}>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <td style={{ padding: "4px 16px 4px 0", color: "var(--color-text-muted)" }}>
              {label}
            </td>
            <td style={{ padding: "4px 0" }}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Errors({ summary }: { summary: ImportSummary }) {
  if (summary.errors.length === 0) return null;
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: "var(--color-warning)" }}>
        {summary.errors.length} problem(s): these rows are skipped
      </div>
      <ul style={{ fontSize: 13, marginTop: 8, paddingLeft: 20 }}>
        {summary.errors.map((e, i) => (
          <li key={i}>
            {e.atsId ? `${e.atsId}: ` : ""}
            {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
