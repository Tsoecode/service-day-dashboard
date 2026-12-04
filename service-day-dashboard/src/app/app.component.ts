import { Component, ChangeDetectionStrategy } from '@angular/core';

/**
 * Hosts the root component for the Angular application.
 */
@Component({
  selector: 'app-root',
  template: '<router-outlet></router-outlet>',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AppComponent {}
