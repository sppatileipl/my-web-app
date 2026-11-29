/**
 * Turns entered readings into calculated values, verdicts and statistics.
 * Pure code: used by the template try-out now and by test results in Phase 5B.
 */
import { Formula, FormulaError, parseFormula, roundTo, runFormula } from './formula';

export const PARAMETER_KINDS = ['NUMERIC', 'CALCULATED', 'PASS_FAIL', 'OBSERVATION', 'TEXT'] as const;
export const PARAMETER_SCOPES = ['ROW', 'COMMON'] as const;
export const VERDICTS = ['PASS', 'FAIL', 'OBSERVATION', 'NA'] as const;
export type ParameterKind = (typeof PARAMETER_KINDS)[number];
export type ParameterScope = (typeof PARAMETER_SCOPES)[number];
export type Verdict = (typeof VERDICTS)[number];

export interface Limits { min: number | null; max: number | null }

export interface ParameterDef extends Limits {
  key: string;
  name: string;
  kind: ParameterKind;
  /** ROW: one value per sample, phase or log entry. COMMON: one value for the whole test. */
  scope: ParameterScope;
  nominal: number | null;
  decimals: number | null;
  formula: string | null;
  required: boolean;
}

export interface Entry { value?: string | null; verdict?: Verdict | null }
export interface EvaluationInput {
  common: Record<string, Entry>;
  rows: { label: string; values: Record<string, Entry> }[];
}

export interface CellResult {
  /** What to show and print. */
  display: string;
  number: number | null;
  /** ">" or "<" when the instrument only gave a bound, for example >100. */
  qualifier: '>' | '<' | null;
  verdict: Verdict | null;
  /** Why the cell could not be judged or calculated. */
  problem: string | null;
}

export interface ParameterStats {
  key: string; count: number; average: number; minimum: number; maximum: number;
  deviation: number | null; deviationPercent: number | null;
  /** Readings such as >100 cannot be averaged and are not in the figures above. */
  excluded: number;
}

export interface Evaluation {
  common: Record<string, CellResult>;
  rows: { label: string; verdict: Verdict | null; values: Record<string, CellResult> }[];
  stats: ParameterStats[];
  verdict: Verdict | null;
  complete: boolean;
  /** Required cells that have no value or no verdict yet. */
  missing: { row: string | null; key: string }[];
  problems: { row: string | null; key: string; message: string }[];
}

const NUMBER_INPUT = /^([<>])?\s*([-+]?(?:\d+(?:\.\d+)?|\.\d+))$/;
export const MAX_MAGNITUDE = 1e12;

export function parseNumberInput(raw: string): { qualifier: '>' | '<' | null; number: number } | null {
  const m = raw.trim().match(NUMBER_INPUT);
  if (!m) return null;
  const number = Number(m[2]);
  if (!Number.isFinite(number) || Math.abs(number) >= MAX_MAGNITUDE) return null;
  return { qualifier: (m[1] as '>' | '<' | undefined) ?? null, number };
}

/** Limits are inclusive: a reading equal to a limit passes. */
export function judgeNumber(number: number, qualifier: '>' | '<' | null, { min, max }: Limits): Verdict {
  if (min === null && max === null) return 'NA';
  if (qualifier === '>') {
    if (max !== null) return number >= max ? 'FAIL' : 'OBSERVATION';
    return number >= min! ? 'PASS' : 'OBSERVATION';
  }
  if (qualifier === '<') {
    if (min !== null) return number <= min ? 'FAIL' : 'OBSERVATION';
    return number <= max! ? 'PASS' : 'OBSERVATION';
  }
  return (min !== null && number < min) || (max !== null && number > max) ? 'FAIL' : 'PASS';
}

/** FAIL outweighs OBSERVATION, which outweighs PASS. NA counts only when nothing else exists. */
export function combineVerdicts(verdicts: (Verdict | null)[]): Verdict | null {
  for (const v of ['FAIL', 'OBSERVATION', 'PASS', 'NA'] as const) if (verdicts.includes(v)) return v;
  return null;
}

const empty = (): CellResult => ({ display: '', number: null, qualifier: null, verdict: null, problem: null });

function entered(def: ParameterDef, entry: Entry | undefined): CellResult {
  const text = entry?.value?.trim() ?? '';
  const cell: CellResult = { ...empty(), display: text };
  if (def.kind === 'NUMERIC') {
    if (!text) return cell;
    const parsed = parseNumberInput(text);
    if (!parsed) return { ...cell, problem: 'Enter a number, or a bound such as >100 or <0.01' };
    return { ...cell, number: parsed.number, qualifier: parsed.qualifier, verdict: judgeNumber(parsed.number, parsed.qualifier, def) };
  }
  if (def.kind === 'TEXT') return { ...cell, verdict: text ? 'NA' : null };
  // PASS_FAIL and OBSERVATION: the person who tests decides.
  return { ...cell, verdict: entry?.verdict ?? null };
}

function calculated(def: ParameterDef, formula: Formula, numbers: Map<string, CellResult>): CellResult {
  const values = new Map<string, number>();
  for (const name of formula.variables) {
    const source = numbers.get(name);
    if (source?.qualifier) return { ...empty(), problem: `Cannot calculate: ${name} is only a bound (${source.display})` };
    if (!source || source.number === null) return empty();
    values.set(name, source.number);
  }
  try {
    const raw = runFormula(formula, values);
    if (Math.abs(raw) >= MAX_MAGNITUDE) return { ...empty(), problem: 'The result is too large' };
    // The figure that is shown and printed is the figure that is judged.
    const number = roundTo(raw, def.decimals ?? 6);
    const display = def.decimals === null ? String(number) : number.toFixed(def.decimals);
    return { display, number, qualifier: null, verdict: judgeNumber(number, null, def), problem: null };
  } catch (e) {
    if (e instanceof FormulaError) return { ...empty(), problem: e.message };
    throw e;
  }
}

