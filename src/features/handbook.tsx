/** The switch lab guide, as pages. Content is data, so nothing here renders raw HTML. */
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLab } from "../app/store";
import data from "../curriculum/switchHandbook.json";
import { Page, Section, TextField } from "../ui/kit";
import { stage } from "./switch/session";

type Inline = string | string[];
type Block = { t: string; x?: Inline[]; text?: string; start?: number; items?: { x: Inline[]; more?: Block[] }[]; steps?: string[]; title?: string; q?: string; body?: Block[]; heads?: string[]; rows?: Inline[][][] };
type Chapter = { id: string; title: string; lab?: string; blocks: Block[] };
const CHAPTERS = data as Chapter[];

const words = (x: Inline[] = []): ReactNode => x.map((p, i) => {
  if (typeof p === "string") return p;
  const [k, t, to = ""] = p;
  if (k === "b") return <strong key={i}>{t}</strong>;
  if (k === "em") return <em key={i}>{t}</em>;
  if (k === "code") return <code key={i}>{t}</code>;
  if (k === "a" && to.startsWith("#")) return <Link key={i} to={`/handbook/${to.slice(1)}`}>{t}</Link>;
  return <span key={i} className="tag idle">{t}</span>;
});

function Cli({ text, runs = true }: { text: string; runs?: boolean }) {
  const go = useNavigate();
  const notify = useLab((s) => s.notify);
  return (
    <div className="cli-box"><pre className="cli">{text}</pre>
      <div className="row">{runs && <button type="button" className="btn small" onClick={() => { stage(text); void go("/switch/terminal"); }}>Put in the terminal</button>}<button type="button" className="btn small" onClick={() => void navigator.clipboard.writeText(text).then(() => notify("ok", "Copied."), () => notify("error", "This browser did not allow copying."))}>Copy</button></div>
    </div>
  );
}
export { Cli };

const Blocks = ({ list }: { list: Block[] }): ReactNode => list.map((b, i) => {
  const items = () => b.items!.map((l, j) => <li key={j}>{words(l.x)}{l.more && <Blocks list={l.more} />}</li>);
  switch (b.t) {
    case "h3": return <h3 key={i}>{b.text}</h3>;
    case "h4": return <h4 key={i}>{b.text}</h4>;
    case "p": return <p key={i}>{words(b.x)}</p>;
    case "ul": return <ul key={i}>{items()}</ul>;
    case "ol": return <ol key={i} start={b.start}>{items()}</ol>;
    case "path": return <ol key={i} className="clicks">{b.steps!.map((s) => <li key={s}>{s}</li>)}</ol>;
    case "cli": return <Cli key={i} text={b.text!} />;
    case "text": return <Cli key={i} text={b.text!} runs={false} />;
    case "out": return <pre key={i} className="cli out" aria-label="Expected output">{b.text}</pre>;
    case "warn": case "note": return <div key={i} className={`note ${b.t === "warn" ? "warn" : ""}`}><strong>{b.title}</strong><Blocks list={b.body!} /></div>;
    case "qa": return <details key={i} className="about"><summary>Check yourself: {b.q}</summary><div className="prose"><Blocks list={b.body!} /></div></details>;
    case "table": return <div key={i} className="table-wrap"><table><thead><tr>{b.heads!.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{b.rows!.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{words(c)}</td>)}</tr>)}</tbody></table></div>;
    default: return null;
  }
});

export function Handbook() {
  const { section } = useParams();
  const { prefs, startScenario } = useLab();
  const go = useNavigate();
  const [q, setQ] = useState("");
  const at = CHAPTERS.findIndex((c) => c.id === section);
  if (!section || at < 0) {
    const w = q.trim().toLowerCase();
    const hits = CHAPTERS.filter((c) => w.length < 2 || JSON.stringify(c).toLowerCase().includes(w));
    return (
      <Page title="Switch handbook" intro="A lab guide for the Cisco CBS350-8FP-E-2G. Each chapter has the reason, the clicks, the commands, a check and the undo.">
        <div className="section form"><TextField label="Search the handbook" name="q" type="search" value={q} hint="For example trunk, DSCP or errdisable" onChange={(e) => setQ(e.target.value)} />
          <p>The commands also run on the simulated switch. On a real one, use its own address in place of 192.0.2.67.</p></div>
        <Section title={w.length < 2 ? "Chapters" : `Chapters that mention “${q.trim()}”`}>{hits.length ? <ul className="actions-list">{hits.map((c) => <li key={c.id}><Link to={`/handbook/${c.id}`}>{c.title}</Link>{c.lab && <span className="mono muted">{c.lab}</span>}</li>)}</ul> : <p>No chapter mentions that.</p>}</Section>
      </Page>
    );
  }
  const c = CHAPTERS[at]!, prev = CHAPTERS[at - 1], next = CHAPTERS[at + 1];
  return (
    <Page title={c.title} crumbs={[["Switch handbook", "/handbook"]]} actions={c.lab && <button type="button" className="btn primary" onClick={() => void startScenario(c.lab!, prefs.mode).then(() => go(`/tickets/${c.lab}`))}>Work ticket {c.lab}</button>}>
      <div className="section prose handbook"><Blocks list={c.blocks} /></div>
      <nav className="row" aria-label="Chapters">{prev && <Link className="btn" to={`/handbook/${prev.id}`}>Previous: {prev.title}</Link>}{next && <Link className="btn" to={`/handbook/${next.id}`}>Next: {next.title}</Link>}</nav>
    </Page>
  );
}
