export type ColType = "string" | "long" | "real" | "bool" | "datetime" | "timespan" | "dynamic";
export type Value = string | number | boolean | null | { [k: string]: Value } | Value[];
export type BinOp =
  | "and" | "or" | "==" | "!=" | "=~" | "!~" | ">" | ">=" | "<" | "<="
  | "contains" | "!contains" | "has" | "!has" | "startswith" | "endswith";
export type Expr =
  | { k: "lit"; type: ColType; value: Value; pos: number }
  | { k: "col"; name: string; pos: number }
  | { k: "member"; base: Expr; name: string; pos: number }
  | { k: "bin"; op: BinOp; left: Expr; right: Expr; pos: number }
  | { k: "in"; negate: boolean; insensitive: boolean; left: Expr; list: Expr[]; pos: number }
  | { k: "not"; arg: Expr; pos: number }
  | { k: "call"; name: string; args: Expr[]; pos: number };
export type Named = { name?: string; expr: Expr; pos: number };
export type Agg = { name?: string; fn: "count" | "countif" | "min" | "max" | "dcount"; arg?: Expr; pos: number };
export type SortKey = { expr: Expr; desc: boolean };
export type Op =
  | { k: "where"; expr: Expr }
  | { k: "project" | "extend" | "distinct"; cols: Named[]; pos: number; all?: boolean }
  | { k: "count" }
  | { k: "take"; n: number }
  | { k: "sort"; keys: SortKey[] }
  | { k: "summarize"; aggs: Agg[]; by: Named[]; pos: number };
export type Query = { table: string; pos: number; ops: Op[] };
