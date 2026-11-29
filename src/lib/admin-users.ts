import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { accessCodeIsLiveWhere, resolveExpiresAt } from "@/lib/access-code-expiry";
import { calendarDaysUntil, isAccessExpiryWarning } from "@/lib/access-code-expiry-warning";
import { DEFAULT_USER_QUOTA_LIMITS, type UserQuotaLimits } from "@/lib/user-quota-limits";

export const ADMIN_USERS_PAGE_SIZE = 25;
const MAX_ADMIN_USERS_SEARCH_LENGTH = 120;

const ADMIN_USER_QUOTA_OVERRIDE_SELECT = {
  translationRequestsPerMinute: true,
  translationCharactersPerMinute: true,
  translationCharactersPerMonth: true,
  exampleGenerationsPerDay: true,
  correctionRequestsPerDay: true,
} satisfies Prisma.UserQuotaOverrideSelect;

export const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
  lastSignInAt: true,
  lastActiveAt: true,
  timezone: true,
  isAdmin: true,
  isBlocked: true,
  translationQuota: {
    select: {
      minuteStartedAt: true,
      minuteRequestCount: true,
      minuteCharacterCount: true,
      monthStartedAt: true,
      monthCharacterCount: true,
    },
  },
  exampleGenerationQuota: {
    select: {
      dayStartedAt: true,
      dailyRequestCount: true,
    },
  },
  correctionUsage: {
    select: {
      dayStartedAt: true,
      dailyRequestCount: true,
      dailyFailedCount: true,
      monthStartedAt: true,
      monthlyRequestCount: true,
      monthlyFailedCount: true,
    },
  },
  quotaOverride: {
    select: ADMIN_USER_QUOTA_OVERRIDE_SELECT,
  },
  redeemedAccessCodes: {
    select: { redeemedAt: true, validityDays: true, expiresAt: true },
    take: 1,
  },
} satisfies Prisma.UserSelect;

type AdminUserRecord = Prisma.UserGetPayload<{ select: typeof ADMIN_USER_SELECT }>;

export type AdminQuotaOverride = {
  -readonly [K in keyof UserQuotaLimits]: number | null;
};

export type AdminUserUsage = {
  translation: {
    currentMinuteRequests: number;
    currentMinuteCharacters: number;
    currentMonthCharacters: number;
  };
  examples: { currentDayRequests: number };
  // The request counts are corrections the learner actually received; a
  // correction that failed on the provider's side is refunded and counted in
  // the failed fields instead (see refundCorrectionUsage).
  corrections: {
    currentDayRequests: number;
    currentMonthRequests: number;
    currentDayFailed: number;
    currentMonthFailed: number;
  };
};

/** A date-only record is meaningful only while it is in its UTC window. */
function startsUtcMinute(date: Date) {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      date.getUTCHours(),
      date.getUTCMinutes(),
    ),
  );
}

function startsUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startsUtcMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function isSameWindow(left: Date, right: Date) {
  return left.getTime() === right.getTime();
}

export function serializeQuotaOverride(
  override: AdminUserRecord["quotaOverride"],
): AdminQuotaOverride {
  return {
    translationRequestsPerMinute: override?.translationRequestsPerMinute ?? null,
    translationCharactersPerMinute: override?.translationCharactersPerMinute ?? null,
    translationCharactersPerMonth: override?.translationCharactersPerMonth ?? null,
    exampleGenerationsPerDay: override?.exampleGenerationsPerDay ?? null,
    correctionRequestsPerDay: override?.correctionRequestsPerDay ?? null,
  };
}

