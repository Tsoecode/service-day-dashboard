import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, distinctUntilChanged, map, tap } from 'rxjs';
import { LoginRequest, RegisterRequest, Session, User } from '../models';

const SESSION_KEY = 'sdd-session';
const API_BASE_URL = (globalThis as typeof globalThis & { __SERVICE_DAY_API_URL__?: string }).__SERVICE_DAY_API_URL__ ?? '';

/**
 * Provides the auth feature for the application.
 */
@Injectable()
export class AuthService {
  private readonly session$ = new BehaviorSubject<Session | null>(this.restore());
  readonly sessionState$ = this.session$.pipe(
    map(session => !!session?.token),
    distinctUntilChanged()
  );
  readonly user$: Observable<User | null> = this.session$.pipe(map(s => s?.user ?? null));

/**
 * Creates this class and sets up its dependencies.
 */
    constructor(private http: HttpClient) {}

  /**
   * Returns the current user from the active session, or null when signed out.
   */
  get user(): User | null { return this.session$.value?.user ?? null; }
  /**
   * Returns the authentication token stored in the active session.
   */
  get token(): string | null { return this.session$.value?.token ?? null; }
  /**
   * Reports whether an authenticated session is active.
   */
  get isLoggedIn(): boolean { return !!this.session$.value; }
  /**
   * Reports whether the current user has the administrator role.
   */
  get isAdmin(): boolean { return this.user?.role === 'admin'; }
  /**
   * Selects the landing route based on the current user role and approval status.
   */
  get homeRoute(): string {
    return this.isAdmin ? '/admin/dashboard' : this.user?.status === 'unapproved' || this.user?.status === 'rejected' ? '/employee/opportunities' : '/employee/dashboard';
  }

/**
 * Creates an employee account from the submitted registration details.
 */
    register(details: RegisterRequest): Observable<User> {
    return this.http.post<User>(`${API_BASE_URL}/api/auth/register`, details);
  }

/**
 * Fetches the latest user profile and updates the active session.
 */
    refreshUser(): Observable<User> {
    return this.http.get<User>(`${API_BASE_URL}/api/users/me`).pipe(tap(user => {
      const session = this.session$.value;
      if (session) {
        const updated = { ...session, user };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(updated));
        this.session$.next(updated);
      }
    }));
  }

/**
 * Authenticates with the selected role and stores the returned session.
 */
    login(credentials: LoginRequest, role: 'admin' | 'employee' = 'employee'): Observable<Session> {
    return this.http.post<Session>(`${API_BASE_URL}${role === 'admin' ? '/api/auth/admin-login' : '/api/auth/login'}`, credentials).pipe(
      tap(session => {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
        this.session$.next(session);
      })
    );
  }

/**
 * Clears the stored session and marks the user as signed out.
 */
    logout(): void {
    sessionStorage.removeItem(SESSION_KEY);
    this.session$.next(null);
  }

/**
 * Restores the saved session from browser storage, if available.
 */
    private restore(): Session | null {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
  }
}
