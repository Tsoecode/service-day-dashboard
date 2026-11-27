# Code Guide for New Developers

This guide is written like notes from a beginner programmer: it explains what each part does in plain language, without assuming you already know Angular. The code itself is the final source of truth; if this guide and the code disagree, trust the code.

## What this project does

This is a Service Day dashboard. Employees find volunteer activities and register for them. Administrators manage activities, approvals, attendance, reports, and notifications. It is a front-end demo: the app pretends to have a web server, but the mock server stores data in the browser's `localStorage`.

Useful commands (run from the project folder):

- `npm install` gets the packages the project needs.
- `npm start` starts the local development server.
- `npm run build` checks and builds the app for production.

## How the folders fit together

- `src/app/core/models/` describes what users, activities, registrations, and notifications look like, plus small calculations.
- `src/app/core/services/` contains reusable classes that read/write data or share state.
- `src/app/core/mock/` pretends to be the REST API and enforces the demo's business rules.
- `src/app/core/guards/` decides whether someone may open a route.
- `src/app/features/` contains the pages grouped by who uses them: employee, admin, and login.
- `src/app/shared/` contains little pieces used in more than one page, such as charts, modals, and badges.
- `src/app/layout/` contains the logged-in page shell, including navigation and search.
- `*.component.html` is the screen layout; `*.component.scss` is its styling; `*.component.ts` connects the page to data and button actions.

## Important Angular ideas (quick version)

A **module** groups Angular pieces together. A **component** controls one page or reusable visual piece. A **service** is a shared helper that components can use. An **Observable** is a stream of values that may arrive later; `$` at the end of a variable name is a common hint that it is a stream. A **guard** checks a page before navigation. An **interceptor** can change or redirect HTTP requests. `@Input` passes information into a component, and `@Output` sends an event back out.

## Main app and modules

- `AppModule` (`app.module.ts`) is the main Angular module; it starts the app and connects the root component and routing.
- `AppComponent` (`app.component.ts`) is the root component where the routed app is displayed.
- `AppRoutingModule` (`app-routing.module.ts`) describes the page URLs. Login, employee, and admin pages load their modules only when needed (lazy loading). The wildcard route catches unknown URLs.
- `CoreModule` (`core/core.module.ts`) registers shared app-wide services and HTTP interceptors. Its constructor blocks importing this module more than once, because singleton services should have one owner.
- `SharedModule` (`shared/shared.module.ts`) exports common visual components and the time pipe so feature modules can reuse them.
- `LayoutModule` (`layout/layout.module.ts`) groups the main logged-in shell.
- `AuthModule`, `EmployeeModule`, and `AdminModule` group the login, employee, and admin screens. Feature modules own their page routes and load on demand.

## Data shapes and helper functions

### `core/models/activity.model.ts`

- `ActivityStatus` lists the four activity states: open, full, closed, and completed.
- `Activity` is the data for one NGO volunteer activity. `ActivityInput` is the fields needed to create or edit one, excluding server-created values.
- `SERVICE_TYPES` is the menu of activity categories.
- `slotsLeft(a)` returns remaining spaces, never below zero.
- `utilisation(a)` returns the registered percentage of capacity, rounded to a whole number.
- `getStatus(a, now)` decides whether an activity is completed, closed, full, or open. It checks end time first, then cut-off, then capacity.
- `isCutoffPassed(a, now)` checks if the registration deadline has arrived.
- `timeUntil(iso, now)` turns a date into a short countdown such as `2d 4h left`, or says `Closed`.
- `toLocalInput(iso)` converts a date into the local date-time format expected by an HTML date/time input.

### Other model files

- `user.model.ts` defines role and account-status names, the public `User`, login session, and login/register form data.
- `registration.model.ts` defines a registration and whether it is active or cancelled. It includes check-in and display fields.
- `notification.model.ts` defines notification types, broadcast targets, a notification, broadcast form data, and reminder rules/settings.
- `models/index.ts` re-exports model types/helpers so other files can import them from one place.
- `core/mock/mock-db.ts` describes the raw database records used internally by the pretend server. `ApiError` is an error that carries an HTTP status number and message.

