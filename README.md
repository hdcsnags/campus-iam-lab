# Campus IAM Lab

A browser-based simulator for practising day-to-day identity administration in the Microsoft Entra admin center, the Exchange admin center and the Google Admin console, with real KQL queries over fictional logs. It also has a simulated Cisco CBS350 switch with a web interface, a working command line and a bench to plug devices into. Everything runs locally in the browser. There is no backend, no sign-in and no connection to any tenant.

It is an original training interface. It is not affiliated with or endorsed by Microsoft, Google or Cisco, and it is not a certification. All people, addresses and events are invented.

## Run it

Needs Node 22 or later.

```bash
npm ci
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run lint` / `npm run typecheck` | Static checks |
| `npm run test` | Domain, KQL, exercise and storage tests |
| `npx playwright install chromium firefox`, then `npm run test:e2e` | Browser tests against the production build under a repository subpath |
| `npm run build` / `npm run preview` | Production build in `dist` |

## Using it

1. Open **Learn**, choose Guided, Practice or Assessment, and start an exercise.
2. The ticket stays beside your work. Add evidence from any event, alert or audit record.
3. Write up and close the ticket to see the result. A pass needs 80 points and every required objective.
4. **Reset** starts the exercise again from the same data. Earlier scores are kept.

The **Console guide** lists the address, menu path and clicks for everyday tasks. Its drill mode hides the answers for interview practice.

The **Switch handbook** is a 16-lab guide to the switch. Its commands run in the simulated terminal and also on a real CBS350, once you use that switch's own address and ports.

The open sandbox is a separate copy of the district for free exploration.

## Deploy

The Pages workflow publishes `dist` from `main` after the checks pass. In the repository settings, set Pages to deploy from GitHub Actions. Paths are relative and routes use the URL hash, so no repository name needs configuring. A deployed site is public, including its exercise answers.

## Documentation

- [Instructor guide](docs/instructor-guide.md): add exercises, reset, export, scoring
- [Architecture](docs/architecture.md) and [model decisions](docs/model-decisions.md)
- [Fidelity matrix](docs/fidelity-matrix.md): what matches the real products and what does not
- [Curriculum](docs/curriculum.md), [references](docs/reference-manifest.md), [test plan](docs/test-plan.md)

## Known limitations

- Progress lives in one browser profile. Clearing site data removes it. Export from Settings to keep it.
- The engine teaches authorization; it is not a security boundary. Anyone can edit their own browser data, so scores are not proof of competence.
- The consoles imitate the real ones from public documentation. Layouts are approximate in places, mostly in Google Admin and the switch. See the fidelity matrix.
- KQL covers a documented subset. Unsupported syntax is rejected with an explanation.
- The query editor is a plain text area without syntax highlighting.
- No licence has been chosen yet, so normal copyright applies.
