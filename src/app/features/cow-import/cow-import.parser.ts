import { CowIntakePayload, TRAIT_CODES } from '../cow-intake/cow-intake.service';
import { parseCellCount, sccToScs } from '../cow-intake/somatic-cells';
import {
  HEADER_LOOKUP,
  IMPORT_COLUMNS,
  ImportColumn,
  normalizeHeader,
  PEDIGREE_COLUMNS,
  resolveOption,
} from './cow-import.format';

export type CellValue = string | number | boolean | Date | null | undefined;

/** A problem found in the file. `row` is the 1-based spreadsheet row (header = row 1); 0 = whole file. */
export interface ImportIssue {
  row: number;
  column: string | null;
  /** Transloco key under cowImport.error.* */
  code: ImportErrorCode;
  params?: Record<string, string | number>;
}

export type ImportErrorCode =
  | 'emptyFile'
  | 'missingIdentifierColumn'
  | 'duplicateColumn'
  | 'required'
  | 'notANumber'
  | 'notAnInteger'
  | 'outOfRange'
  | 'invalidDate'
  | 'invalidOption'
  | 'duplicateIdentifier'
  | 'statusRequired';

export interface ImportRow {
  row: number;
  identifier: string;
  payload: CowIntakePayload | null;
  issues: ImportIssue[];
}

export interface ImportParseResult {
  /** File-level problems (no usable header, etc). When non-empty, `rows` is empty. */
  fileIssues: ImportIssue[];
  /** Recognized columns, canonical keys, in file order. */
  recognizedColumns: string[];
  /** Header cells that matched no known column (ignored, shown as a warning). */
  ignoredColumns: string[];
  rows: ImportRow[];
}

/**
 * Decodes a CSV file's bytes. Excel's default "CSV (comma delimited)" on Windows is saved as
 * Windows-1252, not UTF-8, so accented headers would be garbled if we assumed UTF-8.
 */
export function decodeCsv(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Minimal RFC 4180 CSV reader. Auto-detects "," vs ";" (Spanish-locale Excel saves CSV with ";")
 * from the header line, handles quoted fields with embedded delimiters/newlines/"" escapes, and
 * strips a UTF-8 BOM.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter =
    countOutsideQuotes(firstLine, ';') > countOutsideQuotes(firstLine, ',') ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function countOutsideQuotes(line: string, ch: string): number {
  let n = 0;
  let inQuotes = false;
  for (const c of line) {
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ch && !inQuotes) n++;
  }
  return n;
}

function isBlank(v: CellValue): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/** Turns a 2D array (from CSV or an XLSX sheet) into validated intake payloads. */
export function parseImportRows(data: CellValue[][]): ImportParseResult {
  const nonEmpty = data
    .map((cells, index) => ({ cells, row: index + 1 }))
    .filter(({ cells }) => cells.some((c) => !isBlank(c)));

  if (nonEmpty.length === 0) {
    return {
      fileIssues: [{ row: 0, column: null, code: 'emptyFile' }],
      recognizedColumns: [],
      ignoredColumns: [],
      rows: [],
    };
  }

  const [header, ...body] = nonEmpty;
  const columnAt: (ImportColumn | null)[] = [];
  const recognized: string[] = [];
  const ignored: string[] = [];
  const fileIssues: ImportIssue[] = [];

  header.cells.forEach((cell) => {
    const raw = isBlank(cell) ? '' : String(cell);
    const column = raw ? (HEADER_LOOKUP.get(normalizeHeader(raw)) ?? null) : null;
    if (column && recognized.includes(column.key)) {
      fileIssues.push({
        row: header.row,
        column: column.key,
        code: 'duplicateColumn',
        params: { column: raw },
      });
      columnAt.push(null);
      return;
    }
    columnAt.push(column);
    if (column) recognized.push(column.key);
    else if (raw) ignored.push(raw);
  });

  if (!recognized.includes('identifier')) {
    fileIssues.push({ row: header.row, column: 'identifier', code: 'missingIdentifierColumn' });
  }
  if (fileIssues.length > 0) {
    return { fileIssues, recognizedColumns: recognized, ignoredColumns: ignored, rows: [] };
  }

  const seen = new Map<string, number>();
  const rows = body.map(({ cells, row }) => {
    const values = new Map<string, CellValue>();
    columnAt.forEach((column, i) => {
      if (column) values.set(column.key, cells[i]);
    });
    const parsed = parseRow(row, values);

    if (parsed.identifier) {
      const key = parsed.identifier.toUpperCase();
      const firstRow = seen.get(key);
      if (firstRow !== undefined) {
        parsed.issues.push({
          row,
          column: 'identifier',
          code: 'duplicateIdentifier',
          params: { firstRow },
        });
        parsed.payload = null;
      } else {
        seen.set(key, row);
      }
    }
    return parsed;
  });

  return { fileIssues: [], recognizedColumns: recognized, ignoredColumns: ignored, rows };
}

