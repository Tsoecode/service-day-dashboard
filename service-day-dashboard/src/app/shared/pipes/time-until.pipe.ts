import { Pipe, PipeTransform } from '@angular/core';
import { timeUntil } from '../../core/models';

/**
 * Formats the time remaining until an activity deadline.
 */
@Pipe({ name: 'timeUntil', standalone: false })
export class TimeUntilPipe implements PipeTransform {
  /**
   * Provides transform.
   */
  transform(iso: string, now: number | null): string {
    return timeUntil(iso, now ?? Date.now());
  }
}
