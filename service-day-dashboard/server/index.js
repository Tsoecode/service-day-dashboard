import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cron from "node-cron";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

mongoose.set("updatePipeline", true);

const root = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
const MONGODB_URI = process.env.MONGODB_URI;
if (!JWT_SECRET || JWT_SECRET.length < 32)
  throw new Error(
    "Set JWT_SECRET to a random secret of at least 32 characters.",
  );
if (!MONGODB_URI)
  throw new Error("Set MONGODB_URI to your MongoDB connection string.");

const dbSchema = new mongoose.Schema(
  {
    users: { type: [mongoose.Schema.Types.Mixed], required: true },
    approvalHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    activities: { type: [mongoose.Schema.Types.Mixed], required: true },
    registrations: { type: [mongoose.Schema.Types.Mixed], required: true },
    notifications: { type: [mongoose.Schema.Types.Mixed], required: true },
    settings: { type: mongoose.Schema.Types.Mixed, required: true },
    sentKeys: { type: [String], default: [] },
  },
  { timestamps: true, minimize: false },
);
const Database = mongoose.model("ServiceDayDatabase", dbSchema);
const INITIAL_DATABASE_ID = new mongoose.Types.ObjectId(
  "000000000000000000000001",
);

function seedDatabase() {
  const users = JSON.parse(
    readFileSync(join(root, "..", "public", "data", "users.json"), "utf8"),
  );
  const now = Date.now();
  const iso = (time) => new Date(time).toISOString();
  const activities = JSON.parse(
    readFileSync(join(root, "..", "public", "data", "activities.json"), "utf8"),
  ).map((a) => ({
    id: a.id,
    ngoName: a.ngoName,
    title: a.title,
    serviceType: a.serviceType,
    description: a.description,
    imageUrl: a.imageUrl ?? null,
    location: a.location,
    startAt: iso(now + a.startsInHours * 3600000),
    endAt: iso(now + (a.startsInHours + a.durationHours) * 3600000),
    cutoffAt: iso(now + a.cutoffInHours * 3600000),
    maxParticipants: a.maxParticipants,
    qrToken: null,
    createdAt: iso(now - 20 * 86400000),
  }));
  const activityById = new Map(activities.map((a) => [a.id, a]));
  const registrations = JSON.parse(
    readFileSync(
      join(root, "..", "public", "data", "registrations.json"),
      "utf8",
    ),
  ).map((r) => ({
    id: r.id,
    userId: r.userId,
    activityId: r.activityId,
    registeredAt: iso(now - r.registeredHoursAgo * 3600000),
    status: "registered",
    cancelledAt: null,
    checkedInAt:
      r.checkedInMinutesAfterStart == null
        ? null
        : iso(
            Date.parse(activityById.get(r.activityId).startAt) +
              r.checkedInMinutesAfterStart * 60000,
          ),
  }));
  for (const id of ["a6", "a8"]) {
    const activity = activityById.get(id);
    if (activity)
      activity.qrToken = `SDQR-${id.toUpperCase()}-${randomBytes(5).toString("hex").toUpperCase()}`;
  }
  const notifications = JSON.parse(
    readFileSync(
      join(root, "..", "public", "data", "notifications.json"),
      "utf8",
    ),
  ).map((n) => ({
    id: n.id,
    audience: n.audience,
    recipientIds: n.recipientIds,
    recipientLabel: n.recipientLabel,
    ngoName: n.ngoName,
    activityId: n.activityId,
    type: n.type,
    title: n.title,
    message: n.message,
    urgent: n.urgent,
    createdAt: iso(now - n.hoursAgo * 3600000),
    readBy: [],
  }));
  const settings = JSON.parse(
    readFileSync(
      join(root, "..", "public", "data", "reminder-settings.json"),
      "utf8",
    ),
  );
  return {
    users,
    approvalHistory: [],
    activities,
    registrations,
    notifications,
    settings,
    sentKeys: [],
  };
}

