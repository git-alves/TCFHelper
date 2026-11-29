import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessCodeIsLiveWhere } from "@/lib/access-code-expiry";

const {
  userCountMock,
  userFindManyMock,
  accessCodeCountMock,
  translationAggregateMock,
  exampleAggregateMock,
  correctionAggregateMock,
  practiceSessionCountMock,
  practiceSessionFindManyMock,
  practiceSessionGroupByMock,
  getRecentAdminEventsMock,
} = vi.hoisted(() => ({
  userCountMock: vi.fn(),
  userFindManyMock: vi.fn(),
  accessCodeCountMock: vi.fn(),
  translationAggregateMock: vi.fn(),
  exampleAggregateMock: vi.fn(),
  correctionAggregateMock: vi.fn(),
  practiceSessionCountMock: vi.fn(),
  practiceSessionFindManyMock: vi.fn(),
  practiceSessionGroupByMock: vi.fn(),
  getRecentAdminEventsMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: userCountMock, findMany: userFindManyMock },
    accessCode: { count: accessCodeCountMock },
    translationQuota: { aggregate: translationAggregateMock },
    exampleGenerationQuota: { aggregate: exampleAggregateMock },
    correctionUsage: { aggregate: correctionAggregateMock },
    practiceSession: {
      count: practiceSessionCountMock,
      findMany: practiceSessionFindManyMock,
      groupBy: practiceSessionGroupByMock,
    },
  },
}));
vi.mock("@/lib/admin-event-log", () => ({
  getRecentAdminEvents: getRecentAdminEventsMock,
}));

const { getAdminOverviewStats, getGeminiRequestsToday } = await import("./admin-overview");

const NOW = new Date("2026-08-10T12:00:00.000Z");

beforeEach(() => {
  userCountMock.mockReset();
  userFindManyMock.mockReset();
  accessCodeCountMock.mockReset();
  translationAggregateMock.mockReset();
  exampleAggregateMock.mockReset();
  correctionAggregateMock.mockReset();
  practiceSessionCountMock.mockReset();
  practiceSessionFindManyMock.mockReset();
  practiceSessionGroupByMock.mockReset();
  getRecentAdminEventsMock.mockReset();
  userFindManyMock.mockResolvedValue([]);
  getRecentAdminEventsMock.mockResolvedValue([]);
  practiceSessionCountMock.mockImplementation(async (args: { where: { createdAt?: unknown; completedAt?: unknown } }) => {
    if (args.where.completedAt) return 3;
    if (args.where.createdAt) return 6;
    return 0;
  });
  practiceSessionFindManyMock.mockImplementation(async (args: { where: { OR: [{ createdAt: { gte: Date } }] } }) =>
    args.where.OR[0].createdAt.gte.getTime() === new Date("2026-08-03T12:00:00.000Z").getTime()
      ? [{ userId: "learner_1" }, { userId: "learner_2" }]
      : [{ userId: "learner_1" }, { userId: "learner_2" }, { userId: "learner_3" }],
  );
  practiceSessionGroupByMock.mockImplementation(async (args: { by: string[] }) =>
    args.by[0] === "targetLevel"
      ? [
          { targetLevel: "B2", _count: { _all: 2 } },
          { targetLevel: "C2", _count: { _all: 4 } },
        ]
      : [
          { taskType: "TASK_1", _count: { _all: 1 } },
          { taskType: "TASK_3", _count: { _all: 5 } },
        ],
  );

  userCountMock.mockImplementation(
    async (args?: {
      where?: { isBlocked?: boolean; redeemedAccessCodes?: unknown; lastActiveAt?: unknown };
    }) => {
      if (args?.where?.lastActiveAt) return 4;
      if (args?.where?.isBlocked) return 2;
      if (args?.where?.redeemedAccessCodes) return 30;
      return 50;
    },
  );
  accessCodeCountMock.mockImplementation(async (args?: { where?: { redeemedAt?: unknown } }) => {
    if (args?.where?.redeemedAt) return 30;
    return 40;
  });
  translationAggregateMock.mockResolvedValue({ _sum: { monthCharacterCount: 12_345 }, _count: { _all: 8 } });
  exampleAggregateMock.mockResolvedValue({ _sum: { dailyRequestCount: 20 }, _count: { _all: 5 } });
  mockCorrectionAggregates({
    day: { _sum: { dailyRequestCount: 7 }, _count: { _all: 3 } },
    month: { _sum: { monthlyRequestCount: 99, monthlyFailedCount: 11 } },
    failedDay: { _sum: { dailyFailedCount: 4 } },
  });
});

// The three correction aggregates are told apart by what they sum, not by call
// order, so reordering the queries cannot silently swap the figures.
function mockCorrectionAggregates(results: { day: unknown; month: unknown; failedDay: unknown }) {
  correctionAggregateMock.mockReset();
  correctionAggregateMock.mockImplementation(async (args: { _sum: Record<string, boolean> }) => {
    if (args._sum.monthlyRequestCount) return results.month;
    if (args._sum.dailyRequestCount) return results.day;
    return results.failedDay;
  });
}

