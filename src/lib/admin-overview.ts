import "server-only";

import { prisma } from "@/lib/prisma";
import { accessCodeIsLiveWhere } from "@/lib/access-code-expiry";
import { getRecentAdminEvents, type AdminEventLogItem } from "@/lib/admin-event-log";
import { ONLINE_THRESHOLD_MS } from "@/lib/presence-limits";

export type AdminRecentSignup = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  // IANA zone reported by the learner's own browser (see TimezoneReporter).
  // Null until their first visit after this column shipped.
  timezone: string | null;
};

export type AdminOverviewStats = {
  users: {
    total: number;
    blocked: number;
    activated: number;
    onlineNow: number;
  };
  // Newest first, regardless of where each learner is -- displayed with
  // each row's own reported timezone rather than one shared clock.
  recentSignups: AdminRecentSignup[];
  // The newest recorded events across the whole app (corrections hitting a
  // quota, access-code redemptions, provider failures, sign-ins, etc.) --
  // "important activity" beyond just signing up, live rather than the
  // paginated operational log.
  recentActivity: AdminEventLogItem[];
  accessCodes: {
    total: number;
    redeemed: number;
    unredeemed: number;
  };
  usage: {
    translation: { charactersThisMonth: number; activeUsersThisMonth: number };
    examples: { requestsToday: number; activeUsersToday: number };
    corrections: {
      requestsToday: number;
      requestsThisMonth: number;
      activeUsersToday: number;
      // Corrections refunded after an AI-provider failure; not in the request counts.
      failedToday: number;
      failedThisMonth: number;
    };
  };
  practice: {
    sessionsStartedToday: number;
    sessionsStartedThisMonth: number;
    sessionsCompletedThisMonth: number;
    learnersPracticedLast7Days: number;
    learnersPracticedLast30Days: number;
    completionRateThisMonth: number | null;
    sessionsThisMonthByLevel: Record<"B2" | "C1" | "C2", number>;
    sessionsThisMonthByTaskType: Record<"TASK_1" | "TASK_2" | "TASK_3", number>;
  };
};

const RECENT_SIGNUPS_LIMIT = 8;

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfUtcMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export interface GeminiRequestsToday {
  correctionRequestsToday: number;
  exampleRequestsToday: number;
}

/**
 * Feeds the admin settings API's per-key consumption bar
 * (src/lib/app-config.ts): how many provider calls this app made today, per
 * feature. It sums each table's never-refunded attempt count, not the
 * request count: a call that failed (or whose result could not be saved) is
 * refunded out of the request count but still reached the provider and can
 * still have cost tokens, and a call refused before the provider was reached
 * is never counted in either. The counters do not record which provider a call
 * went to, so the figure is per feature, for whichever provider that feature
 * had configured when each call was made.
 *
 * Known undercount: the attempt columns were added later with a default of 0,
 * and a deployment still running the previous code increments only the request
 * count. A row written that way keeps attempts at 0 (or short) for its UTC
 * day, so on the day of the rollout the bar can read lower than the calls
 * actually made. It corrects itself from the next UTC day, when every row
 * starts counting attempts again; nothing is backfilled.
 */
export async function getGeminiRequestsToday(now = new Date()): Promise<GeminiRequestsToday> {
  const currentDayStart = startOfUtcDay(now);

  const [exampleDayAgg, correctionDayAgg] = await Promise.all([
    prisma.exampleGenerationQuota.aggregate({
      where: { dayStartedAt: currentDayStart },
      _sum: { dailyAttemptCount: true },
    }),
    prisma.correctionUsage.aggregate({
      where: { dayStartedAt: currentDayStart },
      _sum: { dailyAttemptCount: true },
    }),
  ]);

  return {
    correctionRequestsToday: correctionDayAgg._sum.dailyAttemptCount ?? 0,
    exampleRequestsToday: exampleDayAgg._sum.dailyAttemptCount ?? 0,
  };
}

/**
 * Aggregates only the currently-active rolling window for each quota table
 * (matching the same day/month boundary each reservation transaction writes),
 * so a stale row from a prior window is not double-counted as live usage.
 */
