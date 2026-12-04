import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';

/**
 * Displays dialog content and emits a request when the dialog closes.
 */
@Component({
  standalone: false,
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './modal.component.scss',
})
export class ModalComponent {
  @Input({ required: true }) title = '';
  @Input() width = 560;
  @Output() closed = new EventEmitter<void>();

  /**
   * Emits the event that closes the modal.
   */
  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }
}
