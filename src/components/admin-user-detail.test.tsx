import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminUserDetail } from "./admin-user-detail";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const baseUser = {
  id: "learner_1",
  email: "learner@example.com",
  name: "Learner Example",
  createdAt: "2026-08-10T12:00:00.000Z",
  lastSignInAt: "2026-10-22T09:00:00.000Z",
  lastActiveAt: "2026-10-23T10:30:00.000Z",
  lastPracticeAt: "2026-10-23T10:30:00.000Z",
  timezone: null,
  isAdmin: false,
  isBlocked: false,
  activatedAt: "2026-08-10T12:05:00.000Z",
  hasLiveAdmission: true,
  usage: {
    translation: {
      currentMinuteRequests: 2,
      currentMinuteCharacters: 300,
      currentMonthCharacters: 4_000,
    },
    examples: { currentDayRequests: 3 },
    corrections: { currentDayRequests: 1, currentMonthRequests: 8, currentDayFailed: 0, currentMonthFailed: 0 },
  },
  quotaOverride: {
    translationRequestsPerMinute: null,
    translationCharactersPerMinute: null,
    translationCharactersPerMonth: null,
    exampleGenerationsPerDay: 4,
    correctionRequestsPerDay: null,
  },
  effectiveQuotaLimits: {
    translationRequestsPerMinute: 20,
    translationCharactersPerMinute: 20_000,
    translationCharactersPerMonth: 100_000,
    exampleGenerationsPerDay: 4,
    correctionRequestsPerDay: 10,
  },
  practice: {
    sessionsStarted: 2,
    sessionsCompleted: 1,
    exercisesDone: 3,
    exercisesByMethod: { CORRECT: 1, SELF_REVIEW: 1, REVEALED: 1 },
    recentSessions: [
      {
        id: "session_1",
        createdAt: "2026-10-23T10:30:00.000Z",
        taskType: "TASK_2" as const,
        targetLevel: "C1" as const,
        skillId: "sectioned",
        exerciseCount: 3,
        exercisesDone: 2,
        completedAt: null,
      },
    ],
  },
};

describe("AdminUserDetail", () => {
  it("makes quota, activation reset, and the risky block action understandable", () => {
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, { user: baseUser, currentAdminId: "owner_1" }),
    );

    expect(markup).toContain("Quota overrides");
    expect(markup).toContain("Leave a field blank to use the global default");
    expect(markup).toContain("Enter <strong>0</strong> to pause only that API");
    expect(markup).toContain("Activation");
    expect(markup).toContain("Deactivate access");
    expect(markup).toContain("code they used remains permanently spent");
    expect(markup).toContain("Block user");
    expect(markup).toContain("Current API usage");
  });

  it("shows failed corrections beside the refunded counts on the detail page, omitting a zero", () => {
    const failed = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: {
          ...baseUser,
          usage: {
            ...baseUser.usage,
            corrections: { currentDayRequests: 2, currentMonthRequests: 9, currentDayFailed: 1, currentMonthFailed: 3 },
          },
        },
        currentAdminId: "owner_1",
      }),
    );
    expect(failed).toContain("today (1 failed)");
    expect(failed).toContain("9 this month (3 failed)");

    const clean = renderToStaticMarkup(createElement(AdminUserDetail, { user: baseUser, currentAdminId: "owner_1" }));
    expect(clean).not.toContain("failed)");
  });

  it("shows the last sign-in and last activity, or says the sign-in is not recorded yet", () => {
    const known = renderToStaticMarkup(createElement(AdminUserDetail, { user: baseUser, currentAdminId: "owner_1" }));
    expect(known).toContain("Last signed in Oct 22, 2026");
    expect(known).toContain("Last active Oct 23, 2026");

    const unknown = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, lastSignInAt: null, lastActiveAt: null, lastPracticeAt: null },
        currentAdminId: "owner_1",
      }),
    );
    expect(unknown).toContain("Last sign-in not recorded yet.");
    expect(unknown).not.toContain("Last active");
    expect(unknown).not.toContain("Last practice");
  });

  it("shows Practice totals, methods, and recent sessions in the learner's timezone", () => {
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, timezone: "America/Sao_Paulo" },
        currentAdminId: "owner_1",
      }),
    );

    expect(markup).toContain("Practice");
    expect(markup).toContain("Correct on own");
    expect(markup).toContain("Self-reviewed");
    expect(markup).toContain("Answer revealed");
    expect(markup).toContain("T2");
    expect(markup).toContain("C1");
    expect(markup).toContain("Full exercise");
    expect(markup).toContain("2 / 3");
    expect(markup).toContain("In progress");
    expect(markup).toContain("Oct 23, 2026, 7:30 AM");
    expect(markup).toContain("Last practice Oct 23, 2026");
  });

  it("shows an empty Practice state when the learner has no sessions", () => {
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, practice: { ...baseUser.practice, sessionsStarted: 0, recentSessions: [] } },
        currentAdminId: "owner_1",
      }),
    );

    expect(markup).toContain("This learner has not practiced yet.");
    expect(markup).not.toContain("Recent sessions");
  });

  it("removes the self-block action for the owner account", () => {
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, id: "owner_1", isAdmin: true },
        currentAdminId: "owner_1",
      }),
    );

    expect(markup).toContain("Owner account");
    expect(markup).toContain("Owner access");
    expect(markup).not.toContain("Awaiting access code");
    expect(markup).toContain("cannot be blocked");
    expect(markup).not.toContain("Block user");
    expect(markup).not.toContain("Deactivate access");
  });

  it("shows a distinct Access expired badge for a redeemed timed code that is no longer live, instead of the green Activated badge", () => {
    // Mirrors the AdminUsersTable fix: activatedAt alone is a historical
    // timestamp that survives past a timed code's derived expiry (the row
    // stays attached until the learner's own next request lazily detaches
    // it) -- the badge must reflect hasLiveAdmission, not activatedAt
    // truthiness, or an expired learner reads as still having access.
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, activatedAt: "2026-07-01T00:00:00.000Z", hasLiveAdmission: false },
        currentAdminId: "owner_1",
      }),
    );

    expect(markup).toContain("Access expired");
    expect(markup).not.toContain(">Activated ");
  });

  it("shows a learner who was deactivated that a new code is required", () => {
    const markup = renderToStaticMarkup(
      createElement(AdminUserDetail, {
        user: { ...baseUser, activatedAt: null, hasLiveAdmission: false },
        currentAdminId: "owner_1",
      }),
    );

    expect(markup).toContain("Awaiting access code");
    expect(markup).toContain("Awaiting new code");
    expect(markup).toContain("awaiting a newly issued access code");
    expect(markup).not.toContain("Deactivate access");
  });
});
