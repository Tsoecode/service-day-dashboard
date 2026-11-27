import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Provides the demo feature for the application.
 */
@Injectable()
export class DemoService {
/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient) {}
  /** Clears the mock database so it is re-seeded from the JSON files. */
  reset(): Observable<unknown> { return this.http.post('/api/reset', {}); }
}
