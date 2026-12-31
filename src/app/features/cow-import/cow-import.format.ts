import { TRAIT_CODES } from '../cow-intake/cow-intake.service';
import { SCC_MAX, SCC_MIN } from '../cow-intake/somatic-cells';

/**
 * Bulk cow import file format (CSV or XLSX). One row per cow, first row is the header.
 * Header names are matched case-insensitively, ignoring spaces/accents/dashes, and every column
 * also accepts a Spanish alias so files exported from a Spanish-language herd system work as-is.
 * Column order does not matter and unknown columns are ignored.
 *
 * Health events are one-to-many per cow, so they are not part of this flat format — record them
 * from the manual intake screen.
 *
 * The full human-readable spec lives in docs/cow-import-format.md; keep both in sync.
 */
export type ImportColumnType =
  'text' | 'date' | 'integer' | 'decimal' | 'enum' | 'trait' | 'cellCount';

export interface ImportColumn {
  /** Canonical header written in the downloadable template. */
  key: string;
  /** Extra accepted header names (Spanish). */
  aliases: string[];
  type: ImportColumnType;
  required?: boolean;
  min?: number;
  max?: number;
  allowed?: readonly string[];
  /** Example value used in the template's sample row. */
  example: string | number;
  /** Still read from files, but left out of the downloadable template. */
  legacy?: boolean;
}

export const OBJECTIVE_CODES = ['TPI', 'FERTILITY', 'HEALTH', 'MILK', 'SHOW'] as const;
export const MEASUREMENT_BASIS_CODES = [
  'CURRENT_TEST_DAY',
  'LACTATION_AVERAGE',
  'MATURE_EQUIVALENT_305D',
] as const;
export const REPRODUCTIVE_STATUS_CODES = ['OPEN', 'BRED', 'PREGNANT', 'DRY', 'FRESH'] as const;

export type TemplateLang = 'en' | 'es';

/**
 * Spanish value for each option code. The Spanish template writes these, and the parser accepts
 * either the code or its Spanish value (case/accent-insensitive), so a file in either language
 * imports. What is sent to the API is always the canonical code.
 */
export const OPTION_LABELS_ES: Record<string, string> = {
  TPI: 'TPI',
  FERTILITY: 'FERTILIDAD',
  HEALTH: 'SALUD',
  MILK: 'LECHE',
  SHOW: 'EXPOSICION',
  CURRENT_TEST_DAY: 'CONTROL_ACTUAL',
  LACTATION_AVERAGE: 'PROMEDIO_LACTANCIA',
  MATURE_EQUIVALENT_305D: 'EQUIVALENTE_ADULTO_305D',
  OPEN: 'VACIA',
  BRED: 'SERVIDA',
  PREGNANT: 'PREÑADA',
  DRY: 'SECA',
  FRESH: 'FRESCA',
};

