/**
 * Describes notification type data used by the application.
 */
export type NotificationType =
  | 'registration'
  | 'update'
  | 'cancellation'
  | 'reminder'
  | 'broadcast'
  | 'urgent'
  | 'checkin'
  | 'approval'
  | 'rejection';

/**
 * Describes broadcast target data used by the application.
 */
export type BroadcastTarget = 'all' | 'registered' | 'unregistered';

/**
 * Describes app notification data used by the application.
 */
export interface AppNotification {
  id: string;
  audience: 'employee' | 'ngo';
  recipientLabel: string;
  recipientCount: number;
  ngoName: string | null;
  activityId: string | null;
  type: NotificationType;
  title: string;
  message: string;
  urgent: boolean;
  createdAt: string;
  read: boolean;
}

/**
 * Describes broadcast request data used by the application.
 */
export interface BroadcastRequest {
  title: string;
  message: string;
  target: BroadcastTarget;
  activityId: string | null;
  type: 'broadcast' | 'reminder' | 'urgent';
}

/**
 * Describes reminder rule data used by the application.
 */
export interface ReminderRule {
  id: string;
  label: string;
  hoursBefore: number;
  enabled: boolean;
}

/**
 * Describes reminder settings data used by the application.
 */
export interface ReminderSettings {
  rules: ReminderRule[];
  notifyNgos: boolean;
}