export async function getAdminOverviewStats(now = new Date()): Promise<AdminOverviewStats> {
  const currentDayStart = startOfUtcDay(now);
  const currentMonthStart = startOfUtcMonth(now);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    blockedUsers,
    activatedUsers,
    onlineNowUsers,
    totalAccessCodes,
    redeemedAccessCodes,
    translationMonthAgg,
    exampleDayAgg,
    correctionDayAgg,
    correctionMonthAgg,
    correctionFailedDayAgg,
    recentSignupRecords,
    recentActivity,
    practiceSessionsStartedToday,
    practiceSessionsStartedThisMonth,
    practiceSessionsCompletedThisMonth,
    practiceActivity,
    practiceSessionsByLevel,
    practiceSessionsByTaskType,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isBlocked: true } }),
    // Matches the users list's own Activated filter: a currently live
    // admission, not merely having redeemed a code at some point. A timed
    // code past its expiry stays attached until the learner's own next
    // request lazily detaches it, so a plain "redeemedAt is not null"
    // count would keep counting them here after the users list itself
    // already calls them unactivated / "Access expired".
    prisma.user.count({ where: { redeemedAccessCodes: { some: accessCodeIsLiveWhere(now) } } }),
    // isBlocked: false is redundant in practice (touchLastActive stops
    // updating the moment an account is blocked, so its timestamp ages out
    // within the threshold on its own) but makes the count exactly correct
    // even in that narrow blocked-while-still-recently-active window.
    prisma.user.count({
      where: { isBlocked: false, lastActiveAt: { gte: new Date(now.getTime() - ONLINE_THRESHOLD_MS) } },
    }),
    prisma.accessCode.count(),
    prisma.accessCode.count({ where: { redeemedAt: { not: null } } }),
    prisma.translationQuota.aggregate({
      where: { monthStartedAt: currentMonthStart },
      _sum: { monthCharacterCount: true },
      _count: { _all: true },
    }),
    prisma.exampleGenerationQuota.aggregate({
      // Failed provider calls refund dailyRequestCount but leave a cooldown
      // row behind. Do not report zero-work rows as active learners.
      where: { dayStartedAt: currentDayStart, dailyRequestCount: { gt: 0 } },
      _sum: { dailyRequestCount: true },
      _count: { _all: true },
    }),
    prisma.correctionUsage.aggregate({
      // Refunded failures leave dailyRequestCount at 0; like examples, do not
      // report a learner whose only attempts failed as an active learner.
      where: { dayStartedAt: currentDayStart, dailyRequestCount: { gt: 0 } },
      _sum: { dailyRequestCount: true },
      _count: { _all: true },
    }),
    prisma.correctionUsage.aggregate({
      where: { monthStartedAt: currentMonthStart },
      _sum: { monthlyRequestCount: true, monthlyFailedCount: true },
    }),
    // Not filtered on dailyRequestCount: failures are exactly the rows that may be at 0.
    prisma.correctionUsage.aggregate({
      where: { dayStartedAt: currentDayStart },
      _sum: { dailyFailedCount: true },
    }),
    prisma.user.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_SIGNUPS_LIMIT,
      select: { id: true, email: true, name: true, createdAt: true, timezone: true },
    }),
    getRecentAdminEvents(),
    prisma.practiceSession.count({ where: { createdAt: { gte: currentDayStart } } }),
    prisma.practiceSession.count({ where: { createdAt: { gte: currentMonthStart } } }),
    prisma.practiceSession.count({ where: { completedAt: { gte: currentMonthStart } } }),
    // A learner practiced when either kind of durable Practice activity occurred.
    // This one bounded query deliberately covers completions of an older session
    // too, rather than mistaking the session's creation time for its activity.
    prisma.practiceSession.findMany({
      where: {
        OR: [
          { createdAt: { gte: thirtyDaysAgo } },
          { completions: { some: { completedAt: { gte: thirtyDaysAgo } } } },
        ],
      },
      select: {
        userId: true,
        createdAt: true,
        completions: { where: { completedAt: { gte: thirtyDaysAgo } }, select: { completedAt: true } },
      },
    }),
    prisma.practiceSession.groupBy({
      by: ["targetLevel"],
      where: { createdAt: { gte: currentMonthStart } },
      _count: { _all: true },
    }),
    prisma.practiceSession.groupBy({
      by: ["taskType"],
      where: { createdAt: { gte: currentMonthStart } },
      _count: { _all: true },
    }),
  ]);

  const learnersPracticedSince = (cutoff: Date) => {
    const learnerIds = new Set<string>();
    for (const session of practiceActivity) {
      if (
        session.createdAt >= cutoff ||
        session.completions.some((completion) => completion.completedAt >= cutoff)
      ) {
        learnerIds.add(session.userId);
      }
    }
    return learnerIds.size;
  };
  const sessionsThisMonthByLevel = { B2: 0, C1: 0, C2: 0 };
  for (const group of practiceSessionsByLevel) {
    sessionsThisMonthByLevel[group.targetLevel] = group._count._all;
  }
  const sessionsThisMonthByTaskType = { TASK_1: 0, TASK_2: 0, TASK_3: 0 };
  for (const group of practiceSessionsByTaskType) {
    sessionsThisMonthByTaskType[group.taskType] = group._count._all;
  }

  return {
    users: {
      total: totalUsers,
      blocked: blockedUsers,
      activated: activatedUsers,
      onlineNow: onlineNowUsers,
    },
    recentSignups: recentSignupRecords.map((record) => ({
      id: record.id,
      email: record.email,
      name: record.name,
      createdAt: record.createdAt.toISOString(),
      timezone: record.timezone,
    })),
    recentActivity,
    accessCodes: {
      total: totalAccessCodes,
      redeemed: redeemedAccessCodes,
      unredeemed: totalAccessCodes - redeemedAccessCodes,
    },
    usage: {
      translation: {
        charactersThisMonth: translationMonthAgg._sum.monthCharacterCount ?? 0,
        activeUsersThisMonth: translationMonthAgg._count._all,
      },
      examples: {
        requestsToday: exampleDayAgg._sum.dailyRequestCount ?? 0,
        activeUsersToday: exampleDayAgg._count._all,
      },
      corrections: {
        requestsToday: correctionDayAgg._sum.dailyRequestCount ?? 0,
        requestsThisMonth: correctionMonthAgg._sum.monthlyRequestCount ?? 0,
        activeUsersToday: correctionDayAgg._count._all,
        failedToday: correctionFailedDayAgg._sum.dailyFailedCount ?? 0,
        failedThisMonth: correctionMonthAgg._sum.monthlyFailedCount ?? 0,
      },
    },
    practice: {
      sessionsStartedToday: practiceSessionsStartedToday,
      sessionsStartedThisMonth: practiceSessionsStartedThisMonth,
      sessionsCompletedThisMonth: practiceSessionsCompletedThisMonth,
      learnersPracticedLast7Days: learnersPracticedSince(sevenDaysAgo),
      learnersPracticedLast30Days: learnersPracticedSince(thirtyDaysAgo),
      completionRateThisMonth:
        practiceSessionsStartedThisMonth === 0
          ? null
          : practiceSessionsCompletedThisMonth / practiceSessionsStartedThisMonth,
      sessionsThisMonthByLevel,
      sessionsThisMonthByTaskType,
    },
  };
}
