import { useState } from "react";
import { Link } from "react-router-dom";
import { CLICK_PATHS } from "../curriculum/clickpaths";
import { CONSOLES, placeFor, type ConsoleId } from "../curriculum/places";
import { Cli } from "./handbook";
import { Check, Page, Section, SelectField, Sources } from "../ui/kit";

export function Guide() {
  const [which, setWhich] = useState<"" | ConsoleId>("");
  const [drill, setDrill] = useState(false);
  const [shown, setShown] = useState<string[]>([]);
  const rows = CLICK_PATHS.filter((c) => !which || c.console === which);
  return (
    <Page title="Console guide" intro="Where everyday admin tasks live: the address, the menu path and the clicks. Use drill mode to practise saying them from memory.">
      <Section title="Addresses to know"><dl className="facts">{(Object.keys(CONSOLES) as ConsoleId[]).filter((c) => c !== "switch").map((c) => <div key={c} className="contents"><dt>{CONSOLES[c].name}</dt><dd className="mono">{CONSOLES[c].url.replace("https://", "")}</dd></div>)}</dl><p>Type any of these, or a page address, in the address bar of a simulated console.</p></Section>
      <div className="section form"><SelectField label="Show" value={which} options={[["", "All consoles"], ...Object.entries(CONSOLES).map(([k, v]) => [k, v.name] as const)]} onChange={(e) => setWhich(e.target.value as ConsoleId)} /><Check label="Drill mode: hide the answers" checked={drill} onChange={() => { setDrill(!drill); setShown([]); }} /></div>
      {rows.map((c) => {
        const place = placeFor(c.route);
        return (
          <Section key={c.id} title={c.task}><p className="muted">{CONSOLES[c.console].name}</p>
            {drill && !shown.includes(c.id) ? <div className="row"><button type="button" className="btn" onClick={() => setShown([...shown, c.id])}>Show the answer<span className="sr"> for {c.task}</span></button></div> : <>
              {place && c.console !== "switch" && <p>Start at <span className="mono address">{place.url}</span>{!place.confirmed && <span className="muted"> (address not confirmed, so learn the menu path)</span>}</p>}
              <ol className="clicks">{c.steps.map((s, i) => <li key={i}>{s}</li>)}</ol><p><strong>In an interview:</strong> {c.say}</p>{c.cli && <Cli text={c.cli} />}<Sources ids={c.sources} /></>}
            <p><Link to={c.route}>Practise it<span className="sr">: {c.task}</span></Link></p>
          </Section>
        );
      })}
    </Page>
  );
}
