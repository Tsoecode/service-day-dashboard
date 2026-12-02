import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the demo feature for the application.
 */
@Injectable()
export class DemoService {
/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient) {}
  /** Clears local mock data; use the mock API's `?mockApi=1` mode for the demo reset. */
  reset(): Observable<unknown> { return this.http.post('/api/reset', {}); }
}