export function getCurrentAdminUsage(record: Pick<
  AdminUserRecord,
  "translationQuota" | "exampleGenerationQuota" | "correctionUsage"
>, now = new Date()): AdminUserUsage {
  const translation = record.translationQuota;
  const examples = record.exampleGenerationQuota;
  const corrections = record.correctionUsage;

  const currentMinute = startsUtcMinute(now);
  const currentDay = startsUtcDay(now);
  const currentMonth = startsUtcMonth(now);

  return {
    translation: {
      currentMinuteRequests:
        translation && isSameWindow(translation.minuteStartedAt, currentMinute)
          ? translation.minuteRequestCount
          : 0,
      currentMinuteCharacters:
        translation && isSameWindow(translation.minuteStartedAt, currentMinute)
          ? translation.minuteCharacterCount
          : 0,
      currentMonthCharacters:
        translation && isSameWindow(translation.monthStartedAt, currentMonth)
          ? translation.monthCharacterCount
          : 0,
    },
    examples: {
      currentDayRequests:
        examples && isSameWindow(examples.dayStartedAt, currentDay) ? examples.dailyRequestCount : 0,
    },
    corrections: {
      currentDayRequests:
        corrections && isSameWindow(corrections.dayStartedAt, currentDay)
          ? corrections.dailyRequestCount
          : 0,
      currentMonthRequests:
        corrections && isSameWindow(corrections.monthStartedAt, currentMonth)
          ? corrections.monthlyRequestCount
          : 0,
      currentDayFailed:
        corrections && isSameWindow(corrections.dayStartedAt, currentDay)
          ? corrections.dailyFailedCount
          : 0,
      currentMonthFailed:
        corrections && isSameWindow(corrections.monthStartedAt, currentMonth)
          ? corrections.monthlyFailedCount
          : 0,
    },
  };
}

export type AdminUserListItem = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  // Most recent recorded sign-in (a new session). Null until the first one is
  // observed after this field shipped -- not "never signed in".
  lastSignInAt: string | null;
  // Most recent request from the learner, even within a long-lived session.
  lastActiveAt: string | null;
  // Latest session start or exercise completion, whichever is more recent.
  lastPracticeAt: string | null;
  // IANA zone reported by the learner's own browser (see TimezoneReporter).
  // Null until their first visit after this column shipped -- admin displays
  // must fall back to UTC rather than assume every row has one.
  timezone: string | null;
  isAdmin: boolean;
  isBlocked: boolean;
  activatedAt: string | null;
  // Distinct from `activatedAt` truthiness: a timed code past its derived
  // expiry leaves activatedAt set (it is still the true historical
  // redemption date) but is no longer a live admission until the learner's
  // next request lazily detaches it (see access-code.ts). A caller that
  // needs to know "does this account currently have access" -- e.g. the
  // table's status badge -- must use this field, not activatedAt.
  hasLiveAdmission: boolean;
  // Omitted by older API clients/fixtures; new serializers always provide it.
  expiresInDays?: number | null;
  usage: AdminUserUsage;
};

export type AdminUserPracticeDetail = {
  sessionsStarted: number;
  sessionsCompleted: number;
  exercisesDone: number;
  exercisesByMethod: Record<"CORRECT" | "SELF_REVIEW" | "REVEALED", number>;
  recentSessions: {
    id: string;
    createdAt: string;
    taskType: "TASK_1" | "TASK_2" | "TASK_3";
    targetLevel: "B2" | "C1" | "C2";
    skillId: string;
    exerciseCount: number;
    exercisesDone: number;
    completedAt: string | null;
  }[];
};

export type AdminUserDetail = AdminUserListItem & {
  quotaOverride: AdminQuotaOverride;
  effectiveQuotaLimits: UserQuotaLimits;
  practice: AdminUserPracticeDetail;
};

function serializeUser(record: AdminUserRecord, now: Date, lastPracticeAt: Date | null = null): AdminUserListItem {
  const redemption = record.redeemedAccessCodes[0];
  // resolveExpiresAt's fallback keeps this badge correct even for a legacy
  // row whose expiresAt has not been self-healed yet (see access-code.ts) --
  // the display can apply the fallback per-row where the list/export
  // filter itself, for boundedness reasons, cannot; see
  // accessCodeIsLiveWhere for that side of the same rollout-safety story.
  const resolvedExpiresAt = redemption !== undefined ? resolveExpiresAt(redemption) : undefined;
  const hasLiveAdmission =
    resolvedExpiresAt !== undefined && (resolvedExpiresAt === null || resolvedExpiresAt.getTime() > now.getTime());
  const expiryDays = resolvedExpiresAt && hasLiveAdmission ? calendarDaysUntil(resolvedExpiresAt, now, record.timezone) : null;

  return {
    id: record.id,
    email: record.email,
    name: record.name,
    createdAt: record.createdAt.toISOString(),
    lastSignInAt: record.lastSignInAt?.toISOString() ?? null,
    lastActiveAt: record.lastActiveAt?.toISOString() ?? null,
    lastPracticeAt: lastPracticeAt?.toISOString() ?? null,
    timezone: record.timezone,
    isAdmin: record.isAdmin,
    isBlocked: record.isBlocked,
    activatedAt: redemption?.redeemedAt?.toISOString() ?? null,
    hasLiveAdmission,
    expiresInDays: expiryDays !== null && isAccessExpiryWarning(expiryDays) ? expiryDays : null,
    usage: getCurrentAdminUsage(record, now),
  };
}

