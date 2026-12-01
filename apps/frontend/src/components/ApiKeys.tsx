import { useEffect, useState } from "react";
import { api } from "../lib/api";

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const row: React.CSSProperties = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: 8,
  padding: 16,
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

/** Create / revoke per-tenant API keys for webhooks and scripted imports. */
export function ApiKeys() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<ApiKey[]>("/api-keys")
      .then(setKeys)
      .catch(() => setKeys([]));

  useEffect(() => {
    load();
  }, []);

  async function create() {
    setError(null);
    try {
      const res = await api<{ key: string }>("/api-keys", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() || "Webhook key" }),
      });
      setCreated(res.key);
      setName("");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this key? Systems using it will stop working.")) return;
    await api(`/api-keys/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <section style={{ marginBottom: 32 }}>
      <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>API keys</h3>
      <p style={{ fontSize: 13, color: "var(--color-text-muted)", marginBottom: 12 }}>
        For webhooks (<code>POST /api/webhooks/events</code>) and scripted CSV imports. Send as{" "}
        <code>Authorization: Bearer ng_…</code>.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Key name, e.g. Zapier"
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: 6,
            border: "1px solid var(--color-border)",
            background: "var(--color-surface)",
            color: "inherit",
          }}
        />
        <button
          onClick={create}
          style={{
            padding: "8px 16px",
            borderRadius: 6,
            border: "none",
            background: "var(--color-primary)",
            color: "white",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Generate key
        </button>
      </div>

      {error && <div style={{ color: "var(--color-danger)", fontSize: 13 }}>{error}</div>}

      {created && (
        <div style={{ ...row, flexDirection: "column", alignItems: "stretch", marginBottom: 12 }}>
          <div style={{ fontSize: 13, color: "var(--color-warning)", marginBottom: 8 }}>
            Copy this key now. It won't be shown again.
          </div>
          <code style={{ fontSize: 13, wordBreak: "break-all" }}>{created}</code>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {keys.map((k) => (
          <div key={k.id} style={{ ...row, opacity: k.revokedAt ? 0.5 : 1 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }}>
                {k.name} <code style={{ fontSize: 12 }}>{k.prefix}…</code>
              </div>
              <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                Created {new Date(k.createdAt).toLocaleDateString()} · Last used{" "}
                {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "never"}
              </div>
            </div>
            {k.revokedAt ? (
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Revoked</span>
            ) : (
              <button
                onClick={() => revoke(k.id)}
                style={{
                  fontSize: 12,
                  padding: "4px 10px",
                  borderRadius: 4,
                  border: "1px solid var(--color-danger)",
                  background: "transparent",
                  color: "var(--color-danger)",
                  cursor: "pointer",
                }}
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
