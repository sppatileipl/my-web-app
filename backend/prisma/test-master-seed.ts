/**
 * Starting data for the test master.
 *
 * Templates are created as DRAFT on purpose. Their layouts and limits follow sample
 * reports of the laboratory, but limits differ between products and standard editions.
 * The Lab Manager must verify each one against the current standard or customer
 * specification before activating it. Clause texts are short reminders, not the
 * wording of any standard.
 */
import { ParameterDef } from '../src/modules/testmaster/evaluation';

export const SEED_TYPES: [code: string, name: string, discipline: string][] = [
  ['ELEC', 'Electrical safety and performance', 'Electrical'],
  ['ENDUR', 'Endurance and operation', 'Electrical'],
  ['THERMAL', 'Thermal and environmental', 'Environmental'],
  ['MECH', 'Mechanical', 'Mechanical'],
  ['DIM', 'Dimensional and visual', 'Mechanical'],
];

export const SEED_STANDARDS: [code: string, body: 'IEC' | 'ISO', title: string][] = [
  ['IEC 61058-1', 'IEC', 'Switches for appliances: general requirements'],
  ['IEC 60309-1', 'IEC', 'Plugs, socket-outlets and couplers for industrial purposes: general requirements'],
  ['IEC 60529', 'IEC', 'Degrees of protection provided by enclosures (IP Code)'],
  ['ISO 19642-2', 'ISO', 'Road vehicles, automotive cables: test methods'],
];

export const SEED_METHODS: [code: string, name: string, type: string, standard: string | null][] = [
  ['SW-ELEC', 'Switch electrical and operating force tests', 'ELEC', 'IEC 61058-1'],
  ['SW-ENDUR', 'Switch endurance', 'ENDUR', 'IEC 61058-1'],
  ['CBL-ELEC', 'Cable high voltage and conductor resistance', 'ELEC', 'ISO 19642-2'],
  ['CBL-HEAT', 'Cable heat shock', 'THERMAL', 'ISO 19642-2'],
  ['PWR-ELEC', 'High voltage, voltage and current checks', 'ELEC', null],
  ['ACC-TEMP', 'Accessory temperature rise', 'THERMAL', 'IEC 60309-1'],
  ['ACC-DIM', 'Creepage distances and clearances', 'DIM', 'IEC 60309-1'],
  ['ACC-CHECK', 'Accessory clause-wise verification', 'DIM', 'IEC 60309-1'],
];

type Extra = Partial<Omit<SeedParameter, 'key' | 'name' | 'kind'>>;
export interface SeedParameter extends ParameterDef { unit: string | null; clauseNo: string | null; specification: string | null }

const param = (key: string, name: string, kind: ParameterDef['kind'], extra: Extra = {}): SeedParameter => ({
  key, name, kind, scope: 'ROW', unit: null, clauseNo: null, specification: null,
  min: null, max: null, nominal: null, decimals: null, formula: null, required: true, ...extra,
});
const check = (key: string, clauseNo: string, name: string, specification: string) =>
  param(key, name, 'OBSERVATION', { clauseNo, specification });
const ambient = param('ambient', 'Ambient temperature', 'NUMERIC', { scope: 'COMMON', unit: '°C' });

export interface SeedTemplate {
  code: string; name: string; method: string; layout: 'TABLE' | 'CHECKLIST' | 'LOG';
  rowHeading: string; defaultRows: string[]; procedureText: string; parameters: SeedParameter[];
}