export function serializeAdminUserDetail(
  record: AdminUserRecord,
  practice: AdminUserPracticeDetail,
  now = new Date(),
  lastPracticeAt: Date | null = null,
): AdminUserDetail {
  const quotaOverride = serializeQuotaOverride(record.quotaOverride);
  const effectiveQuotaLimits = {
    translationRequestsPerMinute:
      quotaOverride.translationRequestsPerMinute ?? DEFAULT_USER_QUOTA_LIMITS.translationRequestsPerMinute,
    translationCharactersPerMinute:
      quotaOverride.translationCharactersPerMinute ?? DEFAULT_USER_QUOTA_LIMITS.translationCharactersPerMinute,
    translationCharactersPerMonth:
      quotaOverride.translationCharactersPerMonth ?? DEFAULT_USER_QUOTA_LIMITS.translationCharactersPerMonth,
    exampleGenerationsPerDay:
      quotaOverride.exampleGenerationsPerDay ?? DEFAULT_USER_QUOTA_LIMITS.exampleGenerationsPerDay,
    correctionRequestsPerDay:
      quotaOverride.correctionRequestsPerDay ?? DEFAULT_USER_QUOTA_LIMITS.correctionRequestsPerDay,
  };

  return { ...serializeUser(record, now, lastPracticeAt), quotaOverride, effectiveQuotaLimits, practice };
}

export const ADMIN_USER_STATUS_FILTERS = ["all", "blocked", "admin", "activated", "unactivated"] as const;
export type AdminUserStatusFilter = (typeof ADMIN_USER_STATUS_FILTERS)[number];
export const ADMIN_USER_PRACTICE_FILTERS = ["all", "last-7-days"] as const;
export type AdminUserPracticeFilter = (typeof ADMIN_USER_PRACTICE_FILTERS)[number];

function isAdminUserStatusFilter(value: string): value is AdminUserStatusFilter {
  return (ADMIN_USER_STATUS_FILTERS as readonly string[]).includes(value);
}

function isAdminUserPracticeFilter(value: string): value is AdminUserPracticeFilter {
  return (ADMIN_USER_PRACTICE_FILTERS as readonly string[]).includes(value);
}

