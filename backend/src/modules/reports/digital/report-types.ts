/** Everything a digital report prints. Plain JSON, so it can be fingerprinted and kept with the revision. */
import { ReportTexts } from '../../settings/settings.policy';
import { CellResult, ParameterStats } from '../../testmaster/evaluation';

export interface ReportParameter {
  key: string; name: string; clauseNo: string | null; specification: string | null; kind: string;
  scope: string; unit: string | null; min: number | null; max: number | null;
}

export interface ReportJobData {
  jobNumber: string; testName: string; templateCode: string; templateRevision: number; layout: string;
  rowHeading: string; method: string; standard: string | null; discipline: string; engineerName: string;
  startedOn: string | null; endedOn: string | null; testMinutes: number; acceptanceCriteria: string | null;
  verdict: string | null; remarks: string | null; calibrationLapsed: boolean; parameters: ReportParameter[];
  common: Record<string, CellResult>;
  rows: { label: string; verdict: string | null; values: Record<string, CellResult> }[];
  stats: ParameterStats[];
  logs: { date: string; counter: number | null; condition: string; remarks: string }[];
  photos: { id: number; name: string; sha256: string; sizeBytes: number }[];
}

export interface ReportMachineData {
  equipmentCode: string; name: string; make: string; model: string; serialNumber: string;
  certificateNumber: string | null; calibrationDueDate: string | null;
}

export interface ReportData {
  /** Present only for the NABL layout, so that the data of earlier internal reports stays the same. */
  printFormat?: 'NABL';
  reportNumber: string; labReference: string | null; ulrNumber: string | null; title: string; reportDate: string;
  conclusion: string | null; statement: string; remarks: string | null;
  customerDetails: string; requestNumber: string; projectName: string;
  productCode: string; productGroup: string | null; productName: string; sampleCode: string;
  sampleDescription: string; batchNumber: string | null; serialNumbers: string | null; quantity: string;
  receivedOn: string; specification: string | null; environment: string | null; engineerName: string;
  jobs: ReportJobData[];
  equipment: ReportMachineData[];
}

/**
 * What is kept with a generated revision: the data, and the report texts printed on it, so that the issued
 * PDF shows the texts that were reviewed. Revisions made before Phase 10 have no texts.
 */
export type ReportSnapshot = ReportData & { texts?: ReportTexts };