export const SEED_TEMPLATES: SeedTemplate[] = [
  {
    code: 'SW-ELEC', method: 'SW-ELEC', name: 'Micro switch: electrical tests and operating force', layout: 'TABLE',
    rowHeading: 'Sample No.', defaultRows: ['1', '2', '3', '4', '5'],
    procedureText: 'Contact resistance, dielectric strength, insulation resistance and operating force of each sample.',
    parameters: [
      param('contact_res', 'Contact resistance', 'NUMERIC', { unit: 'mΩ', max: 100, decimals: 3 }),
      param('dielectric', 'Dielectric strength', 'PASS_FAIL', { specification: '1.0 kV AC for 1 minute' }),
      param('insulation_res', 'Insulation resistance at 500 V DC', 'NUMERIC', { unit: 'MΩ', min: 100 }),
      param('operating_force', 'Operating force', 'NUMERIC', { unit: 'g', min: 250, max: 400, specification: 'Product specific' }),
    ],
  },
  {
    code: 'SW-ENDUR', method: 'SW-ENDUR', name: 'Endurance cycle log', layout: 'LOG',
    rowHeading: 'Check point', defaultRows: ['Initial'],
    procedureText: 'Electrical and mechanical operation for the specified number of cycles, with periodic functional checks.',
    parameters: [
      param('check_date', 'Date', 'TEXT'),
      param('cycles', 'Total number of cycles', 'NUMERIC'),
      param('contact_res', 'Contact resistance', 'NUMERIC', { unit: 'mΩ', required: false }),
      param('continuity', 'Electrical continuity', 'PASS_FAIL'),
      param('mechanical', 'Mechanical action', 'PASS_FAIL'),
      param('remarks', 'Remarks', 'TEXT', { required: false }),
    ],
  },
  {
    code: 'CBL-ELEC-2.5', method: 'CBL-ELEC', name: 'Cable 2.5 sq mm, 100 m: high voltage and conductor resistance', layout: 'TABLE',
    rowHeading: 'Wire colour', defaultRows: ['Red', 'Black', 'Green'],
    procedureText: 'High voltage test and conductor resistance of each core. Resistance is corrected to 20 °C (copper conductor).',
    parameters: [
      ambient,
      param('high_voltage', 'High voltage test', 'PASS_FAIL', { specification: '3.5 and 6.0 kV AC. Verify the duration.' }),
      param('r_measured', 'Resistance measured at ambient, for 100 m', 'NUMERIC', { unit: 'mΩ', decimals: 2 }),
      param('r_20', 'Resistance at 20 °C, for 100 m', 'CALCULATED', {
        unit: 'mΩ', decimals: 2, max: 760, formula: 'r_measured / (1 + 0.00393 * (ambient - 20))',
        specification: '2.5 sq mm: not more than 760 mΩ for 100 m. Change for another size or length.',
      }),
    ],
  },
  {
    code: 'CBL-HEAT', method: 'CBL-HEAT', name: 'Cable heat shock', layout: 'TABLE', rowHeading: 'Sample No.', defaultRows: ['1'],
    procedureText: 'Samples are kept in an oven at the specified temperature for the specified duration.',
    parameters: [
      param('temperature', 'Oven temperature', 'NUMERIC', { unit: '°C', nominal: 150, specification: 'As per product specification' }),
      param('duration', 'Duration', 'NUMERIC', { unit: 'h', min: 1 }),
      param('appearance', 'Appearance after test', 'OBSERVATION', { specification: 'No crack or any abnormality' }),
    ],
  },
  {
    code: 'PWR-HV', method: 'PWR-ELEC', name: 'High voltage withstand', layout: 'TABLE', rowHeading: 'Sample No.', defaultRows: ['1'],
    procedureText: 'Samples are subjected to the high voltage test.',
    parameters: [param('withstand', 'High voltage withstand', 'PASS_FAIL', { specification: 'Give test voltages and duration for the product' })],
  },
  {
    code: 'PWR-VI', method: 'PWR-ELEC', name: 'Phase-wise voltage and current', layout: 'TABLE',
    rowHeading: 'Phase', defaultRows: ['R Phase', 'Y Phase', 'B Phase'],
    procedureText: 'Input and output voltage and current of each phase. No limit is set: add one when the specification gives it.',
    parameters: [
      param('v_in', 'Input voltage', 'NUMERIC', { unit: 'V', decimals: 2 }),
      param('v_out', 'Output voltage', 'NUMERIC', { unit: 'V', decimals: 2 }),
      param('v_drop', 'Voltage drop', 'CALCULATED', { unit: '%', decimals: 2, formula: '(v_in - v_out) / v_in * 100' }),
      param('i_in', 'Input current', 'NUMERIC', { unit: 'A', decimals: 2 }),
      param('i_out', 'Output current', 'NUMERIC', { unit: 'A', decimals: 2 }),
    ],
  },
  {
    code: 'ACC-TEMPRISE', method: 'ACC-TEMP', name: 'Terminal temperature rise: plug and socket', layout: 'TABLE',
    rowHeading: 'Terminal', defaultRows: ['L', 'N', 'E'],
    procedureText: 'Net temperature rise is the observed temperature minus ambient. The 50 K limit is for terminals: record other parts in a separate template or add their own limit. Verify test current and duration for the rating.',
    parameters: [
      ambient,
      param('plug_observed', 'Plug: observed temperature', 'NUMERIC', { unit: '°C', decimals: 2 }),
      param('socket_observed', 'Socket: observed temperature', 'NUMERIC', { unit: '°C', decimals: 2 }),
      param('plug_rise', 'Plug: net temperature rise', 'CALCULATED', { unit: 'K', decimals: 2, max: 50, formula: 'plug_observed - ambient' }),
      param('socket_rise', 'Socket: net temperature rise', 'CALCULATED', { unit: 'K', decimals: 2, max: 50, formula: 'socket_observed - ambient' }),
    ],
  },
  {
    code: 'ACC-CREEP', method: 'ACC-DIM', name: 'Creepage distances and clearances', layout: 'TABLE', rowHeading: 'Sample No.', defaultRows: ['1'],
    procedureText: 'Minimum distances depend on the rating. Verify every limit.',
    parameters: [
      param('creep_poles', 'Creepage: live parts of different polarity', 'NUMERIC', { unit: 'mm', min: 4 }),
      param('creep_access', 'Creepage: live parts to accessible metal', 'NUMERIC', { unit: 'mm', min: 4 }),
      param('creep_earth', 'Creepage: live parts to earthing parts and screws', 'NUMERIC', { unit: 'mm', min: 4 }),
      param('clear_poles', 'Clearance: live parts of different polarity', 'NUMERIC', { unit: 'mm', min: 4 }),
      param('clear_earth', 'Clearance: live parts to earthing parts and screws', 'NUMERIC', { unit: 'mm', min: 4 }),
    ],
  },
  {
    code: 'ACC-CHECK', method: 'ACC-CHECK', name: 'Clause-wise verification of an accessory', layout: 'CHECKLIST',
    rowHeading: 'Result', defaultRows: ['Observation'],
    procedureText: 'Each clause is verified against the current edition of the standard and the observation is recorded.',
    parameters: [
      check('marking', '7', 'Marking', 'Verify required markings, legibility and durability'),
      check('shock', '9', 'Protection against electric shock', 'Verify that live parts are not accessible'),
      check('earthing', '10', 'Provision for earthing', 'Verify earthing terminal, contact and connection'),
      check('terminals', '11', 'Terminals and terminations', 'Verify conductor acceptance and mechanical security'),
      check('construction', '14', 'General construction', 'Verify finish, fixing means and prevention of wrong connection'),
    ],
  },
];