## Core services

Services are the bridge between pages and the API. Most use Angular `HttpClient` and return Observables, so the page subscribes or uses the `async` template pipe to get the result.

- `AuthService` (`auth.service.ts`) keeps the current session, exposes the user and token, chooses a home page, registers/logs in, refreshes user details, logs out, and restores a saved session when created. The demo session is in `sessionStorage`.
- `ActivityService` (`activity.service.ts`) exposes a live activity list and sends create, update, delete, and QR-generation requests. Successful changes ask `SyncService` to refresh the data.
- `RegistrationService` (`registration.service.ts`) exposes registrations and sends register, change-activity, and withdraw requests.
- `NotificationService` (`notification.service.ts`) exposes notifications and unread count; it broadcasts notifications, marks one/all read, and reads or saves reminder settings.
- `CheckInService` (`check-in.service.ts`) sends a QR code check-in request, then refreshes shared data after success.
- `UserService` (`user.service.ts`) gets employees/pending users/history and performs approve, reject, delete, and rejection-confirmation requests. `ApprovalHistoryEntry` describes an admin decision record.
- `SyncService` (`sync.service.ts`) emits refresh signals every five seconds (while the page is visible), after `refresh()` is called, and when another tab changes the mock database. This gives the demo a simple live-update feel.
- `ClockService` (`clock.service.ts`) emits the current time every 15 seconds so countdowns and activity states can update without a reload.
- `SearchService` (`search.service.ts`) stores one shared search term. `set(term)` trims and lowercases it; `clear()` removes it.
- `ToastService` (`toast.service.ts`) stores visible messages. `success`, `error`, and `info` show different styles; `dismiss(id)` removes one; its private `push` helper adds the message and removes it after about 4.5 seconds. `Toast` describes a toast item.
- `DemoService` (`demo.service.ts`) calls the reset endpoint. Reset clears the mock data so it can be seeded again from JSON.
- `services/index.ts` re-exports services/interceptors for simpler imports.

## Route guards and HTTP interceptors

- `authGuard` only lets signed-in users through, otherwise it sends them to login and remembers the requested URL.
- `roleGuard` checks route `role` data against the user's role.
- `approvedEmployeeGuard` lets unapproved/rejected employees browse opportunities but blocks other employee pages.
- `guestGuard` redirects already-signed-in users away from login.
- `homeGuard` sends `/` to the correct home page.
- `sessionInterceptor` adds the user's bearer token to API requests when logged in.
- `authErrorInterceptor` logs out and redirects to login after a 401 response from a non-login API, then displays an error toast.
- `mockBackendInterceptor` routes `/api/` requests to the fake server. Other requests, such as JSON seed files, continue to the normal HTTP handler.

## Mock server: the feature that makes this a demo

`core/mock/mock-backend.service.ts` is a small simulated REST server. `handle(req)` waits a random short delay, loads the local database, routes the request, saves successful changes, and converts `ApiError` into HTTP errors. It uses a raw `HttpClient` built from `HttpBackend` to load seed files without re-intercepting them.

The server's private helpers are grouped by their job:

