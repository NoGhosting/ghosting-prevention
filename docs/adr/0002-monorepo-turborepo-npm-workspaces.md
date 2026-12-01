# ADR-0002: Monorepo with Turborepo and npm workspaces

**Status:** Accepted (recorded retroactively) · **Date:** 2026-12-01

## Context

The product has a backend (NestJS), a frontend (React + Vite) and shared code that must stay in sync: the Prisma schema and client, canonical types (`AtsSyncResult`, `AtsEvent`), ATS adapters and delivery channels. Adapter authors should be able to clone, install and run everything with nothing but Node and Docker.

## Decision

One repository with npm workspaces (`apps/*`, `packages/*`) and Turborepo for task orchestration and caching (`build`, `test`, `dev`, `db:*`).

- `packages/shared`: types, no runtime dependencies
- `packages/db`: Prisma schema and client
- `packages/adapters`: adapter interface, registry, built-in adapters (demo, CSV)
- `packages/channels`: delivery channels (email; SMS planned)

## Alternatives considered

- **Separate repositories**: canonical type changes would need coordinated releases across repos; too much overhead for a one-maintainer project.
- **pnpm or Yarn workspaces**: faster and stricter, but one more tool to install. npm ships with Node, which lowers the bar for contributors.
- **Nx**: powerful, but heavier configuration than this project needs.

## Consequences

- A change to `AtsEvent` and the code that handles it lands in one PR, and CI builds the whole graph.
- Packages must be built in dependency order. Turbo handles it, but a stale `packages/shared/dist` can cause confusing type errors locally (rebuild `shared` first).
- npm's hoisting is looser than pnpm's, so a package can accidentally use a dependency it doesn't declare. Keep `package.json` files honest.
