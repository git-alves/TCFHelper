import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessCodeIsLiveWhere } from "@/lib/access-code-expiry";

const { countMock, findManyMock, findUniqueMock, practiceSessionCountMock, practiceSessionFindManyMock, practiceSessionGroupByMock, completionGroupByMock } = vi.hoisted(() => ({
  countMock: vi.fn(),
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
  practiceSessionCountMock: vi.fn(),
  practiceSessionFindManyMock: vi.fn(),
  practiceSessionGroupByMock: vi.fn(),
  completionGroupByMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      count: countMock,
      findMany: findManyMock,
      findUnique: findUniqueMock,
    },
    practiceSession: { count: practiceSessionCountMock, findMany: practiceSessionFindManyMock, groupBy: practiceSessionGroupByMock },
    practiceExerciseCompletion: { groupBy: completionGroupByMock },
  },
}));

const {
  getAdminUsersPage,
  getAdminUsersForExport,
  getAdminUserDetail,
  getCurrentAdminUsage,
  parseAdminUserListQuery,
  serializeQuotaOverride,
  MAX_USERS_EXPORT_ROWS,
} = await import("./admin-users");

function userRecord(overrides: {
  id?: string;
  redeemedAt?: Date | null;
  validityDays?: number | null;
  expiresAt?: Date | null;
  timezone?: string | null;
  lastSignInAt?: Date | null;
  lastActiveAt?: Date | null;
}) {
  const hasRedemption =
    overrides.redeemedAt !== undefined || overrides.validityDays !== undefined || overrides.expiresAt !== undefined;
  return {
    id: overrides.id ?? "user_1",
    email: "learner@example.com",
    name: null,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    lastSignInAt: overrides.lastSignInAt ?? null,
    lastActiveAt: overrides.lastActiveAt ?? null,
    lastPracticeAt: null,
    timezone: overrides.timezone ?? null,
    isAdmin: false,
    isBlocked: false,
    translationQuota: null,
    exampleGenerationQuota: null,
    correctionUsage: null,
    quotaOverride: null,
    redeemedAccessCodes: hasRedemption
      ? [
          {
            redeemedAt: overrides.redeemedAt ?? null,
            validityDays: overrides.validityDays ?? null,
            expiresAt: overrides.expiresAt ?? null,
          },
        ]
      : [],
  };
}

