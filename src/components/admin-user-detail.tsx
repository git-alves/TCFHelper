import Link from "next/link";
import { AdminQuotaOverrideForm } from "@/components/admin-quota-override-form";
import { AdminUserActivationStatus } from "@/components/admin-user-activation-status";
import { AdminUserAccountStatus } from "@/components/admin-user-account-status";
import { failedSuffix } from "@/lib/admin-correction-usage-format";
import type { AdminUserDetail as AdminUserDetailRecord } from "@/lib/admin-users";
import { DEFAULT_USER_QUOTA_LIMITS } from "@/lib/user-quota-limits";

interface AdminUserDetailProps {
  user: AdminUserDetailRecord;
  currentAdminId: string;
}

function count(value: number) {
  return value.toLocaleString("en-US");
}

// Rendered server-side, so an unqualified format would silently use the
// server process's own timezone -- never this admin's, and never the
// learner's. Pin it to the learner's own reported zone when known (see
// TimezoneReporter), UTC otherwise, and always show which one via
// timeZoneName so the displayed time is never ambiguous.
function dateTime(value: string, timeZone: string | null) {
  // Intl rejects mixing dateStyle/timeStyle with timeZoneName in the same
  // options object, so the "medium" look is spelled out as explicit
  // components instead.
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: timeZone ?? "UTC",
  }).format(new Date(value));
}

function taskLabel(taskType: "TASK_1" | "TASK_2" | "TASK_3") {
  return taskType.replace("TASK_", "T");
}

function skillLabel(skillId: string) {
  return skillId === "sectioned" ? "Full exercise" : skillId;
}

