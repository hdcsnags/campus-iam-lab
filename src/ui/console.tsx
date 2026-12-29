/**
 * Frames that imitate the admin consoles: browser tabs, address bar, top bar, menu and page layout.
 * Icons are drawn for this lab. No vendor logo, font or image is used, and the lab's own bar always says SIMULATION.
 */
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useLab } from "../app/store";
import { CONSOLES, PLACES, placeFor, routeFor, type ConsoleId } from "../curriculum/places";
import type { Action } from "../domain/commands";
import type { LabError } from "../domain/errors";
import { personaById } from "../domain/personas";
import { TENANT } from "../features/shared";
import { SwitchFrame } from "../features/switch/frame";
import { usePersona, type Column } from "./kit";

const PATHS = {
  plus: "M8 2v12M2 8h12", x: "M3 3l10 10M13 3L3 13", refresh: "M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3", key: "M6.5 9.5L13 3M11 5l2 2M6.5 11.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0", block: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2M4 4l8 8",
  edit: "M3 13l1-3 7-7 2 2-7 7zM9.5 4.5l2 2", trash: "M3 4h10M6 4V2.5h4V4M4.5 4l.5 9.5h6L11.5 4", user: "M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M3 14c0-3 2-4.5 5-4.5s5 1.5 5 4.5", users: "M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4M2 13c0-2.5 1.5-3.5 4-3.5s4 1 4 3.5M11 8a1.7 1.7 0 1 0 0-3.4M12 9.6c1.5.3 2.2 1.4 2.2 3.4",
  shield: "M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z", search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9M10.5 10.5L14 14", down: "M4 6l4 4 4-4", right: "M6 4l4 4-4 4", left: "M10 4L6 8l4 4", gear: "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4",
  bell: "M4 11V7a4 4 0 0 1 8 0v4l1 1H3zM7 14h2", help: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M6.3 6.2c.2-2.2 3.6-2 3.4 0-.1 1.2-1.7 1.3-1.7 2.8M8 11.3v.2", dots: "M3 8h.1M8 8h.1M13 8h.1", download: "M8 2v8M5 7l3 3 3-3M3 13h10", filter: "M2 4h12M4 8h8M6.5 12h3", columns: "M2.5 3h11v10h-11zM6 3v10M10 3v10",
  lock: "M4 7h8v6.5H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2", mail: "M2 4h12v8.5H2zM2 4.5l6 4.5 6-4.5", list: "M5 4h9M5 8h9M5 12h9M2 4h.1M2 8h.1M2 12h.1", home: "M2.5 7.5L8 3l5.5 4.5V13.5h-4V10h-3v3.5h-4z", menu: "M2 4h12M2 8h12M2 12h12", copy: "M5 5h8v8.5H5zM3 11V2.5h7", folder: "M2 4h4l1.5 1.5H14V13H2z",
  globe: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M2 8h12M8 2c-4 4-4 8 0 12 4-4 4-8 0-12", bulb: "M6 12.5h4M6.5 14h3M8 2a4 4 0 0 0-2.2 7.3V11h4.4V9.3A4 4 0 0 0 8 2", chart: "M3 13V8M7 13V3M11 13V6M2 13.5h12", clock: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M8 4.5V8l2.5 1.5", info: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M8 7v4M8 5v.1", play: "M5 3l8 5-8 5z", box: "M2.5 5L8 2l5.5 3v6L8 14l-5.5-3zM2.5 5L8 8l5.5-3M8 8v6",
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => <svg className="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>;

/** Says plainly that a real control is not modelled, instead of pretending. */
export const useOff = () => {
  const notify = useLab((s) => s.notify);
  return (label: string) => notify("ok", `${label} is in the real product but is not part of this lab.`);
};

export type MenuItem = { label: string; icon?: IconName; to?: string; items?: MenuItem[] };
const entraMenu: MenuItem[] = [
  { label: "Home", icon: "home", to: "/entra" }, { label: "What's new", icon: "bulb" }, { label: "Diagnose & solve problems", icon: "help" },
  { label: "Entra ID", icon: "shield", items: [
    { label: "Overview" }, { label: "Users", to: "/entra/users" }, { label: "Groups", to: "/entra/groups" }, { label: "Devices" }, { label: "Enterprise apps" }, { label: "App registrations" }, { label: "Roles & admins", to: "/entra/roles" }, { label: "Conditional Access", to: "/entra/conditional-access" }, { label: "Authentication methods" }, { label: "Password reset" }] },
  { label: "Monitoring & health", icon: "chart", items: [{ label: "Sign-in logs", to: "/entra/sign-ins" }, { label: "Audit logs", to: "/entra/audit" }, { label: "Provisioning logs" }, { label: "Usage and insights" }, { label: "Diagnostic settings" }] },
  { label: "ID Protection", icon: "lock", items: [{ label: "Dashboard" }, { label: "Risky users" }] },
  { label: "ID Governance", icon: "list", items: [{ label: "Dashboard" }, { label: "Privileged Identity Management", to: "/entra/pim" }, { label: "Access reviews" }] },
  { label: "Verified ID", icon: "user" }, { label: "Global Secure Access", icon: "globe" }, { label: "Learn & support", icon: "help" },
];
const exchangeMenu: MenuItem[] = [
  { label: "Home", icon: "home", to: "/exchange" },
  { label: "Recipients", icon: "user", items: [{ label: "Mailboxes", to: "/exchange/mailboxes" }, { label: "Groups", to: "/exchange/groups" }, { label: "Resources" }, { label: "Contacts" }] },
  { label: "Mail flow", icon: "mail", items: [{ label: "Message trace", to: "/exchange/message-trace" }, { label: "Rules", to: "/exchange/rules" }, { label: "Remote domains" }, { label: "Accepted domains" }, { label: "Connectors" }] },
  { label: "Roles", icon: "users", items: [{ label: "Admin roles" }, { label: "User roles" }, { label: "Outlook web app policies" }] },
  { label: "Migration", icon: "box" }, { label: "Reports", icon: "chart", items: [{ label: "Mail flow" }, { label: "Migration" }] }, { label: "Insights", icon: "bulb" }, { label: "Organization", icon: "folder", items: [{ label: "Sharing" }, { label: "Apps" }] }, { label: "Settings", icon: "gear" },
];
const googleMenu: MenuItem[] = [
  { label: "Home", icon: "home", to: "/google" },
  { label: "Directory", icon: "user", items: [{ label: "Users", to: "/google/users" }, { label: "Guests" }, { label: "Groups", to: "/google/groups" }, { label: "Organizational units", to: "/google/organizational-units" }] },
  { label: "Devices", icon: "box" }, { label: "Apps", icon: "columns" },
  { label: "Security", icon: "shield", items: [{ label: "Overview" }, { label: "Alert center", to: "/google/security/alerts" }, { label: "Authentication" }, { label: "Access and data control" }, { label: "Security center: Investigation tool", to: "/google/investigate" }] },
  { label: "Reporting", icon: "chart", items: [{ label: "Audit and investigation", to: "/google/investigate?from=reporting" }, { label: "Reports" }] },
  { label: "Rules", icon: "list", to: "/google/security/rules" }, { label: "Billing", icon: "copy" }, { label: "Account", icon: "gear", items: [{ label: "Admin roles" }, { label: "Domains" }] },
];
const MENUS: Record<ConsoleId, MenuItem[]> = { entra: entraMenu, exchange: exchangeMenu, google: googleMenu, switch: [] };

export function ConsoleFrame({ id, children }: { id: ConsoleId; children: ReactNode }) {
  const [menu, setMenu] = useState(() => window.matchMedia("(min-width: 1000px)").matches);
  const off = useOff();
  const persona = personaById(usePersona());
  const { pathname } = useLocation();
  const follow = () => { if (!window.matchMedia("(min-width: 1000px)").matches) setMenu(false); };
  const item = (m: MenuItem) => m.to
    ? <NavLink to={m.to} end={m.to === CONSOLES[id].home} onClick={follow}>{m.icon && <Icon name={m.icon} />}{m.label}</NavLink>
    : <button type="button" onClick={() => off(m.label)}>{m.icon && <Icon name={m.icon} />}{m.label}</button>;
  return (
    <div className="browser" data-area={id}>
      <nav className="b-tabs" aria-label="Consoles">{(Object.keys(CONSOLES) as ConsoleId[]).map((c) => <Link key={c} to={CONSOLES[c].home} aria-current={c === id ? "true" : undefined}>{CONSOLES[c].name}</Link>)}</nav>
      <AddressBar key={pathname + id} />
      {id === "switch" ? <div className="con con-switch"><SwitchFrame menu={menu} setMenu={setMenu} follow={follow}>{children}</SwitchFrame></div> : <div className={`con con-${id}`}>
        <div className="con-top">
          <button type="button" className="con-icon" aria-label={menu ? "Collapse menu" : "Expand menu"} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
          <Link to={CONSOLES[id].home} className="con-name">{id === "google" ? "Admin" : CONSOLES[id].name}</Link>
          <GlobalSearch id={id} />
          <span className="con-tools">
            {id === "google" ? <Link className="con-icon" to="/google/security/alerts" aria-label="Alerts"><Icon name="bell" /></Link> : <button type="button" className="con-icon" aria-label="Notifications" onClick={() => off("The notifications list")}><Icon name="bell" /></button>}
            <button type="button" className="con-icon" aria-label="Settings" onClick={() => off("This settings menu")}><Icon name="gear" /></button>
            <button type="button" className="con-icon" aria-label="Help" onClick={() => off("Product help")}><Icon name="help" /></button>
            <span className="con-me"><span>{persona?.name}<small>{TENANT}</small></span><Avatar name={persona?.name ?? "?"} /></span>
          </span>
        </div>
        <div className="con-body">
          {menu && (
            <nav className="con-menu" aria-label={`${CONSOLES[id].name} menu`}>
              <ul>{MENUS[id].map((m) => <li key={m.label}>{m.items ? <details open><summary>{m.icon && <Icon name={m.icon} />}{m.label}</summary><ul>{m.items.map((s) => <li key={s.label}>{item(s)}</li>)}</ul></details> : item(m)}</li>)}</ul>
            </nav>
          )}
          <div className="con-main">{children}</div>
        </div>
      </div>}
    </div>
  );
}

function AddressBar() {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const place = placeFor(pathname + search);
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState("");
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const to = routeFor(typed ?? place?.url ?? "");
    if (!to) { setError("That address is not one of the consoles in this lab."); return; }
    setError(""); setTyped(undefined);
    void go(to);
  };
  return (
    <form className="b-bar" onSubmit={submit}>
      <button type="button" className="con-icon" aria-label="Back" onClick={() => void go(-1)}><Icon name="left" /></button>
      <label className="sr" htmlFor={id}>Address</label>
      <input id={id} spellCheck={false} autoComplete="off" value={typed ?? place?.url ?? ""} onChange={(e) => setTyped(e.target.value)} onFocus={(e) => e.target.select()} aria-describedby={`${id}-p`} />
      <button className="btn small">Go</button>
      <p id={`${id}-p`} className="b-path">{error ? <strong role="alert">{error}</strong> : place && <><span>Menu path: <strong>{place.path.join(" > ")}</strong></span><span>{place.console === "switch" ? "The lab switch. Yours has its own address." : place.confirmed ? "Address checked against vendor documentation" : "Address not confirmed. Learn the menu path."}</span></>}</p>
    </form>
  );
}

