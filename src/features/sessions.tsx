import { useLab } from "../app/store";
import type { Account } from "../domain/contracts";
import { ms } from "../domain/time";
import { DataTable, Tag, Time } from "../ui/kit";

const KINDS = { entraRefresh: "Refresh session", entraAccess: "Access token", googleCookie: "Sign-in cookie", appIndependent: "App-owned session" };
/** What the lab knows about a user's sessions. Neither product shows this list. */
export function Sessions({ a }: { a: Account }) {
  const lab = useLab((s) => s.lab);
  return <DataTable caption="Sessions known to the lab" rows={lab.sessions.filter((s) => s.accountId === a.id)} rowKey={(s) => s.id} empty="This account has no sessions." columns={[
    { head: "Session", cell: (s) => s.label }, { head: "Type", cell: (s) => KINDS[s.kind] }, { head: "Expires", cell: (s) => <Time at={s.expiresAt} /> },
    { head: "Status", cell: (s) => (s.revokedAt ? <Tag tone="idle">Ended</Tag> : ms(s.expiresAt) <= ms(lab.now) ? <Tag tone="idle">Expired</Tag> : <Tag tone="warn">Still usable</Tag>) }]} />;
}
