export class KqlError extends Error {
  readonly pos: number;
  readonly hint?: string;
  constructor(message: string, pos: number, hint?: string) {
    super(message);
    this.pos = pos;
    this.hint = hint;
  }
}
export function locate(text: string, pos: number): { line: number; column: number } {
  const before = text.slice(0, pos).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}
