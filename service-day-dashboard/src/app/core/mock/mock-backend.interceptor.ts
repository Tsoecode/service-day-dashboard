import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { MockBackendService } from './mock-backend.service';

/** Uses the local simulator only when explicitly requested; real API calls otherwise pass through. */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/') || !isMockApiEnabled()) return next(req);
  return inject(MockBackendService).handle(req);
};

function isMockApiEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mockApi') === '1'
  );
}
