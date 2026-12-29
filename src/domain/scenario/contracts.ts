import { z } from "zod";
import { zSeverity } from "../contracts";

const check = z.strictObject({ predicateId: z.string(), params: z.record(z.string(), z.unknown()).default({}) });
export const zScenario = z.strictObject({
  id: z.string(), version: z.number().int(), title: z.string(), summary: z.string(), difficulty: z.enum(["intro", "intermediate"]),
  prerequisites: z.array(z.string()), sourceIds: z.array(z.string()), fixtureId: z.string(), handbook: z.string().optional(), anchorTime: z.iso.datetime(),
  allowedPersonaIds: z.array(z.string()).min(1),
  ticket: z.strictObject({ title: z.string(), narrative: z.array(z.string()), severity: zSeverity, targetAccountIds: z.array(z.string()) }),
  questions: z.array(z.strictObject({ id: z.string(), label: z.string() })).default([]),
  objectives: z.array(check.extend({
    id: z.string(), title: z.string(), weight: z.number().int().min(0), required: z.boolean(), hints: z.array(z.string()), route: z.string().optional(),
    /** Step-by-step walkthrough, shown in guided and practice modes. */
    web: z.array(z.string()).optional(), cli: z.string().optional(),
  })).min(1),
  penalties: z.array(check.extend({ points: z.number().int().min(1), explanation: z.string() })),
  /** Any of these actions prevents a pass, whatever the score. */
  forbiddenActions: z.array(z.string()),
  debrief: z.array(z.string()).min(1),
}).refine((s) => s.objectives.reduce((t, o) => t + o.weight, 0) === 100, "Objective weights must sum to 100");
export type ScenarioDef = z.infer<typeof zScenario>;
export type ScenarioInput = z.input<typeof zScenario>;
