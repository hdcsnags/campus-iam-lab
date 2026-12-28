import { expect } from "vitest";
import { scenarioById } from "../src/curriculum/scenarios";
import { buildFixture } from "../src/data/seed";
import type { Action } from "../src/domain/commands";
import type { LabState, Mode } from "../src/domain/contracts";
import { scoreAttempt } from "../src/domain/scenario/scoring";
import { dispatch, type Result } from "../src/domain/transitions";

let n = 0;
/** Small driver around dispatch so tests read as a sequence of learner actions. */
export class Lab {
  state: LabState;
  constructor(fixture = "compact", scenario?: { id: string; mode?: Mode }) {
    this.state = structuredClone(buildFixture(fixture));
    if (scenario) this.state.scenario = { id: scenario.id, attemptId: "t", mode: scenario.mode ?? "practice", allowedActorIds: [...scenarioById(scenario.id)!.allowedPersonaIds, "p-instructor"] };
  }
  static scenario(id: string, mode?: Mode) { return new Lab(scenarioById(id)!.fixtureId, { id, mode }); }
  run(actor: string, action: Action, id = `test-command-${(n += 1)}`): Result {
    const r = dispatch(this.state, { id, actorId: `p-${actor}`, action });
    this.state = r.state;
    return r;
  }
  ok(actor: string, action: Action): unknown {
    const r = this.run(actor, action);
    expect(r.ok ? "ok" : `${r.error.code}: ${r.error.message}`).toBe("ok");
    return r.ok ? r.data : undefined;
  }
  fails(actor: string, action: Action, code: string): void {
    const r = this.run(actor, action);
    expect(r.ok ? "ok" : r.error.code).toBe(code);
  }
  account(id: string) { return this.state.accounts.find((a) => a.id === id)!; }
  score() { const d = scenarioById(this.state.scenario!.id)!; return scoreAttempt(d, this.state, buildFixture(d.fixtureId)); }
  evidence(actor: string, ...ids: string[]) { for (const evidenceId of ids) this.ok(actor, { type: "ticket.toggleEvidence", evidenceId }); }
  close(actor: string, disposition: "fulfilled" | "truePositive" | "benign" | "falsePositive", residual: "accessTokens" | "notAssessed" = "notAssessed") {
    this.ok(actor, { type: "ticket.update", notes: "Reviewed, acted and verified as described.", disposition, residual });
    this.ok(actor, { type: "ticket.close" });
  }
  activate(minutes = 60) {
    this.ok("riley", { type: "pim.request", targetType: "role", eligibleId: "el-riley-helpdesk", justification: "Ticket work: password help", minutes, mfaAcknowledged: true });
  }
}
export const R = "Requested on the ticket";
