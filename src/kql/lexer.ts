import { KqlError } from "./errors";

export type Token = { kind: "ident" | "number" | "timespan" | "string" | "op" | "end"; text: string; value?: string | number; pos: number };

export const MAX_INPUT = 16 * 1024;
const UNIT_MS: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000, ms: 1 };
const OPS = ["==", "!=", "=~", "!~", ">=", "<=", "..", "|", "(", ")", ",", "=", ">", "<", ".", "*", "[", "]", ";", "+", "-", "/", "%", "{", "}", ":", "~"];
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'" };

export function lex(text: string): Token[] {
  if (text.length > MAX_INPUT) throw new KqlError("The query is longer than 16 KiB.", MAX_INPUT);
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (/\s/.test(ch)) { i += 1; continue; }
    if (text.startsWith("//", i)) {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    const pos = i;
    const verbatim = ch === "@" && (text[i + 1] === '"' || text[i + 1] === "'");
    if (ch === '"' || ch === "'" || verbatim) {
      if (verbatim) i += 1;
      const quote = text[i]!;
      i += 1;
      let value = "";
      for (;;) {
        const c = text[i];
        if (c === undefined || c === "\n") throw new KqlError("This string is missing its closing quote.", pos);
        if (c === quote) {
          if (verbatim && text[i + 1] === quote) { value += quote; i += 2; continue; }
          i += 1;
          break;
        }
        if (c === "\\" && !verbatim) {
          const esc = ESCAPES[text[i + 1] ?? ""];
          if (esc === undefined) throw new KqlError("Unknown escape sequence in string.", i, 'Write \\\\ for a backslash, or put @ before the opening quote.');
          value += esc;
          i += 2;
          continue;
        }
        value += c;
        i += 1;
      }
      out.push({ kind: "string", text: text.slice(pos, i), value, pos });
      continue;
    }
    const num = /^\d+(?:\.\d+)?/.exec(text.slice(i, i + 40));
    if (num) {
      i += num[0].length;
      const unit = /^(ms|d|h|m|s)(?![A-Za-z0-9_])/.exec(text.slice(i, i + 4));
      if (unit) {
        i += unit[0].length;
        out.push({ kind: "timespan", text: text.slice(pos, i), value: Number(num[0]) * UNIT_MS[unit[1]!]!, pos });
      } else if (/[A-Za-z_]/.test(text[i] ?? "")) {
        throw new KqlError(`${num[0]}${text[i]} is not a number or a supported time unit.`, pos, "Time units are d, h, m, s and ms, for example ago(7d).");
      } else out.push({ kind: "number", text: num[0], value: Number(num[0]), pos });
      continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i, i + 200));
    if (word) {
      i += word[0].length;
      out.push({ kind: "ident", text: word[0], pos });
      continue;
    }
    const op = OPS.find((o) => text.startsWith(o, i));
    if (op) { i += op.length; out.push({ kind: "op", text: op, pos }); continue; }
    if (ch === "!") { i += 1; out.push({ kind: "op", text: "!", pos }); continue; }
    throw new KqlError(`Unexpected character ${ch}`, pos);
  }
  out.push({ kind: "end", text: "", pos: text.length });
  return out;
}
