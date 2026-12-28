# Architecture

```
React pages -> run(action) -> dispatch(state, command)
                               1 validate schema and command id
                               2 expire anything past its end time
                               3 check persona, permission, scope, target
                               4 build the next state (immutable)
                               5 append the audit record
             -> commit in one IndexedDB transaction -> update the store -> render
```

| Folder | Responsibility |
|---|---|
| `src/domain` | Contracts (Zod), commands, permissions, transitions, clock |
| `src/domain/detections` | Activity-rule matching, thresholds, windows, dedup |
| `src/domain/scenario` | Ticket commands, predicate registry, scoring |
| `src/kql` | Lexer, parser, typed executor, table adapters |
| `src/curriculum` | Lessons, exercises, sources |
| `src/data` | Seeded fixtures, story overlays, storage, migration, import and export |
| `src/app`, `src/ui`, `src/features` | Shell and store, shared components, pages |

**State.** One immutable `LabState` per workspace. The sandbox and each attempt are separate workspaces, so privileges and changes never carry over.

**Storage.** `workspaces` holds everything except logs. `events` and `audit` are appended row by row. A revision number makes a second tab fail safely instead of overwriting. If the write fails, the screen keeps the old state.

**Determinism.** Fixtures come from a fixed seed and anchor time. The clock moves only by command. Ids created in the domain come from a counter in the state.

**Grading.** Predicates compare the current state with a rebuilt baseline and read the audit history. Undoing a wrong action does not hide it. Instructor actions are ignored.

**Content security.** The build adds a policy that allows only same-origin scripts, styles and connections. It ships as a meta tag because GitHub Pages cannot set headers, so header-only directives such as `frame-ancestors` do not apply.
