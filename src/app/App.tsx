import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { scenarioById } from "../curriculum/scenarios";
import { effectiveRoles } from "../domain/permissions";
import { PERSONAS, personaById } from "../domain/personas";
import { Dialog, formatTime, QuickButton, usePersona } from "../ui/kit";
import { Home } from "../features/home";
import { Learn } from "../features/learn";
import { TicketDetail, Tickets, TicketPanel } from "../features/tickets";
import { UserDetail, Users } from "../features/users";
import { GroupDetail, Groups } from "../features/groups";
import { Audit, Roles, SignIns } from "../features/entra";
import { Pim } from "../features/pim";
import { ConditionalAccess } from "../features/conditionalAccess";
import { OrgUnits } from "../features/orgUnits";
import { Rules } from "../features/rules";
import { Alerts, Investigate } from "../features/googleSecurity";
import { Query } from "../features/query";
import { Activity, NotFound, Settings } from "../features/settings";
import { useLab } from "./store";

const NAV: { title: string; dot: string; links: [string, string][] }[] = [
  { title: "Training", dot: "#d6e0e6", links: [["/", "Home"], ["/learn", "Learn"], ["/tickets", "Tickets"]] },
  { title: "Microsoft Entra", dot: "#5cc0b4", links: [["/entra/users", "Users"], ["/entra/groups", "Groups"], ["/entra/roles", "Roles"], ["/entra/pim", "Privileged access"], ["/entra/conditional-access", "Conditional Access"], ["/entra/sign-ins", "Sign-in logs"], ["/entra/audit", "Audit logs"]] },
  { title: "Google Workspace", dot: "#f0b765", links: [["/google/users", "Users"], ["/google/groups", "Groups"], ["/google/organizational-units", "Organizational units"], ["/google/security/rules", "Activity rules"], ["/google/security/alerts", "Alert center"], ["/google/investigate", "Investigation"]] },
  { title: "Security operations", dot: "#cf9ad6", links: [["/soc/query", "KQL query"]] },
  { title: "Simulator", dot: "#8fa6b3", links: [["/activity", "All activity"], ["/settings", "Settings"]] },
];

export function App() {
  const status = useLab((s) => s.status);
  const failure = useLab((s) => s.failure);
  if (status === "loading") return <main className="content" aria-busy="true"><p role="status">Preparing the fictional district…</p></main>;
  if (status === "failed") {
    return <main className="content"><h1>The lab could not start</h1><p>{failure}</p><p>The lab saves its data in this browser. Allow site storage, or leave private browsing, then reload.</p><button className="btn" onClick={() => location.reload()}>Reload</button></main>;
  }
  return <Shell />;
}

function Shell() {
  const scenario = useLab((s) => s.lab.scenario);
  const [menu, setMenu] = useState(false);
  const [ticket, setTicket] = useState(() => window.matchMedia("(min-width: 1241px)").matches);
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [pathname]);
  const showTicket = !!scenario && ticket;
  return (
    <div className={`shell${showTicket ? " with-ticket" : ""}`}>
      <button className="skip btn" onClick={() => document.querySelector<HTMLElement>("main h1")?.focus()}>Skip to content</button>
      <nav className={`rail${menu ? " open" : ""}`} aria-label="Main">
        <Link to="/" className="brand"><img src="./icon.svg" alt="" />Campus IAM Lab</Link>
        {NAV.map((g) => (
          <div key={g.title}>
            <h2 ref={(el) => el?.style.setProperty("--dot", g.dot)}>{g.title}</h2>
            <ul>{g.links.map(([to, label]) => <li key={to}><NavLink to={to} end={to === "/"} onClick={() => setMenu(false)}>{label}</NavLink></li>)}</ul>
          </div>
        ))}
      </nav>
      <div className="main">
        <header className="topbar">
          <button className="btn small menu-btn" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button>
          <p className="sim"><strong>SIMULATION</strong>Fictional data</p>
          <Clock />
          <PersonaSwitch />
          {scenario && <button className="btn small" aria-expanded={ticket} onClick={() => setTicket(!ticket)}>{ticket ? "Hide ticket" : `Show ticket ${scenario.id}`}</button>}
          <Reset />
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<Home />} /><Route path="/learn" element={<Learn />} />
            <Route path="/tickets" element={<Tickets />} /><Route path="/tickets/:id" element={<TicketDetail />} />
            {(["entra", "google"] as const).flatMap((p) => [
              <Route key={`${p}u`} path={`/${p}/users`} element={<Users key={p} provider={p} />} />, <Route key={`${p}ud`} path={`/${p}/users/:id`} element={<UserDetail provider={p} />} />,
              <Route key={`${p}g`} path={`/${p}/groups`} element={<Groups key={p} provider={p} />} />, <Route key={`${p}gd`} path={`/${p}/groups/:id`} element={<GroupDetail provider={p} />} />,
            ])}
            <Route path="/entra/roles" element={<Roles />} /><Route path="/entra/pim" element={<Pim />} />
            <Route path="/entra/conditional-access" element={<ConditionalAccess />} /><Route path="/entra/sign-ins" element={<SignIns />} /><Route path="/entra/audit" element={<Audit />} />
            <Route path="/google/organizational-units" element={<OrgUnits />} /><Route path="/google/security/rules" element={<Rules />} />
            <Route path="/google/security/alerts" element={<Alerts />} /><Route path="/google/investigate" element={<Investigate />} />
            <Route path="/soc/query" element={<Query />} /><Route path="/activity" element={<Activity />} /><Route path="/settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
      {showTicket && <TicketPanel onClose={() => setTicket(false)} />}
      <Notice />
    </div>
  );
}

