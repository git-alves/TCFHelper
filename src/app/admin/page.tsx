import { notFound } from "next/navigation";
import { AdminOnlineNowTile } from "@/components/admin-online-now-tile";
import { AdminRecentActivityFeed } from "@/components/admin-recent-activity-feed";
import { AdminRecentSignupsFeed } from "@/components/admin-recent-signups-feed";
import { AdminStatTile } from "@/components/admin-stat-tile";
import { AppUserProvisioningError, getCurrentAdminUser } from "@/lib/app-user";
import { getAdminOverviewStats } from "@/lib/admin-overview";
import { getModelChainAdminStatus } from "@/lib/model-chain";

function UsageCard({
  title,
  window,
  rows,
}: {
  title: string;
  window: string;
  rows: { label: string; value: number | string }[];
}) {
  return (
    <div className="rounded-xl border border-black/[.1] p-4 dark:border-white/[.15]">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">{window}</span>
      </div>
      <dl className="mt-3 flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-sm text-zinc-600 dark:text-zinc-400">{row.label}</dt>
            <dd className="text-lg font-semibold tracking-tight">{typeof row.value === "number" ? row.value.toLocaleString("en-US") : row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default async function AdminOverviewPage() {
  try {
    if (!(await getCurrentAdminUser())) notFound();
  } catch (error) {
    if (error instanceof AppUserProvisioningError) notFound();
    throw error;
  }

  const [stats, modelChainStatus] = await Promise.all([getAdminOverviewStats(), getModelChainAdminStatus()]);

  return (
    <main className="flex w-full flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-violet-700 dark:text-violet-300">Admin</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Registered users and live API usage across the app.
          </p>
        </div>
      </div>
      {modelChainStatus.alerts.map((alert) => (
        <div key={alert.id} role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <strong>{alert.section === "correction" ? "Essay correction" : "Example generation"} · {alert.provider} / {alert.model}:</strong> {alert.kind === "credits" ? "top up credits for this provider step." : "this step has an invalid API key; update it in API Keys."}
        </div>
      ))}

      <section aria-labelledby="registered-users-heading" className="flex flex-col gap-3">
        <h2 id="registered-users-heading" className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          Registered users
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <AdminOnlineNowTile initialCount={stats.users.onlineNow} />
          <AdminStatTile label="Total" value={stats.users.total} />
          <AdminStatTile label="Activated" value={stats.users.activated} />
          <AdminStatTile label="Blocked" value={stats.users.blocked} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AdminRecentSignupsFeed initialSignups={stats.recentSignups} />
          <AdminRecentActivityFeed initialEvents={stats.recentActivity} />
        </div>
      </section>

      <section aria-labelledby="access-codes-heading" className="flex flex-col gap-3">
        <h2 id="access-codes-heading" className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          Access codes
        </h2>
        <div className="grid grid-cols-3 gap-3">
          <AdminStatTile label="Generated" value={stats.accessCodes.total} />
          <AdminStatTile label="Redeemed" value={stats.accessCodes.redeemed} />
          <AdminStatTile label="Unredeemed" value={stats.accessCodes.unredeemed} />
        </div>
      </section>

      <section aria-labelledby="api-usage-heading" className="flex flex-col gap-3">
        <h2 id="api-usage-heading" className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          API usage
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <UsageCard
            title="Translation"
            window="This month"
            rows={[
              { label: "Characters", value: stats.usage.translation.charactersThisMonth },
              { label: "Active users", value: stats.usage.translation.activeUsersThisMonth },
            ]}
          />
          <UsageCard
            title="Example generation"
            window="Today"
            rows={[
              { label: "Requests", value: stats.usage.examples.requestsToday },
              { label: "Active users", value: stats.usage.examples.activeUsersToday },
            ]}
          />
          <UsageCard
            title="Corrections"
            window="Today / this month"
            rows={[
              { label: "Requests today", value: stats.usage.corrections.requestsToday },
              { label: "Requests this month", value: stats.usage.corrections.requestsThisMonth },
              { label: "Active users today", value: stats.usage.corrections.activeUsersToday },
              { label: "Failed today (refunded)", value: stats.usage.corrections.failedToday },
              { label: "Failed this month (refunded)", value: stats.usage.corrections.failedThisMonth },
            ]}
          />
        </div>
      </section>

      <section aria-labelledby="practice-heading" className="flex flex-col gap-3">
        <h2 id="practice-heading" className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          Practice
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <UsageCard
            title="Sessions"
            window="Today / this month"
            rows={[
              { label: "Started today", value: stats.practice.sessionsStartedToday },
              { label: "Started this month", value: stats.practice.sessionsStartedThisMonth },
              { label: "Completed this month", value: stats.practice.sessionsCompletedThisMonth },
              {
                label: "Completion rate this month",
                value: stats.practice.completionRateThisMonth === null ? "—" : `${Math.round(stats.practice.completionRateThisMonth * 100)}%`,
              },
            ]}
          />
          <UsageCard
            title="Learners"
            window="Recent activity"
            rows={[
              { label: "Practiced in last 7 days", value: stats.practice.learnersPracticedLast7Days },
              { label: "Practiced in last 30 days", value: stats.practice.learnersPracticedLast30Days },
            ]}
          />
          <UsageCard
            title="Sessions by level and task"
            window="This month"
            rows={[
              { label: "B2", value: stats.practice.sessionsThisMonthByLevel.B2 },
              { label: "C1", value: stats.practice.sessionsThisMonthByLevel.C1 },
              { label: "C2", value: stats.practice.sessionsThisMonthByLevel.C2 },
              { label: "T1", value: stats.practice.sessionsThisMonthByTaskType.TASK_1 },
              { label: "T2", value: stats.practice.sessionsThisMonthByTaskType.TASK_2 },
              { label: "T3", value: stats.practice.sessionsThisMonthByTaskType.TASK_3 },
            ]}
          />
        </div>
      </section>
    </main>
  );
}
