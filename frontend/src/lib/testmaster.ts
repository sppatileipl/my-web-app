import { Key } from '../i18n/translations';

export type Kind = 'NUMERIC' | 'CALCULATED' | 'PASS_FAIL' | 'OBSERVATION' | 'TEXT';
export type Scope = 'ROW' | 'COMMON';
export type Verdict = 'PASS' | 'FAIL' | 'OBSERVATION' | 'NA';
export type Layout = 'TABLE' | 'CHECKLIST' | 'LOG';

export interface Parameter {
  key: string; name: string; clauseNo: string | null; specification: string | null; condition: string | null; kind: Kind; scope: Scope;
  unit: string | null; decimals: number | null; min: number | null; max: number | null; nominal: number | null;
  formula: string | null; required: boolean;
}
export interface TemplateHeader {
  id: number; code: string; revision: number; name: string; layout: Layout; status: string;
  referenceStandard: string | null; updatedAt: string;
}
export type TemplateRow = TemplateHeader & { parameterCount: number };
export interface Template extends TemplateHeader {
  planDate: string | null; noOfSamples: string | null;
  preparedDesignation: string | null; approvedDesignation: string | null;
  procedureText: string | null; acceptanceCriteria: string | null; rowHeading: string; defaultRows: string[];
  version: number; createdBy: string; activatedBy: string | null; activatedAt: string | null;
  parameters: Parameter[]; revisions: { id: number; revision: number; status: string }[];
}
export interface StandardOption { id: number; code: string; name: string }

export interface Entry { value?: string; verdict?: Verdict | null }
export type Entries = Record<string, Entry>;
export interface CellResult { display: string; verdict: Verdict | null; problem: string | null }
export interface Evaluation {
  common: Record<string, CellResult>;
  rows: { label: string; verdict: Verdict | null; values: Record<string, CellResult> }[];
  stats: {
    key: string; count: number; average: number; minimum: number; maximum: number;
    deviation: number | null; deviationPercent: number | null; excluded: number;
  }[];
  verdict: Verdict | null;
  complete: boolean;
  missing: { row: string | null; key: string }[];
}

export const KIND_LABEL: Record<Kind, Key> = {
  NUMERIC: 'kindNumeric', CALCULATED: 'kindCalculated', PASS_FAIL: 'kindPassFail',
  OBSERVATION: 'kindObservation', TEXT: 'kindText',
};
export const LAYOUT_LABEL: Record<Layout, Key> = { TABLE: 'layoutTable', CHECKLIST: 'layoutChecklist', LOG: 'layoutLog' };
export const TEMPLATE_STATUS_LABEL: Record<string, Key> = { DRAFT: 'tplDraft', ACTIVE: 'active', RETIRED: 'tplRetired' };
export const TEMPLATE_STATUS_STYLE: Record<string, string> = {
  DRAFT: 'bg-amber-100 text-amber-800', ACTIVE: 'bg-emerald-100 text-emerald-800', RETIRED: 'bg-slate-200 text-slate-700',
};
export const VERDICT_LABEL: Record<Verdict, Key> = {
  PASS: 'verdictPass', FAIL: 'verdictFail', OBSERVATION: 'verdictObservation', NA: 'verdictNa',
};
export const VERDICT_STYLE: Record<Verdict, string> = {
  PASS: 'bg-emerald-100 text-emerald-800', FAIL: 'bg-red-100 text-red-800',
  OBSERVATION: 'bg-amber-100 text-amber-800', NA: 'bg-slate-200 text-slate-700',
};

export const limitText = (p: Parameter) => {
  const unit = p.unit ? ` ${p.unit}` : '';
  if (p.min !== null && p.max !== null) return `${p.min} – ${p.max}${unit}`;
  if (p.min !== null) return `≥ ${p.min}${unit}`;
  if (p.max !== null) return `≤ ${p.max}${unit}`;
  return '—';
};
