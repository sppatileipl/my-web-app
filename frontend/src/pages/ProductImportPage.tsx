import { CsvImport, CsvImportConfig, ImportRow } from '../components/CsvImport';

interface Row extends ImportRow { name: string; category: string }

const CONFIG: CsvImportConfig<Row> = {
  endpoint: '/products',
  title: 'importProducts',
  back: { to: '/masters', label: 'masters' },
  templateName: 'product-import-template.csv',
  /** Must match the headings accepted by the backend (product-import.rules.ts). */
  templateColumns: ['product_code', 'product_name', 'category', 'status'],
  hints: ['productHintColumns', 'productHintName', 'productHintRepeat', 'productHintSafe'],
  keepLabel: 'productKeep',
  updateLabel: 'productOverwrite',
  recordsLabel: 'products',
  combinedLabel: 'productCombined',
  nameFromCodeLabel: 'productNameFromCode',
  columns: [
    { label: 'code', mono: true, value: (r) => r.code },
    { label: 'name', value: (r) => r.name },
    { label: 'category', value: (r) => r.category },
  ],
  stale: ['products', 'product-options'],
};

export function ProductImportPage() {
  return <CsvImport config={CONFIG} />;
}
