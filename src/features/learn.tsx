import { useNavigate } from "react-router-dom";
import { useLab } from "../app/store";
import { MODULES } from "../curriculum/modules";
import { scenarioById } from "../curriculum/scenarios";
import type { Mode } from "../domain/contracts";
import { Page, SelectField, Sources, Tag } from "../ui/kit";
import { usePassed } from "./home";

export const MODE_TEXT: Record<Mode, string> = {
  guided: "Steps are ticked off as you work, with hints and links to the right page.",
  practice: "You see the objectives and can ask for hints. Results appear when you close the ticket.",
  assessment: "You see the ticket only. It can be closed once, and then you get the results.",
};

export function Learn() {
  const { prefs, setPrefs, startScenario, attempts } = useLab();
  const passed = usePassed();
  const go = useNavigate();
  const best = (id: string) => Math.max(-1, ...attempts.filter((a) => a.scenarioId === id && a.score).map((a) => a.score!.score));
  return (
    <Page title="Learn" intro="Read the short lesson, then work the ticket. Every exercise starts from its own fresh copy of the district.">
      <div className="section"><SelectField label="Mode for new exercises" value={prefs.mode} hint={MODE_TEXT[prefs.mode]} options={[["guided", "Guided"], ["practice", "Practice"], ["assessment", "Assessment"]]} onChange={(e) => void setPrefs({ mode: e.target.value as Mode })} /></div>
      <div className="modules">
        {MODULES.map((m) => {
          const scenarios = m.scenarioIds.map((id) => scenarioById(id)!);
          return (
            <section key={m.id} className="module" aria-labelledby={`m-${m.id}`}>
              <h2 id={`m-${m.id}`}>{m.title}</h2>
              <div className="lesson">{m.lesson.map((l) => <div key={l.heading}><h3>{l.heading}</h3><p>{l.body}</p></div>)}</div>
              {scenarios.map((s) => {
                const missing = s.prerequisites.filter((p) => !passed.has(p));
                const score = best(s.id);
                return (
                  <div key={s.id} className="lab-row">
                    <span className="id">{s.id}</span>
                    <div><h3>{s.title}</h3><p>{s.summary}</p>{missing.length > 0 && <p className="muted">Best after {missing.join(" and ")}.</p>}</div>
                    {score >= 0 ? <Tag tone={passed.has(s.id) ? "good" : "warn"}>{passed.has(s.id) ? "Passed" : "Not passed"}, best {score}</Tag> : <Tag tone="idle">{s.difficulty === "intro" ? "Introductory" : "Intermediate"}</Tag>}
                    <button className="btn primary" onClick={() => void startScenario(s.id, prefs.mode).then(() => go(`/tickets/${s.id}`))}>Start<span className="sr"> {s.id} {s.title}</span></button>
                  </div>
                );
              })}
              <details className="about"><summary>Official reading</summary><Sources ids={[...new Set(scenarios.flatMap((s) => s.sourceIds))]} /></details>
            </section>
          );
        })}
      </div>
    </Page>
  );
}