describe("admin user list helpers", () => {
  beforeEach(() => {
    countMock.mockReset();
    findManyMock.mockReset();
    findUniqueMock.mockReset();
    practiceSessionCountMock.mockReset();
    practiceSessionFindManyMock.mockReset();
    practiceSessionGroupByMock.mockReset();
    completionGroupByMock.mockReset();
    countMock.mockResolvedValue(0);
    findManyMock.mockResolvedValue([]);
    practiceSessionFindManyMock.mockResolvedValue([]);
    practiceSessionGroupByMock.mockResolvedValue([]);
    completionGroupByMock.mockResolvedValue([]);
  });

  it("normalizes a search, status, and rejects invalid page values", () => {
    expect(parseAdminUserListQuery({ query: "  learner@example.com  ", status: "blocked", page: "3" })).toEqual({
      query: "learner@example.com",
      status: "blocked",
      practiced: "all",
      page: 3,
    });
    expect(parseAdminUserListQuery({ query: undefined, status: "not-a-status", page: "-7" })).toEqual({
      query: "",
      status: "all",
      practiced: "all",
      page: 1,
    });
  });

  it("resolves a duplicated query-string param to its first value, matching URLSearchParams#get", () => {
    expect(parseAdminUserListQuery({ query: ["a", "b"], status: ["blocked", "admin"], practiced: ["last-7-days", "all"], page: ["2", "9"] })).toEqual({
      query: "a",
      status: "blocked",
      practiced: "last-7-days",
      page: 2,
    });
  });

  it("filters to blocked or admin accounts without referencing access codes", async () => {
    await getAdminUsersPage({ query: "", status: "blocked", page: 1 });
    expect(countMock).toHaveBeenLastCalledWith({ where: { AND: [{}, { isBlocked: true }, {}] } });

    await getAdminUsersPage({ query: "", status: "admin", page: 1 });
    expect(countMock).toHaveBeenLastCalledWith({ where: { AND: [{}, { isAdmin: true }, {}] } });
  });

  it("classifies activated/unactivated by currently live admission, not merely having ever redeemed, via a single bounded relation filter rather than a separate id-materializing query", async () => {
    const now = new Date("2026-08-10T12:00:00.000Z");
    const isLive = { OR: [{ expiresAt: null, validityDays: null }, { expiresAt: { gt: now } }] };

    await getAdminUsersPage({ query: "", status: "activated", page: 1 }, now);
    // One single count() call -- no separate query materializes an id list
    // first, so there is no window between two queries for a redemption,
    // reset, or expiry to land in and be missed.
    expect(countMock).toHaveBeenCalledTimes(1);
    expect(countMock).toHaveBeenLastCalledWith({
      where: { AND: [{}, { redeemedAccessCodes: { some: isLive } }, {}] },
    });

    await getAdminUsersPage({ query: "", status: "unactivated", page: 1 }, now);
    expect(countMock).toHaveBeenLastCalledWith({
      where: { AND: [{}, { isAdmin: false, redeemedAccessCodes: { none: isLive } }, {}] },
    });
  });

  it("wires the status filter through the same accessCodeIsLiveWhere predicate access-code-expiry.ts defines, not a hand-rolled duplicate", async () => {
    // Keeping this one source of truth (rather than reimplementing the
    // predicate here too) is what makes the mixed-version-rollout safety
    // guarantee (requiring validityDays null alongside expiresAt null
    // before trusting "lifetime" -- see access-code-expiry.test.ts) apply
    // here automatically instead of needing to be re-verified per caller.
    const now = new Date("2026-08-10T12:00:00.000Z");

    await getAdminUsersPage({ query: "", status: "activated", page: 1 }, now);
    expect(countMock).toHaveBeenLastCalledWith({
      where: { AND: [{}, { redeemedAccessCodes: { some: accessCodeIsLiveWhere(now) } }, {}] },
    });
  });

  it("does not exclude the activation-exempt owner as blocked or admin filters", async () => {
    await getAdminUsersPage({ query: "", status: "all", page: 1 });
    expect(countMock).toHaveBeenLastCalledWith({ where: { AND: [{}, {}, {}] } });
  });

  it("combines a search query with a status filter", async () => {
    await getAdminUsersPage({ query: "learner@example.com", status: "blocked", page: 1 });

    expect(countMock).toHaveBeenLastCalledWith({
      where: { AND: [
        { OR: [
          { email: { contains: "learner@example.com", mode: "insensitive" } },
          { name: { contains: "learner@example.com", mode: "insensitive" } },
        ] },
        { isBlocked: true },
        {},
      ] },
    });
  });

  it("combines the independent 7-day Practice filter with search/status and keeps it through pagination", async () => {
    const now = new Date("2026-08-10T12:00:00.000Z");
    countMock.mockResolvedValue(26);

    const page = await getAdminUsersPage({ query: "learner", status: "blocked", practiced: "last-7-days", page: 2 }, now);

    const practiceWhere = {
      OR: [
        { practiceSessions: { some: { createdAt: { gte: new Date("2026-08-03T12:00:00.000Z") } } } },
        { practiceSessions: { some: { completions: { some: { completedAt: { gte: new Date("2026-08-03T12:00:00.000Z") } } } } } },
      ],
    };
    expect(countMock).toHaveBeenLastCalledWith({
      where: { AND: [
        { OR: [
          { email: { contains: "learner", mode: "insensitive" } },
          { name: { contains: "learner", mode: "insensitive" } },
        ] },
        { isBlocked: true },
        practiceWhere,
      ] },
    });
    expect(findManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 25, take: 25 }));
    expect(page).toMatchObject({ page: 2, pageCount: 2, practiced: "last-7-days" });
  });

  it("does not show a previous minute, day, or month as current usage", () => {
    const now = new Date("2026-08-10T12:34:45.000Z");
    const usage = getCurrentAdminUsage(
      {
        translationQuota: {
          minuteStartedAt: new Date("2026-08-10T12:33:00.000Z"),
          minuteRequestCount: 8,
          minuteCharacterCount: 900,
          monthStartedAt: new Date("2026-07-01T00:00:00.000Z"),
          monthCharacterCount: 8_000,
        },
        exampleGenerationQuota: {
          dayStartedAt: new Date("2026-08-09T00:00:00.000Z"),
          dailyRequestCount: 4,
        },
        correctionUsage: {
          dayStartedAt: new Date("2026-08-09T00:00:00.000Z"),
          dailyRequestCount: 3,
          dailyFailedCount: 2,
          monthStartedAt: new Date("2026-07-01T00:00:00.000Z"),
          monthlyRequestCount: 21,
          monthlyFailedCount: 6,
        },
      },
      now,
    );

    expect(usage).toEqual({
      translation: {
        currentMinuteRequests: 0,
        currentMinuteCharacters: 0,
        currentMonthCharacters: 0,
      },
      examples: { currentDayRequests: 0 },
      corrections: { currentDayRequests: 0, currentMonthRequests: 0, currentDayFailed: 0, currentMonthFailed: 0 },
    });
  });

  it("reports every counter that belongs to its active UTC window", () => {
    const now = new Date("2026-08-10T12:34:45.000Z");
    const usage = getCurrentAdminUsage(
      {
        translationQuota: {
          minuteStartedAt: new Date("2026-08-10T12:34:00.000Z"),
          minuteRequestCount: 2,
          minuteCharacterCount: 256,
          monthStartedAt: new Date("2026-08-01T00:00:00.000Z"),
          monthCharacterCount: 6_400,
        },
        exampleGenerationQuota: {
          dayStartedAt: new Date("2026-08-10T00:00:00.000Z"),
          dailyRequestCount: 5,
        },
        correctionUsage: {
          dayStartedAt: new Date("2026-08-10T00:00:00.000Z"),
          dailyRequestCount: 2,
          dailyFailedCount: 1,
          monthStartedAt: new Date("2026-08-01T00:00:00.000Z"),
          monthlyRequestCount: 11,
          monthlyFailedCount: 4,
        },
      },
      now,
    );

    expect(usage).toEqual({
      translation: {
        currentMinuteRequests: 2,
        currentMinuteCharacters: 256,
        currentMonthCharacters: 6_400,
      },
      examples: { currentDayRequests: 5 },
      corrections: { currentDayRequests: 2, currentMonthRequests: 11, currentDayFailed: 1, currentMonthFailed: 4 },
    });
  });

  it("reports failed corrections per window: a new day clears the day's failures but not the month's", () => {
    const usage = getCurrentAdminUsage(
      {
        translationQuota: null,
        exampleGenerationQuota: null,
        correctionUsage: {
          dayStartedAt: new Date("2026-08-09T00:00:00.000Z"),
          dailyRequestCount: 3,
          dailyFailedCount: 2,
          monthStartedAt: new Date("2026-08-01T00:00:00.000Z"),
          monthlyRequestCount: 12,
          monthlyFailedCount: 5,
        },
      },
      new Date("2026-08-10T12:34:45.000Z"),
    );

    expect(usage.corrections).toEqual({
      currentDayRequests: 0,
      currentMonthRequests: 12,
      currentDayFailed: 0,
      currentMonthFailed: 5,
    });
  });

  it("keeps null overrides distinct from an intentional zero", () => {
    expect(serializeQuotaOverride(null)).toEqual({
      translationRequestsPerMinute: null,
      translationCharactersPerMinute: null,
      translationCharactersPerMonth: null,
      exampleGenerationsPerDay: null,
      correctionRequestsPerDay: null,
    });
    expect(
      serializeQuotaOverride({
        translationRequestsPerMinute: 0,
        translationCharactersPerMinute: null,
        translationCharactersPerMonth: null,
        exampleGenerationsPerDay: null,
        correctionRequestsPerDay: null,
      }),
    ).toMatchObject({ translationRequestsPerMinute: 0 });
  });

  it("serializes the last sign-in and last activity, with null when none is recorded", async () => {
    findManyMock.mockResolvedValue([
      userRecord({
        id: "user_seen",
        lastSignInAt: new Date("2026-10-22T09:00:00.000Z"),
        lastActiveAt: new Date("2026-10-23T10:30:00.000Z"),
      }),
      userRecord({ id: "user_unseen" }),
    ]);

    const page = await getAdminUsersPage({ query: "", status: "all", page: 1 });
    const byId = Object.fromEntries(page.users.map((user) => [user.id, user]));

    expect(byId.user_seen).toMatchObject({
      lastSignInAt: "2026-10-22T09:00:00.000Z",
      lastActiveAt: "2026-10-23T10:30:00.000Z",
    });
    expect(byId.user_unseen).toMatchObject({ lastSignInAt: null, lastActiveAt: null });
  });

  it("computes last Practice in one batched query for the page, including later exercise completions", async () => {
    findManyMock.mockResolvedValue([userRecord({ id: "user_1" }), userRecord({ id: "user_2" })]);
    practiceSessionGroupByMock.mockResolvedValue([
      { userId: "user_1", _max: { createdAt: new Date("2026-10-01T10:00:00.000Z") } },
      { userId: "user_2", _max: { createdAt: new Date("2026-10-02T10:00:00.000Z") } },
    ]);
    completionGroupByMock.mockResolvedValue([{ sessionId: "session_1", _max: { completedAt: new Date("2026-10-04T10:00:00.000Z") } }]);
    practiceSessionFindManyMock.mockResolvedValue([{ id: "session_1", userId: "user_1" }]);

    const page = await getAdminUsersPage({ query: "", status: "all", page: 1 });

    expect(practiceSessionFindManyMock).toHaveBeenCalledWith({
      where: { userId: { in: ["user_1", "user_2"] } },
      select: { id: true, userId: true },
    });
    expect(completionGroupByMock).toHaveBeenCalledWith({
      by: ["sessionId"],
      where: { session: { userId: { in: ["user_1", "user_2"] } } },
      _max: { completedAt: true },
    });
    expect(page.users).toMatchObject([
      { id: "user_1", lastPracticeAt: "2026-10-04T10:00:00.000Z" },
      { id: "user_2", lastPracticeAt: "2026-10-02T10:00:00.000Z" },
    ]);
  });

  it("aggregates a learner's Practice totals and limits the session history to twenty rows", async () => {
    findUniqueMock.mockResolvedValue(userRecord({ id: "user_1" }));
    practiceSessionCountMock.mockResolvedValueOnce(4).mockResolvedValueOnce(3);
    completionGroupByMock.mockResolvedValue([
      { completionMethod: "CORRECT", _count: { _all: 1 } },
      { completionMethod: "SELF_REVIEW", _count: { _all: 2 } },
      { completionMethod: "REVEALED", _count: { _all: 3 } },
    ]);
    practiceSessionGroupByMock.mockResolvedValue([{ userId: "user_1", _max: { createdAt: new Date("2026-10-05T10:00:00.000Z") } }]);
    practiceSessionFindManyMock.mockImplementation(async (args: { orderBy?: unknown }) => {
      if (!args.orderBy) return [{ id: "session_1", userId: "user_1" }];
      return [{
        id: "session_1",
        createdAt: new Date("2026-10-04T10:00:00.000Z"),
        taskType: "TASK_2",
        targetLevel: "C1",
        skillId: "sectioned",
        exerciseIds: ["exercise_1", "exercise_2"],
        completedAt: new Date("2026-10-04T11:00:00.000Z"),
        _count: { completions: 2 },
      }];
    });

    const detail = await getAdminUserDetail("user_1");

    expect(practiceSessionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "user_1" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 20,
    }));
    expect(detail?.practice).toEqual({
      sessionsStarted: 4,
      sessionsCompleted: 3,
      exercisesDone: 6,
      exercisesByMethod: { CORRECT: 1, SELF_REVIEW: 2, REVEALED: 3 },
      recentSessions: [{
        id: "session_1",
        createdAt: "2026-10-04T10:00:00.000Z",
        taskType: "TASK_2",
        targetLevel: "C1",
        skillId: "sectioned",
        exerciseCount: 2,
        exercisesDone: 2,
        completedAt: "2026-10-04T11:00:00.000Z",
      }],
    });
  });

  it("does not query Practice records when the requested learner does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);

    await expect(getAdminUserDetail("missing_user")).resolves.toBeNull();

    expect(practiceSessionCountMock).not.toHaveBeenCalled();
    expect(practiceSessionFindManyMock).not.toHaveBeenCalled();
    expect(completionGroupByMock).not.toHaveBeenCalled();
  });

  it("keeps activatedAt (historical) distinct from hasLiveAdmission (current) for an expired timed code", async () => {
    const now = new Date("2026-08-10T12:00:00.000Z");
    findManyMock.mockResolvedValue([
      userRecord({ id: "user_never", redeemedAt: undefined }),
      userRecord({ id: "user_lifetime", redeemedAt: new Date("2026-01-01T00:00:00.000Z"), expiresAt: null }),
      userRecord({
        id: "user_live_timed",
        redeemedAt: new Date("2026-08-09T00:00:00.000Z"),
        expiresAt: new Date("2026-08-16T00:00:00.000Z"),
      }),
      userRecord({
        id: "user_expired_timed",
        redeemedAt: new Date("2026-07-01T00:00:00.000Z"),
        expiresAt: new Date("2026-07-08T00:00:00.000Z"),
      }),
    ]);

    const page = await getAdminUsersPage({ query: "", status: "all", page: 1 }, now);
    const byId = Object.fromEntries(page.users.map((user) => [user.id, user]));

    expect(byId.user_never).toMatchObject({ activatedAt: null, hasLiveAdmission: false });
    expect(byId.user_lifetime).toMatchObject({
      activatedAt: "2026-01-01T00:00:00.000Z",
      hasLiveAdmission: true,
    });
    expect(byId.user_live_timed).toMatchObject({
      activatedAt: "2026-08-09T00:00:00.000Z",
      hasLiveAdmission: true,
    });
    // The historical redemption date is preserved even though the code's
    // window has since elapsed -- only hasLiveAdmission reflects that it no
    // longer grants access. A UI that used activatedAt truthiness alone (as
    // the users table badge once did) would wrongly call this "Activated".
    expect(byId.user_expired_timed).toMatchObject({
      activatedAt: "2026-07-01T00:00:00.000Z",
      hasLiveAdmission: false,
    });
  });

  it("falls back to deriving hasLiveAdmission for a mixed-version-rollout row (validityDays set, expiresAt never persisted)", async () => {
    // Complements the userStatusWhere test above: the WHERE clause itself
    // cannot use this fallback (Prisma can't express the date arithmetic),
    // but the per-row display can and does, via resolveExpiresAt -- so a
    // gap row that a search/status filter didn't exclude still renders
    // with the correct badge instead of a wrong "Activated".
    const now = new Date("2026-08-10T12:00:00.000Z");
    findManyMock.mockResolvedValue([
      userRecord({
        id: "user_gap_expired",
        redeemedAt: new Date("2026-08-01T00:00:00.000Z"),
        validityDays: 3,
        expiresAt: null,
      }),
      userRecord({
        id: "user_gap_live",
        redeemedAt: new Date("2026-08-09T00:00:00.000Z"),
        validityDays: 7,
        expiresAt: null,
      }),
    ]);

    const page = await getAdminUsersPage({ query: "", status: "all", page: 1 }, now);
    const byId = Object.fromEntries(page.users.map((user) => [user.id, user]));

    expect(byId.user_gap_expired).toMatchObject({ hasLiveAdmission: false });
    expect(byId.user_gap_live).toMatchObject({ hasLiveAdmission: true });
  });
});

describe("getAdminUsersForExport", () => {
  beforeEach(() => {
    countMock.mockReset();
    findManyMock.mockReset();
    findManyMock.mockResolvedValue([]);
  });

  it("requests one row past the cap in a single query, not a separate count, to avoid a TOCTOU gap between counting and fetching", async () => {
    await getAdminUsersForExport({ query: "", status: "all" });

    expect(countMock).not.toHaveBeenCalled();
    expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({ take: MAX_USERS_EXPORT_ROWS + 1 }));
  });

  it("refuses instead of silently truncating when the sentinel row past the cap comes back", async () => {
    findManyMock.mockResolvedValue(
      Array.from({ length: MAX_USERS_EXPORT_ROWS + 1 }, (_, index) => userRecord({ id: `user_${index}` })),
    );

    const result = await getAdminUsersForExport({ query: "", status: "all" });

    expect(result).toEqual({ truncated: true });
  });

  it("returns every row when the result is within the cap", async () => {
    findManyMock.mockResolvedValue([userRecord({ id: "user_1" })]);

    const result = await getAdminUsersForExport({ query: "", status: "all" });

    expect(result.truncated).toBe(false);
    if (!result.truncated) {
      expect(result.users).toHaveLength(1);
    }
  });
});
