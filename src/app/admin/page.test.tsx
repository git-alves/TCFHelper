import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentAdminUserMock, getAdminOverviewStatsMock, getModelChainAdminStatusMock } = vi.hoisted(() => ({
  getCurrentAdminUserMock: vi.fn(),
  getAdminOverviewStatsMock: vi.fn(),
  getModelChainAdminStatusMock: vi.fn(),
}));

vi.mock("@/components/admin-online-now-tile", () => ({ AdminOnlineNowTile: () => <div /> }));
vi.mock("@/components/admin-recent-activity-feed", () => ({ AdminRecentActivityFeed: () => <div /> }));
vi.mock("@/components/admin-recent-signups-feed", () => ({ AdminRecentSignupsFeed: () => <div /> }));
vi.mock("@/lib/app-user", () => {
  class AppUserProvisioningError extends Error {}
  return { AppUserProvisioningError, getCurrentAdminUser: getCurrentAdminUserMock };
});
vi.mock("@/lib/admin-overview", () => ({ getAdminOverviewStats: getAdminOverviewStatsMock }));
vi.mock("@/lib/model-chain", () => ({ getModelChainAdminStatus: getModelChainAdminStatusMock }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

const { default: AdminOverviewPage } = await import("./page");

beforeEach(() => {
  getCurrentAdminUserMock.mockResolvedValue({ id: "owner_1" });
  getModelChainAdminStatusMock.mockResolvedValue({ alerts: [] });
  getAdminOverviewStatsMock.mockResolvedValue({
    users: { total: 1, blocked: 0, activated: 1, onlineNow: 1 },
    recentSignups: [],
    recentActivity: [],
    accessCodes: { total: 1, redeemed: 1, unredeemed: 0 },
    usage: {
      translation: { charactersThisMonth: 0, activeUsersThisMonth: 0 },
      examples: { requestsToday: 0, activeUsersToday: 0 },
      corrections: { requestsToday: 0, requestsThisMonth: 0, activeUsersToday: 0, failedToday: 0, failedThisMonth: 0 },
    },
    practice: {
      sessionsStartedToday: 2,
      sessionsStartedThisMonth: 4,
      sessionsCompletedThisMonth: 3,
      learnersPracticedLast7Days: 2,
      learnersPracticedLast30Days: 3,
      completionRateThisMonth: 0.75,
      sessionsThisMonthByLevel: { B2: 1, C1: 2, C2: 1 },
      sessionsThisMonthByTaskType: { TASK_1: 1, TASK_2: 1, TASK_3: 2 },
    },
  });
});

describe("/admin Practice overview", () => {
  it("renders all Practice measures and monthly breakdowns", async () => {
    const markup = renderToStaticMarkup(await AdminOverviewPage());

    expect(markup).toContain("Practice");
    expect(markup).toContain("Started today");
    expect(markup).toContain("Completed this month");
    expect(markup).toContain("Practiced in last 7 days");
    expect(markup).toContain("75%");
    expect(markup).toContain("B2");
    expect(markup).toContain("T3");
  });

  it("renders an em dash rather than a completion rate when no monthly sessions started", async () => {
    getAdminOverviewStatsMock.mockResolvedValueOnce({
      ...(await getAdminOverviewStatsMock()),
      practice: {
        ...(await getAdminOverviewStatsMock()).practice,
        sessionsStartedThisMonth: 0,
        completionRateThisMonth: null,
      },
    });

    const markup = renderToStaticMarkup(await AdminOverviewPage());

    expect(markup).toContain("Completion rate this month");
    expect(markup).toContain("—");
  });
});
