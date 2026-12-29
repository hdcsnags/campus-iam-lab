import type { LabState } from "../domain/contracts";

export const DEPARTMENTS = ["Science", "Mathematics", "English", "Library", "School Office", "Administration", "Finance", "IT Services", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"].map((d) => [d, d] as const);
export const ouPath = (lab: LabState, id?: string): string => {
  const parts: string[] = [];
  for (let o = lab.orgUnits.find((x) => x.id === id); o && parts.length < 20; o = lab.orgUnits.find((x) => x.id === o!.parentId)) parts.unshift(o.name);
  return parts.join(" > ");
};
export const schoolName = (lab: LabState, id: string): string => lab.schools.find((s) => s.id === id)?.name ?? id;
export const TENANT = "Example Valley District";
/** Google group addresses are not stored. They follow the group's name. */
export const groupEmail = (name: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "")}@staff.example.org`;
/** Stands in for a generated password. The lab never makes or shows a usable one. */
export const FAKE_PASSWORD = "Lab-Only-Not-A-Password";
