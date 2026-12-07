import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, concat, defer, EMPTY, of, shareReplay, switchMap, tap } from 'rxjs';
import { Registration } from '../models';
import { AuthService } from './auth.service';
import { SyncService } from './sync.service';
import { ToastService } from './toast.service';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the registration feature for the application.
 */
@Injectable()
export class RegistrationService {
  private lastRegistrations: Registration[] | null = null;
  private lastRegistrationsToken: string | null = null;

  /** Employee: own registrations. Admin: every registration. */
  readonly registrations$: Observable<Registration[]> = defer(() => {
    const token = this.auth.token;
    const cached = token && token === this.lastRegistrationsToken ? this.lastRegistrations : null;
    const updates$ = this.sync.tick$.pipe(
      switchMap(() => this.http.get<Registration[]>(`${API_BASE_URL}/api/registrations`).pipe(
        tap(registrations => { this.lastRegistrations = registrations; this.lastRegistrationsToken = this.auth.token; }),
        catchError((error: HttpErrorResponse) => {
          if (error.status === 401) return EMPTY;
          this.toast.error(error.error?.message ?? 'Unable to refresh registrations.');
          return this.lastRegistrations && this.auth.token === this.lastRegistrationsToken ? of(this.lastRegistrations) : EMPTY;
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
 * Submits an employee registration for the selected activity.
 */
    register(activityId: string): Observable<Registration> {
    return this.http.post<Registration>(`${API_BASE_URL}/api/registrations`, { activityId }).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Moves a registration to another activity.
 */
    changeActivity(registrationId: string, activityId: string): Observable<Registration> {
    return this.http.put<Registration>(`${API_BASE_URL}/api/registrations/${registrationId}`, { activityId }).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Cancels the selected activity registration.
 */
    withdraw(registrationId: string): Observable<unknown> {
    return this.http.delete(`${API_BASE_URL}/api/registrations/${registrationId}`).pipe(tap(() => this.sync.refresh()));
  }
}
