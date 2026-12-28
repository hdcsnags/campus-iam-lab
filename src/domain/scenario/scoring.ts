import type { LabState } from "../contracts";
import { isInstructor } from "../personas";
import type { ScenarioDef } from "./contracts";
import { runPredicate } from "./predicates";

export const PASS_MARK = 80;
export type Score = {
  score: number; passed: boolean; criticalMet: boolean;
  objectives: { id: string; title: string; weight: number; required: boolean; met: boolean }[];
  penalties: { points: number; explanation: string }[];
  forbidden: string[];
};

export function scoreAttempt(def: ScenarioDef, state: LabState, baseline: LabState): Score {
  const ctx = { state, baseline };
  const objectives = def.objectives.map((o) => ({ id: o.id, title: o.title, weight: o.weight, required: o.required, met: runPredicate(ctx, o.predicateId, o.params) }));
  const penalties = def.penalties.filter((p) => runPredicate(ctx, p.predicateId, p.params)).map(({ points, explanation }) => ({ points, explanation }));
  const forbidden = [...new Set(state.audit.filter((a) => a.outcome === "succeeded" && a.actorId !== "system" && !isInstructor(a.actorId) && def.forbiddenActions.includes(a.action)).map((a) => a.action))];
  const earned = objectives.reduce((t, o) => t + (o.met ? o.weight : 0), 0) - penalties.reduce((t, p) => t + p.points, 0);
  const score = Math.max(0, Math.min(100, earned));
  const criticalMet = objectives.every((o) => o.met || !o.required) && !forbidden.length;
  return { score, passed: score >= PASS_MARK && criticalMet, criticalMet, objectives, penalties, forbidden };
}