/** Normalizes an option value for matching: upper case, no accents, spaces/dashes → "_". */
export function normalizeOption(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

/** Canonical code for a value written as the code or as its Spanish label; null if neither. */
export function resolveOption(column: ImportColumn, raw: string): string | null {
  const value = normalizeOption(raw);
  for (const code of column.allowed ?? []) {
    if (value === code || value === normalizeOption(OPTION_LABELS_ES[code] ?? code)) return code;
  }
  return null;
}

export function optionLabel(code: string, lang: TemplateLang): string {
  return lang === 'es' ? (OPTION_LABELS_ES[code] ?? code) : code;
}

/** Header written in the template / shown in the UI for a language (Spanish = first alias). */
export function columnHeader(column: ImportColumn, lang: TemplateLang): string {
  return lang === 'es' ? (column.aliases[0] ?? column.key) : column.key;
}

const TRAIT_ALIASES: Record<string, string[]> = {
  STATURE: ['estatura'],
  CHEST_WIDTH: ['ancho_pecho', 'ancho_de_pecho'],
  BODY_DEPTH: ['profundidad_corporal'],
  RUMP_ANGLE: ['angulo_grupa'],
  RIB_STRUCTURE: ['estructura_costillas', 'angulosidad'],
  FOOT_ANGLE: ['angulo_pezuna'],
  REAR_LEGS_SET: ['patas_traseras_vista_lateral', 'patas_traseras'],
  LOCOMOTION: ['locomocion'],
  FORE_UDDER_ATTACHMENT: ['insercion_ubre_anterior'],
  UDDER_DEPTH: ['profundidad_ubre'],
  REAR_UDDER_HEIGHT: ['altura_ubre_posterior'],
  TEAT_LENGTH: ['largo_pezones', 'longitud_pezones'],
  BODY_CONDITION_SCORE: ['condicion_corporal', 'cc'],
};

const TRAIT_EXAMPLES: Record<string, number> = {
  STATURE: 6,
  CHEST_WIDTH: 5,
  BODY_DEPTH: 6,
  RUMP_ANGLE: 5,
  RIB_STRUCTURE: 7,
  FOOT_ANGLE: 6,
  REAR_LEGS_SET: 5,
  LOCOMOTION: 7,
  FORE_UDDER_ATTACHMENT: 7,
  UDDER_DEPTH: 6,
  REAR_UDDER_HEIGHT: 7,
  TEAT_LENGTH: 5,
  BODY_CONDITION_SCORE: 5,
};

export const IMPORT_COLUMNS: ImportColumn[] = [
  {
    key: 'identifier',
    aliases: ['identificacion', 'id', 'arete', 'ear_tag'],
    type: 'text',
    required: true,
    example: 'CO 000123',
  },
  {
    key: 'registration_name',
    aliases: ['nombre_registro', 'nombre'],
    type: 'text',
    example: 'Finca La Esperanza Luna',
  },
  { key: 'date_of_birth', aliases: ['fecha_nacimiento'], type: 'date', example: '2021-03-15' },
  {
    key: 'objective',
    aliases: ['objetivo'],
    type: 'enum',
    allowed: OBJECTIVE_CODES,
    example: 'TPI',
  },
  ...TRAIT_CODES.map((code): ImportColumn => ({
    key: code,
    aliases: TRAIT_ALIASES[code] ?? [],
    type: 'trait',
    min: 1,
    max: 9,
    example: TRAIT_EXAMPLES[code] ?? 5,
  })),
  {
    key: 'lactation_number',
    aliases: ['numero_lactancia', 'lactancia'],
    type: 'integer',
    min: 1,
    max: 20,
    example: 2,
  },
  {
    key: 'days_in_milk',
    aliases: ['dias_en_leche', 'del'],
    type: 'integer',
    min: 0,
    max: 1000,
    example: 120,
  },
  {
    key: 'milk_yield_kg',
    aliases: ['produccion_leche_kg', 'leche_kg'],
    type: 'decimal',
    min: 0,
    max: 100000,
    example: 32.5,
  },
  {
    key: 'fat_percent',
    aliases: ['grasa_pct', 'grasa'],
    type: 'decimal',
    min: 0,
    max: 100,
    example: 3.8,
  },
  {
    key: 'protein_percent',
    aliases: ['proteina_pct', 'proteina'],
    type: 'decimal',
    min: 0,
    max: 100,
    example: 3.2,
  },
  {
    key: 'solids_percent',
    aliases: ['solidos_pct', 'solidos'],
    type: 'decimal',
    min: 0,
    max: 100,
    example: 12.4,
  },
  {
    // As the farm records it (cells/mL); the parser converts it to the score (SCS).
    key: 'somatic_cell_count',
    aliases: ['recuento_celulas_somaticas', 'rcs', 'scc'],
    type: 'cellCount',
    min: SCC_MIN,
    max: SCC_MAX,
    example: 125000,
  },
  {
    // Older files that already carry the score. Ignored when the count is present.
    key: 'somatic_cell_score',
    aliases: ['puntaje_celulas_somaticas', 'scs'],
    type: 'decimal',
    min: 0,
    max: 10,
    example: 3.32,
    legacy: true,
  },
  {
    key: 'measurement_basis',
    aliases: ['base_medicion'],
    type: 'enum',
    allowed: MEASUREMENT_BASIS_CODES,
    example: 'CURRENT_TEST_DAY',
  },
  {
    key: 'reproductive_status',
    aliases: ['estado_reproductivo'],
    type: 'enum',
    allowed: REPRODUCTIVE_STATUS_CODES,
    example: 'PREGNANT',
  },
  {
    key: 'last_calving_date',
    aliases: ['fecha_ultimo_parto'],
    type: 'date',
    example: '2024-08-10',
  },
  { key: 'days_open', aliases: ['dias_abiertos'], type: 'integer', min: 0, max: 1000, example: 85 },
  {
    key: 'sire_registry_id',
    aliases: ['registro_padre', 'padre'],
    type: 'text',
    example: 'HO840003283437601',
  },
  { key: 'dam_registry_id', aliases: ['registro_madre', 'madre'], type: 'text', example: '' },
  {
    key: 'paternal_grandsire_registry_id',
    aliases: ['registro_abuelo_paterno', 'abuelo_paterno'],
    type: 'text',
    example: 'HO840003213129494',
  },
  {
    key: 'maternal_grandsire_registry_id',
    aliases: ['registro_abuelo_materno', 'abuelo_materno'],
    type: 'text',
    example: 'HO840003236792832',
  },
];

/** Pedigree columns, in the order of PedigreeInput. */
export const PEDIGREE_COLUMNS = [
  'sire_registry_id',
  'dam_registry_id',
  'paternal_grandsire_registry_id',
  'maternal_grandsire_registry_id',
] as const;

/** Lower-case, strip accents, collapse spaces/dashes/dots to "_" so "Fecha de Nacimiento" ≈ "fecha_de_nacimiento". */
export function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-.%/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Header (normalized) → column definition, including aliases. */
export const HEADER_LOOKUP: ReadonlyMap<string, ImportColumn> = (() => {
  const map = new Map<string, ImportColumn>();
  for (const column of IMPORT_COLUMNS) {
    for (const name of [column.key, ...column.aliases]) {
      map.set(normalizeHeader(name), column);
    }
  }
  return map;
})();

const COLUMN_BY_KEY = new Map(IMPORT_COLUMNS.map((c) => [c.key, c]));

export function columnByKey(key: string): ImportColumn | undefined {
  return COLUMN_BY_KEY.get(key);
}

/** Columns written to the downloadable template (legacy ones are still read, not offered). */
export const TEMPLATE_COLUMNS: ImportColumn[] = IMPORT_COLUMNS.filter((c) => !c.legacy);

export function templateHeader(lang: TemplateLang = 'en'): string[] {
  return TEMPLATE_COLUMNS.map((c) => columnHeader(c, lang));
}

/**
 * Example row. Dates stay as ISO strings here; the XLSX writer turns them into real date cells.
 * Spanish uses DD/MM/AAAA dates, decimal comma and Spanish option values, as Excel in Spanish would.
 */
export function templateExampleRow(lang: TemplateLang = 'en'): (string | number)[] {
  return TEMPLATE_COLUMNS.map((c) => {
    if (c.type === 'enum') return optionLabel(String(c.example), lang);
    if (lang === 'es' && c.type === 'date') {
      const [y, m, d] = String(c.example).split('-');
      return `${d}/${m}/${y}`;
    }
    return c.example;
  });
}

/**
 * RFC 4180 CSV. English uses "," and decimal point; Spanish uses ";" and decimal comma, which is
 * what Excel in a Spanish locale opens directly into columns. The parser reads both.
 */
export function buildCsvTemplate(lang: TemplateLang = 'en'): string {
  const delimiter = lang === 'es' ? ';' : ',';
  const format = (v: string | number) => {
    const s = typeof v === 'number' && lang === 'es' ? String(v).replace('.', ',') : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    [templateHeader(lang), templateExampleRow(lang)]
      .map((row) => row.map(format).join(delimiter))
      .join('\r\n') + '\r\n'
  );
}
