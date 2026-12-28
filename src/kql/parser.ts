import type { Agg, BinOp, Expr, Named, Op, Query, SortKey } from "./ast";
import { KqlError } from "./errors";
import { lex, type Token } from "./lexer";

const MAX_OPERATORS = 40;
const MAX_DEPTH = 60;
const LESSON = new Map(Object.entries({
  join: "join combines two tables. This lab queries one table at a time.",
  union: "union stacks tables. Query each table separately here.",
  let: "let names a value or query. Write the value in place here.",
  "mv-expand": "mv-expand turns arrays into rows. The lab tables avoid arrays.",
  render: "render draws a chart in the real portals. The lab shows a table only.",
  parse: "parse splits text into columns. Use contains or has to filter text here.",
  evaluate: "evaluate runs plugins, which the lab does not have.",
  "make-series": "make-series builds time series. Use summarize with bin() here.",
  externaldata: "externaldata reads outside files. The lab never uses the network.",
}));
const AGGS = ["count", "countif", "min", "max", "dcount"];
const FUNCS = ["ago", "now", "datetime", "tolower", "toupper", "tostring", "isempty", "isnotempty", "bin", "strcat", "not"];
export const SUPPORTED = {
  operators: ["where", "project", "extend", "distinct", "count", "take", "limit", "top", "sort by", "order by", "summarize"],
  comparisons: ["==", "!=", "=~", "!~", ">", ">=", "<", "<=", "contains", "has", "startswith", "endswith", "in", "in~", "and", "or", "not()"],
  functions: ["ago()", "now()", "datetime()", "bin()", "tostring()", "tolower()", "toupper()", "strcat()", "isempty()", "isnotempty()"],
  aggregates: ["count()", "countif()", "dcount()", "min()", "max()"],
};

