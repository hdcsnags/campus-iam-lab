import { useMemo, useRef, useState } from "react";
import { useLab } from "../app/store";
import type { ColType, Value } from "../kql/ast";
import { KqlError, locate } from "../kql/errors";
import { execute, MAX_RESULT_ROWS, type QueryResult } from "../kql/executor";
import { SUPPORTED } from "../kql/parser";
import { buildTables, ENVIRONMENTS, TABLES, type Environment } from "../kql/schema";
import { About, DataTable, Field, Gate, Page, Section, SelectField } from "../ui/kit";
import { ms } from "../domain/time";

const EXAMPLES: Record<Environment, [string, string][]> = {
  sentinel: [
    ["Latest sign-ins", "SigninLogs\n| where TimeGenerated > ago(1d)\n| project TimeGenerated, UserPrincipalName, IPAddress, Location, ResultType\n| sort by TimeGenerated desc\n| take 20"],
    ["Failures for one person", 'SigninLogs\n| where UserPrincipalName == "noah.field@students.example.org"\n| where ResultType != "0"\n| project TimeGenerated, IPAddress, ResultType, ResultDescription'],
    ["Sign-ins by app", "SigninLogs\n| where TimeGenerated > ago(7d)\n| summarize SignIns = count() by AppDisplayName\n| sort by SignIns desc"],
    ["Recent directory changes", "AuditLogs\n| where TimeGenerated > ago(7d)\n| project TimeGenerated, OperationName, Result, InitiatedBy.user.userPrincipalName\n| sort by TimeGenerated desc"],
  ],
  defender: [["Failed logons by device", 'DeviceLogonEvents\n| where Timestamp > ago(7d) and ActionType == "LogonFailed"\n| summarize Failures = count() by DeviceName\n| top 10 by Failures']],
};
const show = (v: Value, t: ColType): string => (v === null ? "" : t === "datetime" ? new Date(v as number).toISOString().replace("T", " ").replace(".000Z", "Z") : typeof v === "object" ? JSON.stringify(v) : String(v));

export function Query() {
  const { lab, run, prefs, setPrefs, notify } = useLab();
  const [env, setEnv] = useState<Environment>("sentinel");
  const [text, setText] = useState(prefs.queries[0] ?? EXAMPLES.sentinel[0]![1]);
  const [result, setResult] = useState<QueryResult>();
  const [error, setError] = useState<{ message: string; hint?: string; line: number; column: number; source: string }>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const tables = useMemo(() => buildTables(lab, env), [lab, env]);
  const go = async () => {
    try {
      setResult(execute(text, tables, ms(lab.now)));
      setError(undefined);
    } catch (e) {
      if (!(e instanceof KqlError)) throw e;
      const at = locate(text, e.pos);
      setError({ message: e.message, hint: e.hint, ...at, source: text.split("\n")[at.line - 1] ?? "" });
      setResult(undefined);
      editor.current?.focus();
      editor.current?.setSelectionRange(e.pos, e.pos);
      return;
    }
    if (env === "sentinel") await run({ type: "query.record", text }, { quiet: true });
    await setPrefs({ queries: [text, ...prefs.queries.filter((q) => q !== text)].slice(0, 20) });
  };
  const load = (q: string) => { setText(q); setResult(undefined); setError(undefined); editor.current?.focus(); };
  const copy = async () => {
    if (!result) return;
    const tsv = [result.columns.map((c) => c.name), ...result.rows.map((r) => r.map((v, i) => show(v, result.columns[i]!.type).replace(/[\t\n]/g, " ")))].map((r) => r.join("\t")).join("\n");
    try { await navigator.clipboard.writeText(tsv); notify("ok", "Results copied as tab-separated text."); } catch { notify("error", "The browser did not allow copying. Select the table and copy it instead."); }
  };
  return (
    <Page title="KQL query" area="soc" intro="Queries run in this browser against the fictional logs. ago() counts back from the simulated clock.">
      <Gate provider="entra" permission="signin:read">
        <div className="split">
          <div>
            <Section>
              <form className="form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
                <SelectField label="Workspace" value={env} options={ENVIRONMENTS.map((e) => [e.id, e.name])} hint={ENVIRONMENTS.find((e) => e.id === env)!.note} onChange={(e) => { const v = e.target.value as Environment; setEnv(v); load(EXAMPLES[v][0]![1]); }} />
                <Field label="Query" hint="Press Ctrl+Enter to run.">{(p) => <textarea {...p} ref={editor} className="editor" spellCheck={false} autoCapitalize="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void go(); } }} />}</Field>
                <div className="row"><button className="btn primary">Run query</button>{result && <button type="button" className="btn" onClick={() => void copy()}>Copy results</button>}</div>
              </form>
              {error && <div className="note bad" role="alert"><strong>{error.message}</strong><div>Line {error.line}, column {error.column}</div><div className="err-line">{error.source}{"\n"}{" ".repeat(error.column - 1)}^</div>{error.hint}</div>}
            </Section>
            <div aria-live="polite">{result && (
              <><DataTable key={JSON.stringify(result.columns) + text} caption={`${result.total} ${result.total === 1 ? "row" : "rows"}${result.truncated ? `, first ${MAX_RESULT_ROWS} shown` : ""}`} rows={result.rows} rowKey={(_, i) => String(i)} empty="The query ran and returned no rows."
                columns={result.columns.map((c, i) => ({ head: c.name, num: c.type === "long" || c.type === "real", cell: (r: Value[]) => <span className={c.type === "dynamic" ? "mono" : undefined}>{show(r[i]!, c.type)}</span> }))} /></>
            )}</div>
          </div>
          <div>
            <Section title="Tables"><div className="stack">{Object.entries(TABLES).filter(([, t]) => t.environment === env).map(([name, t]) => <details key={name} className="schema"><summary><code>{name}</code></summary><p className="muted">{t.description} <a href={t.source} target="_blank" rel="noopener noreferrer">Published schema (opens in a new tab)</a></p><ul>{t.columns.map((c) => <li key={c.name}><code>{c.name}</code><span className="muted">{c.type}</span></li>)}</ul></details>)}</div></Section>
            <Section title="Examples"><ul className="actions-list">{EXAMPLES[env].map(([n, q]) => <li key={n}><span>{n}</span><button className="btn small" onClick={() => load(q)}>Load<span className="sr"> {n}</span></button></li>)}</ul></Section>
            {prefs.queries.length > 0 && <Section title="Your recent queries" actions={<button className="btn small" onClick={() => void setPrefs({ queries: [] })}>Clear</button>}><ul className="actions-list">{prefs.queries.slice(0, 5).map((q) => <li key={q}><pre>{q.length > 110 ? `${q.slice(0, 110)}…` : q}</pre><button className="btn small" onClick={() => load(q)}>Load<span className="sr"> recent query</span></button></li>)}</ul></Section>}
            <Section title="Supported here"><dl className="facts">{Object.entries(SUPPORTED).map(([k, v]) => <div className="contents" key={k}><dt>{k[0]!.toUpperCase() + k.slice(1)}</dt><dd><code>{v.join(", ")}</code></dd></div>)}</dl></Section>
          </div>
        </div>
        <About sources={["MS-KQL", "MS-KQL-STR", "MS-SIGNIN", "MS-AUDIT"]}><p>This is a real parser for a small part of KQL, not a list of accepted answers. It covers one table at a time, without let, join, union, arrays or arithmetic. Queries are limited to 16 KiB, 40 steps and {MAX_RESULT_ROWS} returned rows. Tables contain a selection of the published columns.</p></About>
      </Gate>
    </Page>
  );
}
