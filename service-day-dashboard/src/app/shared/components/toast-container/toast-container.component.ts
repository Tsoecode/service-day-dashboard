import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ToastService } from '../../../core/services';

/**
 * Provides the toast container feature for the application.
 */
@Component({
  standalone: false,
  selector: 'app-toast-container',
  templateUrl: './toast-container.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './toast-container.component.scss',
})
export class ToastContainerComponent {
  /**
   * Creates this class and sets up its dependencies.
   */
  constructor(public toasts: ToastService) {}
}