function GlobalSearch({ id }: { id: ConsoleId }) {
  const lab = useLab((s) => s.lab);
  const [q, setQ] = useState("");
  const box = useId();
  const provider = id === "google" ? "google" : "entra";
  const w = q.trim().toLowerCase();
  const hits: [string, string, string][] = w.length < 2 ? [] : [
    ...PLACES.filter((p) => p.console === id && p.route && p.title.toLowerCase().includes(w)).map((p): [string, string, string] => [p.route!, p.title, "Page"]),
    ...(id === "exchange" ? lab.mailboxes.filter((m) => `${m.displayName} ${m.address}`.toLowerCase().includes(w)).map((m): [string, string, string] => [`/exchange/mailboxes?open=${m.id}`, m.displayName, m.address])
      : lab.accounts.filter((a) => a.provider === provider && `${a.displayName} ${a.login}`.toLowerCase().includes(w)).map((a): [string, string, string] => [`/${id}/users/${a.id}`, a.displayName, a.login])),
    ...(id === "exchange" ? [] : lab.groups.filter((g) => g.provider === provider && g.name.toLowerCase().includes(w)).map((g): [string, string, string] => [`/${id}/groups/${g.id}`, g.name, "Group"])),
  ].slice(0, 8) as [string, string, string][];
  const label = id === "entra" ? "Search resources, services, and docs (G+/)" : id === "google" ? "Search for users, groups or settings" : "Search";
  return (
    <div className="con-search" role="search">
      <Icon name="search" /><label className="sr" htmlFor={box}>{label}</label>
      <input id={box} value={q} placeholder={label} autoComplete="off" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} />
      {w.length >= 2 && <ul>{hits.length ? hits.map(([to, name, sub]) => <li key={to}><Link to={to} onClick={() => setQ("")}>{name}<small>{sub}</small></Link></li>) : <li className="muted">No results</li>}</ul>}
    </div>
  );
}

