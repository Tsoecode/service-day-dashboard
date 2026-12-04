import {
  Component,
  EventEmitter,
  Input,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  Activity,
  getStatus,
  slotsLeft,
  timeUntil,
} from '../../../core/models';

/**
 * Shows activity details and reports registration actions to its parent.
 */
@Component({
  standalone: false,
  selector: 'app-activity-detail-modal',
  templateUrl: './activity-detail-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './activity-detail-modal.component.scss',
})
export class ActivityDetailModalComponent {
  @Input({ required: true }) activity!: Activity;
  @Input() registered = false;
  @Input() busy = false;
  @Input() readOnly = false;
  @Input() pendingApproval = false;
  @Input() now = Date.now();
  @Output() confirm = new EventEmitter<Activity>();
  @Output() closed = new EventEmitter<void>();
  @Output() blockedRegister = new EventEmitter<void>();

  /**
   * Returns the current activity status for display.
   */
  get status() {
    return getStatus(this.activity, this.now);
  }
  /**
   * Returns the number of participant places still available.
   */
  get left() {
    return slotsLeft(this.activity);
  }
  /**
   * Formats the activity registration deadline as a time remaining.
   */
  get cutoffText() {
    return timeUntil(this.activity.cutoffAt, this.now);
  }
  /**
   * Reports whether registration is available for this activity.
   */
  get canRegister() {
    return !this.readOnly && this.status === 'open' && !this.registered;
  }

  /**
   * Emits the registration request for the activity.
   */
  onRegisterClick(): void {
    if (this.pendingApproval) {
      this.blockedRegister.emit();
      return;
    }
    this.confirm.emit(this.activity);
  }
}
