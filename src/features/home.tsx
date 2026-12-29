import { Link, useNavigate } from "react-router-dom";
import { useLab } from "../app/store";
import { MODULES } from "../curriculum/modules";
import { scenarioById, SCENARIOS } from "../curriculum/scenarios";
import type { Area } from "../ui/kit";
import { Page, Section, Tag, usePersona } from "../ui/kit";
import { personaById } from "../domain/personas";

export function usePassed(): Set<string> {
  const attempts = useLab((s) => s.attempts);
  return new Set(attempts.filter((a) => a.score?.passed).map((a) => a.scenarioId));
}
const ORDER = MODULES.flatMap((m) => m.scenarioIds);

const SPACES: { area: Area; title: string; body: string; links: [string, string][] }[] = [
  { area: "entra", title: "Microsoft Entra admin center", body: "Users, groups, privileged access, Conditional Access and sign-in logs.", links: [["/entra", "Open the console"]] },
  { area: "exchange", title: "Exchange admin center", body: "Mailboxes, delegation, forwarding, distribution lists, message trace and mail flow rules.", links: [["/exchange", "Open the console"]] },
  { area: "google", title: "Google Admin console", body: "Users, organizational units, app access, rules and alerts.", links: [["/google", "Open the console"]] },
  { area: "switch", title: "Cisco switch", body: "A CBS350 with its web interface, a working command line and a bench to plug devices into.", links: [["/switch", "Open the switch"], ["/handbook", "Read the handbook"]] },
  { area: "lab", title: "Console guide", body: "Addresses, menu paths and clicks for everyday tasks, with a drill mode for interviews.", links: [["/guide", "Open the guide"]] },
  { area: "soc", title: "Security operations", body: "Run KQL against the same sign-ins and audit records you see in the portals.", links: [["/soc/query", "Open the query editor"]] },
];

export function Home() {
  const { lab, attempts, open, startScenario, prefs } = useLab();
  const passed = usePassed();
  const persona = personaById(usePersona());
  const go = useNavigate();
  const active = lab.scenario && lab.ticket.status !== "closed" ? scenarioById(lab.scenario.id) : undefined;
  const parked = attempts.findLast((a) => a.status === "active" && a.id !== lab.scenario?.attemptId);
  const nextUp = scenarioById(ORDER.find((id) => !passed.has(id)) ?? "");
  const recent = attempts.filter((a) => a.score).slice(-5).reverse();
  return (
    <Page title="Home" intro={`You are working as ${persona?.name} in ${lab.scenario ? `exercise ${lab.scenario.id}` : "the open sandbox"}.`}>
      <div className="resume">
        {active ? (
          <><h2>{active.id}: {active.ticket.title}</h2><p>{active.summary}</p><Link className="btn" to={`/tickets/${active.id}`}>Continue this ticket</Link></>
        ) : parked && scenarioById(parked.scenarioId) ? (
          <><h2>{parked.scenarioId}: {scenarioById(parked.scenarioId)!.ticket.title}</h2><p>You left this exercise unfinished.</p><button className="btn" onClick={() => void open(parked.id).then(() => go(`/tickets/${parked.scenarioId}`))}>Return to this ticket</button></>
        ) : nextUp ? (
          <><h2>{passed.size ? "Next" : "Start here"}: {nextUp.title}</h2><p>{nextUp.summary}</p><button className="btn" onClick={() => void startScenario(nextUp.id, prefs.mode).then(() => go(`/tickets/${nextUp.id}`))}>Start {nextUp.id} in {prefs.mode} mode</button></>
        ) : (
          <><h2>Every exercise is complete</h2><p>Repeat them in assessment mode, or keep exploring in the sandbox.</p><Link className="btn" to="/learn">Open Learn</Link></>
        )}
      </div>
      <div className="spaces">
        {SPACES.map((s) => <section key={s.area} className="space" data-area={s.area}><h2>{s.title}</h2><p>{s.body}</p><ul>{s.links.map(([to, l]) => <li key={to}><Link to={to}>{l}</Link></li>)}</ul></section>)}
      </div>
      <Section title="Progress">
        <p>{passed.size} of {SCENARIOS.length} exercises passed.</p>
        <div className="bar" aria-hidden="true"><svg viewBox="0 0 100 10" preserveAspectRatio="none"><rect width={(passed.size / SCENARIOS.length) * 100} height="10" fill="#1d6b3c" /></svg></div>
        {recent.length > 0 && <ul className="actions-list">{recent.map((a) => <li key={a.id}><span>{a.scenarioId} {scenarioById(a.scenarioId)?.title}, {a.mode} mode</span><Tag tone={a.score!.passed ? "good" : "warn"}>{a.score!.score} of 100, {a.score!.passed ? "passed" : "not passed"}</Tag></li>)}</ul>}
      </Section>
    </Page>
  );
}
