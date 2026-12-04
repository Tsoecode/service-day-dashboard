import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import {
  Activity,
  getStatus,
  slotsLeft,
  timeUntil,
  utilisation,
} from '../../../core/models';

/** Presentational card for one activity; all actions are emitted to the parent (controller). */
@Component({
  standalone: false,
  selector: 'app-activity-card',
  templateUrl: './activity-card.component.html',
  styleUrl: './activity-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityCardComponent {
  @Input({ required: true }) activity!: Activity;
  @Input() now = Date.now();
  @Input() registered = false;
  @Input() readOnly = false;
  @Input() pendingApproval = false;
  @Output() register = new EventEmitter<Activity>();
  @Output() details = new EventEmitter<Activity>();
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
   * Returns the activity participant-capacity percentage.
   */
  get percent() {
    return utilisation(this.activity);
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
   * Emits a registration request, or notifies the parent when approval is pending.
   */
  onRegister(): void {
    if (this.pendingApproval) {
      this.blockedRegister.emit();
      return;
    }
    this.register.emit(this.activity);
  }
}
