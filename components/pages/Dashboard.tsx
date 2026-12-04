import { useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
} from "chart.js";
import { Line } from "react-chartjs-2";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
);

import { League_Spartan, Montserrat } from "next/font/google";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { AnimatedCounter } from "@/components/ui/animated-counter";

const leagueSpartan = League_Spartan({
  subsets: ["latin"],
});

const montserrat = Montserrat({
  subsets: ["latin"],
});

type DashboardProps = {
  prs: any[];
  session: any;
  data: any;
  repos: any[];
  topRepos: any[];
  contributionData: any[];
  notifications?: any[];
  commitDuration: "week" | "month" | "year";
  setCommitDuration: (val: "week" | "month" | "year") => void;
  commitsCount30Days?: number;
};

export default function Dashboard({
  prs = [],
  session,
  data,
  repos = [],
  topRepos = [],
  contributionData = [],
  notifications = [],
  commitDuration,
  setCommitDuration,
  commitsCount30Days = 0,
}: DashboardProps) {
  const [duration, setDuration] = useState<"week" | "month" | "year">("month");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isCommitDropdownOpen, setIsCommitDropdownOpen] = useState(false);

  const formatLocalYMD = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const filteredContributionData = (() => {
    if (!contributionData || contributionData.length === 0) return [];

    const now = new Date();
    const todayStr = formatLocalYMD(now);
    const daysBack = duration === "week" ? 7 : duration === "month" ? 30 : 365;
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - (daysBack - 1));
    const cutoffStr = formatLocalYMD(cutoff);

    return contributionData
      .filter(
        (day: any) =>
          Boolean(day?.date) &&
          day.date >= cutoffStr &&
          day.date <= todayStr,
      )
      .sort((a: any, b: any) => a.date.localeCompare(b.date));
  })();

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const activeRepoNames = new Set<string>();
  (repos || []).forEach((repo: any) => {
    if (repo?.pushed_at && new Date(repo.pushed_at) >= thirtyDaysAgo) {
      activeRepoNames.add(repo.full_name || repo.name);
    }
  });
  (prs || []).forEach((pr: any) => {
    const activityDate = pr?.updated_at || pr?.created_at;
    if (activityDate && new Date(activityDate) >= thirtyDaysAgo && pr?.repository_url) {
      const repoName = pr.repository_url.replace("https://api.github.com/repos/", "");
      activeRepoNames.add(repoName);
    }
  });

  const mergedPRsCount = (prs || []).filter((pr: any) => {
    const mergedAt = pr?.pull_request?.merged_at;
    return mergedAt && new Date(mergedAt) >= thirtyDaysAgo;
  }).length;

  const stats = [
    {
      title: "Repositories Contributed To",
      value: activeRepoNames.size,
      numColor: "#a1a1aa",
      description: "Active repositories in the past 30 days.",
    },
    {
      title: "Commits in Last 30 Days",
      value: commitsCount30Days,
      numColor: "#d4d4d8",
      description: "Total commit contributions made.",
    },
    {
      title: "Pull Requests Merged",
      value: mergedPRsCount,
      numColor: "#ffffff",
      description: "Completed and merged in the past 30 days.",
    },
  ];

  // Format labels and dataset for the line chart
  const chartLabels = (filteredContributionData || []).map((day: any) => {
    const parts = String(day.date).split("-").map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
      return dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    }
    const fallback = new Date(day.date);
    return Number.isNaN(fallback.getTime())
      ? ""
      : fallback.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  });

  const chartCounts = (filteredContributionData || []).map(
    (day: any) => day.count,
  );

  const chartData = {
    labels: chartLabels,
    datasets: [
      {
        label: "Contributions",
        data: chartCounts,
        borderColor: "#ffffffff",
        backgroundColor: (context: any) => {
          const ctx = context.chart.ctx;
          const gradient = ctx.createLinearGradient(0, 0, 0, 0);
          gradient.addColorStop(0, "rgba(16, 185, 129, 0.15)");
          gradient.addColorStop(1, "rgba(16, 185, 129, 0)");
          return gradient;
        },
        fill: true,
        tension: 0.2,
        borderWidth: 2,
        pointBackgroundColor: "#ffffffff",
        pointBorderColor: "#e0e0e0ff",
        pointHoverBackgroundColor: "#ffffffff",
        pointHoverBorderColor: "#ffffffff",
        pointRadius: duration === "year" ? 1 : 3,
        pointHoverRadius: duration === "year" ? 1 : 7,
        pointHitRadius: 10,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animations: {
      x: {
        duration: 0,
      },
      y: {
        duration: 400,
        easing: "easeOutQuart" as const,
      },
    },
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        backgroundColor: "#09090b",
        titleColor: "#a1a1aa",
        bodyColor: "#f4f4f5",
        borderColor: "#27272a",
        borderWidth: 1,
        padding: 10,
        displayColors: false,
        callbacks: {
          title: (tooltipItems: any) => {
            return tooltipItems?.[0]?.label ?? "";
          },
          label: (tooltipItem: any) => {
            const count = tooltipItem.raw;
            return `${count > 0 ? `You made ${count}` : `You made no`} ${count === 1 || count === 0 ? "contribution" : "contributions"}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: "#71717a",
          font: {
            family: "monospace",
            size: 9,
          },
          maxTicksLimit: 10,
        },
        border: {
          display: false,
        },
      },
      y: {
        grid: {
          color: "rgba(39, 39, 42, 0.3)",
        },
        ticks: {
          color: "#71717a",
          font: {
            family: "monospace",
            size: 9,
          },
          precision: 0,
        },
        border: {
          display: false,
        },
      },
    },
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div>
        <h1
          className={`text-3xl sm:text-5xl md:text-6xl text-white font-bold tracking-tight ${montserrat.className}`}
        >
          Welcome,{" "}
          {session?.user?.name?.trim()?.split(/\s+/)[0] ||
            data?.login ||
            "Developer"}
          .
        </h1>

        <p
          className={`mt-1.5 sm:mt-2 text-sm sm:text-base md:text-lg text-zinc-400 font-light tracking-wide ${leagueSpartan.className}`}
        >
          Here's what's happening across your GitHub in the past 30 days.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
        {stats.map((stat) => (
          <SpotlightCard
            key={stat.title}
            spotlightColor={stat.numColor}
            className="h-auto min-h-[125px] sm:h-[145px] transition-all duration-300 hover:translate-y-[-2px]"
          >
            {/* Top Row: Title + Status Dot + Icon */}
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{
                    backgroundColor: stat.numColor,
                    boxShadow: `0 0 8px ${stat.numColor}`,
                  }}
                />
                <span
                  className={`text-[10px] font-mono font-medium tracking-wider text-zinc-500 uppercase ${leagueSpartan.className}`}
                >
                  {stat.title}
                </span>
              </div>
            </div>

            {/* Middle Row: Animated Value */}
            <div className="mt-2.5 sm:mt-3 flex items-baseline gap-1.5">
              <span
                className={`text-5xl sm:text-6xl md:text-7xl font-semibold tracking-tight ${leagueSpartan.className}`}
                style={{ color: stat.numColor }}
              >
                <AnimatedCounter value={stat.value} />
              </span>
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* Commit Graph Section */}
      <div>
        <h3
          className={`text-lg sm:text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
        >
          Contribution Activity
        </h3>
        <p className="text-xs text-zinc-500 mt-1">
          A daily breakdown of your contributions in the past{" "}
          <span className="relative inline-block z-30">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="font-semibold text-white hover:text-white focus:outline-none transition-colors underline underline-offset-4 cursor-pointer inline-flex items-center gap-1.5 align-baseline min-h-[28px]"
            >
              {duration}
            </button>

            {isDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setIsDropdownOpen(false)}
                />
                <div className="absolute left-0 mt-1.5 w-24 bg-zinc-950/95 backdrop-blur-md border border-zinc-800/80 rounded-lg shadow-xl shadow-black/80 z-50 overflow-hidden py-1">
                  {(["week", "month", "year"] as const).map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setDuration(opt);
                        setIsDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-[11px] font-mono transition-colors cursor-pointer min-h-[36px] flex items-center ${
                        duration === opt
                          ? "bg-gray-600 text-white font-semibold"
                          : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </>
            )}
          </span>
        </p>

        {(filteredContributionData || []).length === 0 ? (
          <div className="rounded-lg border border-zinc-800 border-dashed bg-zinc-950/10 p-6 sm:p-8 text-center mt-3 sm:mt-4">
            <p className="text-xs text-zinc-500 font-mono">
              No contributions recorded on GitHub in the past{" "}
              {duration === "week" ? "7" : duration === "month" ? "30" : "365"}{" "}
              days.
            </p>
          </div>
        ) : (
          <div className="rounded-lg bg-zinc-950/30 p-3 sm:p-6 h-[230px] sm:h-[300px] mt-3 sm:mt-4">
            <Line data={chartData} options={chartOptions} />
          </div>
        )}
      </div>

      {/* Top Repositories Section */}
      <div>
        <h3
          className={`text-lg sm:text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
        >
          Top Repositories{" "}
        </h3>
        <p className="text-xs text-zinc-500 mt-1 mb-4 sm:mb-6">
          Based on your commit activity over the past{" "}
          <span className="relative inline-block z-30">
            <button
              onClick={() => setIsCommitDropdownOpen(!isCommitDropdownOpen)}
              className="font-semibold text-white hover:text-white focus:outline-none transition-colors underline underline-offset-4 cursor-pointer inline-flex items-center gap-1.5 align-baseline min-h-[28px]"
            >
              {commitDuration}
            </button>

            {isCommitDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setIsCommitDropdownOpen(false)}
                />
                <div className="absolute left-0 mt-1.5 w-24 bg-zinc-950/95 backdrop-blur-md border border-zinc-800/80 rounded-lg shadow-xl shadow-black/80 z-50 overflow-hidden py-1">
                  {(["week", "month", "year"] as const).map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setCommitDuration(opt);
                        setIsCommitDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-[11px] font-mono transition-colors cursor-pointer min-h-[36px] flex items-center ${
                        commitDuration === opt
                          ? "bg-gray-600 text-white font-semibold"
                          : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </>
            )}
          </span>
        </p>

        {topRepos.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 border-dashed bg-zinc-950/10 p-6 sm:p-8 text-center">
            <p className="text-xs text-zinc-500 font-mono">
              No commits recorded on GitHub in the past{" "}
              {commitDuration === "week"
                ? "7"
                : commitDuration === "month"
                  ? "30"
                  : "365"}{" "}
              days.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
            {topRepos.map((repo, idx) => {
              const maxCommits = Math.max(
                1,
                ...topRepos.map((r: any) => r?.count || 0),
              );
              const percentage = Math.min(
                100,
                Math.round(((repo?.count || 0) / maxCommits) * 100),
              );
              return (
                <a
                  key={repo.fullName}
                  href={repo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block"
                >
                  <SpotlightCard
                    spotlightColor="#ffffff"
                    className="rounded-lg transition-all duration-300 group-hover:-translate-y-0.5"
                  >
                    <div className="flex flex-col justify-between h-full w-full">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-mono text-zinc-500 group-hover:text-zinc-300 transition-colors duration-150">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors duration-150 truncate font-mono">
                            {repo.name}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-zinc-500 truncate mb-4 font-mono group-hover:text-zinc-400 transition-colors duration-150">
                        {repo.fullName}
                      </p>
                      <div className="w-full bg-zinc-900/60 rounded-full h-[2px] overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-zinc-700 to-zinc-500 h-full rounded-full transition-all duration-500 ease-out group-hover:from-zinc-400 group-hover:to-zinc-100"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  </SpotlightCard>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* Notifications Section */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3
              className={`text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
            >
              Notifications
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              System alerts, repository updates, and event notifications.
            </p>
          </div>
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 border-dashed bg-zinc-950/10 p-8 text-center">
            <p className="text-xs text-zinc-500 font-mono">
              No recent notifications.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((notif: any) => (
              <div
                key={notif.id}
                className="group flex flex-col sm:flex-row sm:items-start justify-between py-2 text-xs font-mono transition-colors duration-150 gap-1 sm:gap-0"
              >
                <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                  {notif.actor?.avatarUrl && (
                    <img
                      src={notif.actor.avatarUrl}
                      className="w-6 h-6 rounded-full border border-zinc-800 bg-zinc-900 object-cover flex-shrink-0 mt-0.5"
                      alt={notif.actor.login}
                    />
                  )}
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="text-zinc-400 group-hover:text-zinc-300 transition-colors duration-150 break-words">
                      <span className="font-semibold text-zinc-300 group-hover:text-zinc-200 transition-colors">
                        {notif.actor?.login || "Someone"}
                      </span>{" "}
                      <span className="text-zinc-500 group-hover:text-zinc-400 transition-colors">
                        {notif.type === "star" || notif.type === "fork"
                          ? notif.title
                          : notif.actionText || notif.type}
                      </span>{" "}
                      {notif.type !== "star" && notif.type !== "fork" ? (
                        <a
                          href={notif.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-zinc-300 hover:text-white transition-colors hover:underline font-medium break-all"
                        >
                          {notif.title}
                        </a>
                      ) : (
                        <a
                          href={notif.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-zinc-300 hover:text-white transition-colors hover:underline font-medium break-all"
                        >
                          {notif.repo}
                        </a>
                      )}
                    </div>
                    {notif.type !== "star" && notif.type !== "fork" && (
                      <span className="text-[10px] text-zinc-600 group-hover:text-zinc-500 block transition-colors truncate">
                        in {notif.repo}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-[10px] text-zinc-500 whitespace-nowrap ml-8 sm:ml-4 font-mono group-hover:text-zinc-400 transition-colors self-start sm:self-auto flex-shrink-0">
                  {new Date(notif.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
