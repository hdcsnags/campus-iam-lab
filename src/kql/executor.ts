/**
 * Interprets a validated AST over in-memory rows. No eval, no Function, no network.
 * Every column reference and operator signature is type-checked before any row is read.
 */
import type { Agg, ColType, Expr, Named, Op, Value } from "./ast";
import { KqlError } from "./errors";
import { parse } from "./parser";

export type Column = { name: string; type: ColType };
export type Row = Value[];
export type Table = { name: string; columns: Column[]; rows: Row[] };
export type QueryResult = { columns: Column[]; rows: Row[]; total: number; truncated: boolean };

export const MAX_RESULT_ROWS = 1000;
const MAX_WORK = 3_000_000;

type Compiled = { type: ColType; get: (r: Row) => Value };
const isNum = (t: ColType) => t === "long" || t === "real";
const str = (v: Value): string => (v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function execute(text: string, tables: Record<string, Table>, now: number): QueryResult {
  const q = parse(text);
  const table = Object.hasOwn(tables, q.table) ? tables[q.table] : undefined;
  if (!table) {
    const near = Object.keys(tables).find((t) => t.toLowerCase() === q.table.toLowerCase());
    throw new KqlError(`There is no table named ${q.table} in this workspace.`, q.pos, near ? `Table names are case-sensitive. Did you mean ${near}?` : `Available tables: ${Object.keys(tables).join(", ")}.`);
  }
  let work = 0;
  const tick = (n = 1) => {
    work += n;
    if (work > MAX_WORK) throw new KqlError("The query did too much work and was stopped.", 0, "Filter earlier in the query.");
  };
  let cols = table.columns;
  let rows = table.rows;
  for (const op of q.ops) [cols, rows] = step(op, cols, rows, now, tick);
  return { columns: cols, rows: rows.slice(0, MAX_RESULT_ROWS), total: rows.length, truncated: rows.length > MAX_RESULT_ROWS };
}

function step(op: Op, cols: Column[], rows: Row[], now: number, tick: (n?: number) => void): [Column[], Row[]] {
  const c = (e: Expr) => compile(e, cols, now);
  switch (op.k) {
    case "where": {
      const p = c(op.expr);
      if (p.type !== "bool") throw new KqlError("where needs a condition that is true or false.", op.expr.pos, 'For example: where ResultType != "0"');
      return [cols, rows.filter((r) => { tick(); return p.get(r) === true; })];
    }
    case "take": return [cols, rows.slice(0, op.n)];
    case "count": return [[{ name: "Count", type: "long" }], [[rows.length]]];
    case "project": case "distinct": case "extend": {
      const ns = op.all ? cols.map((x) => ({ expr: { k: "col", name: x.name, pos: op.pos } as Expr, pos: op.pos })) : op.cols;
      const made = ns.map((n, i) => ({ name: nameOf(n, i), ...c(n.expr), pos: n.pos }));
      if (op.k === "extend") {
        const outCols = [...cols];
        const at = made.map((m) => {
          const idx = outCols.findIndex((x) => x.name === m.name);
          if (idx >= 0) { outCols[idx] = { name: m.name, type: m.type }; return idx; }
          return outCols.push({ name: m.name, type: m.type }) - 1;
        });
        return [outCols, rows.map((r) => { tick(made.length); const o = [...r]; made.forEach((m, i) => { o[at[i]!] = m.get(r); }); return o; })];
      }
      unique(made);
      const outCols = made.map(({ name, type }) => ({ name, type }));
      const projected = rows.map((r) => { tick(made.length); return made.map((m) => m.get(r)); });
      if (op.k === "project") return [outCols, projected];
      noDynamic(made, "distinct");
      return [outCols, [...new Map(projected.map((r) => [JSON.stringify(r), r])).values()]];
    }
    case "sort": {
      const keys = op.keys.map((k) => ({ ...c(k.expr), desc: k.desc, pos: k.expr.pos, name: "" }));
      noDynamic(keys, "sort");
      tick(rows.length * 12);
      const decorated = rows.map((r, i) => ({ r, i, v: keys.map((k) => k.get(r)) }));
      decorated.sort((a, b) => {
        for (let i = 0; i < keys.length; i += 1) {
          const d = compareValues(a.v[i]!, b.v[i]!);
          if (d) return keys[i]!.desc ? -d : d;
        }
        return a.i - b.i;
      });
      return [cols, decorated.map((d) => d.r)];
    }
    case "summarize": {
      if (!op.aggs.length && !op.by.length) throw new KqlError("summarize needs an aggregate or a by clause.", op.pos);
      const by = op.by.map((n, i) => ({ name: nameOf(n, i), ...c(n.expr), pos: n.pos }));
      noDynamic(by, "summarize by");
      const aggs = op.aggs.map((a) => compileAgg(a, c));
      unique([...by, ...aggs]);
      const groups = new Map<string, { key: Row; rows: Row[] }>();
      for (const r of rows) {
        tick(by.length + aggs.length);
        const key = by.map((b) => b.get(r));
        const id = JSON.stringify(key);
        const g = groups.get(id);
        if (g) g.rows.push(r); else groups.set(id, { key, rows: [r] });
      }
      if (!by.length && !groups.size) groups.set("", { key: [], rows: [] });
      return [[...by, ...aggs].map(({ name, type }) => ({ name, type })), [...groups.values()].map((g) => [...g.key, ...aggs.map((a) => a.run(g.rows))])];
    }
  }
}

function nameOf(n: Named, i: number): string {
  if (n.name) return n.name;
  const e = n.expr;
  if (e.k === "col") return e.name;
  if (e.k === "member") return `${nameOf({ expr: e.base, pos: 0 }, i)}_${e.name}`;
  if (e.k === "call" && e.name === "bin" && e.args[0]?.k === "col") return e.args[0].name;
  return `Column${i + 1}`;
}
function unique(cs: { name: string; pos: number }[]): void {
  const seen = new Set<string>();
  for (const x of cs) {
    if (seen.has(x.name)) throw new KqlError(`The column name ${x.name} is used twice.`, x.pos, "Give one of them a new name with Name = expression.");
    seen.add(x.name);
  }
}
function noDynamic(cs: { type: ColType; pos: number }[], what: string): void {
  const d = cs.find((x) => x.type === "dynamic");
  if (d) throw new KqlError(`${what} cannot use a dynamic value.`, d.pos, "Wrap it in tostring(), for example tostring(DeviceDetail.browser).");
}
function compileAgg(a: Agg, c: (e: Expr) => Compiled): Column & { pos: number; run: (rows: Row[]) => Value } {
  if (a.fn === "count") return { name: a.name ?? "count_", type: "long", pos: a.pos, run: (rs) => rs.length };
  const arg = c(a.arg!);
  const label = a.arg!.k === "col" ? a.arg!.name : "";
  if (a.fn === "countif") {
    if (arg.type !== "bool") throw new KqlError("countif() needs a condition.", a.pos, 'For example: countif(ResultType != "0")');
    return { name: a.name ?? "countif_", type: "long", pos: a.pos, run: (rs) => rs.filter((r) => arg.get(r) === true).length };
  }
  if (arg.type === "dynamic") throw new KqlError(`${a.fn}() cannot use a dynamic value.`, a.pos, "Wrap it in tostring().");
  if (a.fn === "dcount") return { name: a.name ?? `dcount_${label}`, type: "long", pos: a.pos, run: (rs) => new Set(rs.map((r) => arg.get(r)).filter((v) => v !== null)).size };
  const sign = a.fn === "min" ? -1 : 1;
  return {
    name: a.name ?? `${a.fn}_${label}`, type: arg.type, pos: a.pos,
    run: (rs) => rs.reduce<Value>((best, r) => { const v = arg.get(r); return v !== null && (best === null || compareValues(v, best) * sign > 0) ? v : best; }, null),
  };
}

function compareValues(a: Value, b: Value): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return Number(a) - Number(b);
}

