import { CsvImport, CsvImportConfig, ImportRow } from '../components/CsvImport';

interface Row extends ImportRow { body: string; title: string; edition: string }

const CONFIG: CsvImportConfig<Row> = {
  endpoint: '/test-standards',
  title: 'importStandards',
  back: { to: '/test-master?tab=test-standards', label: 'standards' },
  templateName: 'standard-import-template.csv',
  /** Must match the headings accepted by the backend (standard-import.rules.ts). */
  templateColumns: ['standard_number', 'body', 'title', 'edition', 'customer_code', 'status'],
  hints: ['standardHintColumns', 'standardHintBody', 'standardHintRepeat', 'standardHintSafe'],
  keepLabel: 'standardKeep',
  updateLabel: 'standardOverwrite',
  recordsLabel: 'standards',
  combinedLabel: 'standardCombined',
  nameFromCodeLabel: 'standardTitleFromNumber',
  columns: [
    { label: 'standardNumber', mono: true, value: (r) => r.code },
    { label: 'standardBody', value: (r) => r.body },
    { label: 'title', value: (r) => r.title },
    { label: 'edition', value: (r) => r.edition },
  ],
  stale: ['test-standards', 'master-options'],
};

export function StandardImportPage() {
  return <CsvImport config={CONFIG} />;
}