- Storage: `loadDb()` reads cached in-memory/localStorage data; if missing or broken it re-seeds. `seed()` loads the JSON files, makes dates relative to the first load, prepares demo records, and saves them. `persist(db)` saves database changes. `nextId(db, prefix)` makes a new record ID. `newToken(activityId)` makes a QR token.
- Account handling: `permanentlyDeleteUser(...)` removes an account and cleans up connected data. `publicUser(u)` removes private fields before returning a user. `register(db, body)` validates and creates an employee account. `login(db, body, role)` checks credentials and returns a session. `currentUser(db, req)` finds the signed-in user from the request. `requireAdmin(me)` blocks non-admin actions. `decideAccount(...)` approves or rejects an account and records the decision. `findRejectedAccount(...)` finds a rejected account awaiting confirmation. `pendingAccountAllowed(seg, method)` limits what an unapproved/rejected account can do.
- Request routing: `route(db, req)` examines the URL, method, user, and body, then sends the request to the correct handler. `activitiesRoute(...)` handles activity operations. `registrationsRoute(...)` handles registrations. `notificationsRoute(...)` handles notification operations. `checkIn(...)` processes arrival scans.
- Activity and registration rules: `activeCount(...)` counts active registrations. `viewActivity(...)` adds computed display information. `validateActivity(b)` checks required fields, capacity, and time ordering. `findActivity(...)` finds one activity or returns a not-found error. `viewRegistration(...)` adds display information. `assertCanJoin(...)` checks cut-off, spaces, duplicates, and overlapping times before a registration is added or moved.
- Notifications and reminders: `pushNotification(...)` creates a stored notification. `notifyUser(...)`, `notifyNgo(...)`, and `notifyRegistered(...)` send messages to the intended audience. `checkLastSlots(...)` makes urgent alerts when an activity is nearly full. `runScheduler(...)` processes reminder rules and prevents duplicate sends using sent keys. `viewNotification(...)` builds the version visible to a user. `broadcast(...)` chooses the intended recipients and sends the broadcast.

The exact endpoints and all business rules live in this service. The app's README also explains the prototype limits: this is not a real secure backend, and its localStorage data/passwords are only suitable for a classroom demo.

## Employee features

- `EmployeeDashboardComponent` (`features/employee/dashboard/`) combines activity, registration, clock, search, and unread-notification streams into one view model. `confirm(activity)` registers after the user confirms; `onAction(...)` opens the right modal and blocks pending employees; `trackById(...)` helps Angular efficiently redraw lists.
- `OpportunitiesComponent` (`features/employee/opportunities/`) filters activities by category, availability, and search term. `onRegister(activity)` starts the confirmation flow; `confirm(activity)` performs the registration; `trackById(...)` identifies rows.
- `MyRegistrationsComponent` (`features/employee/my-registrations/`) builds sorted registration rows, marks registrations locked after cut-off or check-in, and lists replacement activities. `startChange(row)` opens the change flow; `applyChange()` moves the registration; `applyCancel()` withdraws; `trackById(...)` identifies rows.
- `RegistrationFlow` (`features/employee/services/`) keeps registration actions consistent across pages. `register`, `change`, and `cancel` call the API and show success toasts. `fail(e)` shows the server error and returns a harmless `null` result so the UI can stop its busy state.
- `EmployeeCheckInComponent` (`features/employee/check-in/`) accepts a typed or URL-provided QR code and can scan with a camera if the browser supports `BarcodeDetector`. `extractCode(raw)` takes the code from a scanned value/link. `ngOnInit()` checks for a code in the URL; `submit()` validates and sends it; `startCamera()` requests camera scanning; `stopCamera()` releases camera resources; `ngOnDestroy()` makes sure the camera stops when leaving.
- `EmployeeNotificationsComponent` (`features/employee/notifications/`) loads the user's messages and handles rejected-account prompts. `ngOnInit()` loads what is needed; `icon(n)` picks an icon; `open(n)` marks an unread item read; `markAll()` marks all read; `confirmRejection()` confirms a rejection notification; `trackById(...)` identifies list items.
- `ActivityDetailModalComponent` displays activity details and emits the user's registration action through `onRegisterClick()`. Pending approval opens an explanatory prompt rather than registering.

## Administrator features

