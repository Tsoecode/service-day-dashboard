/**
 * Describes role data used by the application.
 */
export type Role = 'admin' | 'employee';
/**
 * Describes user status data used by the application.
 */
export type UserStatus = 'unapproved' | 'approved' | 'rejected';

/**
 * Describes user data used by the application.
 */
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  status?: UserStatus;
  decisionMessage?: string;
  decisionAt?: string;
  department: string;
  jobTitle: string;
}

/**
 * Describes session data used by the application.
 */
export interface Session {
  user: User;
  token: string;
}

/**
 * Describes login request data used by the application.
 */
export interface LoginRequest {
  email: string;
  password: string;
}

/**
 * Describes register request data used by the application.
 */
export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  department: string;
  jobTitle: string;
}