export function parse(text: string): Query {
  const toks = lex(text);
  let i = 0;
  let depth = 0;
  const peek = (n = 0): Token => toks[Math.min(i + n, toks.length - 1)]!;
  const next = (): Token => toks[Math.min(i++, toks.length - 1)]!;
  const isOp = (s: string, n = 0) => peek(n).kind === "op" && peek(n).text === s;
  const isWord = (s: string, n = 0) => peek(n).kind === "ident" && peek(n).text === s;
  const accept = (s: string) => (isOp(s) ? next() : undefined);
  const shown = (t: Token) => (t.kind === "end" ? "the end of the query" : t.text);
  const expect = (s: string, why?: string) => {
    if (!isOp(s)) throw new KqlError(`Expected ${s} but found ${shown(peek())}.`, peek().pos, why);
    return next();
  };
  const ident = (what: string) => {
    if (peek().kind !== "ident") throw new KqlError(`Expected ${what} but found ${shown(peek())}.`, peek().pos);
    return next();
  };
  const list = <T>(item: () => T): T[] => {
    const xs = [item()];
    while (accept(",")) xs.push(item());
    return xs;
  };

  function or(): Expr {
    depth += 1;
    if (depth > MAX_DEPTH) throw new KqlError("This expression is nested too deeply.", peek().pos);
    let l = and();
    while (isWord("or")) { const p = next().pos; l = { k: "bin", op: "or", left: l, right: and(), pos: p }; }
    depth -= 1;
    return l;
  }
  function and(): Expr {
    let l = comparison();
    while (isWord("and")) { const p = next().pos; l = { k: "bin", op: "and", left: l, right: comparison(), pos: p }; }
    return l;
  }
  function comparison(): Expr {
    const left = primary();
    const t = peek();
    if (t.kind === "op" && ["==", "!=", "=~", "!~", ">", ">=", "<", "<="].includes(t.text)) {
      next();
      return { k: "bin", op: t.text as BinOp, left, right: primary(), pos: t.pos };
    }
    if (t.kind === "op" && t.text === "=") throw new KqlError("A single = names a column. It does not compare values.", t.pos, "Use == to compare.");
    const negate = isOp("!");
    const w = negate ? peek(1) : t;
    if (w.kind === "ident" && ["contains", "has", "startswith", "endswith"].includes(w.text)) {
      if (negate && !["contains", "has"].includes(w.text)) throw new KqlError(`!${w.text} is not supported here.`, t.pos, "Use not( ... ) around the condition.");
      if (negate) next();
      next();
      return { k: "bin", op: `${negate ? "!" : ""}${w.text}` as BinOp, left, right: primary(), pos: t.pos };
    }
    if (w.kind === "ident" && w.text === "in") {
      if (negate) next();
      next();
      const insensitive = toks[i]?.text === "~";
      if (insensitive) next();
      expect("(", "Write the values in parentheses, for example in (\"0\", \"50126\").");
      const values = list(primary);
      expect(")");
      return { k: "in", negate, insensitive, left, list: values, pos: t.pos };
    }
    if (w.kind === "ident" && w.text === "between") throw new KqlError("between is not supported in this lab.", w.pos, "Use >= and <= joined with and.");
    if (t.kind === "op" && ["+", "-", "*", "/", "%"].includes(t.text)) throw new KqlError("Arithmetic is not supported in this lab.", t.pos);
    return left;
  }
  function primary(): Expr {
    const t = next();
    let e: Expr;
    if (t.kind === "string") return { k: "lit", type: "string", value: t.value!, pos: t.pos };
    if (t.kind === "number") return { k: "lit", type: Number.isInteger(t.value) ? "long" : "real", value: t.value!, pos: t.pos };
    if (t.kind === "timespan") return { k: "lit", type: "timespan", value: t.value!, pos: t.pos };
    if (t.kind === "op" && t.text === "-" && peek().kind === "number") {
      const n = next();
      return { k: "lit", type: Number.isInteger(n.value) ? "long" : "real", value: -(n.value as number), pos: t.pos };
    }
    if (t.kind === "op" && t.text === "(") { e = or(); expect(")"); return e; }
    if (t.kind !== "ident") throw new KqlError(`Expected a value or column but found ${shown(t)}.`, t.pos);
    if (t.text === "true" || t.text === "false") return { k: "lit", type: "bool", value: t.text === "true", pos: t.pos };
    if (isOp("(")) return call(t);
    e = { k: "col", name: t.text, pos: t.pos };
    while (accept(".")) { const m = ident("a property name"); e = { k: "member", base: e, name: m.text, pos: m.pos }; }
    return e;
  }
  function call(t: Token): Expr {
    if (!FUNCS.includes(t.text)) {
      const agg = AGGS.includes(t.text);
      throw new KqlError(`${t.text}() is not ${agg ? "allowed here" : "supported in this lab"}.`, t.pos, agg ? "Aggregates belong in summarize." : `Available functions: ${SUPPORTED.functions.join(", ")}.`);
    }
    expect("(");
    if (t.text === "datetime") {
      // datetime(2026-12-28T14:00:00Z) is unquoted, so read the raw text up to the bracket.
      const start = toks[i - 1]!.pos + 1;
      while (!isOp(")") && peek().kind !== "end") next();
      const close = expect(")");
      const raw = text.slice(start, close.pos).trim().replace(/^["']|["']$/g, "");
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : /(Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw.replace(" ", "T") : `${raw.replace(" ", "T")}Z`;
      const v = Date.parse(iso);
      if (Number.isNaN(v)) throw new KqlError("This is not a valid date and time.", t.pos, "Use datetime(2026-12-28) or datetime(2026-12-28T14:00:00Z).");
      return { k: "lit", type: "datetime", value: v, pos: t.pos };
    }
    const args = isOp(")") ? [] : list(or);
    expect(")");
    if (t.text === "not") {
      if (args.length !== 1) throw new KqlError("not() takes one condition.", t.pos);
      return { k: "not", arg: args[0]!, pos: t.pos };
    }
    return { k: "call", name: t.text, args, pos: t.pos };
  }
  const named = (): Named => {
    const pos = peek().pos;
    if (peek().kind === "ident" && isOp("=", 1)) { const name = next().text; next(); return { name, expr: or(), pos }; }
    return { expr: or(), pos };
  };
  const agg = (): Agg => {
    const pos = peek().pos;
    let name: string | undefined;
    if (peek().kind === "ident" && isOp("=", 1)) { name = next().text; next(); }
    const f = ident("an aggregate such as count()");
    if (!AGGS.includes(f.text)) throw new KqlError(`${f.text} is not a supported aggregate.`, f.pos, `Use one of: ${SUPPORTED.aggregates.join(", ")}.`);
    expect("(", "An aggregate needs parentheses, for example count().");
    const arg = isOp(")") ? undefined : or();
    expect(")");
    if (f.text === "count" && arg) throw new KqlError("count() takes no arguments.", f.pos, "Use countif(condition) to count matching rows.");
    if (f.text !== "count" && !arg) throw new KqlError(`${f.text}() needs an argument.`, f.pos);
    return { name, fn: f.text as Agg["fn"], arg, pos };
  };
  const sortKeys = (): SortKey[] => list(() => {
    const expr = or();
    let desc = true; // Kusto sorts descending unless told otherwise.
    if (isWord("asc") || isWord("desc")) desc = next().text === "desc";
    if (isWord("nulls")) throw new KqlError("nulls first and nulls last are not supported in this lab.", peek().pos);
    return { expr, desc };
  });
  const rowCount = (): number => {
    const t = next();
    if (t.kind !== "number" || !Number.isInteger(t.value) || (t.value as number) < 0) throw new KqlError("Expected a whole number of rows.", t.pos);
    return t.value as number;
  };

  if (peek().kind === "end") throw new KqlError("The query is empty.", 0, "Start with a table name, for example SigninLogs.");
  const table = ident("a table name");
  if (LESSON.get(table.text)) throw new KqlError(`${table.text} is not supported in this lab.`, table.pos, LESSON.get(table.text));
  const ops: Op[] = [];
  while (peek().kind !== "end") {
    if (isOp(";")) {
      next();
      if (peek().kind !== "end") throw new KqlError("Run one query at a time.", peek().pos);
      break;
    }
    expect("|", "Separate each step with a pipe.");
    const t = ident("an operator such as where");
    let word = t.text;
    if ((word === "mv" || word === "make") && isOp("-")) { next(); word = `${word}-${next().text}`; }
    if (ops.length >= MAX_OPERATORS) throw new KqlError(`A query can have at most ${MAX_OPERATORS} steps.`, t.pos);
    switch (word) {
      case "where": case "filter": ops.push({ k: "where", expr: or() }); break;
      case "project": case "extend": ops.push({ k: word, cols: list(named), pos: t.pos }); break;
      case "distinct":
        if (accept("*")) ops.push({ k: "distinct", cols: [], all: true, pos: t.pos });
        else ops.push({ k: "distinct", cols: list(named), pos: t.pos });
        break;
      case "count": ops.push({ k: "count" }); break;
      case "take": case "limit": ops.push({ k: "take", n: rowCount() }); break;
      case "sort": case "order":
        if (!isWord("by")) throw new KqlError(`${word} must be followed by by.`, peek().pos, `Write ${word} by TimeGenerated desc.`);
        next();
        ops.push({ k: "sort", keys: sortKeys() });
        break;
      case "top": {
        const n = rowCount();
        if (!isWord("by")) throw new KqlError("top needs a by clause.", peek().pos, "Write top 10 by Attempts.");
        next();
        ops.push({ k: "sort", keys: sortKeys() }, { k: "take", n });
        break;
      }
      case "summarize": {
        const aggs = isWord("by") ? [] : list(agg);
        let by: Named[] = [];
        if (isWord("by")) { next(); by = list(named); }
        ops.push({ k: "summarize", aggs, by, pos: t.pos });
        break;
      }
      default:
        throw new KqlError(`${word} is not supported in this lab.`, t.pos, LESSON.get(word) ?? `Available steps: ${SUPPORTED.operators.join(", ")}.`);
    }
  }
  return { table: table.text, pos: table.pos, ops };
}
