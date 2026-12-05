# Service Day Dashboard (Angular 22 + Express)

A full-stack Service Day application for the corporate CSR case study. The Angular SPA uses an Express REST API with MongoDB persistence, JWT authentication, QR check-in, in-app notifications, and configurable scheduled email reminders.

## 1. Install & run
Requirements: **Node.js 20.19+ or 22+** and npm.

```bash
npm install
Copy-Item .env.example .env
# Edit .env and set JWT_SECRET to a private random value of at least 32 characters.
# Set MONGODB_URI to your local MongoDB or Atlas connection URI.
npm start              # starts the Express API (port 3000) and Angular (port 4200)
npm run build          # production frontend build in dist/
```
`npm run dev` starts the frontend and restarts the API when server files change. The Angular dev server proxies `/api` to Express. To allow a phone on the same network to scan check-in QR links, access the Angular app using the computer's LAN address; set `CLIENT_ORIGIN` in `.env` to the frontend origin if it isn't localhost.

### MongoDB setup
The API requires MongoDB. For local development, install and start MongoDB Community Server, then keep the example URI in `.env`. For MongoDB Atlas:
1. Create a free cluster at [MongoDB Atlas](https://cloud.mongodb.com/).
2. In **Database Access**, create a database user and save its password privately.
3. In **Network Access**, allow only your current public IP address (avoid `0.0.0.0/0`).
4. Select **Connect → Drivers**, copy the connection URI, replace `<password>` with the database user's password, and add `/service-day-dashboard` before any query options.
5. Put the URI in local `.env` as `MONGODB_URI=...`; never commit `.env` or share the URI.

On the first startup against an empty database, MongoDB is seeded once from `public/data/*.json` and the initial document is saved in MongoDB. Later restarts load that saved document; seed files are not used again unless the MongoDB document is deleted. The API does not start until its initial MongoDB connection succeeds.

### Deploy to Vercel
The `api/` entry points expose the Express API as Vercel Functions; the Angular app and `/api/*` routes are served from the same deployment, so the frontend uses same-origin API requests. In Vercel, open the project **Settings → Environment Variables** and add these for **Production** (and Preview/Development if needed):

- `MONGODB_URI`: MongoDB Atlas driver URI, including the database name, e.g. `/service-day-dashboard` before query options. URL-encode special characters in the database user's password.
- `JWT_SECRET`: a private random value of at least 32 characters. Generate a fresh value; do not reuse a database password or commit it.

Then redeploy so the function starts with these variables. In Atlas, ensure the database user has access to the named database and the cluster's Network Access list allows connections from the Vercel deployment. Vercel's outbound IPs may not be fixed on your plan; prefer a static-egress option where available. Only use a broad Atlas IP rule if you accept that exposure and have secured the database user with a strong, least-privilege password. Verify the deployed API at `https://<your-domain>/api/health` (expect `{"status":"ok"}`). A missing/incorrect environment variable, Atlas IP block, or invalid URI will prevent MongoDB-backed API requests from working; check the Vercel Function logs for the connection error. Do not set a frontend API URL or put MongoDB credentials in Angular/browser variables.

### Email setup (optional)
Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, and `MAIL_FROM` in `.env` to send email. Without SMTP credentials, notifications remain available in-app and scheduled email sending is skipped. The scheduler checks every minute for configured reminders (for example, 1 week, 3 days, and 1 day before an activity).

## 2. Demo accounts
| Role | Email | Password |
|---|---|---|
| Employee | employee@company.com | employee123 |
| Administrator | admin@company.com | admin123 |

The login page has tap-to-fill buttons. Data is stored in browser `localStorage`; Admin Dashboard → **Reset demo data**
re-seeds from `public/data/*.json`. Open a second tab to see live (cross-tab) slot updates.

## 3. Architecture (MVC in Angular)
| MVC | Where |
|---|---|
| **Model** | `src/app/core/models/` – `User`, `Activity` (NGO activity), `Registration`, `AppNotification`, `ReminderSettings` + pure helpers (`getStatus`, `slotsLeft`, `timeUntil`) |
| **View** | `*.component.html` + `.scss` – presentation only (semantic HTML, Flexbox/Grid, box-model spacing, responsive) |
| **Controller** | `*.component.ts` – lean: gather streams (`combineLatest`), call services, handle UI state |
| Data layer | `src/app/core/services/` – `HttpClient` services (Activity, Registration, Notification, CheckIn, Auth, User) |

Modules
- `CoreModule` (service module, imported once): HttpClient, interceptors, all singleton services.
- `SharedModule`: icon, stat-card, bar/donut charts, modal, toast, status badge, activity card, `timeUntil` pipe.
- `LayoutModule`: shell (sidebar, top bar, search).
- Lazy feature modules: `AuthModule`, `EmployeeModule`, `AdminModule` (guards: `authGuard`, `roleGuard`, `guestGuard`).

## 4. Express back-end
- `server/index.js` implements the Express REST API and persists application data in MongoDB through Mongoose. An empty database is seeded from `public/data/*.json` on first launch.
- JWT bearer authentication protects API routes; administrator and employee actions use role checks. User passwords are hashed with bcrypt after first successful demo login and for newly registered users.
- Activity and registration routes enforce capacity, registration cut-off, overlapping activity, and attendance-window rules. Admin-generated QR tokens are cryptographically random; QR codes contain a URL that can be opened on another device while both devices can reach the server.
- Scheduled reminders run once per minute using node-cron and create in-app notifications. Configure SMTP in `.env` to email registered employees for reminders and administrator broadcasts; notifications remain available in-app when SMTP is not configured.
- Pages refresh without reload: `SyncService` polls live data every 15 seconds while the page is visible and refreshes after mutations.

## 5. Use-case coverage
| Use case | Implementation |
|---|---|
| 1 Manage NGO availability (admin) | Admin → Manage NGOs: list, add, edit, remove (date, time, service type, location, description, max employees, cut-off); validated form; registrants notified |
| 2 View opportunities (employee) | Employee → Dashboard & Opportunities: NGO, description, schedule, location, slots, cut-off countdown; filter + search |
| 3 Register / edit / cancel | Confirm modal; Change activity (atomic slot move) and Withdraw until cut-off; full/closed blocked |
| 4 Monitor participation (admin) | Admin → Dashboard & Participation: offered/taken/remaining, per-NGO registrants, department distribution, manual reminders |
| 5 Notifications & reminders | Admin → Notifications: reminder schedule (1w/3d/1d, add/remove/edit), broadcast (announcement/reminder/urgent), log incl. NGO messages; Employee notification centre with unread badge |
| 6 QR check-in | Admin generates/regenerates/downloads QR; employee scans (camera via `BarcodeDetector` where supported) or enters code / opens link; arrival time recorded; live attendance + per-activity report + CSV export |

## 6. Packages (NPM)
`@angular/*` (framework, router, forms, HttpClient), `rxjs` (async streams), `qrcode` (QR generation), `express` (REST API), `bcryptjs` (password hashing), `jsonwebtoken` (JWT sessions), `helmet`/`cors` (HTTP security and cross-origin access), `node-cron` (reminder schedule), and `nodemailer` (SMTP email).

## 7. Notes / assumptions
- The brief title says BIT306 while files are BIT210; confirm the code with your lecturer.
- An employee may join several activities, but **overlapping times are rejected** (the case study only says
  "changing to another activity", so this is a documented assumption).
- Login social buttons / register link from the reference image were omitted: not in the requirements.
- The QR code encodes `/employee/check-in?code=…`. Scanning from another device requires both the phone and server computer to be reachable on the same network, plus the employee must be signed in on the phone.
- Cut-off/start dates in the seed JSON are relative to first load so the demo always has open, closing, ongoing and past activities.
- Passwords are plain text in mock JSON – acceptable for a prototype only.