const isAlnum = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
/** Whole-term, case-insensitive match: both edges must fall on a non-alphanumeric boundary. */
export function hasTerm(hay: string, needle: string): boolean {
  const h = hay.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return true;
  for (let i = h.indexOf(n); i >= 0; i = h.indexOf(n, i + 1)) {
    if (!(isAlnum(h[i - 1]) && isAlnum(n[0])) && !(isAlnum(h[i + n.length]) && isAlnum(n.at(-1)))) return true;
  }
  return false;
}

function compile(e: Expr, cols: Column[], now: number): Compiled {
  switch (e.k) {
    case "lit": return { type: e.type, get: () => e.value };
    case "col": {
      const i = cols.findIndex((x) => x.name === e.name);
      if (i < 0) {
        const near = cols.find((x) => x.name.toLowerCase() === e.name.toLowerCase());
        throw new KqlError(`There is no column named ${e.name} at this step.`, e.pos, near ? `Column names are case-sensitive. Did you mean ${near.name}?` : `Columns here: ${cols.slice(0, 12).map((x) => x.name).join(", ")}${cols.length > 12 ? " and more" : ""}.`);
      }
      return { type: cols[i]!.type, get: (r) => r[i] ?? null };
    }
    case "member": {
      const b = compile(e.base, cols, now);
      if (b.type !== "dynamic") throw new KqlError("Only dynamic columns have properties.", e.pos, "In AADNonInteractiveUserSignInLogs, DeviceDetail is text, so use contains.");
      return { type: "dynamic", get: (r) => { const v = b.get(r); return v !== null && typeof v === "object" && !Array.isArray(v) && Object.hasOwn(v, e.name) ? v[e.name]! : null; } };
    }
    case "not": {
      const a = bool(compile(e.arg, cols, now), e.arg);
      return { type: "bool", get: (r) => { const v = a.get(r); return v === null ? null : !v; } };
    }
    case "in": {
      const l = compile(e.left, cols, now);
      const vs = e.list.map((x) => { const v = compile(x, cols, now); comparable(l.type, v.type, x.pos); return v; });
      const norm = (v: Value) => (l.type === "string" || l.type === "dynamic" ? (e.insensitive ? str(v).toLowerCase() : str(v)) : v);
      return { type: "bool", get: (r) => { const v = norm(l.get(r)); return vs.some((x) => norm(x.get(r)) === v) !== e.negate; } };
    }
    case "bin": return binary(e, cols, now);
    case "call": return func(e, cols, now);
  }
}
function bool(c: Compiled, e: Expr): Compiled {
  if (c.type !== "bool") throw new KqlError("Expected a condition that is true or false.", e.pos);
  return c;
}
function comparable(a: ColType, b: ColType, pos: number): void {
  if (a === b || a === "dynamic" || b === "dynamic" || (isNum(a) && isNum(b))) return;
  const hint = (a === "string" && isNum(b)) || (b === "string" && isNum(a))
    ? 'This column holds text, so put the value in quotes, for example ResultType == "0".'
    : a === "datetime" || b === "datetime" ? "Compare dates with ago(7d) or datetime(2026-12-28)." : undefined;
  throw new KqlError(`Cannot compare ${a} with ${b}.`, pos, hint);
}