function Clock() {
  const now = useLab((s) => s.lab.now);
  const zone = useLab((s) => s.prefs.timeZone);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)} aria-label={`Simulated time ${formatTime(now, zone)}. Change`}>{formatTime(now, zone)}</button>
      {open && (
        <Dialog title="Simulated clock" onClose={() => setOpen(false)}>
          <div className="stack">
            <p>Time only moves when you move it. Activations and access tokens end when the clock passes their end time.</p>
            <p>It is now <strong>{formatTime(now, zone)}</strong>.</p>
            <div className="row">{([[5, "5 minutes"], [30, "30 minutes"], [60, "1 hour"], [240, "4 hours"], [1440, "1 day"]] as const).map(([m, l]) => <QuickButton key={m} action={{ type: "clock.advance", minutes: m }} small={false}>Forward {l}</QuickButton>)}</div>
            <p className="muted">Real revocation, role activation and log delivery take varying amounts of time. The lab shortens all of them.</p>
          </div>
        </Dialog>
      )}
    </>
  );
}

function PersonaSwitch() {
  const lab = useLab((s) => s.lab);
  const setPrefs = useLab((s) => s.setPrefs);
  const id = usePersona();
  const [open, setOpen] = useState(false);
  const allowed = PERSONAS.filter((p) => !lab.scenario || lab.scenario.allowedActorIds.includes(p.id));
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)}>Working as {personaById(id)?.name}</button>
      {open && (
        <Dialog title="Choose a persona" onClose={() => setOpen(false)} variant="wide">
          <p className="muted">{lab.scenario ? "This exercise uses the personas below." : "Each persona has different access. Nothing else in the lab changes when you switch."}</p>
          <ul className="actions-list">
            {allowed.map((p) => {
              const roles = lab.accounts.filter((a) => a.personId === p.id).flatMap((a) => effectiveRoles(lab, a.id).map((r) => r.role.name));
              return (
                <li key={p.id}>
                  <div><h3>{p.name}, {p.title}</h3><p>{p.summary}</p><p>Active roles: {roles.join(", ") || "none"}</p></div>
                  <button className={`btn${p.id === id ? "" : " primary"}`} disabled={p.id === id} onClick={() => { void setPrefs({ personaId: p.id }); setOpen(false); }}>{p.id === id ? "Current" : "Switch"}<span className="sr"> {p.name}</span></button>
                </li>
              );
            })}
          </ul>
        </Dialog>
      )}
    </>
  );
}

function Reset() {
  const scenario = useLab((s) => s.lab.scenario);
  const reset = useLab((s) => s.resetCurrent);
  const [open, setOpen] = useState(false);
  const what = scenario ? `exercise ${scenario.id}` : "the sandbox";
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)}>Reset</button>
      {open && (
        <Dialog title={`Reset ${what}?`} onClose={() => setOpen(false)}>
          <div className="stack">
            <p>{scenario ? `${scenarioById(scenario.id)?.title} starts again from its original data. This attempt ends without a score unless you already closed the ticket.` : "All sandbox changes are removed and the original district returns."}</p>
            <p>Completed scores are kept.</p>
            <div className="dialog-foot"><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn danger" onClick={() => void reset().then(() => setOpen(false))}>Reset {what}</button></div>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Notice() {
  const notice = useLab((s) => s.notice);
  const dismiss = useLab((s) => s.dismiss);
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const t = setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  }, [notice, dismiss]);
  return <div role="status" aria-live="polite">{notice && <div key={notice.id} className={`toast ${notice.tone}`}><span>{notice.text}</span><button onClick={dismiss}>Dismiss</button></div>}</div>;
}
