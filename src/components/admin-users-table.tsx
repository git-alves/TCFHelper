import Link from "next/link";
import { AdminUserAccountStatus } from "@/components/admin-user-account-status";
import { formatCorrectionUsage } from "@/lib/admin-correction-usage-format";
import type { AdminUserListItem } from "@/lib/admin-users";

interface AdminUsersTableProps {
  users: AdminUserListItem[];
  currentAdminId: string;
}

// Rendered server-side; an unqualified format would silently use the server
// process's own timezone. Pin it to the learner's own reported zone when
// known (see TimezoneReporter), UTC otherwise, so a join date near midnight
// never reads as the wrong calendar day.
function formattedDate(value: string, timeZone: string | null) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timeZone ?? "UTC" }).format(new Date(value));
}

// Always UTC, never the learner's own zone: in a table whose point is to
// compare recency across learners, mixed zones make "who signed in most
// recently" impossible to scan. The column header states the zone.
function formattedDateTimeUtc(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
    new Date(value),
  );
}

function count(value: number) {
  return value.toLocaleString("en-US");
}

export function AdminUsersTable({ users, currentAdminId }: AdminUsersTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-black/[.1] dark:border-white/[.15]">
      <table className="min-w-[1000px] w-full border-collapse text-left text-sm">
        <caption className="sr-only">Registered learners and their current usage</caption>
        <thead className="border-b border-black/[.1] bg-black/[.025] text-xs uppercase tracking-wide text-zinc-600 dark:border-white/[.15] dark:bg-white/[.04] dark:text-zinc-400">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Learner</th>
            <th scope="col" className="px-4 py-3 font-medium">Joined</th>
            <th scope="col" className="px-4 py-3 font-medium">Last sign-in (UTC)</th>
            <th scope="col" className="px-4 py-3 font-medium">Last practice (UTC)</th>
            <th scope="col" className="px-4 py-3 font-medium">Access</th>
            <th scope="col" className="px-4 py-3 font-medium">Current usage</th>
            <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[.08] dark:divide-white/[.12]">
          {users.map((user) => {
            const currentAdmin = user.id === currentAdminId;
            return (
              <tr key={user.id} className="align-top">
                <td className="px-4 py-4">
                  <Link href={`/admin/users/${user.id}`} className="font-medium underline underline-offset-4 hover:text-violet-700 dark:hover:text-violet-300">
                    {user.name ?? user.email}
                  </Link>
                  {user.name && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{user.email}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {user.isAdmin && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900 dark:bg-violet-950 dark:text-violet-200">Owner</span>}
                    {user.isBlocked ? (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-200">Blocked</span>
                    ) : user.isAdmin ? (
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900 dark:bg-violet-950 dark:text-violet-200">Owner access</span>
                    ) : user.hasLiveAdmission ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Activated</span>
                    ) : user.activatedAt ? (
                      <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Access expired</span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">Needs code</span>
                    )}
                    {typeof user.expiresInDays === "number" && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${user.expiresInDays === 0 ? "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200" : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"}`}>{user.expiresInDays === 0 ? "Expires today" : user.expiresInDays === 1 ? "Expires tomorrow" : `Expires in ${user.expiresInDays} days`}</span>}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-4 text-zinc-600 dark:text-zinc-400">{formattedDate(user.createdAt, user.timezone)}</td>
                <td className="whitespace-nowrap px-4 py-4 text-xs leading-5 text-zinc-700 dark:text-zinc-300">
                  <p>
                    {user.lastSignInAt ? (
                      <time dateTime={user.lastSignInAt}>{formattedDateTimeUtc(user.lastSignInAt)}</time>
                    ) : (
                      <span className="text-zinc-500 dark:text-zinc-400">Not recorded yet</span>
                    )}
                  </p>
                  {user.lastActiveAt && (
                    <p className="text-zinc-500 dark:text-zinc-400">
                      Active <time dateTime={user.lastActiveAt}>{formattedDateTimeUtc(user.lastActiveAt)}</time>
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-4 text-xs leading-5 text-zinc-700 dark:text-zinc-300">
                  {user.lastPracticeAt ? (
                    <time dateTime={user.lastPracticeAt}>{formattedDateTimeUtc(user.lastPracticeAt)}</time>
                  ) : (
                    <span className="text-zinc-500 dark:text-zinc-400">Never</span>
                  )}
                </td>
                <td className="px-4 py-4">
                  <AdminUserAccountStatus
                    userId={user.id}
                    email={user.email}
                    isBlocked={user.isBlocked}
                    isCurrentAdmin={currentAdmin}
                    compact
                  />
                </td>
                <td className="px-4 py-4 text-xs leading-5 text-zinc-700 dark:text-zinc-300">
                  <p>Translation: {count(user.usage.translation.currentMonthCharacters)} chars this month</p>
                  <p>Examples: {count(user.usage.examples.currentDayRequests)} today</p>
                  <p>Corrections: {formatCorrectionUsage(user.usage.corrections)}</p>
                </td>
                <td className="px-4 py-4 whitespace-nowrap">
                  <Link href={`/admin/users/${user.id}`} className="text-sm font-medium text-violet-700 underline underline-offset-4 hover:text-violet-900 dark:text-violet-300 dark:hover:text-violet-100">
                    Manage
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
