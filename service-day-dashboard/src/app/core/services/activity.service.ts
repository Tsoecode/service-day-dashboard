import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, concat, defer, EMPTY, of, shareReplay, switchMap, tap } from 'rxjs';
import { Activity, ActivityInput } from '../models';
import { AuthService } from './auth.service';
import { SyncService } from './sync.service';
import { ToastService } from './toast.service';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the activity feature for the application.
 */
@Injectable()
export class ActivityService {
  private lastActivities: Activity[] | null = null;
  private lastActivitiesToken: string | null = null;

  /** Live list of activities (auto-refreshes; no page reload needed). */
  readonly activities$: Observable<Activity[]> = defer(() => {
    const token = this.auth.token;
    const cached = token && token === this.lastActivitiesToken ? this.lastActivities : null;
    const updates$ = this.sync.tick$.pipe(
      switchMap(() => this.http.get<Activity[]>(`${API_BASE_URL}/api/activities`).pipe(
        tap(activities => { this.lastActivities = activities; this.lastActivitiesToken = this.auth.token; }),
        catchError((error: HttpErrorResponse) => {
          if (error.status === 401) return EMPTY;
          this.toast.error(error.error?.message ?? 'Unable to refresh activities.');
          return this.lastActivities && this.auth.token === this.lastActivitiesToken ? of(this.lastActivities) : EMPTY;
        })
      ))
    );
    return concat(cached ? of(cached) : EMPTY, updates$);
  }).pipe(shareReplay({ bufferSize: 1, refCount: true }));

/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient, private sync: SyncService, private toast: ToastService, private auth: AuthService) {}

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
