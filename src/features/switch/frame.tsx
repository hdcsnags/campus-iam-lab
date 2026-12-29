/** Frame of the switch's web interface, and the choice between web, terminal and bench. */
import { useEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useLab } from "../../app/store";
import { SWITCH_MENU, switchPage, type SwitchMenu } from "../../curriculum/switchMenu";
import { isSwitchAdmin } from "../../domain/permissions";
import { SERIES } from "../../domain/switch/model";
import { Icon, LabBox, useOff } from "../../ui/console";
import { QuickButton, usePersona } from "../../ui/kit";
import { forWorkspace, useSession } from "./session";

export const useUnsaved = (): boolean => useLab((s) => JSON.stringify(s.lab.switch.running) !== JSON.stringify(s.lab.switch.startup));

type Menu = { menu: boolean; setMenu: (open: boolean) => void; follow: () => void; children: ReactNode };
export function SwitchFrame({ children, ...menu }: Menu) {
  const { pathname } = useLocation();
  const workspace = useLab((s) => s.workspace);
  const locked = useLab((s) => s.lab.switch.locked);
  const setPrefs = useLab((s) => s.setPrefs);
  const web = useSession((s) => s.web);
  const remember = useSession((s) => s.set);
  const allowed = isSwitchAdmin(usePersona());
  const view = pathname === "/switch/terminal" ? "terminal" : pathname === "/switch/bench" ? "bench" : "web";
  useEffect(() => forWorkspace(workspace), [workspace]);
  useEffect(() => { if (view === "web") remember({ web: pathname }); }, [view, pathname, remember]);
  const views = [["web", web, "Web interface"], ["terminal", "/switch/terminal", "Terminal (SSH)"], ["bench", "/switch/bench", "Bench"]] as const;
  return (
    <>
      <nav className="sw-views" aria-label="Ways to work on the switch">{views.map(([id, to, label]) => <Link key={id} to={to} aria-current={id === view ? "true" : undefined}>{label}</Link>)}</nav>
      {!allowed ? <div className="con-main"><h1 tabIndex={-1}>Sign-in needed</h1><p>Your persona has no account on this switch. Switch accounts live on the switch itself, not in Entra or Google.</p><div className="row"><button type="button" className="btn primary" onClick={() => void setPrefs({ personaId: "p-sam" })}>Work as Sam Okafor, network technician</button></div></div>
        : locked && view !== "bench" ? <Lost />
        : view === "web" ? <WebFrame {...menu}>{children}</WebFrame>
        : <div className="con-main">{children}</div>}
    </>
  );
}

export const PowerCycle = () => <QuickButton action={{ type: "switch.power" }} small={false} primary>Power-cycle the switch</QuickButton>;

function Lost() {
  return (
    <div className="con-main sw-lost">
      <h1 tabIndex={-1}>This site can’t be reached</h1><p>192.0.2.67 took too long to respond.</p>
      <LabBox title="You are locked out"><p>Your last change cut off the computer you manage the switch from. Nothing on the switch is broken, but it cannot hear you.</p><p>If the change was not saved, turning the power off and on brings back the last saved configuration. If it had been saved, you would need the console cable.</p><div className="row"><PowerCycle /></div></LabBox>
    </div>
  );
}

function WebFrame({ menu, setMenu, follow, children }: Menu) {
  const { pathname } = useLocation();
  const off = useOff();
  const unsaved = useUnsaved();
  const name = useLab((s) => s.lab.switch.running[""]?.find((l) => l.startsWith("hostname "))?.slice(9) ?? "switch");
  const { advanced, set } = useSession();
  const id = pathname.split("/")[2] ?? "getting-started";
  const page = switchPage(id);
  const open = (m: SwitchMenu): boolean => !!m.items?.some((x) => x.id === id || open(x));
  const branch = (items: SwitchMenu[]): ReactNode => (
    <ul>{items.filter((m) => advanced || !m.advanced).map((m) => (
      <li key={m.label}>{m.items
        ? <details open={open(m) || undefined} key={String(open(m))}><summary>{m.label}</summary>{branch(m.items)}</details>
        : m.id ? <NavLink to={m.id === "getting-started" ? "/switch" : `/switch/${m.id}`} end onClick={follow}>{m.label}</NavLink>
        : <button type="button" onClick={() => off(m.label)}>{m.label}</button>}</li>
    ))}</ul>
  );
  return (
    <>
      <div className="con-top sw-top">
        <button type="button" className="con-icon" aria-label={menu ? "Collapse menu" : "Expand menu"} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
        <span className="con-name">{SERIES} <small>{name}</small></span>
        <span className="con-tools">
          <Link to="/switch/file-operations" className={`sw-save${unsaved ? " on" : ""}`}><Icon name="download" />{unsaved ? "Save: unsaved changes" : "Save"}</Link>
          <label className="sw-mode">Display Mode: <select value={advanced ? "a" : "b"} onChange={(e) => set({ advanced: e.target.value === "a" })}><option value="b">Basic</option><option value="a">Advanced</option></select></label>
          <span className="con-me"><span>admin</span></span>
        </span>
      </div>
      <div className="con-body">
        {menu && <nav className="con-menu sw-menu" aria-label="Switch menu">{branch(SWITCH_MENU)}</nav>}
        <div className="con-main">{page?.advanced && !advanced ? <><h1 tabIndex={-1}>{page.title}</h1><div className="note warn"><strong>This page is hidden in Basic display mode</strong>On the real switch it is missing from the menu until you change Display Mode, top right, to Advanced.</div><div className="row"><button type="button" className="btn primary" onClick={() => set({ advanced: true })}>Change Display Mode to Advanced</button></div></> : children}</div>
      </div>
    </>
  );
}
