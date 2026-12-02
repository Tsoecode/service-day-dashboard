import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { Activity, Registration } from '../models';
import { SyncService } from './sync.service';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the check in feature for the application.
 */
@Injectable()
export class CheckInService {
/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient, private sync: SyncService) {}

/**
 * Submits the QR code to record a participant check-in.
 */
    checkIn(code: string): Observable<{ registration: Registration; activity: Activity }> {
    return this.http.post<{ registration: Registration; activity: Activity }>(`${API_BASE_URL}/api/checkin`, { code })
      .pipe(tap(() => this.sync.refresh()));
  }
}
