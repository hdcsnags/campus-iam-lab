import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useLab } from "../app/store";
import { About, ActionButton, DataTable, Gate, Page, Section, SelectField, str, TextField } from "../ui/kit";
import { ouPath } from "./users";

export function OrgUnits() {
  const lab = useLab((s) => s.lab);
  const [picked, setPicked] = useState("ou-students");
  const users = lab.accounts.filter((a) => a.ouId === picked);
  const count = (id: string): number => lab.accounts.filter((a) => a.ouId === id).length + lab.orgUnits.filter((o) => o.parentId === id).reduce((t, o) => t + count(o.id), 0);
  const branch = (parent?: string): ReactNode => {
    const kids = lab.orgUnits.filter((o) => o.parentId === parent);
    return kids.length ? <ul>{kids.map((o) => <li key={o.id}><button aria-pressed={picked === o.id} onClick={() => setPicked(o.id)}>{o.name} <span className="muted">({count(o.id)})</span></button>{branch(o.id)}</li>)}</ul> : null;
  };
  return (
    <Page title="Organizational units" area="google" intro="Each Google user sits in one unit and receives its settings."
      actions={<ActionButton label="New unit" title="New organizational unit" submit="Create unit" build={(d) => ({ type: "ou.create", name: str(d, "name"), parentId: str(d, "parentId") })}><TextField label="Name" name="name" required /><SelectField label="Parent" name="parentId" defaultValue={picked} options={lab.orgUnits.map((o) => [o.id, ouPath(lab, o.id)])} /></ActionButton>}>
      <Gate provider="google" permission="directory:read">
        <div className="split">
          <Section title={ouPath(lab, picked)}><p className="muted">To move someone, open the account and choose Move.</p><DataTable key={picked} caption={`${users.length} users directly in this unit`} rows={users} rowKey={(a) => a.id} empty="No users sit directly in this unit. Check the units below it." columns={[{ head: "Name", cell: (a) => <Link to={`/google/users/${a.id}`}>{a.displayName}</Link> }, { head: "Login", cell: (a) => a.login }]} /></Section>
          <Section title="Structure"><div className="tree">{branch()}</div></Section>
        </div>
        <About sources={["G-OU", "G-PRIV"]}><p>In the lab, a unit decides which delegated administrator can manage a user. Real units also carry service settings and policies, which are not modelled.</p></About>
      </Gate>
    </Page>
  );
}
