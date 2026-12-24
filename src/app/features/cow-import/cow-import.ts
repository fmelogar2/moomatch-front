import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { BulkIntakeResult, CowIntakeService, HerdOption } from '../cow-intake/cow-intake.service';
import {
  IMPORT_COLUMNS,
  ImportColumn,
  buildCsvTemplate,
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
  readonly showColumns = signal(false);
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

  async load(file: File): Promise<void> {
    this.fileName.set(file.name);
    this.reading.set(true);
    this.readError.set(false);
    this.result.set(null);
    try {
      const rows = await this.readRows(file);
      this.result.set(parseImportRows(rows));
      this.stage.set('preview');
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

  issueParams(issue: ImportIssue): Record<string, string | number> {
    return { column: issue.column ?? '', ...(issue.params ?? {}) };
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

  downloadCsvTemplate(): void {
    // BOM so Excel opens accented example values as UTF-8.
    this.saveBlob(
      new Blob(['\uFEFF' + buildCsvTemplate()], { type: 'text/csv;charset=utf-8' }),
      'moomatch-cows-template.csv',
    );
  }

  async downloadXlsxTemplate(): Promise<void> {
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const header = templateHeader().map((value) => ({ value, fontWeight: 'bold' as const }));
    const example = templateExampleRow().map((value) => ({ value }));
    const blob = await writeXlsxFile([header, example], { sheet: 'cows' }).toBlob();
    this.saveBlob(blob, 'moomatch-cows-template.xlsx');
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
