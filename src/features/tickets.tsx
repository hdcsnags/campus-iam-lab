import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../app/store";
import { scenarioById, SCENARIOS } from "../curriculum/scenarios";
import { buildFixture } from "../data/seed";
import type { LabState, TicketState } from "../domain/contracts";
import type { ScenarioDef } from "../domain/scenario/contracts";
import { scoreAttempt, type Score } from "../domain/scenario/scoring";
import { actionLabel } from "../domain/commands";
import { DataTable, ErrorNote, Field, Page, QuickButton, Section, SelectField, Sources, Tag, TextField, Time } from "../ui/kit";
import { eventName, nameOf } from "../ui/records";
import type { LabError } from "../domain/errors";
import { stage } from "./switch/session";
import { MODE_TEXT } from "./learn";
import { usePassed } from "./home";

export function Tickets() {
  const { lab, attempts, prefs, startScenario, open } = useLab();
  const passed = usePassed();
  const go = useNavigate();
  return (
    <Page title="Tickets" intro="Each ticket is an exercise with its own data. Opening a new one never changes the sandbox."
      actions={lab.scenario && <button className="btn" onClick={() => void open("sandbox").then(() => go("/"))}>Leave exercise and open sandbox</button>}>
      <DataTable caption={`${SCENARIOS.length} tickets`} rows={SCENARIOS} rowKey={(s) => s.id} columns={[
        { head: "Ticket", cell: (s) => <><span className="mono">{s.id}</span> {lab.scenario?.id === s.id ? <Link to={`/tickets/${s.id}`}>{s.ticket.title}</Link> : s.ticket.title}</> },
        { head: "Severity", cell: (s) => <Tag tone={s.ticket.severity === "high" ? "bad" : s.ticket.severity === "medium" ? "warn" : "idle"}>{s.ticket.severity === "high" ? "High" : s.ticket.severity === "medium" ? "Medium" : "Low"}</Tag> },
        { head: "Status", cell: (s) => {
          const mine = attempts.findLast((a) => a.scenarioId === s.id && a.status !== "abandoned");
          return mine?.status === "active" ? "In progress" : passed.has(s.id) ? "Passed" : mine ? "Closed, not passed" : "Not started";
        } },
        { head: "Action", cell: (s) => {
          const act = attempts.findLast((a) => a.scenarioId === s.id && a.status === "active");
          if (lab.scenario?.id === s.id) return <Link className="btn small" to={`/tickets/${s.id}`}>View<span className="sr"> {s.id}</span></Link>;
          return <button className="btn small" onClick={() => void (act ? open(act.id) : startScenario(s.id, prefs.mode)).then(() => go(`/tickets/${s.id}`))}>{act ? "Resume" : "Start"}<span className="sr"> {s.id}</span></button>;
        } },
      ]} />
    </Page>
  );
}

const label = (lab: LabState, id: string): string => {
  const e = lab.events.find((x) => x.id === id);
  if (e) return `${eventName(e.action)}, ${nameOf(lab, e.accountId ?? "")}`;
  const a = lab.audit.find((x) => x.id === id);
  return a ? `Audit: ${actionLabel(a.action)}` : nameOf(lab, id);
};
const DISPOSITIONS = [["", "Choose a finding"], ["fulfilled", "Request fulfilled"], ["truePositive", "Confirmed threat"], ["benign", "Expected activity"], ["falsePositive", "False positive"]] as const;
const RESIDUAL = [["notAssessed", "Not assessed"], ["none", "None remains"], ["accessTokens", "Access tokens until they expire"], ["appSessions", "App-owned sessions until they end"]] as const;

