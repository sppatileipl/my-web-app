import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FormulaError, parseFormula, roundTo, runFormula } from '../src/modules/testmaster/formula';
import * as e from '../src/modules/testmaster/evaluation';

const run = (source: string, values: Record<string, number> = {}) => runFormula(parseFormula(source), new Map(Object.entries(values)));
const p = (key: string, over: Partial<e.ParameterDef> = {}): e.ParameterDef => ({
  key, name: key, kind: 'NUMERIC', scope: 'ROW', min: null, max: null, nominal: null, decimals: null, formula: null,
  required: true, ...over,
});
const rows = (...list: Record<string, string>[]) => list.map((r, i) => ({
  label: String(i + 1), values: Object.fromEntries(Object.entries(r).map(([k, value]) => [k, { value }])),
}));

test('formula arithmetic, precedence and functions', () => {
  assert.equal(run('2 + 3 * 4'), 14);
  assert.equal(run('(2 + 3) * -4'), -20);
  assert.equal(run('10 - 2 - 3'), 5);
  assert.equal(run('avg(a, b, 6)', { a: 2, b: 4 }), 4);
  assert.equal(run('max(a, 1) + min(a, 1) + abs(-a) + sqrt(a)', { a: 4 }), 11);
  assert.equal(run('round(a / 3, 2)', { a: 10 }), 3.33);
  assert.equal(roundTo(1.005, 2), 1.01);
  assert.equal(roundTo(-2.5, 0), -3);
});

test('formula text is never executed as code', () => {
  for (const bad of ['process.exit()', 'a; b', 'constructor("x")()', '__proto__', 'a ** 2', '1e5', 'eval(1)', '"x"', 'a =b', '', '1 +', '(1', 'round(a, b)', 'abs(1,2)']) {
    assert.throws(() => parseFormula(bad), FormulaError, bad);
  }
  assert.throws(() => run('constructor'), /No value/);
  assert.throws(() => run('1 / (a - a)', { a: 3 }), /Division by zero/);
  assert.throws(() => run('sqrt(0 - 1)'), /not a number/);
  assert.throws(() => parseFormula(`${'('.repeat(40)}1${')'.repeat(40)}`), /nested/);
  assert.throws(() => parseFormula('1+'.repeat(200) + '1'), /too long/);
});

test('number input allows bounds and refuses words', () => {
  assert.deepEqual(e.parseNumberInput(' >100 '), { qualifier: '>', number: 100 });
  assert.deepEqual(e.parseNumberInput('< 0.01'), { qualifier: '<', number: 0.01 });
  assert.deepEqual(e.parseNumberInput('-25'), { qualifier: null, number: -25 });
  for (const bad of ['', 'Pass', '1,5', '1e3', '>=1', '12 mm', '>', 'Infinity', '9999999999999']) {
    assert.equal(e.parseNumberInput(bad), null, bad);
  }
});

test('limits are inclusive and a bound is judged only when it settles the question', () => {
  const j = (v: number, q: '>' | '<' | null, min: number | null, max: number | null) => e.judgeNumber(v, q, { min, max });
  assert.equal(j(250, null, 250, 400), 'PASS');
  assert.equal(j(400.1, null, 250, 400), 'FAIL');
  assert.equal(j(5, null, null, null), 'NA');
  assert.equal(j(100, '>', 100, null), 'PASS');
  assert.equal(j(50, '>', 100, null), 'OBSERVATION');
  assert.equal(j(100, '>', null, 100), 'FAIL');
  assert.equal(j(100, '>', 10, 500), 'OBSERVATION');
  assert.equal(j(0.01, '<', null, 0.05), 'PASS');
  assert.equal(j(0.1, '<', null, 0.05), 'OBSERVATION');
  assert.equal(j(0.05, '<', 0.05, null), 'FAIL');
});

test('verdict priority', () => {
  assert.equal(e.combineVerdicts(['PASS', 'FAIL', 'OBSERVATION']), 'FAIL');
  assert.equal(e.combineVerdicts(['PASS', 'OBSERVATION', 'NA']), 'OBSERVATION');
  assert.equal(e.combineVerdicts(['NA', 'PASS']), 'PASS');
  assert.equal(e.combineVerdicts(['NA', null]), 'NA');
  assert.equal(e.combineVerdicts([null]), null);
});

test('switch table: readings with limits and a >100 reading', () => {
  const defs = [p('contact', { max: 100 }), p('insulation', { min: 100 }), p('force', { min: 250, max: 400, nominal: 300 })];
  const r = e.evaluate(defs, { common: {}, rows: rows(
    { contact: '2.371', insulation: '>100', force: '290' }, { contact: '2.660', insulation: '>100', force: '300' }) });
  assert.equal(r.verdict, 'PASS');
  assert.equal(r.rows[0].values.insulation.verdict, 'PASS');
  const force = r.stats.find((s) => s.key === 'force')!;
  assert.deepEqual([force.average, force.minimum, force.maximum, force.deviation], [295, 290, 300, -5]);
  assert.equal(force.deviationPercent, -1.6667);
  // Bounds are left out of the statistics.
  assert.equal(r.stats.find((s) => s.key === 'insulation'), undefined);
});

