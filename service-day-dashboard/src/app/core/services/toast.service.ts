import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/**
 * Describes toast data used by the application.
 */
export interface Toast { id: number; type: 'success' | 'error' | 'info'; text: string; }

/**
 * Queues and displays short-lived feedback messages for the user.
 */
@Injectable()
export class ToastService {
  readonly toasts$ = new BehaviorSubject<Toast[]>([]);
  private seq = 0;

/**
 * Displays a success toast with the supplied message.
 */
    success(text: string): void { this.push('success', text); }
/**
 * Displays an error toast with the supplied message.
 */
    error(text: string): void { this.push('error', text); }
/**
 * Displays an informational toast with the supplied message.
 */
    info(text: string): void { this.push('info', text); }

/**
 * Removes the selected toast from the visible notifications.
 */
    dismiss(id: number): void { this.toasts$.next(this.toasts$.value.filter(t => t.id !== id)); }

/**
 * Adds a toast of the requested type to the visible notifications.
 */
    private push(type: Toast['type'], text: string): void {
    const id = ++this.seq;
    this.toasts$.next([...this.toasts$.value, { id, type, text }]);
    setTimeout(() => this.dismiss(id), 4500);
  }
}
