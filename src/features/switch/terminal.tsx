import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLab } from "../../app/store";
import { complete, help, promptOf } from "../../domain/switch/cli";
import { Blade, LabBox } from "../../ui/console";
import { print, send, useSession } from "./session";

export function Terminal() {
  const sw = useLab((s) => s.lab.switch);
  const { text, history, staged, set } = useSession();
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState<number>();
  const log = useRef<HTMLPreElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const prompt = sw.session.confirm ? "(Y/N)" : promptOf(sw);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [text]);
  const enter = () => { const line = typed; setTyped(""); setAt(undefined); void send(line); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "?" && !sw.session.confirm) { e.preventDefault(); print(`${prompt}${typed}?\n${help(sw, typed)}`); return; }
    if (e.key === "Tab" && !e.shiftKey && typed && !typed.endsWith(" ")) { const next = complete(sw, typed); if (next !== typed) { e.preventDefault(); setTyped(next); } return; }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const i = (at ?? history.length) + (e.key === "ArrowUp" ? -1 : 1);
      if (i < 0) return;
      setAt(i >= history.length ? undefined : i); setTyped(history[i] ?? "");
    }
  };
  return (
    <Blade title="Terminal" subtitle="SSH session to 192.0.2.67. On a real computer: ssh admin@ and the switch's address.">
      <div className="term">
        {/* A scrolling log must be reachable from the keyboard. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <pre ref={log} role="log" aria-label="Terminal output" tabIndex={0}>{text}</pre>
        <form onSubmit={(e) => { e.preventDefault(); enter(); }}>
          <label htmlFor="cli-in"><span className="sr">Command, at prompt </span>{prompt}</label>
          <input id="cli-in" ref={input} value={typed} spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={400} onChange={(e) => setTyped(e.target.value)} onKeyDown={key}
            onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t.trim().includes("\n")) { e.preventDefault(); set({ staged: t.trim() }); } }} />
          <button className="btn small">Enter</button>
        </form>
      </div>
      {staged && (
        <LabBox title="Lines ready to run">
          <div className="field"><label htmlFor="cli-staged">Read them first. You can change them here.</label><textarea id="cli-staged" className="mono" rows={Math.min(14, staged.split("\n").length + 1)} maxLength={6000} value={staged} onChange={(e) => set({ staged: e.target.value })} /></div>
          <div className="row"><button type="button" className="btn primary" onClick={() => { const t = staged; set({ staged: "" }); void send(t); input.current?.focus(); }}>Run these lines</button><button type="button" className="btn" onClick={() => set({ staged: "" })}>Clear</button></div>
        </LabBox>
      )}
      <p className="muted">Press ? for the words that fit here, Tab to complete one and the up arrow for earlier commands. Shortened commands work, such as <code>sh run</code>.</p>
    </Blade>
  );
}
