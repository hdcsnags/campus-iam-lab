# Instructor guide

## Prepare a session

1. Share the deployed link, or run `npm ci && npm run dev`.
2. Suggested order: L01, L02, L03, L04, L05, L06, L07, L08, L09, L12, L13, L14, L15, L16, L11, L10. The switch tickets, N01 to N16, are a separate track and work best in number order.
3. Guided mode shows live progress. Practice shows objectives and counts opened hints. Assessment shows the ticket only and can be closed once.

Each exercise starts from the same seed, so two learners see identical data. **Reset** starts a new attempt and keeps earlier scores.

## Scoring

Objective weights total 100. Penalties are subtracted. A pass needs 80, every required objective and no forbidden action. Grading reads state, chosen evidence and the audit history. Notes are required to close a ticket but are not graded, so read them yourself.

Your own persona, Lab instructor, is available in every exercise to approve requests or prepare eligibility. Its actions never earn or cost the learner points.

Results are stored in the learner's browser. They can export a file from Settings. Treat it as a learning record, not a credential, because it can be edited.

## Add or edit an exercise

1. Edit `src/curriculum/scenarios.ts`, or `switchScenarios.ts` for the switch. The file is checked at start-up and by the tests.
2. Pick a fixture from `FIXTURES` in `src/data/seed.ts`. For new story events, add an overlay in `src/data/fixtures/overlays.ts` and a fixture that uses it.
3. Build objectives from the predicate ids in `src/domain/scenario/predicates.ts`. Weights must total 100.
4. List the exercise in a module in `src/curriculum/modules.ts`.
5. Add a correct run to `SOLUTIONS` in `tests/integration/scenarios.test.ts`, then run `npm run test`. For a switch ticket, the commands on its objectives are run as the test, and `tests/integration/switch.test.ts` also needs a web run. The tests fail if an exercise cannot be completed or refers to something that does not exist.

Use only `example.org` logins and documentation address ranges.

## Publish

1. Push to `main`. The Pages workflow checks, builds and deploys.
2. In the repository settings, Pages must use GitHub Actions as its source.
3. To undo a release, revert the commit and push.

The site and repository contents are public, including answers. Never add real names, exports or screenshots.