let db;
let databaseId;
let writeQueue = Promise.resolve();
function persist() {
  const snapshot = structuredClone(db);
  const mergeStoredActivities = {
    $map: {
      input: { $literal: snapshot.activities },
      as: "activity",
      in: {
        $mergeObjects: [
          "$$activity",
          {
            qrToken: {
              $let: {
                vars: {
                  stored: {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: { $ifNull: ["$activities", []] },
                          as: "storedActivity",
                          cond: { $eq: ["$$storedActivity.id", "$$activity.id"] },
                        },
                      },
                      0,
                    ],
                  },
                },
                in: { $ifNull: ["$$stored.qrToken", "$$activity.qrToken"] },
              },
            },
          },
        ],
      },
    },
  };
  const mergeStoredNotifications = {
    $concatArrays: [
      {
        $map: {
          input: { $literal: snapshot.notifications },
          as: "notification",
          in: {
            $mergeObjects: [
              "$$notification",
              {
                readBy: {
                  $setUnion: [
                    { $ifNull: ["$$notification.readBy", []] },
                    {
                      $let: {
                        vars: {
                          stored: {
                            $arrayElemAt: [
                              {
                                $filter: {
                                  input: { $ifNull: ["$notifications", []] },
                                  as: "storedNotification",
                                  cond: { $eq: ["$$storedNotification.id", "$$notification.id"] },
                                },
                              },
                              0,
                            ],
                          },
                        },
                        in: { $ifNull: ["$$stored.readBy", []] },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
      {
        $filter: {
          input: { $ifNull: ["$notifications", []] },
          as: "storedNotification",
          cond: {
            $not: [
              {
                $in: [
                  "$$storedNotification.id",
                  { $map: { input: { $literal: snapshot.notifications }, as: "notification", in: "$$notification.id" } },
                ],
              },
            ],
          },
        },
      },
    ],
  };
  const mergeStoredCheckIns = {
    $map: {
      input: { $literal: snapshot.registrations },
      as: "registration",
      in: {
        $mergeObjects: [
          "$$registration",
          {
            checkedInAt: {
              $let: {
                vars: {
                  stored: {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: { $ifNull: ["$registrations", []] },
                          as: "storedRegistration",
                          cond: { $eq: ["$$storedRegistration.id", "$$registration.id"] },
                        },
                      },
                      0,
                    ],
                  },
                },
                in: { $ifNull: ["$$stored.checkedInAt", "$$registration.checkedInAt"] },
              },
            },
          },
        ],
      },
    },
  };
  writeQueue = writeQueue.catch(() => {}).then(() =>
    Database.findOneAndUpdate(
      { _id: databaseId },
      [
        {
          $set: {
            ...Object.fromEntries(
              Object.entries(snapshot)
                .filter(
                  ([key]) =>
                    ![
                      "users",
                      "approvalHistory",
                      "activities",
                      "registrations",
                      "notifications",
                    ].includes(key),
                )
                .map(([key, value]) => [key, { $literal: value }]),
            ),
            activities: mergeStoredActivities,
            registrations: mergeStoredCheckIns,
            notifications: mergeStoredNotifications,
          },
        },
      ],
      { returnDocument: "after" },
    ),
  );
  return writeQueue;
}
const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "1mb" }));
app.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

let dbReady;
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  dbReady
    .then(() => {
      if (
        req.method === "GET" ||
        req.path === "/auth/login" ||
        req.path === "/auth/admin-login" ||
        req.path === "/registrations"
      )
        return next();

      const sendJson = res.json.bind(res);
      res.json = (body) => {
        writeQueue.then(() => sendJson(body)).catch(next);
        return res;
      };
      next();
    })
    .catch(next);
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const withDb = (handler) =>
  asyncRoute(async (req, res, next) => {
    await dbReady;
    return handler(req, res, next);
  });
function issueToken(user) {
  return jwt.sign({ sub: user.id }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "8h",
    issuer: "service-day-dashboard",
  });
}
function safeUser(user) {
  const { password, ...publicFields } = user;
  return publicFields;
}
function publicHistory(record) {
  const { decidedBy, ...publicFields } = record;
  return publicFields;
}
const auth = asyncRoute(async (req, _res, next) => {
  const value = req.get("authorization") || "";
  if (!value.startsWith("Bearer ")) fail(401, "Sign in to continue.");

  let claims;
  try {
    claims = jwt.verify(value.slice(7), JWT_SECRET, {
      issuer: "service-day-dashboard",
    });
  } catch {
    fail(401, "Session expired. Please sign in again.");
  }

  await dbReady;
  const stored = await Database.findById(databaseId, { users: 1 }).lean();
  if (!stored) fail(503, "Account data is unavailable.");
  db.users = stored.users ?? [];
  const user = db.users.find((item) => item.id === claims.sub);
  if (!user) fail(401, "Account not found.");
  req.user = user;
  next();
});
function admin(req, _res, next) {
  if (req.user.role !== "admin")
    return next(new HttpError(403, "Administrator access required."));
  next();
}
function employee(req, _res, next) {
  if (req.user.role !== "employee")
    return next(new HttpError(403, "Employee access required."));
  if (req.user.status !== "approved")
    return next(new HttpError(403, "Your account is awaiting approval."));
  next();
}
const id = (prefix) => `${prefix}${randomUUID()}`;
function publicActivity(a) {
  return {
    ...a,
    registeredCount: db.registrations.filter(
      (r) => r.activityId === a.id && r.status === "registered",
    ).length,
  };
}
function publicRegistration(r) {
  const user = db.users.find((u) => u.id === r.userId);
  const activity = db.activities.find((a) => a.id === r.activityId);
  return {
    ...r,
    userName: user?.name ?? "Former employee",
    department: user?.department ?? "",
    activityTitle: activity?.title ?? "Removed activity",
    ngoName: activity?.ngoName ?? "",
  };
}
function notification(n, userId) {
  return {
    ...n,
    recipientCount:
      n.recipientIds === "all"
        ? db.users.filter((u) => u.role === "employee").length
        : n.recipientIds.length,
    read: n.readBy.includes(userId),
  };
}
function addNotification(n) {
  const record = {
    id: id("n"),
    audience: "employee",
    recipientIds: [],
    recipientLabel: "",
    ngoName: null,
    activityId: null,
    urgent: false,
    createdAt: new Date().toISOString(),
    readBy: [],
    ...n,
  };
  db.notifications.unshift(record);
  return record;
}
function notifyUser(userId, activity, type, title, message) {
  addNotification({
    recipientIds: [userId],
    recipientLabel: db.users.find((u) => u.id === userId)?.name ?? "",
    activityId: activity?.id ?? null,
    ngoName: activity?.ngoName ?? null,
    type,
    title,
    message,
  });
}
function notifyRegistered(activity, type, title, message) {
  const ids = [
    ...new Set(
      db.registrations
        .filter(
          (r) => r.activityId === activity.id && r.status === "registered",
        )
        .map((r) => r.userId),
    ),
  ];
  if (ids.length)
    addNotification({
      recipientIds: ids,
      recipientLabel: `Registered - ${activity.title}`,
      activityId: activity.id,
      ngoName: activity.ngoName,
      type,
      title,
      message,
    });
}
function checkLastSlots(activity) {
  const left =
    activity.maxParticipants -
    db.registrations.filter(
      (r) => r.activityId === activity.id && r.status === "registered",
    ).length;
  if (left > 0 && left <= 3) {
    const key = `last:${activity.id}:${left}`;
    if (!db.sentKeys.includes(key)) {
      db.sentKeys.push(key);
      const registered = new Set(
        db.registrations
          .filter(
            (r) => r.activityId === activity.id && r.status === "registered",
          )
          .map((r) => r.userId),
      );
      addNotification({
        recipientIds: db.users
          .filter((u) => u.role === "employee" && !registered.has(u.id))
          .map((u) => u.id),
        recipientLabel: `Not registered - ${activity.title}`,
        activityId: activity.id,
        ngoName: activity.ngoName,
        type: "urgent",
        urgent: true,
        title: `Only ${left} slot${left === 1 ? "" : "s"} left!`,
        message: `${activity.title} with ${activity.ngoName} is almost full.`,
      });
    }
  }
}
function findActivity(value) {
  const activity = db.activities.find((item) => item.id === value);
  if (!activity) fail(404, "Activity not found.");
  return activity;
}
function validateActivity(b) {
  for (const key of [
    "ngoName",
    "title",
    "serviceType",
    "description",
    "location",
    "startAt",
    "endAt",
    "cutoffAt",
  ])
    if (!String(b[key] ?? "").trim()) fail(400, `${key} is required.`);
  const start = Date.parse(b.startAt),
    end = Date.parse(b.endAt),
    cutoff = Date.parse(b.cutoffAt),
    maximum = Number(b.maxParticipants);
  if (
    ![start, end, cutoff].every(Number.isFinite) ||
    end <= start ||
    cutoff > start ||
    !Number.isInteger(maximum) ||
    maximum < 1
  )
    fail(400, "Activity dates or participant limit are invalid.");
}
const countFor = (activityId) =>
  db.registrations.filter(
    (r) => r.activityId === activityId && r.status === "registered",
  ).length;
function assertCanJoin(userId, activity, ignoreId) {
  if (Date.parse(activity.cutoffAt) <= Date.now())
    fail(403, `Registration for ${activity.title} has closed.`);
  if (countFor(activity.id) >= activity.maxParticipants)
    fail(409, `${activity.title} is full.`);
  const mine = db.registrations.filter(
    (r) =>
      r.userId === userId && r.status === "registered" && r.id !== ignoreId,
  );
  if (mine.some((r) => r.activityId === activity.id))
    fail(409, "You are already registered for this activity.");
  if (
    mine.some((r) => {
      const other = db.activities.find((a) => a.id === r.activityId);
      return (
        other &&
        Date.parse(other.startAt) < Date.parse(activity.endAt) &&
        Date.parse(other.endAt) > Date.parse(activity.startAt)
      );
    })
  )
    fail(409, "This activity overlaps another registration.");
}

app.get(
  "/api/health",
  asyncRoute(async (_req, res) => {
    try {
      await dbReady;
    } catch {
      return res.status(503).json({ status: "unavailable" });
    }
    if (mongoose.connection.readyState !== 1)
      return res.status(503).json({ status: "unavailable" });
    res.json({ status: "ok" });
  }),
);
app.post(
  "/api/auth/login",
  withDb(async (req, res) => login(req, res, "employee")),
);
app.post(
  "/api/auth/admin-login",
  withDb(async (req, res) => login(req, res, "admin")),
);
async function login(req, res, role) {
  const email = String(req.body.email ?? "")
    .trim()
    .toLowerCase();
  const stored = await Database.findById(databaseId, { users: 1 }).lean();
  if (!stored) fail(503, "Account data is unavailable.");
  db.users = stored.users ?? [];
  const candidates = db.users.filter(
    (u) => u.email.toLowerCase() === email && u.role === role,
  );
  const user = candidates.find((u) => u.status === "approved") ?? candidates[0];
  const valid =
    user &&
    (user.password.startsWith("$2")
      ? await bcrypt.compare(String(req.body.password ?? ""), user.password)
      : user.password === String(req.body.password ?? ""));
  if (!valid) fail(401, "Invalid email or password.");
  if (user.status === "rejected")
    fail(403, user.decisionMessage || "Your account was not approved.");
  if (user.password && !user.password.startsWith("$2")) {
    const legacyPassword = user.password;
    const passwordHash = await bcrypt.hash(legacyPassword, 12);
    const write = writeQueue.catch(() => {}).then(() =>
      Database.updateOne(
        {
          _id: databaseId,
          users: { $elemMatch: { id: user.id, password: legacyPassword } },
        },
        { $set: { "users.$.password": passwordHash } },
      ),
    );
    writeQueue = write.catch(() => {});
    const result = await write;
    if (result.matchedCount) {
      user.password = passwordHash;
    } else {
      const latest = await Database.findById(databaseId, { users: 1 }).lean();
      const latestUser = latest?.users?.find((item) => item.id === user.id);
      if (
        !latestUser?.password?.startsWith("$2") ||
        !(await bcrypt.compare(legacyPassword, latestUser.password))
      )
        fail(401, "Invalid email or password.");
      user.password = latestUser.password;
    }
  }
  res.json({ user: safeUser(user), token: issueToken(user) });
}
app.post(
  "/api/auth/register",
  asyncRoute(async (req, res) => {
    const { name, email, password, department, jobTitle } = req.body;
    if (
      ![name, email, password, department, jobTitle].every((v) =>
        String(v ?? "").trim(),
      )
    )
      fail(400, "Complete all required fields.");
    if (!/^\S+@\S+\.\S+$/.test(email) || String(password).length < 8)
      fail(400, "Enter a valid email and a password of at least 8 characters.");
    const normalizedEmail = email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail))
      fail(409, "An account with this email already exists.");
    const user = {
      id: id("u"),
      name: name.trim(),
      email: normalizedEmail,
      password: await bcrypt.hash(password, 12),
      role: "employee",
      status: "unapproved",
      department: department.trim(),
      jobTitle: jobTitle.trim(),
    };
    const updated = await Database.findOneAndUpdate(
      {
        _id: databaseId,
        users: { $not: { $elemMatch: { email: normalizedEmail } } },
      },
      { $push: { users: user } },
      { returnDocument: "after" },
    ).lean();
    if (!updated) fail(409, "An account with this email already exists.");
    db.users = updated.users;
    res.status(201).json(safeUser(user));
  }),
);
app.get("/api/users/me", auth, (req, res) => res.json(safeUser(req.user)));
app.get("/api/users", auth, admin, (_req, res) =>
  res.json(
    db.users
      .filter((u) => u.role === "employee" && u.status === "approved")
      .map(safeUser),
  ),
);
app.get(
  "/api/users/pending",
  auth,
  admin,
  asyncRoute(async (_req, res) => {
    await writeQueue;
    const stored = await Database.findById(databaseId, { users: 1 }).lean();
    if (!stored) fail(500, "User data is unavailable.");
    res.json(
      stored.users
        .filter((u) => u.role === "employee" && u.status === "unapproved")
        .map(safeUser),
    );
  }),
);
app.get(
  "/api/users/approval-history",
  auth,
  admin,
  asyncRoute(async (_req, res) => {
    const stored = await Database.findById(databaseId, {
      approvalHistory: 1,
    }).lean();
    if (!stored) fail(500, "Approval history is unavailable.");
    res.json((stored.approvalHistory ?? []).map(publicHistory));
  }),
);
app.delete(
  "/api/users/approval-history/:id",
  auth,
  admin,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, {
      approvalHistory: 1,
    }).lean();
    const record = stored?.approvalHistory?.find(
      (item) => item.id === req.params.id,
    );
    if (record) {
      const updated = await Database.findOneAndUpdate(
        {
          _id: databaseId,
          approvalHistory: {
            $elemMatch: { id: record.id, userId: record.userId },
          },
        },
        {
          $pull: {
            approvalHistory: { id: record.id },
            users: { id: record.userId },
            registrations: { userId: record.userId },
            notifications: {
              recipientIds: { $ne: "all", $in: [record.userId] },
            },
          },
        },
        { returnDocument: "after" },
      ).lean();
      if (updated) {
        db.users = updated.users ?? [];
        db.approvalHistory = updated.approvalHistory ?? [];
        db.registrations = updated.registrations ?? [];
        db.notifications = updated.notifications ?? [];
      }
    }
    res.json({ ok: true });
  }),
);
app.post("/api/users/:id/approve", auth, admin, (req, res) =>
  decideUser(req, res, "approved"),
);
app.post("/api/users/:id/reject", auth, admin, (req, res) =>
  decideUser(req, res, "rejected"),
);
app.get("/api/users/rejection", auth, asyncRoute(async (req, res) => {
  if (req.user.role !== "employee" || req.user.status !== "rejected")
    fail(404, "No rejected account is awaiting confirmation.");
  const history = await Database.findOne(
    { _id: databaseId, approvalHistory: { $elemMatch: { userId: req.user.id, decision: "rejected" } } },
    { approvalHistory: 1 },
  ).lean();
  const record = history?.approvalHistory?.find(
    (item) => item.userId === req.user.id && item.decision === "rejected",
  );
  if (!record) fail(404, "No rejection details are available.");
  res.json({
    ...safeUser(req.user),
    decisionMessage: record.message,
    decisionAt: record.decidedAt,
  });
}));
app.post("/api/users/rejection/confirm", auth, asyncRoute(async (req, res) => {
  if (req.user.role !== "employee" || req.user.status !== "rejected")
    fail(404, "No rejected account is awaiting confirmation.");
  const write = writeQueue.catch(() => {}).then(() => Database.findOneAndUpdate(
    { _id: databaseId, users: { $elemMatch: { id: req.user.id, status: "rejected" } } },
    {
      $pull: {
        users: { id: req.user.id },
        registrations: { userId: req.user.id },
        notifications: { recipientIds: req.user.id },
      },
      $set: { "approvalHistory.$[entry].userConfirmed": true },
    },
    {
      arrayFilters: [{ "entry.userId": req.user.id, "entry.decision": "rejected" }],
      returnDocument: "after",
    },
  ).lean());
  writeQueue = write.catch(() => {});
  const updated = await write;
  if (!updated) fail(404, "No rejected account is awaiting confirmation.");
  Object.assign(db, {
    users: updated.users ?? [],
    registrations: updated.registrations ?? [],
    notifications: updated.notifications ?? [],
    approvalHistory: updated.approvalHistory ?? [],
  });
  res.json({ ok: true });
}));
async function decideUser(req, res, status) {
  const user = db.users.find(
    (u) => u.id === req.params.id && u.status === "unapproved",
  );
  if (!user) fail(404, "Pending user not found.");
  const decidedAt = new Date().toISOString();
  const updatedUser = {
    ...user,
    status,
    decisionMessage: String(req.body.message ?? "").trim(),
    decisionAt: decidedAt,
  };
  const historyRecord = {
    id: id("h"),
    userId: user.id,
    name: user.name,
    email: user.email,
    department: user.department,
    jobTitle: user.jobTitle,
    decision: status,
    message: updatedUser.decisionMessage,
    decidedAt,
    decidedBy: req.user.id,
  };
  const updated = await Database.findOneAndUpdate(
    { users: { $elemMatch: { id: user.id, status: "unapproved" } } },
    [
      {
        $set: {
          users: {
            $map: {
              input: "$users",
              as: "storedUser",
              in: {
                $cond: [
                  { $eq: ["$$storedUser.id", { $literal: user.id }] },
                  { $literal: updatedUser },
                  "$$storedUser",
                ],
              },
            },
          },
          approvalHistory: {
            $concatArrays: [
              { $literal: [historyRecord] },
              { $ifNull: ["$approvalHistory", []] },
            ],
          },
        },
      },
    ],
    { returnDocument: "after" },
  ).lean();
  if (!updated) fail(404, "Pending user not found.");
  Object.assign(db, {
    users: updated.users,
    approvalHistory: updated.approvalHistory ?? [],
    registrations: updated.registrations ?? db.registrations,
    notifications: updated.notifications ?? db.notifications,
  });
  notifyUser(
    updatedUser.id,
    null,
    status === "approved" ? "approval" : "rejection",
    status === "approved" ? "Account approved" : "Account not approved",
    updatedUser.decisionMessage ||
      (status === "approved"
        ? "Your account has been approved."
        : "Your account was not approved."),
  );
  await persist();
  res.json(safeUser(updatedUser));
}
app.delete(
  "/api/users/:id",
  auth,
  admin,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, { users: 1 }).lean();
    const target = stored?.users?.find((user) => user.id === req.params.id);
    if (!target || target.role === "admin") fail(404, "Employee not found.");
    const updated = await Database.findOneAndUpdate(
      { _id: databaseId, users: { $elemMatch: { id: target.id } } },
      {
        $pull: {
          users: { id: target.id },
          registrations: { userId: target.id },
          notifications: {
            recipientIds: { $ne: "all", $in: [target.id] },
          },
        },
      },
      { returnDocument: "after" },
    ).lean();
    if (!updated) fail(404, "Employee not found.");
    db.users = updated.users ?? [];
    db.registrations = updated.registrations ?? [];
    db.notifications = updated.notifications ?? [];
    res.json({ ok: true });
  }),
);
app.get(
  "/api/activities",
  auth,
  asyncRoute(async (_req, res) => {
    const stored = await Database.findById(databaseId).lean();
    if (!stored) fail(503, "Activity data is unavailable.");
    db.activities = stored.activities ?? [];
    db.registrations = stored.registrations ?? [];
    res.json(db.activities.map(publicActivity));
  }),
);
app.get(
  "/api/activities/:id",
  auth,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId).lean();
    if (!stored) fail(503, "Activity data is unavailable.");
    db.activities = stored.activities ?? [];
    db.registrations = stored.registrations ?? [];
    res.json(publicActivity(findActivity(req.params.id)));
  }),
);
app.post("/api/activities", auth, admin, (req, res) => {
  validateActivity(req.body);
  const a = {
    ...req.body,
    id: id("a"),
    imageUrl: req.body.imageUrl ?? null,
    maxParticipants: Number(req.body.maxParticipants),
    qrToken: null,
    createdAt: new Date().toISOString(),
  };
  db.activities.push(a);
  persist();
  res.status(201).json(publicActivity(a));
});
app.put(
  "/api/activities/:id",
  auth,
  admin,
  asyncRoute(async (req, res) => {
    const current = findActivity(req.params.id);
    validateActivity(req.body);
    if (Number(req.body.maxParticipants) < countFor(current.id))
      fail(409, "Maximum cannot be lower than current registrations.");

    const changed = [
      "startAt",
      "endAt",
      "cutoffAt",
      "location",
      "maxParticipants",
      "title",
    ].some((key) => String(current[key]) !== String(req.body[key]));
    const activityFields = [
      "ngoName",
      "title",
      "serviceType",
      "description",
      "imageUrl",
      "location",
      "startAt",
      "endAt",
      "cutoffAt",
      "maxParticipants",
    ];
    const update = Object.fromEntries(
      activityFields
        .filter((key) => Object.hasOwn(req.body, key))
        .map((key) => [
          `activities.$.${key}`,
          key === "maxParticipants"
            ? Number(req.body[key])
            : req.body[key],
        ]),
    );
    writeQueue = writeQueue.catch(() => {}).then(() =>
      Database.findOneAndUpdate(
        { _id: databaseId, activities: { $elemMatch: { id: current.id } } },
        { $set: update },
        { returnDocument: "after" },
      ).lean(),
    );
    const stored = await writeQueue;
    if (!stored) fail(404, "Activity not found.");

    db.activities = stored.activities ?? [];
    db.registrations = stored.registrations ?? db.registrations;
    const activity = findActivity(current.id);
    if (changed) {
      const notificationCount = db.notifications.length;
      notifyRegistered(
        activity,
        "update",
        "Activity updated",
        `${activity.title} by ${activity.ngoName} has been updated. Review the new details.`,
      );
      const newNotifications = db.notifications.slice(
        0,
        db.notifications.length - notificationCount,
      );
      if (newNotifications.length) {
        await Database.updateOne(
          { _id: databaseId },
          { $push: { notifications: { $each: newNotifications, $position: 0 } } },
        );
      }
    }
    res.json(publicActivity(activity));
  }),
);
app.delete("/api/activities/:id", auth, admin, (req, res) => {
  const a = findActivity(req.params.id);
  notifyRegistered(
    a,
    "cancellation",
    "Activity cancelled",
    `${a.title} by ${a.ngoName} is no longer available.`,
  );
  db.registrations.forEach((r) => {
    if (r.activityId === a.id && r.status === "registered") {
      r.status = "cancelled";
      r.cancelledAt = new Date().toISOString();
    }
  });
  db.activities = db.activities.filter((x) => x.id !== a.id);
  persist();
  res.json({ deleted: a.id });
});
app.post(
  "/api/activities/:id/qr",
  auth,
  admin,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, {
      activities: 1,
      registrations: 1,
    }).lean();
    if (!stored) fail(503, "Activity data is unavailable.");
    const activity = (stored.activities ?? []).find(
      (item) => item.id === req.params.id,
    );
    if (!activity) fail(404, "Activity not found.");

    if (!activity.qrToken || req.body.regenerate) {
      const currentQrToken = activity.qrToken ?? null;
      const newQrToken = `SDQR-${activity.id.toUpperCase()}-${randomBytes(24).toString("hex")}`;
      const filter = {
        _id: databaseId,
        activities: {
          $elemMatch: {
            id: activity.id,
            qrToken: currentQrToken,
          },
        },
      };
      const updated = await Database.findOneAndUpdate(
        filter,
        { $set: { "activities.$.qrToken": newQrToken } },
        { returnDocument: "after" },
      ).lean();
      if (!updated) {
        const latest = await Database.findById(databaseId, {
          activities: 1,
          registrations: 1,
        }).lean();
        const latestActivity = latest?.activities?.find(
          (item) => item.id === req.params.id,
        );
        if (!latestActivity) fail(404, "Activity not found.");
        if (latestActivity.qrToken && !req.body.regenerate) {
          Object.assign(db, {
            activities: latest.activities ?? [],
            registrations: latest.registrations ?? [],
          });
          res.json(publicActivity(latestActivity));
          return;
        }
        fail(409, "Activity changed while generating its QR code. Please try again.");
      }
      db.activities = updated.activities ?? [];
      db.registrations = updated.registrations ?? [];
      res.json(publicActivity(
        db.activities.find((item) => item.id === activity.id),
      ));
      return;
    }

    db.activities = stored.activities ?? [];
    db.registrations = stored.registrations ?? [];
    res.json(publicActivity(activity));
  }),
);
app.get(
  "/api/registrations",
  auth,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, {
      users: 1,
      activities: 1,
      registrations: 1,
    }).lean();
    if (!stored) fail(503, "Registration data is unavailable.");
    Object.assign(db, {
      users: stored.users ?? [],
      activities: stored.activities ?? [],
      registrations: stored.registrations ?? [],
    });
    const list = db.registrations.filter(
      (r) =>
        r.status === "registered" &&
        (req.user.role === "admin" || r.userId === req.user.id),
    );
    res.json(list.map(publicRegistration));
  }),
);
app.post(
  "/api/registrations",
  auth,
  employee,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, {
      users: 1,
      activities: 1,
      registrations: 1,
      notifications: 1,
      sentKeys: 1,
    }).lean();
    if (!stored) fail(503, "Registration data is unavailable.");
    Object.assign(db, {
      users: stored.users ?? [],
      activities: stored.activities ?? [],
      registrations: stored.registrations ?? [],
      notifications: stored.notifications ?? [],
      sentKeys: stored.sentKeys ?? [],
    });

    const activity = findActivity(req.body.activityId);
    assertCanJoin(req.user.id, activity);
    const registration = {
      id: id("r"),
      userId: req.user.id,
      activityId: activity.id,
      registeredAt: new Date().toISOString(),
      status: "registered",
      cancelledAt: null,
      checkedInAt: null,
    };
    const notificationRecord = {
      id: id("n"),
      audience: "employee",
      recipientIds: [req.user.id],
      recipientLabel: req.user.name ?? "",
      ngoName: activity.ngoName ?? null,
      activityId: activity.id,
      type: "registration",
      title: "Registration confirmed",
      message: `You are registered for ${activity.title} with ${activity.ngoName}.`,
      urgent: false,
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    const registeredCount = db.registrations.filter(
      (item) => item.activityId === activity.id && item.status === "registered",
    ).length;
    if (registeredCount >= activity.maxParticipants)
      fail(409, `${activity.title} is full.`);

    const write = writeQueue.catch(() => {}).then(() =>
      Database.findOneAndUpdate(
        {
          _id: databaseId,
          activities: {
            $elemMatch: {
              id: activity.id,
              maxParticipants: { $gt: registeredCount },
              cutoffAt: { $gt: new Date().toISOString() },
            },
          },
          registrations: {
            $not: {
              $elemMatch: {
                userId: req.user.id,
                activityId: activity.id,
                status: "registered",
              },
            },
          },
        },
        {
          $push: {
            registrations: registration,
            notifications: notificationRecord,
          },
        },
        { returnDocument: "after" },
      ).lean(),
    );
    writeQueue = write.catch(() => {});
    const updated = await write;
    if (!updated) {
      const latest = await Database.findById(databaseId, {
        activities: 1,
        registrations: 1,
      }).lean();
      const latestActivity = latest?.activities?.find(
        (item) => item.id === activity.id,
      );
      if (!latestActivity) fail(404, "Activity not found.");
      if (Date.parse(latestActivity.cutoffAt) <= Date.now())
        fail(403, `Registration for ${latestActivity.title} has closed.`);
      if (
        (latest?.registrations ?? []).some(
          (item) =>
            item.userId === req.user.id &&
            item.activityId === activity.id &&
            item.status === "registered",
        )
      )
        fail(409, "You are already registered for this activity.");
      if (
        (latest?.registrations ?? []).filter(
          (item) => item.activityId === activity.id && item.status === "registered",
        ).length >= latestActivity.maxParticipants
      )
        fail(409, `${latestActivity.title} is full.`);
      fail(409, "Activity data changed. Please refresh and try again.");
    }

    db.registrations = updated.registrations ?? [];
    db.notifications = updated.notifications ?? [];
    const savedRegistration = db.registrations.find(
      (item) => item.id === registration.id,
    );
    res.status(201).json(publicRegistration(savedRegistration));
  }),
);
app.put(
  "/api/registrations/:id",
  auth,
  employee,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, {
      users: 1, activities: 1, registrations: 1, notifications: 1,
    }).lean();
    if (!stored) fail(503, "Registration data is unavailable.");
    Object.assign(db, {
      users: stored.users ?? [], activities: stored.activities ?? [],
      registrations: stored.registrations ?? [], notifications: stored.notifications ?? [],
    });
    const registration = db.registrations.find(item =>
      item.id === req.params.id && item.userId === req.user.id && item.status === "registered",
    );
    if (!registration) fail(404, "Registration not found.");
    const current = findActivity(registration.activityId);
    if (Date.parse(current.cutoffAt) <= Date.now()) fail(403, "The registration cut-off has passed.");
    const target = findActivity(req.body.activityId);
    if (target.id === current.id) fail(400, "Choose a different activity.");
    assertCanJoin(req.user.id, target, registration.id);
    const conflictingActivityIds = db.activities.filter(activity =>
      activity.id !== target.id &&
      Date.parse(activity.startAt) < Date.parse(target.endAt) &&
      Date.parse(activity.endAt) > Date.parse(target.startAt),
    ).map(activity => activity.id);
    const registeredCount = countFor(target.id);
    const registeredAt = new Date().toISOString();
    const notification = {
      id: id("n"), audience: "employee", recipientIds: [req.user.id],
      recipientLabel: req.user.name ?? "", ngoName: target.ngoName ?? null,
      activityId: target.id, type: "update", title: "Registration changed",
      message: `You moved to ${target.title} with ${target.ngoName}.`,
      urgent: false, createdAt: registeredAt, readBy: [],
    };
    const capacityExpr = { $expr: { $let: {
      vars: { activity: { $arrayElemAt: [{ $filter: {
        input: "$activities", as: "activity", cond: { $eq: ["$$activity.id", target.id] },
      } }, 0] } },
      in: { $and: [
        { $lt: [{ $size: { $filter: {
          input: "$registrations", as: "item", cond: { $and: [
            { $eq: ["$$item.activityId", target.id] }, { $eq: ["$$item.status", "registered"] },
          ] },
        } } }, "$$activity.maxParticipants"] },
        { $gt: ["$$activity.cutoffAt", new Date().toISOString()] },
      ] },
    } } };
    const write = writeQueue.catch(() => {}).then(() => Database.findOneAndUpdate(
      {
        _id: databaseId,
        ...capacityExpr,
        registrations: {
          $elemMatch: { id: registration.id, userId: req.user.id, status: "registered", activityId: current.id },
          $not: { $elemMatch: {
            userId: req.user.id, status: "registered", id: { $ne: registration.id },
            activityId: { $in: conflictingActivityIds },
          } },
        },
      },
      {
        $set: {
          "registrations.$.activityId": target.id,
          "registrations.$.registeredAt": registeredAt,
        },
        $push: { notifications: notification },
      },
      { returnDocument: "after" },
    ).lean());
    writeQueue = write.catch(() => {});
    const updated = await write;
    if (!updated) {
      const latest = await Database.findById(databaseId, { activities: 1, registrations: 1 }).lean();
      const latestRegistration = latest?.registrations?.find(item => item.id === registration.id && item.userId === req.user.id && item.status === "registered");
      if (!latestRegistration) fail(404, "Registration not found.");
      if (Date.parse(latest?.activities?.find(item => item.id === current.id)?.cutoffAt ?? 0) <= Date.now()) fail(403, "The registration cut-off has passed.");
      const latestTarget = latest?.activities?.find(item => item.id === target.id);
      if (!latestTarget) fail(404, "Activity not found.");
      if (Date.parse(latestTarget.cutoffAt) <= Date.now()) fail(403, `Registration for ${latestTarget.title} has closed.`);
      if ((latest?.registrations ?? []).filter(item => item.activityId === target.id && item.status === "registered").length >= latestTarget.maxParticipants) fail(409, `${latestTarget.title} is full.`);
      fail(409, "Registration data changed. Please refresh and try again.");
    }
    Object.assign(db, { activities: updated.activities ?? [], registrations: updated.registrations ?? [], notifications: updated.notifications ?? [] });
    res.json(publicRegistration(db.registrations.find(item => item.id === registration.id)));
  }),
);
app.delete(
  "/api/registrations/:id",
  auth,
  employee,
  asyncRoute(async (req, res) => {
    const stored = await Database.findById(databaseId, { activities: 1, registrations: 1, notifications: 1 }).lean();
    if (!stored) fail(503, "Registration data is unavailable.");
    Object.assign(db, { activities: stored.activities ?? [], registrations: stored.registrations ?? [], notifications: stored.notifications ?? [] });
    const registration = db.registrations.find(item =>
      item.id === req.params.id && item.userId === req.user.id && item.status === "registered",
    );
    if (!registration) fail(404, "Registration not found.");
    const activity = findActivity(registration.activityId);
    if (Date.parse(activity.cutoffAt) <= Date.now()) fail(403, "The registration cut-off has passed.");
    const cancelledAt = new Date().toISOString();
    const notification = {
      id: id("n"), audience: "employee", recipientIds: [req.user.id],
      recipientLabel: req.user.name ?? "", ngoName: activity.ngoName ?? null,
      activityId: activity.id, type: "cancellation", title: "Registration cancelled",
      message: `Your registration for ${activity.title} was cancelled.`,
      urgent: false, createdAt: cancelledAt, readBy: [],
    };
    const write = writeQueue.catch(() => {}).then(() => Database.findOneAndUpdate(
      {
        _id: databaseId,
        activities: { $elemMatch: { id: activity.id, cutoffAt: { $gt: cancelledAt } } },
        registrations: { $elemMatch: {
          id: registration.id, userId: req.user.id, activityId: activity.id, status: "registered",
        } },
      },
      {
        $set: { "registrations.$.status": "cancelled", "registrations.$.cancelledAt": cancelledAt },
        $push: { notifications: notification },
      },
      { returnDocument: "after" },
    ).lean());
    writeQueue = write.catch(() => {});
    const updated = await write;
    if (!updated) {
      const latest = await Database.findById(databaseId, { activities: 1, registrations: 1 }).lean();
      const latestRegistration = latest?.registrations?.find(item => item.id === registration.id && item.userId === req.user.id && item.status === "registered");
      if (!latestRegistration) fail(404, "Registration not found.");
      const latestActivity = latest?.activities?.find(item => item.id === activity.id);
      if (!latestActivity || Date.parse(latestActivity.cutoffAt) <= Date.now()) fail(403, "The registration cut-off has passed.");
      fail(409, "Registration data changed. Please refresh and try again.");
    }
    Object.assign(db, { registrations: updated.registrations ?? [], notifications: updated.notifications ?? [] });
    res.json({ cancelled: registration.id });
  }),
);
app.post(
  "/api/checkin",
  auth,
  employee,
  asyncRoute(async (req, res) => {
    const code = String(req.body.code ?? "").trim();
    if (!code) fail(400, "Enter or scan a QR code.");

    const stored = await Database.findById(databaseId, {
      activities: 1,
      registrations: 1,
    }).lean();
    if (!stored) fail(503, "Check-in data is unavailable.");
    const activity = (stored.activities ?? []).find(
      (item) => item.qrToken && item.qrToken === code,
    );
    if (!activity) fail(404, "This QR code is not valid.");
    const registration = (stored.registrations ?? []).find(
      (item) =>
        item.activityId === activity.id &&
        item.userId === req.user.id &&
        item.status === "registered",
    );
    if (!registration) fail(403, `You are not registered for ${activity.title}.`);
    if (registration.checkedInAt)
      fail(409, "You have already checked in for this activity.");
    const now = Date.now();
    if (now < Date.parse(activity.startAt) - 3600000)
      fail(400, "Check-in opens 1 hour before the activity starts.");
    if (now > Date.parse(activity.endAt))
      fail(400, "This activity has already ended.");

    const checkedInAt = new Date(now).toISOString();
    const notificationRecord = {
      id: id("n"),
      audience: "employee",
      recipientIds: [req.user.id],
      recipientLabel: req.user.name ?? "",
      ngoName: activity.ngoName ?? null,
      activityId: activity.id,
      type: "checkin",
      title: "Checked in",
      message: `Your arrival at ${activity.title} was recorded.`,
      urgent: false,
      createdAt: checkedInAt,
      readBy: [],
    };
    const updated = await Database.findOneAndUpdate(
      {
        _id: databaseId,
        activities: { $elemMatch: { id: activity.id, qrToken: code } },
        registrations: {
          $elemMatch: {
            id: registration.id,
            userId: req.user.id,
            status: "registered",
            checkedInAt: null,
          },
        },
      },
      {
        $set: { "registrations.$[registration].checkedInAt": checkedInAt },
        $push: { notifications: notificationRecord },
      },
      {
        arrayFilters: [
          {
            "registration.id": registration.id,
            "registration.userId": req.user.id,
            "registration.status": "registered",
            "registration.checkedInAt": null,
          },
        ],
        returnDocument: "after",
      },
    ).lean();
    if (!updated) fail(409, "Check-in was already recorded. Please refresh.");

    Object.assign(db, {
      activities: updated.activities ?? [],
      registrations: updated.registrations ?? [],
    });
    db.notifications.unshift(notificationRecord);
    const savedActivity = db.activities.find(
      (item) => item.id === activity.id,
    );
    const savedRegistration = db.registrations.find(
      (item) => item.id === registration.id,
    );
    res.json({
      registration: publicRegistration(savedRegistration),
      activity: publicActivity(savedActivity),
    });
  }),
);
app.get(
  "/api/notifications",
  auth,
  asyncRoute(async (req, res) => {
    await writeQueue;
    const stored = await Database.findById(databaseId, { notifications: 1 }).lean();
    if (!stored) fail(503, "Notification data is unavailable.");
    db.notifications = stored.notifications ?? [];
    const list =
      req.user.role === "admin"
        ? db.notifications
        : db.notifications.filter(
            (n) =>
              n.audience === "employee" &&
              (n.recipientIds === "all" || n.recipientIds.includes(req.user.id)),
          );
    res.json(list.map((n) => notification(n, req.user.id)));
  }),
);
app.post("/api/notifications/broadcast", auth, admin, asyncRoute(async (req, res) => {
  const { title, message, target, activityId, type } = req.body;
  if (
    !String(title ?? "").trim() ||
    !String(message ?? "").trim() ||
    !["all", "registered", "unregistered"].includes(target)
  )
    fail(400, "Provide a title, message, and valid audience.");
  let recipients = "all",
    label = "All employees",
    a = null;
  if (target !== "all") {
    a = findActivity(activityId);
    const registered = new Set(
      db.registrations
        .filter((r) => r.activityId === a.id && r.status === "registered")
        .map((r) => r.userId),
    );
    recipients = db.users
      .filter(
        (u) =>
          u.role === "employee" &&
          u.status === "approved" &&
          (target === "registered"
            ? registered.has(u.id)
            : !registered.has(u.id)),
      )
      .map((u) => u.id);
    if (!recipients.length)
      fail(400, "There are no employees in the selected audience.");
    label = `${target === "registered" ? "Registered" : "Not registered"} - ${a.title}`;
  }
  const n = addNotification({
    recipientIds: recipients,
    recipientLabel: label,
    activityId: a?.id ?? null,
    ngoName: a?.ngoName ?? null,
    type,
    title: title.trim(),
    message: message.trim(),
    urgent: type === "urgent",
  });
  await persist();
  const emails =
    recipients === "all"
      ? db.users.filter((u) => u.role === "employee" && u.status === "approved")
      : db.users.filter((u) => recipients.includes(u.id));
  void sendEmail(
    emails.map((u) => u.email),
    n.title,
    n.message,
  );
  res.status(201).json(notification(n, req.user.id));
}));
app.put(
  "/api/notifications/:id/read",
  auth,
  asyncRoute(async (req, res) => {
    const userId = req.user.id;
    const notification = db.notifications.find(
      (item) => item.id === req.params.id,
    );
    if (
      notification &&
      (req.user.role === "admin" ||
        notification.recipientIds === "all" ||
        notification.recipientIds.includes(userId))
    ) {
      const write = writeQueue.catch(() => {}).then(() =>
        Database.updateOne(
          { _id: databaseId, "notifications.id": notification.id },
          { $addToSet: { "notifications.$.readBy": userId } },
        ),
      );
      writeQueue = write.catch(() => {});
      await write;
      notification.readBy = [...new Set([...(notification.readBy ?? []), userId])];
    }
    res.json({ ok: true });
  }),
);
app.post(
  "/api/notifications/read-all",
  auth,
  asyncRoute(async (req, res) => {
    const userId = req.user.id;
    const filters = req.user.role === "admin"
      ? [{ "notification.id": { $exists: true } }]
      : [{
          $or: [
            { "notification.recipientIds": "all" },
            { "notification.recipientIds": userId },
          ],
        }];
    const write = writeQueue.catch(() => {}).then(() =>
      Database.updateOne(
        { _id: databaseId },
        { $addToSet: { "notifications.$[notification].readBy": userId } },
        { arrayFilters: filters },
      ),
    );
    writeQueue = write.catch(() => {});
    await write;
    for (const notification of db.notifications) {
      if (
        req.user.role === "admin" ||
        notification.recipientIds === "all" ||
        notification.recipientIds.includes(userId)
      ) {
        notification.readBy = [...new Set([...(notification.readBy ?? []), userId])];
      }
    }
    res.json({ ok: true });
  }),
);
app.get("/api/reminder-settings", auth, (_req, res) => res.json(db.settings));
app.put("/api/reminder-settings", auth, admin, asyncRoute(async (req, res) => {
  if (!Array.isArray(req.body.rules))
    fail(400, "Reminder rules must be an array.");
  db.settings = {
    rules: req.body.rules.map((r) => ({
      id: String(r.id),
      label: String(r.label),
      hoursBefore: Number(r.hoursBefore),
      enabled: !!r.enabled,
    })),
    notifyNgos: !!req.body.notifyNgos,
  };
  await persist();
  res.json(db.settings);
}));

