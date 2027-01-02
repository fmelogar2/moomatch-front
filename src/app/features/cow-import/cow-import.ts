import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import {
  BulkIntakeResult,
  BullMatch,
  CowIntakeService,
  HerdOption,
  pedigreeCodeKey,
} from '../cow-intake/cow-intake.service';
import { ImportRow } from './cow-import.parser';
import {
  IMPORT_COLUMNS,
  TEMPLATE_COLUMNS,
  ImportColumn,
  TemplateLang,
  buildCsvTemplate,
  columnByKey,
  columnHeader,
  optionLabel,
  templateExampleRow,
  templateHeader,
} from './cow-import.format';
import {
  CellValue,
  ImportIssue,
  ImportParseResult,
  decodeCsv,
  parseCsv,
  parseImportRows,
} from './cow-import.parser';

type ImportStage = 'select' | 'preview' | 'done';

/** Bulk cow intake from a CSV/XLSX file — format defined in cow-import.format.ts / docs/cow-import-format.md. */
@Component({
  selector: 'app-cow-import',
  standalone: true,
  imports: [TranslocoModule, FormsModule, RouterLink],
  templateUrl: './cow-import.html',
})
export class CowImportComponent {
  private readonly cowIntakeService = inject(CowIntakeService);
  private readonly transloco = inject(TranslocoService);

  /** Active UI language; drives the template language and how column names are shown. */
  private readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  readonly lang = computed<TemplateLang>(() => (this.activeLang() === 'es' ? 'es' : 'en'));

  readonly columns: ImportColumn[] = IMPORT_COLUMNS;
  readonly stage = signal<ImportStage>('select');
  readonly fileName = signal<string | null>(null);
  readonly reading = signal(false);
  readonly readError = signal(false);
  readonly result = signal<ImportParseResult | null>(null);
  readonly importing = signal(false);
  readonly importError = signal(false);
  readonly imported = signal<BulkIntakeResult | null>(null);
  /** null while loading or when the request failed (see herdsError). */
  readonly herds = signal<HerdOption[] | null>(null);
  readonly herdsError = signal(false);
  readonly herdId = signal('');
  /** The herd the cows will go to, named on the import button so it is never a surprise. */
  readonly selectedHerdName = computed(
    () => this.herds()?.find((h) => h.id === this.herdId())?.name ?? '',
  );
  readonly showColumns = signal(false);
  /** Catalog matches of the sire and grandsire codes in the file, by pedigreeCodeKey. */
  readonly bullMatches = signal<Record<string, BullMatch>>({});
  readonly dragOver = signal(false);

  readonly validRows = computed(() =>
    (this.result()?.rows ?? []).filter((r) => r.payload !== null),
  );
  readonly invalidRows = computed(() =>
    (this.result()?.rows ?? []).filter((r) => r.payload === null),
  );

  constructor() {
    this.loadHerds();
  }

  loadHerds(): void {
    this.herdsError.set(false);
    this.cowIntakeService.listActiveHerds().subscribe({
      next: (herds) => {
        this.herds.set(herds);
        if (herds.length === 1) this.herdId.set(herds[0].id);
      },
      error: () => this.herdsError.set(true),
    });
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.load(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.dragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) await this.load(file);
  }

  /** The bull ancestors of a row with what the catalog says of each, for the preview. */
  rowBulls(row: ImportRow): { roleKey: string; code: string; match: BullMatch | null }[] {
    const p = row.payload?.pedigree;
    if (!p) return [];
    return [
      { roleKey: 'cowList.pedigree.sire', code: p.sireRegistryId },
      { roleKey: 'cowList.pedigree.pgs', code: p.paternalGrandsireRegistryId },
      { roleKey: 'cowList.pedigree.mgs', code: p.maternalGrandsireRegistryId },
    ]
      .filter((b): b is { roleKey: string; code: string } => !!b.code)
      .map((b) => ({ ...b, match: this.bullMatches()[pedigreeCodeKey(b.code)] ?? null }));
  }

  private lookupBulls(rows: ImportRow[]): void {
    this.bullMatches.set({});
    const codes = rows.flatMap((r) => {
      const p = r.payload?.pedigree;
      return p ? [p.sireRegistryId, p.paternalGrandsireRegistryId, p.maternalGrandsireRegistryId] : [];
    }).filter((c): c is string => !!c);
    // The preview works without it: the server matches the codes again when importing.
    this.cowIntakeService.lookupBulls(codes).subscribe({
      next: (matches) => this.bullMatches.set(Object.fromEntries(matches.map((m) => [pedigreeCodeKey(m.code), m]))),
      error: () => undefined,
    });
  }

