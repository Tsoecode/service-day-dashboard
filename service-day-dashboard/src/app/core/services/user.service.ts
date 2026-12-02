import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { User } from '../models';

const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Describes approval history entry data used by the application.
 */
export interface ApprovalHistoryEntry {
  id: string; userId: string; name: string; email: string; department: string; jobTitle: string;
  decision: 'approved' | 'rejected'; message: string; decidedAt: string; decidedBy: string;
  accountDeleted?: boolean; userConfirmed?: boolean;
}

/**
 * Provides the user feature for the application.
 */
@Injectable()
export class UserService {
/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient) {}
/**
 * Loads the employee directory from the API.
 */
    getEmployees(): Observable<User[]> { return this.http.get<User[]>(`${API_BASE_URL}/api/users`); }
/**
 * Loads accounts awaiting an administrator decision.
 */
    getPendingUsers(): Observable<User[]> { return this.http.get<User[]>(`${API_BASE_URL}/api/users/pending`); }
/**
 * Approves the selected account and includes the optional decision message.
 */
    approve(id: string, message = ''): Observable<User> { return this.http.post<User>(`${API_BASE_URL}/api/users/${id}/approve`, { message }); }
/**
 * Rejects the selected account and includes the optional decision message.
 */
    reject(id: string, message = ''): Observable<User> { return this.http.post<User>(`${API_BASE_URL}/api/users/${id}/reject`, { message }); }
/**
 * Deletes the selected user account.
 */
    deleteUser(id: string): Observable<void> { return this.http.delete<void>(`${API_BASE_URL}/api/users/${id}`); }
/**
 * Loads the account approval decision history.
 */
    getApprovalHistory(): Observable<ApprovalHistoryEntry[]> { return this.http.get<ApprovalHistoryEntry[]>(`${API_BASE_URL}/api/users/approval-history`); }
/**
 * Removes the selected approval history entry.
 */
    deleteApprovalHistory(id: string): Observable<void> { return this.http.delete<void>(`${API_BASE_URL}/api/users/approval-history/${id}`); }
/**
 * Loads the signed-in user rejection details.
 */
    getRejection(): Observable<User> { return this.http.get<User>(`${API_BASE_URL}/api/users/rejection`); }
/**
 * Confirms the user has read the account rejection details.
 */
    confirmRejection(): Observable<void> { return this.http.post<void>(`${API_BASE_URL}/api/users/rejection/confirm`, {}); }
}
