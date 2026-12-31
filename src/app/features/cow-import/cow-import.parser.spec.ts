import { buildCsvTemplate, templateHeader } from './cow-import.format';
import { decodeCsv, parseCsv, parseDate, parseImportRows, parseNumber } from './cow-import.parser';

describe('parseCsv', () => {
  it('reads comma-delimited CSV with quoted fields', () => {
    expect(parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
    ]);
  });

  it('auto-detects semicolon-delimited CSV (Spanish-locale Excel) and strips the BOM', () => {
    expect(parseCsv('\uFEFFidentificacion;grasa\nCO 1;3,8')).toEqual([
      ['identificacion', 'grasa'],
      ['CO 1', '3,8'],
    ]);
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8 and falls back to Windows-1252 (Excel default CSV)', () => {
    expect(decodeCsv(new TextEncoder().encode('Muñeca'))).toBe('Muñeca');
    expect(decodeCsv(new Uint8Array([0x4d, 0x75, 0xf1, 0x65, 0x63, 0x61]))).toBe('Muñeca');
  });
});

describe('parseNumber / parseDate', () => {
  it('accepts decimal comma and rejects junk', () => {
    expect(parseNumber('3,8')).toBe(3.8);
    expect(parseNumber(' 12 ')).toBe(12);
    expect(parseNumber('1.234,5')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });

  it('accepts ISO and day-first dates, rejects impossible ones', () => {
    expect(parseDate('2021-03-15')).toBe('2021-03-15');
    expect(parseDate('15/03/2021')).toBe('2021-03-15');
    expect(parseDate('5-3-2021')).toBe('2021-03-05');
    expect(parseDate(new Date(Date.UTC(2020, 1, 29)))).toBe('2020-02-29');
    expect(parseDate('31/02/2021')).toBeNull();
    expect(parseDate('03/15/2021')).toBeNull();
  });
});

describe('parseImportRows', () => {
  it('round-trips the downloadable template into one valid payload', () => {
    const result = parseImportRows(parseCsv(buildCsvTemplate()));

    expect(result.fileIssues).toEqual([]);
    expect(result.recognizedColumns).toEqual(templateHeader());
    expect(result.rows).toHaveLength(1);
    const [row] = result.rows;
    expect(row.issues).toEqual([]);
    expect(row.payload).toMatchObject({
      identifier: 'CO 000123',
      dateOfBirth: '2021-03-15',
      objective: 'TPI',
      production: { lactationNumber: 2, fatPercent: 3.8, measurementBasis: 'CURRENT_TEST_DAY' },
      reproductiveStatus: { status: 'PREGNANT', lastCalvingDate: '2024-08-10', daysOpen: 85 },
      healthEvents: [],
      pedigree: {
        sireRegistryId: 'HO840003283437601',
        damRegistryId: null,
        paternalGrandsireRegistryId: 'HO840003213129494',
        maternalGrandsireRegistryId: 'HO840003236792832',
      },
    });
    expect(row.payload?.linearClassifications['STATURE']).toBe(6);
  });

  it('reads pedigree columns by their Spanish headers and sends null when every ancestor is blank', () => {
    const result = parseImportRows([
      ['identificacion', 'Registro Padre', 'Abuelo Materno'],
      ['CO 1', ' ho840003258825379 ', ''],
      ['CO 2', '', ''],
    ]);

    expect(result.rows[0].payload?.pedigree).toEqual({
      sireRegistryId: 'HO840003258825379',
      damRegistryId: null,
      paternalGrandsireRegistryId: null,
      maternalGrandsireRegistryId: null,
    });
    expect(result.rows[1].payload?.pedigree).toBeNull();
  });

  it('matches Spanish alias headers case/accent-insensitively and leaves blank traits out', () => {
    const result = parseImportRows([
      ['Identificación', 'Fecha Nacimiento', 'Estatura', 'Estado Reproductivo', 'Columna Rara'],
      ['CO 9', '01/02/2022', '', 'bred', 'x'],
    ]);

    expect(result.ignoredColumns).toEqual(['Columna Rara']);
    const payload = result.rows[0].payload!;
    expect(payload.identifier).toBe('CO 9');
    expect(payload.dateOfBirth).toBe('2022-02-01');
    expect(payload.objective).toBe('TPI');
    expect(payload.linearClassifications).toEqual({});
    expect(payload.reproductiveStatus.status).toBe('BRED');
    expect(payload.production.measurementBasis).toBe('CURRENT_TEST_DAY');
  });

  it('reports per-cell errors with spreadsheet row numbers and skips blank lines', () => {
    const result = parseImportRows([
      ['identifier', 'STATURE', 'fat_percent', 'objective', 'days_open'],
      ['', '5', '', '', ''],
      [null, null, null, null, null],
      ['CO 2', '10', 'abc', 'BEEF', '2.5'],
    ]);

    expect(result.rows.map((r) => r.row)).toEqual([2, 4]);
    expect(result.rows[0].issues.map((i) => i.code)).toEqual(['required']);
    expect(result.rows[1].payload).toBeNull();
    expect(result.rows[1].issues.map((i) => [i.column, i.code])).toEqual([
      ['objective', 'invalidOption'],
      ['STATURE', 'outOfRange'],
      ['fat_percent', 'notANumber'],
      ['days_open', 'notAnInteger'],
    ]);
  });

  it('flags duplicate identifiers (case-insensitive) after the first occurrence', () => {
    const result = parseImportRows([['identifier'], ['co 1'], ['CO 1']]);

    expect(result.rows[0].payload).not.toBeNull();
    expect(result.rows[1].payload).toBeNull();
    expect(result.rows[1].issues[0]).toMatchObject({
      code: 'duplicateIdentifier',
      params: { firstRow: 2 },
    });
  });

  it('rejects a file without an identifier column or with no content', () => {
    expect(parseImportRows([['nombre'], ['Luna']]).fileIssues[0].code).toBe(
      'missingIdentifierColumn',
    );
    expect(parseImportRows([[], ['', '']]).fileIssues[0].code).toBe('emptyFile');
  });

  it('accepts Spanish option values (with or without accents) and maps them to codes', () => {
    const result = parseImportRows([
      ['identificacion', 'estado_reproductivo', 'objetivo', 'base_medicion'],
      ['CO 1', 'Preñada', 'fertilidad', 'promedio lactancia'],
      ['CO 2', 'PRENADA', 'EXPOSICION', 'CURRENT_TEST_DAY'],
    ]);

    expect(result.rows.map((r) => r.issues)).toEqual([[], []]);
    expect(result.rows[0].payload).toMatchObject({
      objective: 'FERTILITY',
      reproductiveStatus: { status: 'PREGNANT' },
      production: { measurementBasis: 'LACTATION_AVERAGE' },
    });
    expect(result.rows[1].payload?.objective).toBe('SHOW');
  });
});

describe('localized templates', () => {
  it('writes the Spanish template with Spanish headers, options, dates and decimal comma', () => {
    const csv = buildCsvTemplate('es');
    const [header, example] = parseCsv(csv);

    expect(header.slice(0, 5)).toEqual([
      'identificacion',
      'nombre_registro',
      'fecha_nacimiento',
      'objetivo',
      'estatura',
    ]);
    expect(example).toContain('15/03/2021');
    expect(example).toContain('PREÑADA');
    expect(example).toContain('3,8');
  });

  it.each(['en', 'es'] as const)('round-trips the %s template into the same payload', (lang) => {
    const result = parseImportRows(parseCsv(buildCsvTemplate(lang)));

    expect(result.fileIssues).toEqual([]);
    expect(result.ignoredColumns).toEqual([]);
    expect(result.rows[0].issues).toEqual([]);
    expect(result.rows[0].payload).toEqual(
      parseImportRows(parseCsv(buildCsvTemplate('en'))).rows[0].payload,
    );
  });
});

describe('blank values are not invented', () => {
  it('sends only the traits the file gives and no status when it is blank', () => {
    const result = parseImportRows([
      ['identifier', 'STATURE', 'UDDER_DEPTH', 'reproductive_status'],
      ['CO 1', '7', '', ''],
    ]);

    const payload = result.rows[0].payload!;
    expect(payload.linearClassifications).toEqual({ STATURE: 7 });
    expect(payload.reproductiveStatus.status).toBeNull();
  });

  it('requires a status when the calving date or days open are given', () => {
    const result = parseImportRows([
      ['identifier', 'reproductive_status', 'last_calving_date', 'days_open'],
      ['CO 1', '', '2024-08-10', ''],
      ['CO 2', '', '', '40'],
      ['CO 3', 'FRESH', '2024-08-10', '40'],
    ]);

    expect(result.rows[0].issues).toMatchObject([
      { column: 'reproductive_status', code: 'statusRequired' },
    ]);
    expect(result.rows[1].issues).toMatchObject([
      { column: 'reproductive_status', code: 'statusRequired' },
    ]);
    expect(result.rows[2].payload?.reproductiveStatus).toEqual({
      status: 'FRESH',
      lastCalvingDate: '2024-08-10',
      daysOpen: 40,
    });
  });
});

describe('somatic cell count column', () => {
  const header = 'identifier;rcs;scs';

  it('converts the count (with thousands separators) to the score', () => {
    const result = parseImportRows(parseCsv(`${header}\nCO 1;125.000;\nCO 2;200000;9`));
    expect(result.rows[0].payload?.production.somaticCellScore).toBe(3.32);
    // The count wins over a score in the same row.
    expect(result.rows[1].payload?.production.somaticCellScore).toBe(4);
  });

  it('still reads files that carry the score', () => {
    const result = parseImportRows(parseCsv(`${header}\nCO 1;;4,2`));
    expect(result.rows[0].payload?.production.somaticCellScore).toBe(4.2);
  });

  it('rejects a count below 1,000 cells/mL', () => {
    const result = parseImportRows(parseCsv(`${header}\nCO 1;125;`));
    expect(result.rows[0].issues).toEqual([
      expect.objectContaining({ column: 'somatic_cell_count', code: 'outOfRange' }),
    ]);
  });
});
