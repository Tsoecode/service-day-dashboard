/** Raw shapes stored by the mock back-end (what a real database would hold). */
export interface DbUser {
  id: string;
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'employee';
  status: 'approved' | 'unapproved' | 'rejected';
  department: string;
  jobTitle: string;
  decisionMessage?: string;
  decisionAt?: string;
}
/**
 * Describes db approval history data used by the application.
 */
export interface DbApprovalHistory {
  id: string;
  userId: string;
  name: string;
  email: string;
  department: string;
  jobTitle: string;
  decision: 'approved' | 'rejected';
  message: string;
  decidedAt: string;
  decidedBy: string;
  accountDeleted?: boolean;
  userConfirmed?: boolean;
}
/**
 * Describes db deleted account data used by the application.
 */
export interface DbDeletedAccount {
  email: string;
  userId?: string;
  name?: string;
  deletedAt: string;
  reason?: string;
}
/**
 * Describes db activity data used by the application.
 */
export interface DbActivity {
  id: string;
  ngoName: string;
  title: string;
  serviceType: string;
  description: string;
  imageUrl?: string | null;
  location: string;
  startAt: string;
  endAt: string;
  cutoffAt: string;
  maxParticipants: number;
  qrToken: string | null;
  createdAt: string;
}
/**
 * Describes db registration data used by the application.
 */
export interface DbRegistration {
  id: string;
  userId: string;
  activityId: string;
  registeredAt: string;
  status: 'registered' | 'cancelled';
  cancelledAt: string | null;
  checkedInAt: string | null;
}
/**
 * Describes db notification data used by the application.
 */
export interface DbNotification {
  id: string;
  audience: 'employee' | 'ngo';
  recipientIds: string[] | 'all';
  recipientLabel: string;
  ngoName: string | null;
  activityId: string | null;
  type: string;
  title: string;
  message: string;
  urgent: boolean;
  createdAt: string;
  readBy: string[];
}
/**
 * Describes db data used by the application.
 */
export interface Db {
  users: DbUser[];
  approvalHistory?: DbApprovalHistory[];
  deletedAccounts?: DbDeletedAccount[];
  activities: DbActivity[];
  registrations: DbRegistration[];
  notifications: DbNotification[];
  settings: {
    rules: {
      id: string;
      label: string;
      hoursBefore: number;
      enabled: boolean;
    }[];
    notifyNgos: boolean;
  };
  /** Keys of reminders / urgent alerts already dispatched (prevents duplicates). */
  sentKeys: string[];
  seq: number;
}

/**
 * Represents an API failure returned by the mock backend.
 */
export class ApiError extends Error {
  /**
   * Stores the HTTP status and message for a mock API error.
   */
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
