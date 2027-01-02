import { HttpErrorResponse } from '@angular/common/http';
import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

const CONSTRAINTS: Record<string, string> = {
  reliability: 'RELIABILITY',
  inbreeding: 'INBREEDING',
  'breed purity': 'PURITY',
  'semen availability': 'AVAILABILITY',
  'usage cap': 'USAGE_CAP',
};

/**
 * The services explain in English why a cow has no bull. The known sentences are translated; an
 * unknown one is shown as it came, so the reason is never lost.
 */
export function translateReason(transloco: TranslocoService, reason: string): string {
  const notEligible = reason.match(/^This cow is not eligible for mating right now \(reproductive status (\w+)/);
  if (notEligible) {
    return transloco.translate('mating.reason.notEligible', {
      status: transloco.translate(`mating.reproStatus.${notEligible[1]}`),
    });
  }
  if (reason.startsWith('Every bull suitable for this cow')) {
    return transloco.translate('mating.reason.usedUp');
  }
  if (reason.startsWith("This cow's herd is inactive") || reason.startsWith('This herd is inactive')) {
    return transloco.translate('mating.reason.herdInactive');
  }
  if (reason.includes('the bull pool is empty')) {
    return transloco.translate('mating.reason.emptyPool');
  }
  const pool = reason.match(/^No eligible bulls: of (\d+) in the pool/);
  if (pool) {
    const excluded = [...reason.matchAll(/(\d+) by (reliability|inbreeding|breed purity|semen availability|usage cap)/g)]
      .map(([, count, constraint]) => transloco.translate(`mating.constraint.${CONSTRAINTS[constraint]}`, { count }))
      .join(', ');
    return transloco.translate('mating.reason.noEligibleBulls', { total: pool[1], excluded });
  }
  return reason;
}

/** What to tell the user when a call failed. */
export function describeError(transloco: TranslocoService, error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return transloco.translate('mating.error.server');
  }
  switch (error.status) {
    case 0:
      return transloco.translate('mating.error.network');
    case 403:
      return transloco.translate('mating.error.forbidden');
    case 404:
      return transloco.translate('mating.error.notFound');
    case 409:
      return error.error?.message ? translateReason(transloco, error.error.message) : transloco.translate('mating.error.conflict');
    case 502:
      return transloco.translate('mating.error.scoringDown');
    default:
      return transloco.translate('mating.error.server');
  }
}

/**
 * Shows a failed call in the user's language. Impure on purpose: the call can fail before the
 * translations arrive, and the message must follow a language change.
 */
@Pipe({ name: 'errorMessage', standalone: true, pure: false })
export class ErrorMessagePipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  transform(error: unknown): string {
    return describeError(this.transloco, error);
  }
}

export function formatDateTime(iso: string | null, lang: string): string {
  return iso ? new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—';
}

/** A calendar date (YYYY-MM-DD), without shifting it to the browser's time zone. */
export function formatDate(date: string | null, lang: string): string {
  return date ? new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : '—';
}

/** 0.0625 -> "6.25%", 0.03125 -> "3.13%"; null -> null, because "not calculated" is not zero. */
export function formatPercent(fraction: number | null | undefined): string | null {
  return fraction === null || fraction === undefined ? null : `${Number((fraction * 100).toFixed(2))}%`;
}
