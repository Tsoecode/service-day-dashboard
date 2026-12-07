import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, EMPTY, map, shareReplay, switchMap, tap } from 'rxjs';
import { AppNotification, BroadcastRequest, ReminderSettings } from '../models';
import { AuthService } from './auth.service';
import { SyncService } from './sync.service';
import { ToastService } from './toast.service';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the notification feature for the application.
 */
@Injectable()
export class NotificationService {
  readonly notifications$: Observable<AppNotification[]> = this.auth.sessionState$.pipe(
    switchMap(authenticated => authenticated ? this.sync.tick$.pipe(
      switchMap(() => this.http.get<AppNotification[]>(`${API_BASE_URL}/api/notifications`).pipe(
        catchError((error: HttpErrorResponse) => {
          if (error.status === 401) return EMPTY;
          this.toast.error(error.error?.message ?? 'Unable to refresh notifications.');
          return EMPTY;
        })
      ))
    ) : EMPTY),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  readonly unreadCount$ = this.notifications$.pipe(map(list => list.filter(n => !n.read && n.audience === 'employee').length), shareReplay({ bufferSize: 1, refCount: true }));

/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient, private sync: SyncService, private toast: ToastService, private auth: AuthService) {}

/**
 * Sends a notification to the audience selected in the request.
 */
    broadcast(request: BroadcastRequest): Observable<AppNotification> {
    return this.http.post<AppNotification>(`${API_BASE_URL}/api/notifications/broadcast`, request).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Marks the selected notification as read.
 */
    markRead(id: string): Observable<unknown> {
    return this.http.put(`${API_BASE_URL}/api/notifications/${id}/read`, {}).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Marks every notification for the current user as read.
 */
    markAllRead(): Observable<unknown> {
    return this.http.post(`${API_BASE_URL}/api/notifications/read-all`, {}).pipe(tap(() => this.sync.refresh()));
  }

/**
 * Loads the saved reminder settings.
 */
    getSettings(): Observable<ReminderSettings> {
    return this.http.get<ReminderSettings>(`${API_BASE_URL}/api/reminder-settings`);
  }

/**
 * Saves the updated reminder settings.
 */
    saveSettings(settings: ReminderSettings): Observable<ReminderSettings> {
    return this.http.put<ReminderSettings>(`${API_BASE_URL}/api/reminder-settings`, settings);
  }
}
