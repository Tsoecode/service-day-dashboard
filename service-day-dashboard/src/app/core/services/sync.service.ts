import { Injectable } from '@angular/core';
import { Observable, Subject, filter, fromEvent, merge, share, timer } from 'rxjs';

const POLL_INTERVAL_MS = 15000;

/**
 * Refreshes live data periodically, after mutations, and when another tab changes mock data.
 */
@Injectable()
export class SyncService {
  private readonly manual$ = new Subject<void>();

  readonly tick$: Observable<unknown> = merge(
    timer(0, POLL_INTERVAL_MS).pipe(filter(() => !document.hidden)),
    fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden)),
    this.manual$,
    fromEvent<StorageEvent>(window, 'storage').pipe(filter(e => e.key === 'sdd-db-v1'))
  ).pipe(share());

/**
 * Emits a refresh event so active views can reload their data.
 */
    refresh(): void { this.manual$.next(); }
}