describe("getAdminOverviewStats", () => {
  it("aggregates registered users, access codes, and current-window usage", async () => {
    const stats = await getAdminOverviewStats(NOW);

    expect(stats.users).toEqual({ total: 50, blocked: 2, activated: 30, onlineNow: 4 });
    expect(stats.accessCodes).toEqual({ total: 40, redeemed: 30, unredeemed: 10 });
    expect(stats.usage.translation).toEqual({ charactersThisMonth: 12_345, activeUsersThisMonth: 8 });
    expect(stats.usage.examples).toEqual({ requestsToday: 20, activeUsersToday: 5 });
    expect(stats.usage.corrections).toEqual({
      requestsToday: 7,
      requestsThisMonth: 99,
      activeUsersToday: 3,
      failedToday: 4,
      failedThisMonth: 11,
    });
    expect(stats.practice).toEqual({
      sessionsStartedToday: 6,
      sessionsStartedThisMonth: 6,
      sessionsCompletedThisMonth: 3,
      learnersPracticedLast7Days: 2,
      learnersPracticedLast30Days: 3,
      completionRateThisMonth: 0.5,
      sessionsThisMonthByLevel: { B2: 2, C1: 0, C2: 4 },
      sessionsThisMonthByTaskType: { TASK_1: 1, TASK_2: 0, TASK_3: 5 },
    });
  });

  it("returns a null completion rate rather than dividing by zero when no sessions started this month", async () => {
    practiceSessionCountMock.mockImplementation(async (args: { where: { createdAt?: unknown; completedAt?: unknown } }) =>
      args.where.completedAt ? 2 : 0,
    );

    const stats = await getAdminOverviewStats(NOW);

    expect(stats.practice.completionRateThisMonth).toBeNull();
  });

  it("counts learners via distinct bounded Practice activity queries", async () => {
    await getAdminOverviewStats(NOW);

    expect(practiceSessionFindManyMock).toHaveBeenCalledWith({
      where: {
        OR: [
          { createdAt: { gte: new Date("2026-08-03T12:00:00.000Z") } },
          { completions: { some: { completedAt: { gte: new Date("2026-08-03T12:00:00.000Z") } } } },
        ],
      },
      distinct: ["userId"],
      select: { userId: true },
    });
  });

  it("keeps the completion rate at or below 100% when an older session completes this month", async () => {
    practiceSessionCountMock.mockImplementation(async (args: { where: { createdAt?: unknown; completedAt?: unknown } }) => {
      if (args.where.createdAt && args.where.completedAt) return 2;
      if (args.where.completedAt) return 8;
      return 4;
    });

    const stats = await getAdminOverviewStats(NOW);

    expect(stats.practice.sessionsCompletedThisMonth).toBe(8);
    expect(stats.practice.completionRateThisMonth).toBe(0.5);
  });

  it("lists the most recent signups newest-first, each with its own reported timezone", async () => {
    userFindManyMock.mockResolvedValue([
      {
        id: "user_2",
        email: "newest@example.com",
        name: "Newest Learner",
        createdAt: new Date("2026-08-10T11:00:00.000Z"),
        timezone: "America/Sao_Paulo",
      },
      {
        id: "user_1",
        email: "earlier@example.com",
        name: null,
        createdAt: new Date("2026-08-10T09:00:00.000Z"),
        timezone: null,
      },
    ]);

    const stats = await getAdminOverviewStats(NOW);

    expect(userFindManyMock).toHaveBeenCalledWith({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 8,
      select: { id: true, email: true, name: true, createdAt: true, timezone: true },
    });
    expect(stats.recentSignups).toEqual([
      {
        id: "user_2",
        email: "newest@example.com",
        name: "Newest Learner",
        createdAt: "2026-08-10T11:00:00.000Z",
        timezone: "America/Sao_Paulo",
      },
      {
        id: "user_1",
        email: "earlier@example.com",
        name: null,
        createdAt: "2026-08-10T09:00:00.000Z",
        timezone: null,
      },
    ]);
  });

  it("surfaces the newest recorded events as live recent activity", async () => {
    const events = [
      { id: "event_1", occurredAt: "2026-08-10T11:00:00.000Z", message: "Access code redeemed." },
    ];
    getRecentAdminEventsMock.mockResolvedValue(events);

    const stats = await getAdminOverviewStats(NOW);

    expect(getRecentAdminEventsMock).toHaveBeenCalledWith();
    expect(stats.recentActivity).toBe(events);
  });

  it("filters each aggregate to the current UTC day/month boundary", async () => {
    await getAdminOverviewStats(NOW);

    expect(translationAggregateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { monthStartedAt: new Date("2026-08-01T00:00:00.000Z") } }),
    );
    expect(exampleAggregateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dayStartedAt: new Date("2026-08-10T00:00:00.000Z"),
          dailyRequestCount: { gt: 0 },
        },
      }),
    );
  });

  it("counts online users as active, unblocked accounts within the heartbeat threshold", async () => {
    await getAdminOverviewStats(NOW);

    expect(userCountMock).toHaveBeenCalledWith({
      where: { isBlocked: false, lastActiveAt: { gte: new Date("2026-08-10T11:58:00.000Z") } },
    });
  });

  it("treats redeemedAt as the durable single-use marker for the access-code redemption count", async () => {
    await getAdminOverviewStats(NOW);

    expect(accessCodeCountMock).toHaveBeenCalledWith({ where: { redeemedAt: { not: null } } });
  });

  it("counts Activated users by the same live-admission predicate the users list's own Activated filter uses", async () => {
    // A timed code past its expiry stays attached until the learner's own
    // next request lazily detaches it -- this must match the users list's
    // Activated/Unactivated filter exactly, or the overview tile and the
    // list disagree about who currently has access.
    await getAdminOverviewStats(NOW);

    expect(userCountMock).toHaveBeenCalledWith({
      where: { redeemedAccessCodes: { some: accessCodeIsLiveWhere(NOW) } },
    });
  });

  it("treats missing sums as zero", async () => {
    translationAggregateMock.mockResolvedValue({ _sum: { monthCharacterCount: null }, _count: { _all: 0 } });
    exampleAggregateMock.mockResolvedValue({ _sum: { dailyRequestCount: null }, _count: { _all: 0 } });
    mockCorrectionAggregates({
      day: { _sum: { dailyRequestCount: null }, _count: { _all: 0 } },
      month: { _sum: { monthlyRequestCount: null, monthlyFailedCount: null } },
      failedDay: { _sum: { dailyFailedCount: null } },
    });

    const stats = await getAdminOverviewStats(NOW);

    expect(stats.usage.translation.charactersThisMonth).toBe(0);
    expect(stats.usage.examples.requestsToday).toBe(0);
    expect(stats.usage.corrections.requestsToday).toBe(0);
    expect(stats.usage.corrections.requestsThisMonth).toBe(0);
    expect(stats.usage.corrections.failedToday).toBe(0);
    expect(stats.usage.corrections.failedThisMonth).toBe(0);
  });

  it("counts a learner whose corrections all failed in the failed total but not as an active learner", async () => {
    await getAdminOverviewStats(NOW);

    const day = new Date("2026-08-10T00:00:00.000Z");
    // Active learners and received corrections exclude zero-work rows ...
    expect(correctionAggregateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { dayStartedAt: day, dailyRequestCount: { gt: 0 } } }),
    );
    // ... while the failed total must read every row of the window, because a
    // learner whose attempts all failed is exactly a row at zero requests.
    expect(correctionAggregateMock).toHaveBeenCalledWith({
      where: { dayStartedAt: day },
      _sum: { dailyFailedCount: true },
    });
    expect(correctionAggregateMock).toHaveBeenCalledWith({
      where: { monthStartedAt: new Date("2026-08-01T00:00:00.000Z") },
      _sum: { monthlyRequestCount: true, monthlyFailedCount: true },
    });
  });
});

