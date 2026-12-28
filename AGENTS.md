# Working on this repository

- `src/domain` and `src/kql` are pure TypeScript. They never import React, storage or UI (lint enforces this).
- Every tenant change goes through `dispatch` in `src/domain/transitions.ts`. Pages call `useLab().run(action)` and nothing else.
- Authorization is `can` / `requirePermission` in `src/domain/permissions.ts`. A hidden or labelled control is never the protection.
- No `Date.now()` in domain code. Use `state.now`.
- `events` and `audit` are append-only. Storage relies on it.
- Exercises are data in `src/curriculum/scenarios.ts`. Grading logic lives only in `src/domain/scenario/predicates.ts`.
- If you change a stored shape, raise `SCHEMA_VERSION` and add a step to `src/data/migrations.ts`.
- Fictional data only: `example.org` logins and RFC 5737 / RFC 3849 addresses. No screenshots or exports from real tenants.
- No runtime network calls, remote assets, `eval` or raw HTML rendering.
- When documentation and the simulator disagree, follow the documentation and update `docs/fidelity-matrix.md`.

Before finishing: `npm run lint && npm run typecheck && npm run test && npm run test:e2e`.