let transporter;
if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
async function sendEmail(to, subject, text) {
  if (!transporter || !to.length) return;
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: [...new Set(to)].join(","),
      subject,
      text,
    });
  } catch (error) {
    console.error("Notification email failed:", error.message);
  }
}
function runReminders() {
  if (!db) return;
  let changed = false;
  const now = Date.now();
  for (const activity of db.activities) {
    const registered = db.registrations.filter(
      (r) => r.activityId === activity.id && r.status === "registered",
    );
    for (const rule of db.settings.rules.filter((r) => r.enabled)) {
      const ms = Date.parse(activity.startAt) - now;
      if (
        ms <= 0 ||
        ms > rule.hoursBefore * 3600000 ||
        ms <= (rule.hoursBefore - 1) * 3600000
      )
        continue;
      const bucket = Math.ceil(ms / 3600000);
      const key = `reminder:${activity.id}:${rule.id}:${bucket}`;
      if (db.sentKeys.includes(key)) continue;
      db.sentKeys.push(key);
      changed = true;
      for (const userId of new Set(registered.map((r) => r.userId))) {
        const user = db.users.find((u) => u.id === userId);
        const n = addNotification({
          recipientIds: [userId],
          recipientLabel: user?.name ?? "",
          activityId: activity.id,
          ngoName: activity.ngoName,
          type: "reminder",
          title: `Reminder: ${activity.title}`,
          message: `${activity.title} with ${activity.ngoName} starts in ${rule.label}.`,
        });
        void sendEmail(user ? [user.email] : [], n.title, n.message);
      }
    }
  }
  if (changed) persist();
}
cron.schedule("* * * * *", runReminders);
app.use((err, _req, res, _next) => {
  const status = Number(err.status) || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    message:
      status === 500 ? "An unexpected server error occurred." : err.message,
  });
});
dbReady = mongoose.connect(MONGODB_URI).then(async () => {
  let stored = await Database.findById(INITIAL_DATABASE_ID).lean();
  if (!stored) stored = await Database.findOne().lean();
  if (!stored) {
    try {
      stored = await Database.create({
        _id: INITIAL_DATABASE_ID,
        ...seedDatabase(),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      stored = await Database.findById(INITIAL_DATABASE_ID).lean();
      if (!stored) throw error;
    }
  }
  databaseId = stored._id;
  db = {
    users: stored.users ?? [],
    approvalHistory: stored.approvalHistory ?? [],
    activities: stored.activities ?? [],
    registrations: stored.registrations ?? [],
    notifications: stored.notifications ?? [],
    settings: stored.settings ?? { rules: [], notifyNgos: false },
    sentKeys: stored.sentKeys ?? [],
  };
});
dbReady
  .then(() => {
    if (!process.env.VERCEL)
      app.listen(PORT, () =>
        console.log(`Service Day API listening on http://localhost:${PORT}`),
      );
  })
  .catch((error) => {
    console.error("Unable to connect to MongoDB:", error.message);
    process.exitCode = 1;
  });

export default app;