test('temperature rise: net value is the total minus a common ambient', () => {
  const defs = [p('ambient', { scope: 'COMMON' }), p('total', {}),
    p('rise', { kind: 'CALCULATED', formula: 'total - ambient', max: 50, decimals: 2 })];
  const r = e.evaluate(defs, { common: { ambient: { value: '25.70' } }, rows: rows({ total: '49.69' }, { total: '50.36' }) });
  assert.deepEqual(r.rows.map((x) => x.values.rise.display), ['23.99', '24.66']);
  assert.equal(r.stats.find((s) => s.key === 'rise')!.maximum, 24.66);
  assert.equal(r.verdict, 'PASS');
});

test('conductor resistance corrected to 20 degrees C', () => {
  const defs = [p('ambient', { scope: 'COMMON' }), p('measured'),
    p('r20', { kind: 'CALCULATED', formula: 'measured / (1 + 0.00393 * (ambient - 20))', max: 760, decimals: 2 })];
  const at = (measured: string) => e.evaluate(defs, { common: { ambient: { value: '27' } }, rows: rows({ measured }) });
  assert.equal(at('760').rows[0].values.r20.display, '739.65');
  assert.equal(at('781').verdict, 'FAIL');
});

test('the rounded figure is the one judged', () => {
  const defs = [p('a'), p('b', { kind: 'CALCULATED', formula: 'a * 1', max: 760, decimals: 2 })];
  assert.equal(e.evaluate(defs, { common: {}, rows: rows({ a: '760.004' }) }).rows[0].values.b.verdict, 'PASS');
  assert.equal(e.evaluate(defs, { common: {}, rows: rows({ a: '760.006' }) }).rows[0].values.b.verdict, 'FAIL');
});

test('one failed log entry fails the whole test, even when other cells are empty', () => {
  const defs = [p('cycles'), p('continuity', { kind: 'PASS_FAIL' })];
  const r = e.evaluate(defs, { common: {}, rows: [
    { label: 'Initial', values: { cycles: { value: '0' }, continuity: { verdict: 'PASS' } } },
    { label: '2', values: { continuity: { verdict: 'FAIL' } } },
  ] });
  assert.equal(r.verdict, 'FAIL');
  assert.equal(r.complete, false);
  assert.deepEqual(r.missing, [{ row: '2', key: 'cycles' }]);
});

test('an incomplete test never shows PASS', () => {
  const defs = [p('a', { max: 10 }), p('note', { kind: 'OBSERVATION' })];
  const r = e.evaluate(defs, { common: {}, rows: [{ label: '1', values: { a: { value: '5' }, note: { value: 'seen' } } }] });
  assert.equal(r.complete, false);
  assert.equal(r.verdict, null);
  assert.equal(r.rows[0].verdict, null);
  assert.equal(e.evaluate(defs, { common: {}, rows: [] }).complete, false);
});

test('entered verdicts cannot override a numeric limit', () => {
  const r = e.evaluate([p('a', { max: 10 })], { common: {}, rows: [{ label: '1', values: { a: { value: '11', verdict: 'PASS' } } }] });
  assert.equal(r.verdict, 'FAIL');
});

test('problems are reported, not hidden', () => {
  const defs = [p('a'), p('b', { kind: 'CALCULATED', formula: '100 / a' })];
  assert.match(e.evaluate(defs, { common: {}, rows: rows({ a: '0' }) }).problems[0].message, /Division/);
  assert.match(e.evaluate(defs, { common: {}, rows: rows({ a: '>5' }) }).problems[0].message, /bound/);
  const word = e.evaluate(defs, { common: {}, rows: rows({ a: 'ok' }) });
  assert.equal(word.verdict, null);
  assert.equal(word.problems[0].key, 'a');
});

test('template parameter rules', () => {
  const fields = (list: e.ParameterDef[]) => e.checkParameters(list).map((i) => i.field);
  assert.deepEqual(fields([p('a'), p('b', { kind: 'CALCULATED', formula: 'a * 2' })]), []);
  assert.deepEqual(fields([p('b', { kind: 'CALCULATED', formula: 'a * 2' }), p('a')]), ['formula']);
  assert.deepEqual(fields([p('a'), p('a')]), ['key']);
  assert.deepEqual(fields([p('a', { min: 5, max: 1 })]), ['max']);
  assert.deepEqual(fields([p('a', { kind: 'TEXT', max: 1 })]), ['min']);
  assert.deepEqual(fields([p('a'), p('c', { kind: 'CALCULATED', scope: 'COMMON', formula: 'a' })]), ['formula']);
  assert.deepEqual(fields([p('a', { kind: 'PASS_FAIL' }), p('c', { kind: 'CALCULATED', formula: 'a' })]), ['formula']);
  assert.deepEqual(fields([p('c', { kind: 'CALCULATED', formula: 'c + 1' })]), ['formula']);
});

test('a reading on a pass or fail item is kept but does not decide the verdict', () => {
  const defs = [p('hv', { kind: 'PASS_FAIL' })];
  const run = (entry: { value?: string; verdict?: 'PASS' | null }) =>
    e.evaluate(defs, { common: {}, rows: [{ label: '1', values: { hv: entry } }] });
  const judged = run({ value: '1500 V, 60 s', verdict: 'PASS' });
  assert.equal(judged.rows[0].values.hv.display, '1500 V, 60 s');
  assert.equal(judged.verdict, 'PASS');
  const notJudged = run({ value: '1500 V, 60 s' });
  assert.equal(notJudged.complete, false);
  assert.equal(notJudged.verdict, null);
});