function binary(e: Extract<Expr, { k: "bin" }>, cols: Column[], now: number): Compiled {
  const l = compile(e.left, cols, now);
  const r = compile(e.right, cols, now);
  const op = e.op;
  if (op === "and" || op === "or") {
    bool(l, e.left); bool(r, e.right);
    const stop = op === "or";
    return { type: "bool", get: (row) => { const a = l.get(row); if (a === stop) return stop; const b = r.get(row); if (b === stop) return stop; return a === null || b === null ? null : !stop; } };
  }
  const textual = ["=~", "!~", "contains", "!contains", "has", "!has", "startswith", "endswith"].includes(op);
  if (textual) {
    for (const [side, x] of [[l, e.left], [r, e.right]] as const) {
      if (side.type !== "string" && side.type !== "dynamic") throw new KqlError(`${op} works on text, but this is ${side.type}.`, x.pos);
    }
    const test = (a: string, b: string): boolean => {
      const x = a.toLowerCase();
      const y = b.toLowerCase();
      switch (op) {
        case "=~": return x === y;
        case "!~": return x !== y;
        case "contains": return x.includes(y);
        case "!contains": return !x.includes(y);
        case "has": return hasTerm(a, b);
        case "!has": return !hasTerm(a, b);
        case "startswith": return x.startsWith(y);
        default: return x.endsWith(y);
      }
    };
    return { type: "bool", get: (row) => test(str(l.get(row)), str(r.get(row))) };
  }
  comparable(l.type, r.type, e.pos);
  const ordered = op !== "==" && op !== "!=";
  if (ordered && [l.type, r.type].some((t) => t === "bool" || t === "string")) {
    throw new KqlError(`${op} does not work on ${l.type === "string" || r.type === "string" ? "text" : "true/false values"}.`, e.pos, "Use == or != instead.");
  }
  const asText = l.type === "dynamic" || r.type === "dynamic";
  return {
    type: "bool",
    get: (row) => {
      let a = l.get(row);
      let b = r.get(row);
      if (a === null || b === null) {
        if (a === null && b === null) return null;
        return op === "==" ? false : op === "!=" ? true : null;
      }
      if (asText && !ordered) { a = str(a); b = str(b); }
      const d = compareValues(a, b);
      switch (op) {
        case "==": return d === 0;
        case "!=": return d !== 0;
        case ">": return d > 0;
        case ">=": return d >= 0;
        case "<": return d < 0;
        default: return d <= 0;
      }
    },
  };
}