// A duplicated query-string key (?status=a&status=b) arrives as a string[]
// from a Next.js page's searchParams but is already collapsed to its first
// value by URLSearchParams#get before an API route calls this same parser.
// Taking the first element here too keeps both surfaces resolving a
// duplicated param identically instead of the page silently falling back to
// "all"/"" while the API honors the first value.
function firstParamValue(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export function parseAdminUserListQuery(input: {
  query?: string | string[];
  status?: string | string[];
  practiced?: string | string[];
  page?: string | string[];
}) {
  const query = firstParamValue(input.query).trim().slice(0, MAX_ADMIN_USERS_SEARCH_LENGTH);
  const rawStatus = firstParamValue(input.status) || "all";
  const status: AdminUserStatusFilter = isAdminUserStatusFilter(rawStatus) ? rawStatus : "all";
  const rawPracticed = firstParamValue(input.practiced) || "all";
  const practiced: AdminUserPracticeFilter = isAdminUserPracticeFilter(rawPracticed) ? rawPracticed : "all";
  const rawPage = Number(firstParamValue(input.page) || "1");
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  return { query, status, practiced, page };
}

function userSearchWhere(query: string): Prisma.UserWhereInput {
  if (!query) return {};

  return {
    OR: [
      { email: { contains: query, mode: "insensitive" } },
      { name: { contains: query, mode: "insensitive" } },
    ],
  };
}

/**
 * A currently live admission means the relation has an attached row (a
 * detached/reset code no longer relates to the user at all, since
 * redeemedByUserId is what defines this relation) that accessCodeIsLiveWhere
 * considers live -- see there for what that means and, importantly, how it
 * stays correct across a mixed-version deploy that added the expiresAt
 * column. A timed code past its expiry is still attached until the
 * learner's own next request lazily detaches it (hasRedeemedAccessCode), so
 * a plain "redeemedAt is not null" filter would misclassify it as
 * indefinitely activated -- this is why expiresAt, not redeemedAt, is what
 * this filter compares.
 *
 * Because expiresAt is a real column (not date arithmetic computed ad hoc
 * per read), this is an ordinary Prisma relation filter: one query, the
 * same one already handling search and pagination, with no separate
 * unbounded id list built in application memory and no window between two
 * queries for a redemption/reset/expiry to land in and go unseen.
 */
function userStatusWhere(status: AdminUserStatusFilter, now: Date): Prisma.UserWhereInput {
  const isLive = accessCodeIsLiveWhere(now);

  switch (status) {
    case "blocked":
      return { isBlocked: true };
    case "admin":
      return { isAdmin: true };
    case "activated":
      return { redeemedAccessCodes: { some: isLive } };
    case "unactivated":
      return { isAdmin: false, redeemedAccessCodes: { none: isLive } };
    case "all":
      return {};
  }
}

function userPracticeWhere(practiced: AdminUserPracticeFilter, now: Date): Prisma.UserWhereInput {
  if (practiced === "all") return {};

  const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  return {
    OR: [
      { practiceSessions: { some: { createdAt: { gte: cutoff } } } },
      { practiceSessions: { some: { completions: { some: { completedAt: { gte: cutoff } } } } } },
    ],
  };
}

async function getLastPracticeByUserId(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, Date>();

  // This is one batched query for the visible users, not a query per table
  // row. Both kinds of Practice activity are selected so a late completion
  // of an older session still becomes the learner's "Last practice" value.
  const sessions = await prisma.practiceSession.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, createdAt: true, completions: { select: { completedAt: true } } },
  });
  const latestByUserId = new Map<string, Date>();
  const consider = (userId: string, date: Date) => {
    const current = latestByUserId.get(userId);
    if (!current || date > current) latestByUserId.set(userId, date);
  };
  for (const session of sessions) {
    consider(session.userId, session.createdAt);
    for (const completion of session.completions) consider(session.userId, completion.completedAt);
  }
  return latestByUserId;
}

export async function getAdminUsersPage(
  {
    query,
    status,
    practiced = "all",
    page,
  }: {
    query: string;
    status: AdminUserStatusFilter;
    practiced?: AdminUserPracticeFilter;
    page: number;
  },
  now = new Date(),
) {
  const practiceWhere = userPracticeWhere(practiced, now);
  const where: Prisma.UserWhereInput = {
    ...userSearchWhere(query),
    ...userStatusWhere(status, now),
    ...(practiced === "all" ? {} : { AND: [practiceWhere] }),
  };
  const total = await prisma.user.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_USERS_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const records = await prisma.user.findMany({
    where,
    select: ADMIN_USER_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (currentPage - 1) * ADMIN_USERS_PAGE_SIZE,
    take: ADMIN_USERS_PAGE_SIZE,
  });

  const lastPracticeByUserId = await getLastPracticeByUserId(records.map((record) => record.id));
  return {
    users: records.map((record) => serializeUser(record, now, lastPracticeByUserId.get(record.id) ?? null)),
    total,
    page: currentPage,
    pageCount,
    query,
    status,
    practiced,
  };
}

function snapshotExerciseCount(value: unknown) {
  return Array.isArray(value) ? value.filter((exerciseId) => typeof exerciseId === "string").length : 0;
}