describe("getGeminiRequestsToday", () => {
  it("sums today's provider calls from the never-refunded attempt counts", async () => {
    exampleAggregateMock.mockReset();
    exampleAggregateMock.mockResolvedValue({ _sum: { dailyAttemptCount: 12 } });
    correctionAggregateMock.mockReset();
    correctionAggregateMock.mockResolvedValue({ _sum: { dailyAttemptCount: 9 } });

    await expect(getGeminiRequestsToday(NOW)).resolves.toEqual({
      correctionRequestsToday: 9,
      exampleRequestsToday: 12,
    });
  });

  it("counts failed calls: reads the attempt count, not the refundable request count", async () => {
    // 7 corrections received and 2 that failed and were refunded: the request
    // count says 7, but the key was called 9 times.
    exampleAggregateMock.mockReset();
    exampleAggregateMock.mockResolvedValue({ _sum: { dailyAttemptCount: 0 } });
    correctionAggregateMock.mockReset();
    correctionAggregateMock.mockImplementation(async (args: { _sum: Record<string, boolean> }) =>
      args._sum.dailyAttemptCount ? { _sum: { dailyAttemptCount: 9 } } : { _sum: { dailyRequestCount: 7 } },
    );

    const today = await getGeminiRequestsToday(NOW);

    expect(today.correctionRequestsToday).toBe(9);
    expect(correctionAggregateMock).toHaveBeenCalledWith({
      where: { dayStartedAt: new Date("2026-08-10T00:00:00.000Z") },
      _sum: { dailyAttemptCount: true },
    });
    expect(exampleAggregateMock).toHaveBeenCalledWith({
      where: { dayStartedAt: new Date("2026-08-10T00:00:00.000Z") },
      _sum: { dailyAttemptCount: true },
    });
  });

  it("treats missing sums as zero", async () => {
    exampleAggregateMock.mockReset();
    exampleAggregateMock.mockResolvedValue({ _sum: { dailyAttemptCount: null } });
    correctionAggregateMock.mockReset();
    correctionAggregateMock.mockResolvedValue({ _sum: { dailyAttemptCount: null } });

    await expect(getGeminiRequestsToday(NOW)).resolves.toEqual({
      correctionRequestsToday: 0,
      exampleRequestsToday: 0,
    });
  });
});
