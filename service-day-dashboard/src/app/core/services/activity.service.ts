import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, EMPTY, shareReplay, switchMap, tap } from 'rxjs';
import { Activity, ActivityInput } from '../models';
import { SyncService } from './sync.service';
import { ToastService } from './toast.service';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the activity feature for the application.
 */
@Injectable()
export class ActivityService {
  /** Live list of activities (auto-refreshes; no page reload needed). */
  readonly activities$: Observable<Activity[]> = this.sync.tick$.pipe(
    switchMap(() => this.http.get<Activity[]>(`${API_BASE_URL}/api/activities`).pipe(
      catchError((error: HttpErrorResponse) => {
        this.toast.error(error.error?.message ?? 'Unable to refresh activities.');
        return EMPTY;
      })
    )),
    shareReplay({ bufferSize: 1, refCount: true })
  );

/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient, private sync: SyncService, private toast: ToastService) {}

/**
 * Sends the activity details to the API to create a new activity.
 */
    create(input: ActivityInput): Observable<Activity> {
    return this.http.post<Activity>(`${API_BASE_URL}/api/activities`, input).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Saves the edited activity details through the API.
 */
    update(id: string, input: ActivityInput): Observable<Activity> {
    return this.http.put<Activity>(`${API_BASE_URL}/api/activities/${id}`, input).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Deletes the activity identified by its ID.
 */
    remove(id: string): Observable<unknown> {
    return this.http.delete(`${API_BASE_URL}/api/activities/${id}`).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Requests a new check-in QR token for the activity.
 */
    generateQr(id: string, regenerate = false): Observable<Activity> {
    return this.http.post<Activity>(`${API_BASE_URL}/api/activities/${id}/qr`, { regenerate }).pipe(tap(() => this.sync.refresh()));
  }
}
