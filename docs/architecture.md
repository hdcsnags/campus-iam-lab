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
| `src/domain/exchange` | Mailbox, trace and mail flow rule commands |
| `src/domain/switch` | Switch configuration, command grammar, CLI, `show` output and the behaviour of attached devices |
| `src/kql` | Lexer, parser, typed executor, table adapters |
| `src/curriculum` | Lessons, exercises, sources, console addresses and click paths |
| `src/data` | Seeded fixtures, story overlays, storage, migration, import and export |
| `src/app`, `src/ui`, `src/features` | Shell and store, shared components, pages |

**Styles.** `styles.css` holds layout for the lab pages, `console.css` the console layout, and `skin.css`, loaded last, the colours and type for the lab and for each console.

**Consoles.** `src/ui/console.tsx` draws the browser frame, menus and page layout. Pages in `src/features/entra`, `exchange` and `google` sit inside it.

**Switch.** The configuration is stored as sections of text lines, the way `show running-config` prints it. The terminal and the web pages both go through the same command interpreter. `bench.ts` works out from that configuration which VLAN each device lands in, its address, what it can reach, which ports shut and whether the learner has locked themselves out. Terminal text and history live in memory only.

**State.** One immutable `LabState` per workspace. The sandbox and each attempt are separate workspaces, so privileges and changes never carry over.

**Storage.** `workspaces` holds everything except logs. `events` and `audit` are appended row by row. A revision number makes a second tab fail safely instead of overwriting. If the write fails, the screen keeps the old state.

**Determinism.** Fixtures come from a fixed seed and anchor time. The clock moves only by command. Ids created in the domain come from a counter in the state.

**Grading.** Predicates compare the current state with a rebuilt baseline and read the audit history. Undoing a wrong action does not hide it. Instructor actions are ignored.

**Content security.** The build adds a policy that allows only same-origin scripts, styles and connections. It ships as a meta tag because GitHub Pages cannot set headers, so header-only directives such as `frame-ancestors` do not apply.
