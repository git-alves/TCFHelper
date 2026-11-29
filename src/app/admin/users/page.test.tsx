import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentAdminUserMock, getAdminUsersPageMock, parseAdminUserListQueryMock } = vi.hoisted(() => ({
  getCurrentAdminUserMock: vi.fn(),
  getAdminUsersPageMock: vi.fn(),
  parseAdminUserListQueryMock: vi.fn(),
}));

vi.mock("@/components/admin-users-table", () => ({ AdminUsersTable: () => <div /> }));
vi.mock("@/components/admin-export-csv-button", () => ({ AdminExportCsvButton: () => <div /> }));
vi.mock("@/lib/app-user", () => {
  class AppUserProvisioningError extends Error {}
  return { AppUserProvisioningError, getCurrentAdminUser: getCurrentAdminUserMock };
});
vi.mock("@/lib/admin-users", () => ({
  getAdminUsersPage: getAdminUsersPageMock,
  parseAdminUserListQuery: parseAdminUserListQueryMock,
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

const { default: AdminUsersPage } = await import("./page");

beforeEach(() => {
  getCurrentAdminUserMock.mockResolvedValue({ id: "owner_1" });
  parseAdminUserListQueryMock.mockReturnValue({ query: "", status: "all", practiced: "last-7-days", page: 1 });
  getAdminUsersPageMock.mockResolvedValue({
    users: [],
    total: 0,
    page: 1,
    pageCount: 1,
    query: "",
    status: "all",
    practiced: "last-7-days",
  });
});

describe("/admin/users filters", () => {
  it("keeps the selected Practice filter inside the submitted filter form", async () => {
    const markup = renderToStaticMarkup(await AdminUsersPage({ searchParams: Promise.resolve({ practiced: "last-7-days" }) }));

    expect(markup).toMatch(/<form[^>]*action="\/admin\/users"[\s\S]*<select[^>]*name="practiced"[^>]*>.*<option value="last-7-days" selected=""/);
  });
});