/**
 * Parameters are processed in order, so a formula can only use parameters listed before
 * it. This rules out circular formulas.
 */
export function evaluate(parameters: ParameterDef[], input: EvaluationInput): Evaluation {
  const formulas = new Map(parameters.filter((p) => p.kind === 'CALCULATED').map((p) => [p.key, parseFormula(p.formula ?? '')]));
  const missing: Evaluation['missing'] = [];
  const problems: Evaluation['problems'] = [];

  const run = (scope: ParameterScope, row: string | null, values: Record<string, Entry>, base: Map<string, CellResult>) => {
    const known = new Map(base);
    const out: Record<string, CellResult> = {};
    for (const def of parameters.filter((p) => p.scope === scope)) {
      const cell = def.kind === 'CALCULATED'
        ? calculated(def, formulas.get(def.key)!, known)
        : entered(def, Object.prototype.hasOwnProperty.call(values, def.key) ? values[def.key] : undefined);
      known.set(def.key, cell);
      out[def.key] = cell;
      if (cell.problem) problems.push({ row, key: def.key, message: cell.problem });
      // OBSERVATION needs a verdict; its text may explain it.
      const filled = def.kind === 'PASS_FAIL' || def.kind === 'OBSERVATION' ? cell.verdict !== null : cell.display !== '';
      if (def.required && !filled && !cell.problem) missing.push({ row, key: def.key });
    }
    return { out, known };
  };

  const common = run('COMMON', null, input.common, new Map());
  const rows = input.rows.map((r) => {
    const before = missing.length + problems.length;
    const { out } = run('ROW', r.label, r.values, common.known);
    const verdict = combineVerdicts(Object.values(out).map((c) => c.verdict));
    // Like the whole test, a row shows only a failure until it is complete.
    const rowComplete = missing.length + problems.length === before;
    return { label: r.label, values: out, verdict: verdict === 'FAIL' || rowComplete ? verdict : null };
  });

  const stats: ParameterStats[] = [];
  for (const def of parameters) {
    if (def.scope !== 'ROW' || (def.kind !== 'NUMERIC' && def.kind !== 'CALCULATED')) continue;
    const cells = rows.map((r) => r.values[def.key]).filter((c) => c.number !== null);
    const exact = cells.filter((c) => !c.qualifier).map((c) => c.number!);
    if (!exact.length) continue;
    const average = exact.reduce((s, x) => s + x, 0) / exact.length;
    const deviation = def.nominal === null ? null : average - def.nominal;
    stats.push({
      key: def.key, count: exact.length, excluded: cells.length - exact.length,
      average: roundTo(average, 6), minimum: Math.min(...exact), maximum: Math.max(...exact),
      deviation: deviation === null ? null : roundTo(deviation, 6),
      deviationPercent: deviation === null || !def.nominal ? null : roundTo((deviation / Math.abs(def.nominal)) * 100, 4),
    });
  }

  const hasRowParameters = parameters.some((p) => p.scope === 'ROW');
  const complete = !missing.length && !problems.length && (!hasRowParameters || rows.length > 0);
  const cells = [...Object.values(common.out), ...rows.flatMap((r) => Object.values(r.values))];
  const overall = combineVerdicts(cells.map((c) => c.verdict));
  return {
    common: common.out, rows, stats, complete, missing, problems,
    // A failure is already certain; any other result waits until everything is entered.
    verdict: overall === 'FAIL' || complete ? overall : null,
  };
}

/** Rules a template must satisfy before it can be saved. Returns messages per parameter. */
export function checkParameters(parameters: ParameterDef[]): { index: number; field: string; message: string }[] {
  const issues: { index: number; field: string; message: string }[] = [];
  const earlier = new Map<string, ParameterDef>();
  parameters.forEach((p, index) => {
    const add = (field: string, message: string) => issues.push({ index, field, message });
    const numeric = p.kind === 'NUMERIC' || p.kind === 'CALCULATED';
    if (earlier.has(p.key)) add('key', 'This key is used twice');
    if (!numeric && (p.min !== null || p.max !== null || p.nominal !== null)) add('min', 'Only numeric parameters have limits');
    if (p.min !== null && p.max !== null && p.min > p.max) add('max', 'The maximum is below the minimum');
    if (p.kind !== 'CALCULATED') {
      if (p.formula) add('formula', 'Only calculated parameters have a formula');
    } else if (!p.formula) {
      add('formula', 'Enter the formula');
    } else {
      try {
        const formula = parseFormula(p.formula);
        if (!formula.variables.length) add('formula', 'The formula uses no parameter');
        for (const name of formula.variables) {
          const source = earlier.get(name);
          if (!source) add('formula', `"${name}" must be a parameter listed above this one`);
          else if (source.kind !== 'NUMERIC' && source.kind !== 'CALCULATED') add('formula', `"${name}" is not numeric`);
          else if (p.scope === 'COMMON' && source.scope !== 'COMMON') add('formula', `A common value cannot use the per-row value "${name}"`);
        }
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
        add('formula', e.message);
      }
    }
    earlier.set(p.key, p);
  });
  return issues;
}
