# ADR-0001: Record architecture decisions

**Status:** Accepted · **Date:** 2026-12-01

## Context

No Ghosting is open source and early. Design decisions so far lived in commit messages, `CLAUDE.md` one-liners and one decision document ([integration-diagnosis.md](../integration-diagnosis.md)). Contributors, especially adapter authors, need to know *why* things are built a certain way before they propose changing them.

## Decision

Keep Architecture Decision Records in `docs/adr/`, in a short format (context, decision, alternatives, consequences). Accepted records are immutable; changes come as superseding records. Decisions made before this ADR are recorded retroactively (ADR-0002 to ADR-0009).

## Alternatives considered

- **Only `CLAUDE.md` / README**: no room for alternatives and trade-offs, and no history when a decision changes.
- **GitHub Discussions or wiki**: not versioned with the code, and invisible when reading a PR.

## Consequences

- Architecture-changing PRs carry an ADR, so reviews discuss the decision, not just the diff.
- `CLAUDE.md` keeps one-line summaries and links here for the reasoning.
