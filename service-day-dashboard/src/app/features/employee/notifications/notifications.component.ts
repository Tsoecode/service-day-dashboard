import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AppNotification, NotificationType } from '../../../core/models';
import {
  AuthService,
  NotificationService,
  ToastService,
  UserService,
} from '../../../core/services';

const ICONS: Record<NotificationType, string> = {
  registration: 'check',
  update: 'edit',
  cancellation: 'x',
  reminder: 'clock',
  broadcast: 'megaphone',
  urgent: 'alert',
  checkin: 'qr',
  approval: 'check',
  rejection: 'alert',
};

/**
 * Provides the employee notifications feature for the application.
 */
@Component({
  standalone: false,
  selector: 'app-employee-notifications',
  templateUrl: './notifications.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './notifications.component.scss',
})
export class EmployeeNotificationsComponent implements OnInit {
  readonly notifications$ = this.service.notifications$;
  readonly user = this.auth.user;
  confirmingRejection = false;
  markingAll = false;

  /**
   * Creates this class and sets up its dependencies.
   */
  constructor(
    private service: NotificationService,
    private auth: AuthService,
    private usersApi: UserService,
    private router: Router,
    private toast: ToastService,
  ) {}

  /**
   * Runs the ng on init lifecycle task.
   */
  ngOnInit(): void {
    if (
      this.user?.status === 'unapproved' ||
      this.user?.status === 'rejected'
    ) {
      this.auth.refreshUser().subscribe();
    }
  }

  /**
   * Returns the icon name associated with the notification type.
   */
  icon(n: AppNotification): string {
    return ICONS[n.type] ?? 'bell';
  }
  /**
   * Opens the selected notification and marks it as read.
   */
  open(n: AppNotification): void {
    if (!n.read)
      this.service.markRead(n.id).subscribe({
        error: (e: HttpErrorResponse) =>
          this.toast.error(e.error?.message ?? 'Unable to mark notification as read.'),
      });
  }
  /**
   * Marks all notifications as read.
   */
  markAll(): void {
    if (this.markingAll) return;
    this.markingAll = true;
    this.service.markAllRead().subscribe({
      complete: () => (this.markingAll = false),
      error: (e: HttpErrorResponse) => {
        this.markingAll = false;
        this.toast.error(e.error?.message ?? 'Unable to mark notifications as read.');
      },
    });
  }

  /**
   * Confirms the user has read the account rejection details.
   */
  confirmRejection(): void {
    if (
      !window.confirm(
        'Are you sure you want to permanently delete your rejected account? This cannot be undone.',
      )
    )
      return;
    this.confirmingRejection = true;
    this.usersApi.confirmRejection().subscribe({
      next: () => {
        this.auth.logout();
        this.toast.info('Your account has been permanently deleted.');
        this.router.navigateByUrl('/login');
      },
      error: (e: HttpErrorResponse) => {
        this.confirmingRejection = false;
        this.toast.error(e.error?.message ?? 'Unable to delete your account.');
      },
    });
  }
  /**
   * Returns the registration ID for efficient list rendering.
   */
  trackById(_: number, n: AppNotification): string {
    return n.id;
  }
}
