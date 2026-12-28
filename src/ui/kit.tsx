import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { sourceById } from "../curriculum/sources";
import type { Action } from "../domain/commands";
import type { Account, Provider } from "../domain/contracts";
import type { LabError } from "../domain/errors";
import { can, type Permission } from "../domain/permissions";
import { activePersona, useLab } from "../app/store";

export type Area = "lab" | "entra" | "google" | "soc";

export const usePersona = (): string => useLab((s) => activePersona(s.lab, s.prefs.personaId));

export function Page({ title, area = "lab", crumbs = [], intro, actions, children }: { title: string; area?: Area; crumbs?: [string, string][]; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useLayoutEffect(() => { document.title = `${title} | Campus IAM Lab`; }, [title]);
  return (
    <div data-area={area}>
      {crumbs.length > 0 && (
        <nav className="crumbs" aria-label="Breadcrumb"><ol>{crumbs.map(([label, to]) => <li key={to}><Link to={to}>{label}</Link></li>)}<li aria-current="page">{title}</li></ol></nav>
      )}
      <div className="page-head"><div><h1 tabIndex={-1}>{title}</h1>{intro && <p>{intro}</p>}</div>{actions && <div className="row">{actions}</div>}</div>
      {children}
    </div>
  );
}

export function Section({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="section">{title && (actions ? <div className="row"><h2>{title}</h2><span className="row">{actions}</span></div> : <h2>{title}</h2>)}{children}</section>;
}

export type Tone = "good" | "bad" | "warn" | "idle";
export const Tag = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;

export function Time({ at }: { at: string }) {
  const zone = useLab((s) => s.prefs.timeZone);
  return <time dateTime={at} className="nowrap">{formatTime(at, zone)}</time>;
}
export function formatTime(at: string, zone: "utc" | "local"): string {
  const d = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short", hourCycle: "h23", ...(zone === "utc" ? { timeZone: "UTC" } : {}) }).format(new Date(at));
  return zone === "utc" ? `${d} UTC` : d;
}
const regions = new Intl.DisplayNames(["en"], { type: "region" });
export const country = (code?: string): string => (code && /^[A-Z]{2}$/.test(code) ? regions.of(code) ?? code : code ?? "");

export type Column<T> = { head: string; cell: (row: T) => ReactNode; num?: boolean };
export function DataTable<T>({ caption, rows, columns, rowKey, empty, pageSize = 25 }: { caption: string; rows: T[]; columns: Column<T>[]; rowKey: (row: T, i: number) => string; empty?: ReactNode; pageSize?: number }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const p = Math.min(page, pages - 1);
  if (!rows.length) return <div className="table-wrap"><div className="empty">{empty ?? "Nothing to show."}</div></div>;
  return (
    <div className="table-wrap">
      <table>
        <caption>{caption}</caption>
        <thead><tr>{columns.map((c) => <th key={c.head} scope="col" className={c.num ? "num" : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>{rows.slice(p * pageSize, (p + 1) * pageSize).map((r, i) => <tr key={rowKey(r, i)}>{columns.map((c) => <td key={c.head} className={c.num ? "num" : undefined}>{c.cell(r)}</td>)}</tr>)}</tbody>
      </table>
      {pages > 1 && (
        <div className="pager">
          <span>Page {p + 1} of {pages}</span>
          <button className="btn small" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</button>
          <button className="btn small" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

/** Native modal dialog: the browser traps focus, and closing returns it to the control that opened it. */
export function Dialog({ title, onClose, children, variant = "" }: { title: string; onClose: () => void; children: ReactNode; variant?: "" | "wide" | "side" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    const back = document.activeElement;
    if (!el.open) el.showModal();
    return () => {
      el.close();
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
  }, []);
  return (
    <dialog ref={ref} className={variant} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="btn small" onClick={onClose}>Close</button></div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

export const ErrorNote = ({ error }: { error?: LabError }) => (error ? <div className="note bad" role="alert"><strong>{error.message}</strong>{error.next}</div> : null);

/** A form that dispatches one command and keeps any refusal next to the fields. */
export function ActionForm({ build, submit, danger, children, onDone, onCancel, quiet }: { build: (data: FormData) => Action; submit: string; danger?: boolean; children?: ReactNode; onDone?: (data: unknown) => void; onCancel?: () => void; quiet?: boolean }) {
  const run = useLab((s) => s.run);
  const [error, setError] = useState<LabError>();
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const r = await run(build(new FormData(e.currentTarget)), { quiet });
    setBusy(false);
    setError(r.ok ? undefined : r.error);
    if (r.ok) onDone?.(r.data);
  };
  return (
    <form className="form" onSubmit={(e) => void go(e)}>
      {children}
      <ErrorNote error={error} />
      <div className="dialog-foot">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        <button className={`btn ${danger ? "danger" : "primary"}`} disabled={busy}>{submit}</button>
      </div>
    </form>
  );
}

/** Button that opens an ActionForm in a dialog. */
export function ActionButton({ label, title, submit, danger, build, children, onDone, small, wide, primary }: { label: string; title?: string; submit?: string; danger?: boolean; build: (data: FormData) => Action; children?: ReactNode; onDone?: (data: unknown) => void; small?: boolean; wide?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" className={`btn${small ? " small" : ""}${primary ? " primary" : ""}`} onClick={() => setOpen(true)}>{label}</button>
      {open && <Dialog title={title ?? label} onClose={close} variant={wide ? "wide" : ""}><ActionForm build={build} submit={submit ?? label} danger={danger} onCancel={close} onDone={(d) => { close(); onDone?.(d); }}>{children}</ActionForm></Dialog>}
    </>
  );
}

/** Button for an immediate, low-risk command. Refusals show as a notice. */
export function QuickButton({ action, children, small = true, primary }: { action: Action; children: ReactNode; small?: boolean; primary?: boolean }) {
  const run = useLab((s) => s.run);
  const notify = useLab((s) => s.notify);
  return <button type="button" className={`btn${small ? " small" : ""}${primary ? " primary" : ""}`} onClick={() => void run(action).then((r) => { if (!r.ok) notify("error", [r.error.message, r.error.next].filter(Boolean).join(" ")); })}>{children}</button>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (props: { id: string; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children({ id, ...(hint ? { "aria-describedby": `${id}-h` } : {}) })}{hint && <small id={`${id}-h`}>{hint}</small>}</div>;
}
export const TextField = ({ label, name, hint, ...rest }: { label: string; name: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) => <Field label={label} hint={hint}>{(p) => <input {...p} name={name} autoComplete="off" {...rest} />}</Field>;
export const SelectField = ({ label, name, options, hint, ...rest }: { label: string; name?: string; hint?: string; options: readonly (readonly [string, string])[] } & React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <Field label={label} hint={hint}>{(p) => <select {...p} name={name} {...rest}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
);
export const Check = ({ label, ...rest }: { label: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) => <label className="check"><input type="checkbox" {...rest} /><span>{label}</span></label>;
export const ReasonField = () => <Field label="Reason" hint="Recorded in the audit log. Use fictional details only.">{(p) => <textarea {...p} name="reason" required minLength={5} maxLength={500} />}</Field>;
export const str = (d: FormData, k: string): string => { const v = d.get(k); return typeof v === "string" ? v : ""; };

/** Search by login with the browser's own suggestion list. */
export function AccountField({ provider, label, name, value, onPick, required = true }: { provider: Provider; label: string; name?: string; value?: string; onPick?: (a: Account | undefined) => void; required?: boolean }) {
  const accounts = useLab((s) => s.lab.accounts);
  const list = useId();
  return (
    <Field label={label} hint="Start typing a login, then choose from the list.">
      {(p) => (
        <>
          <input {...p} name={name} list={list} defaultValue={value} required={required} autoComplete="off" onChange={(e) => onPick?.(findLogin(accounts, provider, e.target.value))} />
          <datalist id={list}>{accounts.filter((a) => a.provider === provider).map((a) => <option key={a.id} value={a.login}>{a.displayName}</option>)}</datalist>
        </>
      )}
    </Field>
  );
}
export const findLogin = (accounts: Account[], provider: Provider, login: string): Account | undefined => accounts.find((a) => a.provider === provider && a.login === login.trim().toLowerCase());
/** Account id for a typed login. An unknown login goes to the engine as is and is refused there. */
export const useResolveLogin = (provider: Provider) => {
  const accounts = useLab((s) => s.lab.accounts);
  return (login: string): string => findLogin(accounts, provider, login)?.id ?? (login.trim() || "none");
};

export function Tabs({ tabs }: { tabs: [string, string][] }) {
  const [params] = useSearchParams();
  const current = params.get("tab") ?? tabs[0]![0];
  return <nav className="tabs" aria-label="Sections of this page">{tabs.map(([id, label]) => <Link key={id} to={`?tab=${id}`} replace aria-current={id === current ? "true" : undefined}>{label}</Link>)}</nav>;
}
export const useTab = (fallback: string): string => useSearchParams()[0].get("tab") ?? fallback;

/** Shows children only when the persona's active roles include the read permission. */
export function Gate({ provider, permission, children }: { provider: Provider; permission: Permission; children: ReactNode }) {
  const lab = useLab((s) => s.lab);
  const persona = usePersona();
  const d = can(lab, persona, provider, permission);
  if (d.allowed) return children;
  return <div className="section"><div className="empty"><h2>You cannot view this page</h2><p>{d.message}</p><p>{d.next}</p>{provider === "entra" && <Link className="btn" to="/entra/pim">Open Privileged Identity Management</Link>}</div></div>;
}

export function About({ sources, children }: { sources: string[]; children: ReactNode }) {
  return <details className="about"><summary>How this compares with the real product</summary><div className="prose">{children}<Sources ids={sources} /></div></details>;
}
export const Sources = ({ ids }: { ids: string[] }) => (
  <ul className="sources">{ids.flatMap((id) => sourceById(id) ?? []).map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title} ({s.provider}, opens in a new tab)</a></li>)}</ul>
);