export function TicketDetail() {
  const { id = "" } = useParams();
  const { lab, attempts, startScenario, prefs, workspace } = useLab();
  const def = scenarioById(id);
  if (!def) return <Page title="Ticket not found" crumbs={[["Tickets", "/tickets"]]}><p>There is no ticket {id}.</p></Page>;
  if (lab.scenario?.id !== id) {
    return (
      <Page title={def.ticket.title} crumbs={[["Tickets", "/tickets"]]} intro={def.summary}>
        <Section title="This exercise is not open"><p>Starting it loads a fresh copy of the district for this ticket. {MODE_TEXT[prefs.mode]}</p><div className="row"><button className="btn primary" onClick={() => void startScenario(id, prefs.mode)}>Start in {prefs.mode} mode</button></div></Section>
      </Page>
    );
  }
  const attempt = attempts.find((a) => a.id === workspace);
  const closed = lab.ticket.status === "closed";
  return (
    <Page title={def.ticket.title} crumbs={[["Tickets", "/tickets"]]} intro={`${def.id}, ${lab.scenario.mode} mode. ${closed ? "Closed." : "Open."}`}>
      {closed && attempt?.score && <Results def={def} score={attempt.score} mode={lab.scenario.mode} hints={attempt.hintsUsed} />}
      <Section title="Request"><div className="prose">{def.ticket.narrative.map((p) => <p key={p}>{p}</p>)}</div>
        {def.ticket.targetAccountIds.length > 0 && <p>Accounts: {def.ticket.targetAccountIds.map((t, i) => { const a = lab.accounts.find((x) => x.id === t)!; return <span key={t}>{i > 0 && ", "}<Link to={`/${a.provider}/users/${t}`}>{a.displayName} ({a.provider === "entra" ? "Entra" : "Google"})</Link></span>; })}</p>}
      </Section>
      <Section title="Evidence">
        {lab.ticket.evidenceIds.length === 0 ? <p className="muted">Nothing added yet. Open an event, alert or audit record and choose Add to ticket.</p> : (
          <ul className="actions-list">{lab.ticket.evidenceIds.map((e) => { const at = [...lab.events, ...lab.audit, ...lab.alerts, ...lab.messages].find((x) => x.id === e)?.time; return <li key={e}><span>{label(lab, e)}{at && <span className="muted"> <Time at={at} /></span>}</span>{!closed && <QuickButton action={{ type: "ticket.toggleEvidence", evidenceId: e }}>Remove<span className="sr"> {label(lab, e)}</span></QuickButton>}</li>; })}</ul>
        )}
      </Section>
      <WorkNotes key={`${workspace}-${closed}`} def={def} ticket={lab.ticket} closed={closed} mode={lab.scenario.mode} />
    </Page>
  );
}

function WorkNotes({ def, ticket, closed, mode }: { def: ScenarioDef; ticket: TicketState; closed: boolean; mode: string }) {
  const run = useLab((s) => s.run);
  const [error, setError] = useState<LabError>();
  const [form, setForm] = useState<Pick<TicketState, "notes" | "residual" | "answers"> & { disposition: NonNullable<TicketState["disposition"]> | "" }>({ notes: ticket.notes, residual: ticket.residual, disposition: ticket.disposition ?? "", answers: ticket.answers });
  const incident = def.ticket.severity !== "low";
  const save = async (thenClose: boolean) => {
    const saved = await run({ type: "ticket.update", notes: form.notes, residual: form.residual, answers: form.answers, ...(form.disposition ? { disposition: form.disposition } : {}) }, { quiet: thenClose });
    const r = saved.ok && thenClose ? await run({ type: "ticket.close" }) : saved;
    setError(r.ok ? undefined : r.error);
    if (r.ok && thenClose) window.scrollTo(0, 0);
  };
  return (
    <Section title="Findings and closure">
      <form className="form" onSubmit={(e) => { e.preventDefault(); void save(true); }}>
        <fieldset disabled={closed} className="form">
          <legend className="sr">Ticket findings</legend>
          {def.questions.map((q) => <TextField key={q.id} label={q.label} name={q.id} value={form.answers[q.id] ?? ""} maxLength={300} onChange={(e) => setForm({ ...form, answers: { ...form.answers, [q.id]: e.target.value } })} />)}
          <Field label="Notes" hint="What you found, what you changed and how you checked it. At least 20 characters. Notes are not graded automatically.">{(p) => <textarea {...p} value={form.notes} maxLength={4000} onChange={(e) => setForm({ ...form, notes: e.target.value })} />}</Field>
          <div className="grid2">
            <SelectField label="Finding" value={form.disposition} options={DISPOSITIONS} onChange={(e) => setForm({ ...form, disposition: e.target.value as typeof form.disposition })} />
            {incident && <SelectField label="Access that may remain" value={form.residual} options={RESIDUAL} onChange={(e) => setForm({ ...form, residual: e.target.value as TicketState["residual"] })} />}
          </div>
        </fieldset>
        <ErrorNote error={error} />
        {!closed && <div className="dialog-foot"><button type="button" className="btn" onClick={() => void save(false)}>Save draft</button><button className="btn primary">Close ticket and see results</button></div>}
      </form>
      {closed && mode !== "assessment" && <div className="row"><QuickButton action={{ type: "ticket.reopen" }} small={false}>Reopen and keep working</QuickButton></div>}
    </Section>
  );
}