  async load(file: File): Promise<void> {
    this.fileName.set(file.name);
    this.reading.set(true);
    this.readError.set(false);
    this.result.set(null);
    try {
      const rows = await this.readRows(file);
      const parsed = parseImportRows(rows);
      this.result.set(parsed);
      this.stage.set('preview');
      this.lookupBulls(parsed.rows);
    } catch {
      this.readError.set(true);
    } finally {
      this.reading.set(false);
    }
  }

  private async readRows(file: File): Promise<CellValue[][]> {
    if (/\.xlsx$/i.test(file.name)) {
      // Lazy-loaded so the XLSX reader only ships to users who actually import a spreadsheet.
      const { readSheet } = await import('read-excel-file/browser');
      return (await readSheet(file)) as CellValue[][];
    }
    if (/\.(csv|txt)$/i.test(file.name)) {
      return parseCsv(decodeCsv(await file.arrayBuffer()));
    }
    throw new Error('unsupported file type');
  }

  /** Column name in the active language, as written in that language's template. */
  header(column: ImportColumn): string {
    return columnHeader(column, this.lang());
  }

  /** The same column's name in the other language (also accepted on import). */
  otherHeader(column: ImportColumn): string {
    const other = columnHeader(column, this.lang() === 'es' ? 'en' : 'es');
    return other === this.header(column) ? '' : other;
  }

  allowedValues(column: ImportColumn): string {
    return (column.allowed ?? []).map((code) => optionLabel(code, this.lang())).join(' | ');
  }

  issueParams(issue: ImportIssue): Record<string, string | number> {
    const column = issue.column ? columnByKey(issue.column) : undefined;
    const params: Record<string, string | number> = {
      ...(issue.params ?? {}),
      column: column ? this.header(column) : (issue.column ?? ''),
    };
    if (issue.code === 'invalidOption' && column) {
      params['allowed'] = (column.allowed ?? []).map((c) => optionLabel(c, this.lang())).join(', ');
    }
    return params;
  }

  importValid(): void {
    const payloads = this.validRows().map((r) => r.payload!);
    if (payloads.length === 0 || !this.herdId()) return;
    this.importing.set(true);
    this.importError.set(false);
    this.cowIntakeService.submitBulkIntake(this.herdId(), payloads).subscribe({
      next: (result) => {
        this.imported.set(result);
        this.stage.set('done');
        this.importing.set(false);
      },
      error: () => {
        this.importError.set(true);
        this.importing.set(false);
      },
    });
  }

  reset(): void {
    this.stage.set('select');
    this.fileName.set(null);
    this.result.set(null);
    this.imported.set(null);
    this.importError.set(false);
    this.readError.set(false);
  }

  private templateFileName(ext: 'csv' | 'xlsx'): string {
    return this.lang() === 'es'
      ? `plantilla-vacas-moomatch.${ext}`
      : `moomatch-cows-template.${ext}`;
  }

  downloadCsvTemplate(): void {
    // BOM so Excel opens accented headers/values as UTF-8.
    this.saveBlob(
      new Blob(['\uFEFF' + buildCsvTemplate(this.lang())], { type: 'text/csv;charset=utf-8' }),
      this.templateFileName('csv'),
    );
  }

  async downloadXlsxTemplate(): Promise<void> {
    const lang = this.lang();
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const header = templateHeader(lang).map((value) => ({ value, fontWeight: 'bold' as const }));
    // Dates as real date cells so Excel shows them in the user's own date format.
    const example = templateExampleRow('en').map((value, i) =>
      TEMPLATE_COLUMNS[i].type === 'date'
        ? {
            value: new Date(`${value}T00:00:00Z`),
            type: Date,
            format: lang === 'es' ? 'dd/mm/yyyy' : 'yyyy-mm-dd',
          }
        : { value: TEMPLATE_COLUMNS[i].type === 'enum' ? optionLabel(String(value), lang) : value },
    );
    const blob = await writeXlsxFile([header, example], {
      sheet: lang === 'es' ? 'vacas' : 'cows',
      columns: TEMPLATE_COLUMNS.map((c) => ({
        width: Math.max(12, columnHeader(c, lang).length + 2),
      })),
    }).toBlob();
    this.saveBlob(blob, this.templateFileName('xlsx'));
  }

  private saveBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
}