function func(e: Extract<Expr, { k: "call" }>, cols: Column[], now: number): Compiled {
  const a = e.args.map((x) => compile(x, cols, now));
  const need = (n: number) => { if (a.length !== n) throw new KqlError(`${e.name}() takes ${n} argument${n === 1 ? "" : "s"}.`, e.pos); };
  const text = (i: number) => { if (a[i]!.type !== "string" && a[i]!.type !== "dynamic") throw new KqlError(`${e.name}() needs text.`, e.args[i]!.pos); };
  switch (e.name) {
    case "now": need(0); return { type: "datetime", get: () => now };
    case "ago": {
      need(1);
      if (a[0]!.type !== "timespan") throw new KqlError("ago() needs a time span.", e.pos, "For example ago(7d) or ago(12h).");
      return { type: "datetime", get: (r) => now - (a[0]!.get(r) as number) };
    }
    case "bin": {
      need(2);
      const [v, size] = [a[0]!, a[1]!];
      const ok = (v.type === "datetime" && size.type === "timespan") || (isNum(v.type) && isNum(size.type));
      if (!ok) throw new KqlError("bin() needs a date with a time span, or two numbers.", e.pos, "For example bin(TimeGenerated, 1h).");
      return { type: v.type, get: (r) => { const x = v.get(r); const s = size.get(r) as number; return x === null || !(s > 0) ? null : Math.floor((x as number) / s) * s; } };
    }
    case "tostring": need(1); return { type: "string", get: (r) => { const v = a[0]!.get(r); return a[0]!.type === "datetime" && v !== null ? new Date(v as number).toISOString() : str(v); } };
    case "tolower": need(1); text(0); return { type: "string", get: (r) => str(a[0]!.get(r)).toLowerCase() };
    case "toupper": need(1); text(0); return { type: "string", get: (r) => str(a[0]!.get(r)).toUpperCase() };
    case "isempty": need(1); return { type: "bool", get: (r) => str(a[0]!.get(r)) === "" };
    case "isnotempty": need(1); return { type: "bool", get: (r) => str(a[0]!.get(r)) !== "" };
    case "strcat": if (!a.length) need(1); return { type: "string", get: (r) => a.map((x) => str(x.get(r))).join("") };
    default: throw new KqlError(`${e.name}() is not supported in this lab.`, e.pos);
  }
}