function Results({ def, score, mode, hints }: { def: ScenarioDef; score: Score; mode: string; hints: number }) {
  return (
    <Section title={score.passed ? "Passed" : "Not passed yet"}>
      <p><span className="score">{score.score}</span> of 100. A pass needs 80 and every required objective.{mode === "practice" && ` Hints opened: ${hints}.`}</p>
      <ul className="actions-list">
        {score.objectives.map((o) => <li key={o.id}><span>{o.title}{o.required && !o.met && <span className="muted"> (required)</span>}</span><Tag tone={o.met ? "good" : "bad"}>{o.met ? `Met, ${o.weight} points` : `Missed, 0 of ${o.weight}`}</Tag></li>)}
        {score.penalties.map((p) => <li key={p.explanation}><span>{p.explanation}</span><Tag tone="bad">Minus {p.points}</Tag></li>)}
        {score.forbidden.map((f) => <li key={f}><span>{actionLabel(f)} is not permitted in this exercise.</span><Tag tone="bad">Prevents a pass</Tag></li>)}
      </ul>
      <div className="prose"><h3>What to take from this</h3>{def.debrief.map((d) => <p key={d}>{d}</p>)}<h3>Read more</h3><Sources ids={def.sourceIds} /></div>
    </Section>
  );
}

/** The clicks and the commands for one objective. In practice mode, opening them counts as a hint. */
function Steps({ web, cli, onOpen, onFollow }: { web?: string[]; cli?: string; onOpen: () => void; onFollow: () => void }) {
  return (
    <details className="hints" onToggle={(e) => { if (e.currentTarget.open) onOpen(); }}><summary>Show me how</summary>
      {web && <><h4>In the web interface</h4><ol className="steps-list">{web.map((s, i) => <li key={i}>{s}</li>)}</ol></>}
      {cli && <><h4>In the terminal</h4><pre className="cli">{cli}</pre><Link className="btn small" to="/switch/terminal" onClick={() => { stage(cli); onFollow(); }}>Put in the terminal</Link></>}
    </details>
  );
}

/** Keeps the request in view while the learner works in either platform. */
export function TicketPanel({ onClose }: { onClose: () => void }) {
  // On narrow screens the panel covers the page, so following a link puts it away.
  const onFollow = () => { if (window.matchMedia("(max-width: 1240px)").matches) onClose(); };
  const lab = useLab((s) => s.lab);
  const countHint = useLab((s) => s.useHint);
  const def = scenarioById(lab.scenario!.id)!;
  const { mode } = lab.scenario!;
  const live = useMemo(() => (mode === "guided" ? scoreAttempt(def, lab, buildFixture(def.fixtureId)) : undefined), [def, lab, mode]);
  return (
    <aside className="ticket" aria-label="Current ticket">
      <div className="row"><strong>{def.id}</strong><button className="btn small" onClick={onClose}>Hide</button></div>
      <h2>{def.ticket.title}</h2>
      <div className="stack">{def.ticket.narrative.map((p) => <p key={p}>{p}</p>)}</div>
      {mode !== "assessment" && (
        <>
          {def.handbook && <p><Link to={`/handbook/${def.handbook}`} onClick={onFollow}>Read the handbook chapter</Link></p>}
          <h3>Objectives</h3>
          {live && <div className="tk-progress"><span>{live.objectives.filter((o) => o.met).length} of {live.objectives.length} done</span><div className="bar" aria-hidden="true"><svg viewBox="0 0 100 10" preserveAspectRatio="none"><rect width={(live.objectives.filter((o) => o.met).length / live.objectives.length) * 100} height="10" fill="#1d6b3c" /></svg></div></div>}
          <ul className="objectives">
            {def.objectives.map((o, i) => {
              const met = live?.objectives[i]?.met;
              return (
                <li key={o.id}>
                  <span className={`mark${met ? " done" : ""}`} aria-hidden="true">{met ? "✓" : i + 1}</span>
                  <div>
                    {o.route ? <Link to={o.route} onClick={onFollow}>{o.title}</Link> : o.title}{live && <span className="sr">{met ? " Done" : " Not done"}</span>}
                    {(o.web || o.cli) && <Steps web={o.web} cli={o.cli} onOpen={() => { if (mode === "practice") void countHint(); }} onFollow={onFollow} />}
                    {o.hints.length > 0 && <details className="hints" onToggle={(e) => { if (e.currentTarget.open && mode === "practice") void countHint(); }}><summary>Hint</summary><ul>{o.hints.map((h) => <li key={h}>{h}</li>)}</ul></details>}
                  </div>
                </li>
              );
            })}
          </ul>
          {live?.penalties.map((p) => <p key={p.explanation} className="note warn">{p.explanation}</p>)}
        </>
      )}
      <Link className="btn primary" to={`/tickets/${def.id}`} onClick={onFollow}>{lab.ticket.status === "closed" ? "See results" : "Write up and close"}</Link>
    </aside>
  );
}