export function AdminUserDetail({ user, currentAdminId }: AdminUserDetailProps) {
  const isCurrentAdmin = user.id === currentAdminId;
  return (
    <main className="flex w-full flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div>
        <Link href="/admin/users" className="text-sm font-medium text-violet-700 underline underline-offset-4 hover:text-violet-900 dark:text-violet-300 dark:hover:text-violet-100">
          ← All users
        </Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-violet-700 dark:text-violet-300">Admin · User details</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{user.name ?? user.email}</h1>
            {user.name && <p className="mt-1 text-zinc-600 dark:text-zinc-400">{user.email}</p>}
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-medium">
            {user.isAdmin && <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-900 dark:bg-violet-950 dark:text-violet-200">Owner account</span>}
            {user.isBlocked ? (
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-800 dark:bg-red-950 dark:text-red-200">Blocked</span>
            ) : user.isAdmin ? (
              <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-900 dark:bg-violet-950 dark:text-violet-200">Owner access</span>
            ) : user.activatedAt ? (
              user.hasLiveAdmission ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Activated {dateTime(user.activatedAt, user.timezone)}</span>
              ) : (
                <span className="rounded-full bg-zinc-200 px-2.5 py-1 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Access expired {dateTime(user.activatedAt, user.timezone)}</span>
              )
            ) : (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200">Awaiting access code</span>
            )}
            {typeof user.expiresInDays === "number" && <span className={`rounded-full px-2.5 py-1 ${user.expiresInDays === 0 ? "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200" : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"}`}>{user.expiresInDays === 0 ? "Expires today" : user.expiresInDays === 1 ? "Expires tomorrow" : `Expires in ${user.expiresInDays} days`}</span>}
          </div>
        </div>
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">Joined {dateTime(user.createdAt, user.timezone)}.</p>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {user.lastSignInAt
            ? `Last signed in ${dateTime(user.lastSignInAt, user.timezone)}.`
            : "Last sign-in not recorded yet."}
          {user.lastActiveAt ? ` Last active ${dateTime(user.lastActiveAt, user.timezone)}.` : ""}
          {user.lastPracticeAt ? ` Last practice ${dateTime(user.lastPracticeAt, user.timezone)}.` : ""}
        </p>
      </div>

      <section aria-labelledby="usage-heading">
        <div className="mb-3">
          <h2 id="usage-heading" className="text-base font-semibold">Current API usage</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Counters reflect their exact active UTC window; they are not a historical billing report.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
            <p className="text-sm font-medium">Translation</p>
            <p className="mt-2 text-2xl font-semibold">{count(user.usage.translation.currentMonthCharacters)}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">characters this month</p>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{count(user.usage.translation.currentMinuteRequests)} requests / {count(user.usage.translation.currentMinuteCharacters)} chars this minute</p>
          </div>
          <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
            <p className="text-sm font-medium">Examples</p>
            <p className="mt-2 text-2xl font-semibold">{count(user.usage.examples.currentDayRequests)}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">fresh generations today</p>
          </div>
          <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
            <p className="text-sm font-medium">Corrections</p>
            <p className="mt-2 text-2xl font-semibold">{count(user.usage.corrections.currentDayRequests)}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              today{failedSuffix(user.usage.corrections.currentDayFailed)} · {count(user.usage.corrections.currentMonthRequests)} this month
              {failedSuffix(user.usage.corrections.currentMonthFailed)}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="practice-heading">
        <div className="mb-3">
          <h2 id="practice-heading" className="text-base font-semibold">Practice</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Practice sessions and resolved exercises recorded for this learner.</p>
        </div>
        {user.practice.sessionsStarted === 0 ? (
          <div className="rounded-xl border border-dashed border-black/[.2] p-6 text-sm text-zinc-600 dark:border-white/[.25] dark:text-zinc-400">
            This learner has not practiced yet.
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
                <p className="text-sm font-medium">Sessions</p>
                <p className="mt-2 text-2xl font-semibold">{count(user.practice.sessionsStarted)}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">started · {count(user.practice.sessionsCompleted)} completed</p>
              </div>
              <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
                <p className="text-sm font-medium">Exercises done</p>
                <p className="mt-2 text-2xl font-semibold">{count(user.practice.exercisesDone)}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">across all practice sessions</p>
              </div>
              <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
                <p className="text-sm font-medium">How exercises were completed</p>
                <dl className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
                  <div className="flex justify-between gap-3"><dt>Correct on own</dt><dd>{count(user.practice.exercisesByMethod.CORRECT)}</dd></div>
                  <div className="flex justify-between gap-3"><dt>Self-reviewed</dt><dd>{count(user.practice.exercisesByMethod.SELF_REVIEW)}</dd></div>
                  <div className="flex justify-between gap-3"><dt>Answer revealed</dt><dd>{count(user.practice.exercisesByMethod.REVEALED)}</dd></div>
                </dl>
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold">Recent sessions</h3>
              <div className="mt-3 overflow-x-auto rounded-xl border border-black/[.1] dark:border-white/[.15]">
                <table className="min-w-[760px] w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Twenty most recent practice sessions</caption>
                  <thead className="border-b border-black/[.1] bg-black/[.025] text-xs uppercase tracking-wide text-zinc-600 dark:border-white/[.15] dark:bg-white/[.04] dark:text-zinc-400">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">Started</th>
                      <th scope="col" className="px-4 py-3 font-medium">Task</th>
                      <th scope="col" className="px-4 py-3 font-medium">Level</th>
                      <th scope="col" className="px-4 py-3 font-medium">Skill</th>
                      <th scope="col" className="px-4 py-3 font-medium">Exercises</th>
                      <th scope="col" className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[.08] dark:divide-white/[.12]">
                    {user.practice.recentSessions.map((session) => (
                      <tr key={session.id}>
                        <td className="whitespace-nowrap px-4 py-3">{dateTime(session.createdAt, user.timezone)}</td>
                        <td className="px-4 py-3">{taskLabel(session.taskType)}</td>
                        <td className="px-4 py-3">{session.targetLevel}</td>
                        <td className="px-4 py-3">{skillLabel(session.skillId)}</td>
                        <td className="px-4 py-3">{count(session.exercisesDone)} / {count(session.exerciseCount)}</td>
                        <td className="px-4 py-3">{session.completedAt ? "Completed" : "In progress"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      <AdminQuotaOverrideForm
        userId={user.id}
        email={user.email}
        overrides={user.quotaOverride}
        globalDefaults={DEFAULT_USER_QUOTA_LIMITS}
      />

      <AdminUserActivationStatus
        userId={user.id}
        email={user.email}
        activationStamp={user.activatedAt}
        hasLiveAdmission={user.hasLiveAdmission}
        isCurrentAdmin={isCurrentAdmin}
      />

      <AdminUserAccountStatus
        userId={user.id}
        email={user.email}
        isBlocked={user.isBlocked}
        isCurrentAdmin={isCurrentAdmin}
      />
    </main>
  );
}