function parseRow(row: number, values: Map<string, CellValue>): ImportRow {
  const issues: ImportIssue[] = [];
  const out: Record<string, string | number | null> = {};

  for (const column of IMPORT_COLUMNS) {
    const raw = values.get(column.key);
    if (isBlank(raw)) {
      if (column.required) issues.push({ row, column: column.key, code: 'required' });
      out[column.key] = null;
      continue;
    }
    const result = parseCell(column, raw as Exclude<CellValue, null | undefined>);
    if ('error' in result) {
      issues.push({
        row,
        column: column.key,
        code: result.error,
        params: { value: displayValue(raw), ...result.params },
      });
      out[column.key] = null;
    } else {
      out[column.key] = result.value;
    }
  }

  const identifier = (out['identifier'] as string | null) ?? '';
  // A blank status means "not recorded"; calving data without one can't be stored truthfully.
  if (
    out['reproductive_status'] === null &&
    (out['last_calving_date'] !== null || out['days_open'] !== null) &&
    !issues.some((i) => i.column === 'reproductive_status')
  ) {
    issues.push({ row, column: 'reproductive_status', code: 'statusRequired' });
  }
  if (issues.length > 0) {
    return { row, identifier, payload: null, issues };
  }

  const linearClassifications: Record<string, number> = {};
  for (const code of TRAIT_CODES) {
    // Blank trait = not classified: send nothing rather than a score nobody gave.
    const score = out[code] as number | null;
    if (score !== null) linearClassifications[code] = score;
  }

  const payload: CowIntakePayload = {
    identifier,
    registrationName: (out['registration_name'] as string | null) ?? null,
    dateOfBirth: (out['date_of_birth'] as string | null) ?? null,
    objective: ((out['objective'] as string | null) ?? 'TPI') as CowIntakePayload['objective'],
    linearClassifications,
    production: {
      lactationNumber: out['lactation_number'] as number | null,
      daysInMilk: out['days_in_milk'] as number | null,
      milkYieldKg: out['milk_yield_kg'] as number | null,
      fatPercent: out['fat_percent'] as number | null,
      proteinPercent: out['protein_percent'] as number | null,
      solidsPercent: out['solids_percent'] as number | null,
      // The count wins over a score column; both mean the same measurement.
      somaticCellScore:
        out['somatic_cell_count'] !== null
          ? sccToScs(out['somatic_cell_count'] as number)
          : (out['somatic_cell_score'] as number | null),
      measurementBasis: ((out['measurement_basis'] as string | null) ??
        'CURRENT_TEST_DAY') as CowIntakePayload['production']['measurementBasis'],
    },
    reproductiveStatus: {
      // Blank = not recorded (null), never defaulted to OPEN.
      status: out['reproductive_status'] as
        string | null as CowIntakePayload['reproductiveStatus']['status'],
      lastCalvingDate: (out['last_calving_date'] as string | null) ?? null,
      daysOpen: out['days_open'] as number | null,
    },
    healthEvents: [],
    pedigree: pedigreeOf(out),
  };
  return { row, identifier, payload, issues };
}

/** Blank pedigree cells are unknown ancestors; no ancestor at all → null. */
function pedigreeOf(out: Record<string, unknown>): CowIntakePayload['pedigree'] {
  const [sire, dam, paternal, maternal] = PEDIGREE_COLUMNS.map((key) => {
    const value = out[key] as string | null | undefined;
    return value ? value.trim().toUpperCase() : null;
  });
  if (!sire && !dam && !paternal && !maternal) return null;
  return {
    sireRegistryId: sire,
    damRegistryId: dam,
    paternalGrandsireRegistryId: paternal,
    maternalGrandsireRegistryId: maternal,
  };
}

type CellResult =
  { value: string | number } | { error: ImportErrorCode; params?: Record<string, string | number> };

function parseCell(column: ImportColumn, raw: string | number | boolean | Date): CellResult {
  switch (column.type) {
    case 'text':
      return { value: String(raw).trim() };
    case 'enum': {
      const code = resolveOption(column, String(raw));
      return code
        ? { value: code }
        : { error: 'invalidOption', params: { allowed: (column.allowed ?? []).join(', ') } };
    }
    case 'date': {
      const iso = parseDate(raw);
      return iso ? { value: iso } : { error: 'invalidDate' };
    }
    case 'cellCount': {
      const n = parseCellCount(raw);
      if (n === null) return { error: 'notAnInteger' };
      if (n < (column.min ?? 0) || n > (column.max ?? Infinity)) {
        return { error: 'outOfRange', params: { min: column.min ?? '', max: column.max ?? '' } };
      }
      return { value: n };
    }
    case 'integer':
    case 'trait':
    case 'decimal': {
      const n = parseNumber(raw);
      if (n === null) return { error: 'notANumber' };
      if (column.type !== 'decimal' && !Number.isInteger(n)) return { error: 'notAnInteger' };
      if (
        (column.min !== undefined && n < column.min) ||
        (column.max !== undefined && n > column.max)
      ) {
        return { error: 'outOfRange', params: { min: column.min ?? '', max: column.max ?? '' } };
      }
      return { value: n };
    }
  }
}

/** Accepts 3.8, "3.8" and "3,8" (decimal comma). Rejects thousands separators to stay unambiguous. */
export function parseNumber(raw: string | number | boolean | Date): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/**
 * Returns YYYY-MM-DD or null. Accepts ISO (2021-03-15), day-first slashes/dashes as used in Latin
 * America (15/03/2021, 15-03-2021) and real Date cells from XLSX. Rejects impossible dates.
 */
export function parseDate(raw: string | number | boolean | Date): string | null {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return toIso(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return toIso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) return toIso(+m[3], +m[2], +m[1]);
  return null;
}

function toIso(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day)
    return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function displayValue(v: CellValue): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}
