import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, EMPTY, shareReplay, switchMap, tap } from 'rxjs';
import { Registration } from '../models';
import { SyncService } from './sync.service';

/**
 * Provides the registration feature for the application.
 */
@Injectable()
export class RegistrationService {
  /** Employee: own registrations. Admin: every registration. */
  readonly registrations$: Observable<Registration[]> = this.sync.tick$.pipe(
    switchMap(() => this.http.get<Registration[]>('/api/registrations').pipe(catchError(() => EMPTY))),
    shareReplay({ bufferSize: 1, refCount: true })
  );

/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient, private sync: SyncService) {}

/**
 * Submits an employee registration for the selected activity.
 */
    register(activityId: string): Observable<Registration> {
    return this.http.post<Registration>('/api/registrations', { activityId }).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Moves a registration to another activity.
 */
    changeActivity(registrationId: string, activityId: string): Observable<Registration> {
    return this.http.put<Registration>(`/api/registrations/${registrationId}`, { activityId }).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Cancels the selected activity registration.
 */
    withdraw(registrationId: string): Observable<unknown> {
    return this.http.delete(`/api/registrations/${registrationId}`).pipe(tap(() => this.sync.refresh()));
  }
}
