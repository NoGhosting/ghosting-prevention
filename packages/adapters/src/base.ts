import type {
  AtsEvent,
  AtsSyncResult,
  AuditFinding,
} from "@no-ghosting/shared";

/** What an adapter can do. The backend only calls methods whose capability is set. */
export interface AdapterCapabilities {
  /** Pull a full snapshot with `sync()`. */
  sync?: boolean;
  /** Accept pushed webhooks with `parseWebhook()`. */
  webhooks?: boolean;
  /** Inspect ATS configuration with `audit()` (planned module, see ROADMAP). */
  audit?: boolean;
}

/** Raw inbound webhook as received by the backend. */
export interface InboundWebhook {
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  /** Raw request body, for signature verification when the ATS signs payloads. */
  rawBody?: string;
}

/**
 * Base interface that every ATS adapter implements.
 *
 * An adapter only translates data. It maps one ATS (Taleo, iCIMS, Workday, …)
 * onto the canonical formats in `@no-ghosting/shared`:
 * - `AtsSyncResult`: a full snapshot (pull)
 * - `AtsEvent[]`: individual changes (push)
 *
 * Persisting, deadlines, reminders and escalation are handled by the backend's
 * IngestionService and are the same for every source.
 */
export interface AtsAdapter {
  /** Unique identifier for this adapter (e.g., "taleo", "icims") */
  readonly id: string;

  /** Human-readable name (e.g., "Oracle Taleo") */
  readonly name: string;

  /** Which optional methods below are implemented. */
  readonly capabilities: AdapterCapabilities;

  /** Test connection to the ATS */
  testConnection(config: Record<string, unknown>): Promise<boolean>;

  /** Pull all pipelines, recruiters and candidates from the ATS. */
  sync?(config: Record<string, unknown>): Promise<AtsSyncResult>;

  /**
   * Verify (signature) and translate an inbound webhook into canonical events.
   * Throw if the signature is invalid; return [] for events you ignore.
   */
  parseWebhook?(
    webhook: InboundWebhook,
    config: Record<string, unknown>,
  ): Promise<AtsEvent[]>;

  /** Audit ATS configuration (e.g. auto-replies disabled, missing templates). */
  audit?(config: Record<string, unknown>): Promise<AuditFinding[]>;
}
