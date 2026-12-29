/** What the terminal and the web frame remember while the learner moves between pages. Not saved and never part of the tenant. */
import { create } from "zustand";
import { useLab } from "../../app/store";
import { promptOf } from "../../domain/switch/cli";

type Session = { workspace: string; text: string; history: string[]; staged: string; advanced: boolean; last: string[]; web: string; set: (p: Partial<Session>) => void };
const WELCOME = "Connected to 192.0.2.67 over SSH as admin.\nType ? for help. Tab completes a word.";
export const useSession = create<Session>()((set) => ({ workspace: "", text: WELCOME, history: [], staged: "", advanced: false, last: [], web: "/switch", set: (p) => set(p) }));
export const forWorkspace = (workspace: string): void => {
  const s = useSession.getState();
  if (s.workspace !== workspace) s.set({ workspace, text: WELCOME, last: [], ...(s.workspace ? { staged: "" } : {}) });
};
export const stage = (lines: string): void => useSession.getState().set({ staged: lines });
export const print = (more: string): void => useSession.setState((s) => ({ text: `${s.text}\n${more}`.split("\n").slice(-600).join("\n") }));

/** Send text to the switch and show what a terminal would show. */
export async function send(text: string): Promise<void> {
  const s = useSession.getState();
  const typed = text.split("\n").map((l) => l.trim()).filter(Boolean);
  s.set({ history: [...s.history, ...typed].slice(-100) });
  const { run, lab } = useLab.getState();
  const r = await run({ type: "switch.cli", text }, { quiet: true });
  print(r.ok ? String(r.data ?? "") : `${promptOf(lab.switch)}${typed[0] ?? ""}\n${r.error.message}`);
}