async function getAdminUserPracticeDetail(userId: string): Promise<{ practice: AdminUserPracticeDetail; lastPracticeAt: Date | null }> {
  const [sessionsStarted, sessionsCompleted, exerciseGroups, recentSessions] = await Promise.all([
    prisma.practiceSession.count({ where: { userId } }),
    prisma.practiceSession.count({ where: { userId, completedAt: { not: null } } }),
    prisma.practiceExerciseCompletion.groupBy({
      by: ["completionMethod"],
      where: { session: { userId } },
      _count: { _all: true },
    }),
    prisma.practiceSession.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 20,
      select: {
        id: true,
        createdAt: true,
        taskType: true,
        targetLevel: true,
        skillId: true,
        exerciseIds: true,
        completedAt: true,
        _count: { select: { completions: true } },
      },
    }),
  ]);
  const exercisesByMethod = { CORRECT: 0, SELF_REVIEW: 0, REVEALED: 0 };
  for (const group of exerciseGroups) exercisesByMethod[group.completionMethod] = group._count._all;
  const lastPracticeAt = recentSessions.reduce<Date | null>((latest, session) => {
    const candidate = session.completedAt && session.completedAt > session.createdAt ? session.completedAt : session.createdAt;
    return !latest || candidate > latest ? candidate : latest;
  }, null);

  return {
    lastPracticeAt,
    practice: {
      sessionsStarted,
      sessionsCompleted,
      exercisesDone: exercisesByMethod.CORRECT + exercisesByMethod.SELF_REVIEW + exercisesByMethod.REVEALED,
      exercisesByMethod,
      recentSessions: recentSessions.map((session) => ({
        id: session.id,
        createdAt: session.createdAt.toISOString(),
        taskType: session.taskType,
        targetLevel: session.targetLevel,
        skillId: session.skillId,
        exerciseCount: snapshotExerciseCount(session.exerciseIds),
        exercisesDone: session._count.completions,
        completedAt: session.completedAt?.toISOString() ?? null,
      })),
    },
  };
}

export async function getAdminUserDetail(userId: string) {
  const [record, practiceDetail, lastPracticeByUserId] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: ADMIN_USER_SELECT }),
    getAdminUserPracticeDetail(userId),
    getLastPracticeByUserId([userId]),
  ]);
  return record
    ? serializeAdminUserDetail(record, practiceDetail.practice, new Date(), lastPracticeByUserId.get(userId) ?? null)
    : null;
}

// A CSV export intentionally is not paginated -- it is "everything matching
// the current filters," not one page of it -- but still needs a hard upper
// bound so an unfiltered export on a runaway-large table cannot become an
// unbounded query. Crucially, exceeding it must never silently produce a
// partial file: getAdminUsersForExport refuses instead (see
// AdminUsersExportResult), because a CSV that quietly omits records while
// claiming to be "the export" is worse than no export at all.
export const MAX_USERS_EXPORT_ROWS = 10_000;

export type AdminUsersExportResult =
  | { truncated: false; users: AdminUserListItem[] }
  | { truncated: true };

/**
 * A separate count() before this findMany would leave a window for a
 * matching user to be created in between -- the count could pass under the
 * cap while the findMany, racing behind it, silently omits the newly
 * matching row from an export that claims completeness. Requesting one row
 * past the cap in this single query sidesteps that race entirely: if it
 * comes back, the true total is unknowably over the cap and the caller must
 * refuse rather than guess; fewer than that and every row already in hand
 * is provably the whole set.
 */
export async function getAdminUsersForExport(
  {
    query,
    status,
    practiced = "all",
  }: {
    query: string;
    status: AdminUserStatusFilter;
    practiced?: AdminUserPracticeFilter;
  },
  now = new Date(),
): Promise<AdminUsersExportResult> {
  const practiceWhere = userPracticeWhere(practiced, now);
  const where: Prisma.UserWhereInput = {
    ...userSearchWhere(query),
    ...userStatusWhere(status, now),
    ...(practiced === "all" ? {} : { AND: [practiceWhere] }),
  };
  const records = await prisma.user.findMany({
    where,
    select: ADMIN_USER_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_USERS_EXPORT_ROWS + 1,
  });

  if (records.length > MAX_USERS_EXPORT_ROWS) {
    return { truncated: true };
  }

  const lastPracticeByUserId = await getLastPracticeByUserId(records.map((record) => record.id));
  return { truncated: false, users: records.map((record) => serializeUser(record, now, lastPracticeByUserId.get(record.id) ?? null)) };
}