- `ManageNgosComponent` (`features/admin/manage-ngos/`) creates, edits, and removes activities. `invalid(name)` checks a form field; `onImageSelected(event)` accepts a valid image within the size limit; `removeImage()` clears it; `openCreate()` and `openEdit(a)` prepare the form; `save()` validates and creates/updates; `confirmDelete()` removes the chosen activity; `trackById(...)` identifies activity rows.
- `AdminDashboardComponent` (`features/admin/dashboard/`) combines totals and charts for the administrator. `resetDemo()` asks the mock server to clear and reseed data.
- `ParticipationComponent` (`features/admin/participation/`) shows participant lists and sends reminders. `toggle(id)` expands/collapses one activity; `remindUnregistered(a)`, `remindRegistered(a)`, and `remindEveryone()` send targeted reminders.
- `AdminCheckInComponent` (`features/admin/check-in/`) manages QR tokens and attendance reports. `payload(a)` creates the employee check-in link; `generate(a, regenerate)` creates or renews a QR token; `exportCsv(a, people)` downloads an attendance report; `trackById(...)` tracks displayed rows.
- `AdminNotificationsComponent` (`features/admin/notifications/`) edits reminder rules and displays a recent log. `labelFor(hours)` formats a reminder interval; `ngOnInit()` loads settings; `addRule()` adds a default reminder; `removeRule(rule)` deletes one; `setHours(rule, value)` updates its interval and label; `save()` saves settings and reports success/failure; `trackById(...)` tracks rules.
- `BroadcastFormComponent` (`features/admin/broadcast-form/`) validates and sends an admin message. `ngOnChanges(changes)` updates the form when its inputs change; `invalid(name)` checks validation state; `send()` sends the broadcast and reports the result.
- `UserApprovalsComponent` (`features/admin/user-approvals/`) loads pending accounts and decision history. `ngOnInit()` starts both loads; `decide(user, decision)` approves/rejects; `deletePendingUser(user)` removes a pending account; `deleteHistory(item)` removes a history row. Its private load helpers fetch the lists and show errors.

## Shared visual pieces

- `ActivityCardComponent` (`shared/components/activity-card/`) shows one activity and emits a register action with `onRegister()`.
- `StatCardComponent` (`shared/components/stat-card/`) displays one summary number and label.
- `BarChartComponent` (`shared/components/bar-chart/`) displays bar data. `height(d)` converts a total into a percentage of the largest bar; `fill(d)` converts its value into a percentage fill of the bar.
- `DonutChartComponent` (`shared/components/donut-chart/`) displays proportional data as a donut chart.
- `IconComponent` (`shared/components/icon/`) safely prepares an icon for display using Angular's sanitizer.
- `ModalComponent` (`shared/components/modal/`) displays a dialog and `close()` emits that it should close.
- `StatusBadgeComponent` (`shared/components/status-badge/`) displays a status label with matching styling.
- `ToastContainerComponent` (`shared/components/toast-container/`) listens to `ToastService` and displays current toast messages.
- `TimeUntilPipe` (`shared/pipes/time-until.pipe.ts`) calls `timeUntil(iso, now)` from a template. `transform(iso, now)` uses the supplied time, or current time when none was supplied.

## Layout and login

- `ShellComponent` (`layout/shell/`) wraps signed-in screens with navigation, search, and logout. Its constructor watches route changes; `isDashboard` and `notificationsLink` provide template values; `onSearch(event)` updates shared search; `logout()` clears the session and navigates away; `readRouteData()` updates the current title/navigation; `ngOnDestroy()` unsubscribes from router events.
- `LoginComponent` (`features/auth/login/`) handles both login and account creation. `invalid(name)` checks a field; `useDemo(account)` fills demo credentials; `switchLoginMode(admin)` selects admin/employee login; `submitRegistration()` validates and registers; `submit()` validates and logs in.

## How to change things without getting lost

1. Find the page or feature under `features/`.
2. Check its HTML to see what actions it offers, then its TypeScript for the action handlers.
3. If the code needs server data, use or add a method in the matching service instead of putting HTTP calls all over the page.
4. For a new API behavior in this demo, update the mock server too; the service call alone will not make the behavior work.
5. If you add a field or state, update the matching model and any seed data/templates that use it.
6. Run `npm run build` after edits. For behavior changes, also run the relevant tests if available.

## A couple of important cautions

This project is a learning prototype, not a production server. The mock API and localStorage can be inspected or changed by the browser user. Do not use real passwords, personal data, or confidential information in the demo. A production version needs a real backend, secure authentication, server-side validation, and appropriate privacy/security review.
