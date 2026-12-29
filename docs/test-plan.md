# Test plan

| ID | Covered by |
|---|---|
| T01 | `persistence.test.ts` storage; e2e 1 and 5 reload |
| T02 to T14 | `domain.test.ts` |
| T15, T16 | `detections.test.ts`; e2e 2 |
| T17, T18 | `kql.test.ts`; e2e 4 |
| T19, T20 | `scenarios.test.ts`: every exercise is solved to 100, and wrong or incomplete runs fail; e2e 3 |
| T21 | `persistence.test.ts` migration, import, isolation; e2e export and import |
| T22 | e2e 5 (subpath, deep link, reload), e2e 6 (keyboard), every page at three widths |
| Consoles | e2e 7 (address bar), e2e 8 (Exchange), e2e 9 (new accounts), e2e 10 (Conditional Access), e2e 11 (guide drill); `exchange.test.ts` |
| Switch | `tests/integration/switch.test.ts`: every ticket solved to 100 twice, by commands and by web forms, and every handbook command runs; `tests/unit/switch.test.ts`; e2e S1 to S5 |
| T23 | Every e2e test fails on an external request, a content policy violation or a console error |
| T24 | `docs/fidelity-matrix.md`; `scenarios.test.ts` checks that each exercise's sources exist |

Browser tests run in Chromium and Firefox against the production build, served under `/campus-iam-lab/`.

Not automated: screen reader behaviour, colour contrast, print layout, Safari, and a walkthrough by the sponsor.
