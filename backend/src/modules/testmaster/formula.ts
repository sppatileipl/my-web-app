/**
 * A small arithmetic language for calculated parameters. The text is parsed into a tree
 * and walked; it is never executed as JavaScript.
 *
 *   numbers, parameter keys, + - * /, brackets,
 *   abs(x) sqrt(x) round(x, places) min(a, b, ...) max(a, b, ...) avg(a, b, ...)
 */
export class FormulaError extends Error {}

export const FORMULA_FUNCTIONS = ['abs', 'sqrt', 'round', 'min', 'max', 'avg'] as const;
export const MAX_FORMULA_LENGTH = 300;
const MAX_DEPTH = 30;

type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { t: 'call'; fn: string; args: Node[] };

export interface Formula { root: Node; variables: string[] }

/** Rounds half away from zero and absorbs binary noise such as 1.005 -> 1.00499999999999989. */
export function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  const scaled = Math.abs(value) * factor;
  const rounded = (Math.sign(value) * Math.round(scaled * (1 + Number.EPSILON))) / factor;
  return rounded === 0 ? 0 : rounded;
}

function tokenize(source: string): string[] {
  const tokens: string[] = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?)|([a-z][a-z0-9_]*)|([-+*/(),]))/y;
  const text = source.trimEnd();
  while (pattern.lastIndex < text.length) {
    const at = pattern.lastIndex;
    const match = pattern.exec(text);
    if (!match) throw new FormulaError(`Unexpected character "${text.slice(at).trim().charAt(0)}"`);
    tokens.push(match[1] ?? match[2] ?? match[3]);
  }
  return tokens;
}

export function parseFormula(source: string): Formula {
  if (source.length > MAX_FORMULA_LENGTH) throw new FormulaError('The formula is too long');
  const tokens = tokenize(source);
  const variables = new Set<string>();
  let position = 0;
  let depth = 0;

  const peek = () => tokens[position];
  const take = () => tokens[position++];
  const expect = (token: string) => {
    if (take() !== token) throw new FormulaError(`Expected "${token}"`);
  };
  const enter = <T>(fn: () => T): T => {
    if (++depth > MAX_DEPTH) throw new FormulaError('The formula is nested too deeply');
    const out = fn();
    depth--;
    return out;
  };

  const expression = (): Node => {
    let node = term();
    while (peek() === '+' || peek() === '-') node = { t: 'bin', op: take() as '+' | '-', a: node, b: term() };
    return node;
  };
  const term = (): Node => {
    let node = factor();
    while (peek() === '*' || peek() === '/') node = { t: 'bin', op: take() as '*' | '/', a: node, b: factor() };
    return node;
  };
  const factor = (): Node => enter<Node>(() => {
    const token = take();
    if (token === undefined) throw new FormulaError('The formula is incomplete');
    if (token === '-') return { t: 'neg', a: factor() };
    if (token === '(') {
      const inner = expression();
      expect(')');
      return inner;
    }
    if (/^\d/.test(token)) return { t: 'num', v: Number(token) };
    if (!/^[a-z]/.test(token)) throw new FormulaError(`Unexpected "${token}"`);
    if (peek() !== '(') {
      variables.add(token);
      return { t: 'var', name: token };
    }
    if (!(FORMULA_FUNCTIONS as readonly string[]).includes(token)) throw new FormulaError(`Unknown function "${token}"`);
    take();
    const args = [expression()];
    while (peek() === ',') { take(); args.push(expression()); }
    expect(')');
    const needed = token === 'abs' || token === 'sqrt' ? 1 : token === 'round' ? 2 : null;
    if (needed !== null && args.length !== needed) throw new FormulaError(`${token}() takes ${needed} value(s)`);
    if (token === 'round' && !(args[1].t === 'num' && Number.isInteger(args[1].v) && args[1].v <= 6)) {
      throw new FormulaError('The second value of round() is a whole number from 0 to 6');
    }
    return { t: 'call', fn: token, args };
  });

  if (!tokens.length) throw new FormulaError('The formula is empty');
  const root = expression();
  if (position < tokens.length) throw new FormulaError(`Unexpected "${tokens[position]}"`);
  return { root, variables: [...variables] };
}

/** Every variable must be present. A result that is not a finite number is an error. */
export function runFormula(formula: Formula, values: ReadonlyMap<string, number>): number {
  const walk = (node: Node): number => {
    switch (node.t) {
      case 'num': return node.v;
      case 'var': {
        const v = values.get(node.name);
        if (v === undefined) throw new FormulaError(`No value for ${node.name}`);
        return v;
      }
      case 'neg': return -walk(node.a);
      case 'bin': {
        const a = walk(node.a);
        const b = walk(node.b);
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (b === 0) throw new FormulaError('Division by zero');
        return a / b;
      }
      case 'call': {
        const args = node.args.map(walk);
        if (node.fn === 'abs') return Math.abs(args[0]);
        if (node.fn === 'sqrt') return Math.sqrt(args[0]);
        if (node.fn === 'round') return roundTo(args[0], args[1]);
        if (node.fn === 'min') return Math.min(...args);
        if (node.fn === 'max') return Math.max(...args);
        return args.reduce((s, x) => s + x, 0) / args.length;
      }
    }
  };
  const result = walk(formula.root);
  if (!Number.isFinite(result)) throw new FormulaError('The result is not a number');
  return result;
}