const HUES = ["#8764b8", "#0b6a0b", "#a4262c", "#005b70", "#8e562e", "#4f6bed", "#c239b3", "#5c2e91"];
export function Avatar({ name, big }: { name: string; big?: boolean }) {
  const parts = name.split(" ");
  const hue = HUES[[...name].reduce((t, c) => t + c.charCodeAt(0), 0) % HUES.length]!;
  return <svg className={`avatar${big ? " big" : ""}`} viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill={hue} /><text x="16" y="20.5" textAnchor="middle" fontSize="12" fontWeight="600" fill="#fff">{(parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")}</text></svg>;
}

export type SideItem = { label: string; icon?: IconName; to?: string; current?: boolean };
export type SideGroup = { title?: string; items: SideItem[] };
/** One console page: breadcrumb, title, optional side menu and command bar. */
export function Blade({ title, section, subtitle, crumbs = [], side, commands, children, narrow }: { title: string; section?: string; subtitle?: ReactNode; crumbs?: [string, string][]; side?: SideGroup[]; commands?: ReactNode; children: ReactNode; narrow?: boolean }) {
  const off = useOff();
  const full = section ? `${title} | ${section}` : title;
  useLayoutEffect(() => { document.title = `${full} | Campus IAM Lab`; }, [full]);
  return (
    <>
      {crumbs.length > 0 && <nav className="con-crumbs" aria-label="Breadcrumb"><ol>{crumbs.map(([label, to]) => <li key={to + label}><Link to={to}>{label}</Link></li>)}</ol></nav>}
      <div className="blade-head"><h1 tabIndex={-1}>{title}{section && <span> | {section}</span>}</h1>{subtitle && <p>{subtitle}</p>}</div>
      <div className={side ? "blade with-side" : "blade"}>
        {side && <nav className="blade-side" aria-label={`${title} menu`}>{side.map((g, i) => <div key={g.title ?? i}>{g.title && <h2>{g.title}</h2>}<ul>{g.items.map((m) => <li key={m.label}>{m.to ? <Link to={m.to} aria-current={m.current ? "page" : undefined}><Icon name={m.icon ?? "list"} />{m.label}</Link> : <button type="button" onClick={() => off(m.label)}><Icon name={m.icon ?? "list"} />{m.label}</button>}</li>)}</ul></div>)}</nav>}
        <div className={narrow ? "blade-body narrow" : "blade-body"}>{commands && <div className="cmds" role="group" aria-label="Commands">{commands}</div>}{children}</div>
      </div>
    </>
  );
}

/** Command bar button. Without onClick it explains that the feature is not modelled. */
export function Cmd({ icon, label, onClick, disabled }: { icon: IconName; label: string; onClick?: () => void; disabled?: boolean }) {
  const off = useOff();
  return <button type="button" className="cmd" disabled={disabled} onClick={onClick ?? (() => off(label))}><Icon name={icon} />{label}</button>;
}
/** Button that opens a short list of choices. */
export function MenuButton({ icon, label, items, className = "cmd", disabled, name }: { icon?: IconName; label: string; items: [string, (() => void) | undefined][]; className?: string; disabled?: boolean; name?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const off = useOff();
  return (
    <div className="menu-wrap" ref={ref} onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className={className} disabled={disabled} aria-expanded={open} aria-label={name} onClick={() => setOpen(!open)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>{icon && <Icon name={icon} />}{label}<Icon name="down" /></button>
      {open && <ul className="menu-list">{items.map(([l, fn]) => <li key={l}><button type="button" onClick={() => { setOpen(false); (fn ?? (() => off(l)))(); }}>{l}</button></li>)}</ul>}
    </div>
  );
}

export const Person = ({ name, to }: { name: string; to: string }) => <span className="person"><Avatar name={name} /><Link to={to}>{name}</Link></span>;

/** List with optional row selection, laid out like the consoles' lists. */
export function Grid<T>({ label, rows, columns, rowKey, empty, selected, onSelect, nameOfRow, single, pageSize = 25 }: { label: string; rows: T[]; columns: Column<T>[]; rowKey: (row: T, i: number) => string; empty?: ReactNode; selected?: string[]; onSelect?: (ids: string[]) => void; nameOfRow?: (row: T) => string; single?: boolean; pageSize?: number }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const p = Math.min(page, pages - 1);
  const flip = (id: string) => onSelect?.(single ? [id] : selected!.includes(id) ? selected!.filter((x) => x !== id) : [...selected!, id]);
  return (
    <div className="grid-wrap">
      <table className="grid" aria-label={label}>
        <thead><tr>{selected && <th scope="col" className="pick"><span className="sr">Select</span></th>}{columns.map((c) => <th key={c.head} scope="col" className={c.num ? "num" : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length + 1} className="none">{empty ?? "No results"}</td></tr>}
          {rows.slice(p * pageSize, (p + 1) * pageSize).map((r, i) => {
            const id = rowKey(r, i);
            return <tr key={id} className={selected?.includes(id) ? "on" : undefined}>{selected && <td className="pick"><input type={single ? "radio" : "checkbox"} aria-label={`Select ${nameOfRow?.(r) ?? id}`} checked={selected.includes(id)} onChange={() => flip(id)} /></td>}{columns.map((c) => <td key={c.head} className={c.num ? "num" : undefined}>{c.cell(r)}</td>)}</tr>;
          })}
        </tbody>
      </table>
      {pages > 1 && <div className="pager"><span>Page {p + 1} of {pages}</span><button type="button" className="btn small" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</button><button type="button" className="btn small" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</button></div>}
    </div>
  );
}

/** Local tabs that do not change the address. */
export function Pivot({ tabs, value, onChange, label }: { tabs: [string, string][]; value: string; onChange: (id: string) => void; label: string }) {
  return <div className="pivot" role="group" aria-label={label}>{tabs.map(([id, l]) => <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{l}</button>)}</div>;
}

/** Simulator controls that do not exist in the real console. Always set apart from the replica. */
export const LabBox = ({ title, children }: { title: string; children: ReactNode }) => <section className="lab-box"><h2>{title}</h2><p className="lab-tag">Lab tool. Not in the real console.</p>{children}</section>;

/** Run a command and return the error, if any, for display next to the control. */
export function useAct() {
  const run = useLab((s) => s.run);
  const [error, setError] = useState<LabError>();
  const [busy, setBusy] = useState(false);
  const act = async (action: Action, quiet = false): Promise<{ data?: unknown } | undefined> => {
    setBusy(true);
    const r = await run(action, { quiet });
    setBusy(false);
    setError(r.ok ? undefined : r.error);
    return r.ok ? { data: r.data } : undefined;
  };
  return { act, error, busy, clear: () => setError(undefined) };
}

/** Searchable list of people or groups with a Selected items area, as in the consoles' Add panes. */
export function Picker({ options, value, onChange, label = "Search", limit }: { options: { id: string; name: string; sub?: string }[]; value: string[]; onChange: (ids: string[]) => void; label?: string; limit?: number }) {
  const [q, setQ] = useState("");
  const id = useId();
  const w = q.trim().toLowerCase();
  const list = options.filter((o) => !w || `${o.name} ${o.sub ?? ""}`.toLowerCase().includes(w)).slice(0, 30);
  const chosen = value.flatMap((v) => options.find((o) => o.id === v) ?? []);
  const flip = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : limit === 1 ? [v] : [...value, v]);
  return (
    <div className="picker">
      <div className="field"><label htmlFor={id}>{label}</label><input id={id} type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <ul className="picker-list" aria-label="Results">{list.map((o) => <li key={o.id}><button type="button" aria-pressed={value.includes(o.id)} onClick={() => flip(o.id)}><Avatar name={o.name} /><span>{o.name}{o.sub && <small>{o.sub}</small>}</span></button></li>)}{list.length === 0 && <li className="muted">No results</li>}</ul>
      <h3>Selected items</h3>
      {chosen.length ? <ul className="picked">{chosen.map((o) => <li key={o.id}><span>{o.name}</span><button type="button" className="link" onClick={() => flip(o.id)}>Remove<span className="sr"> {o.name}</span></button></li>)}</ul> : <p className="muted">No items selected</p>}
    </div>
  );
}
