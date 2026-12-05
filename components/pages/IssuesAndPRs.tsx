"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { League_Spartan, Montserrat } from "next/font/google";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import {
  GitPullRequestIcon,
  GitPullRequestClosedIcon,
  GitMergeIcon,
  IssueOpenedIcon,
  IssueClosedIcon,
  CommentIcon,
} from "@primer/octicons-react";

const leagueSpartan = League_Spartan({
  subsets: ["latin"],
});

const montserrat = Montserrat({
  subsets: ["latin"],
});

interface IssuesAndPRsProps {
  session: {
    accessToken?: string;
  } | null;
  username: string | null;
  onLoadComplete?: () => void;
}

interface GitHubLabel {
  id: number;
  name: string;
  color: string;
  description?: string;
}

interface GitHubUser {
  login: string;
  avatar_url: string;
}

interface IssueOrPR {
  id: number;
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  created_at: string;
  updated_at: string;
  comments: number;
  labels: GitHubLabel[];
  user: GitHubUser;
  assignee: GitHubUser | null;
  assignees: GitHubUser[];
  repository_url: string;
  pull_request?: {
    url: string;
    html_url: string;
    merged_at?: string | null;
  };
  // Custom flags added during mapping
  isIssue: boolean;
  isCreated: boolean;
  isAssigned: boolean;
  isMentioned: boolean;
  isReviewRequested: boolean;
}

interface GitHubRawItem {
  id: number;
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  created_at: string;
  updated_at: string;
  comments: number;
  labels: GitHubLabel[];
  user: GitHubUser;
  assignee: GitHubUser | null;
  assignees: GitHubUser[];
  repository_url: string;
  pull_request?: {
    url: string;
    html_url: string;
    merged_at?: string | null;
  };
}

const SORT_OPTIONS = [
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
  { value: "comments", label: "Most Commented" },
  { value: "updated", label: "Recently Updated" },
] as const;

export default function IssuesAndPRs({
  session,
  username,
  onLoadComplete,
}: IssuesAndPRsProps) {
  const [items, setItems] = useState<IssueOrPR[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters and sorting states
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "issues" | "prs">("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "open" | "closed" | "merged"
  >("all");
  const [roleFilter, setRoleFilter] = useState<
    "all" | "created" | "assigned" | "review-requested"
  >("all");
  const [sortBy, setSortBy] = useState<
    "newest" | "oldest" | "comments" | "updated"
  >("newest");
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);

  const onLoadCompleteRef = useRef(onLoadComplete);
  onLoadCompleteRef.current = onLoadComplete;
  const abortControllerRef = useRef<AbortController | null>(null);
  const accessToken = session?.accessToken;

  const fetchAllSearchPages = async (
    baseUrl: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<GitHubRawItem[]> => {
    const allItems: GitHubRawItem[] = [];
    for (let page = 1; page <= 3; page++) {
      const res = await fetch(`${baseUrl}&page=${page}`, { headers, signal });
      if (!res.ok) {
        throw new Error(
          "Failed to fetch issues and PRs. GitHub search API limit reached or token expired.",
        );
      }
      const data = await res.json();
      const pageItems: GitHubRawItem[] = data.items || [];
      allItems.push(...pageItems);
      if (pageItems.length < 100) break;
    }
    return allItems;
  };

  // Fetch issues & PRs from GitHub API
  const fetchIssuesAndPRs = useCallback(
    async (externalSignal?: AbortSignal) => {
      // Force execution into a microtask to avoid synchronous state changes during layout/rendering
      await Promise.resolve();
      if (externalSignal?.aborted) return;

      if (!username || !accessToken) {
        setError("Please authenticate with GitHub to load issues and PRs.");
        setLoading(false);
        onLoadCompleteRef.current?.();
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const signal = externalSignal || controller.signal;

      setLoading(true);
      setError(null);
      const usernameLower = username.toLowerCase();
      const encodedUser = encodeURIComponent(username);
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
      };

      try {
        // 1. Issues involving user
        const issuesUrl = `https://api.github.com/search/issues?q=is:issue+involves:${encodedUser}&sort=updated&order=desc&per_page=100`;
        // 2. PRs involving user
        const prsUrl = `https://api.github.com/search/issues?q=is:pr+involves:${encodedUser}&sort=updated&order=desc&per_page=100`;
        // 3. PRs requesting user's review
        const reviewsUrl = `https://api.github.com/search/issues?q=is:pr+review-requested:${encodedUser}&sort=updated&order=desc&per_page=100`;

        const [rawIssues, rawPRs, rawReviews] = await Promise.all([
          fetchAllSearchPages(issuesUrl, headers, signal),
          fetchAllSearchPages(prsUrl, headers, signal),
          fetchAllSearchPages(reviewsUrl, headers, signal),
        ]);

        if (signal.aborted) return;

        // Map raw issues
        const mappedIssues: IssueOrPR[] = rawIssues.map((item: GitHubRawItem) => {
          const isCreated = item.user?.login?.toLowerCase() === usernameLower;
          const isAssigned =
            item.assignees?.some(
              (a: GitHubUser) => a.login?.toLowerCase() === usernameLower,
            ) || item.assignee?.login?.toLowerCase() === usernameLower;
          return {
            ...item,
            isIssue: true,
            isCreated,
            isAssigned,
            isMentioned: !isCreated && !isAssigned,
            isReviewRequested: false,
          };
        });

        // Map raw PRs
        const prMap = new Map<number, IssueOrPR>();

        rawPRs.forEach((item: GitHubRawItem) => {
          const isCreated = item.user?.login?.toLowerCase() === usernameLower;
          const isAssigned =
            item.assignees?.some(
              (a: GitHubUser) => a.login?.toLowerCase() === usernameLower,
            ) || item.assignee?.login?.toLowerCase() === usernameLower;
          prMap.set(item.id, {
            ...item,
            isIssue: false,
            isCreated,
            isAssigned,
            isMentioned: !isCreated && !isAssigned,
            isReviewRequested: false,
          });
        });

        // Map reviews and merge to avoid duplicates
        rawReviews.forEach((item: GitHubRawItem) => {
          const isCreated = item.user?.login?.toLowerCase() === usernameLower;
          const isAssigned =
            item.assignees?.some(
              (a: GitHubUser) => a.login?.toLowerCase() === usernameLower,
            ) || item.assignee?.login?.toLowerCase() === usernameLower;

          if (prMap.has(item.id)) {
            const existing = prMap.get(item.id)!;
            prMap.set(item.id, {
              ...existing,
              isReviewRequested: true,
            });
          } else {
            prMap.set(item.id, {
              ...item,
              isIssue: false,
              isCreated,
              isAssigned,
              isMentioned: !isCreated && !isAssigned,
              isReviewRequested: true,
            });
          }
        });

        const mergedPRs = Array.from(prMap.values());
        setItems([...mappedIssues, ...mergedPRs]);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (signal.aborted) return;
        console.error(err);
        const errMsg =
          err instanceof Error
            ? err.message
            : "Something went wrong while loading issues.";
        setError(errMsg);
      } finally {
        if (!signal.aborted) {
          setLoading(false);
          onLoadCompleteRef.current?.();
        }
      }
    },
    [username, accessToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchIssuesAndPRs(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchIssuesAndPRs]);

  const handleRefresh = async () => {
    await fetchIssuesAndPRs();
  };

  // Extract repo name from repository_url
  const getRepoName = (repoUrl: string) => {
    return repoUrl.replace("https://api.github.com/repos/", "");
  };

  // Grayscale color palette generator for labels (no hue, shades of gray)
  const getLabelStyles = (hexColor: string) => {
    const hex = hexColor.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16) || 0;
    const g = parseInt(hex.substring(2, 4), 16) || 0;
    const b = parseInt(hex.substring(4, 6), 16) || 0;

    // Grayscale calculation using standard weights
    const gray = Math.round(r * 0.299 + g * 0.587 + b * 0.114);

    // Modern translucent dark-gray theme for label tags
    const bgOpacity = 0.08;
    const borderOpacity = 0.25;

    // Ensure the text has high readability on a dark page (at least 180 out of 255)
    const textGray = Math.max(gray, 180);

    return {
      backgroundColor: `rgba(${gray}, ${gray}, ${gray}, ${bgOpacity})`,
      borderColor: `rgba(${gray}, ${gray}, ${gray}, ${borderOpacity})`,
      color: `rgb(${textGray}, ${textGray}, ${textGray})`,
    };
  };

  // Formatted date generator (e.g., "2 hours ago" or "Jun 18, 2026")
  const formatRelativeTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 60) {
      return diffMins <= 1 ? "just now" : `${diffMins}m ago`;
    } else if (diffHours < 24) {
      return `${diffHours}h ago`;
    } else if (diffDays < 30) {
      return `${diffDays}d ago`;
    } else {
      return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  };

  // Calculate dynamic counts based on currently loaded items
  const counts = useMemo(() => {
    const totalIssues = items.filter((item) => item.isIssue);
    const totalPRs = items.filter((item) => !item.isIssue);

    return {
      openIssues: totalIssues.filter((item) => item.state === "open").length,
      openPRs: totalPRs.filter(
        (item) => item.state === "open" && !item.pull_request?.merged_at,
      ).length,
      assigned: items.filter((item) => item.state === "open" && item.isAssigned)
        .length,
      reviewsRequested: totalPRs.filter(
        (item) => item.state === "open" && item.isReviewRequested,
      ).length,
    };
  }, [items]);

  // Filtering and Sorting Process
  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    // 1. Text Search Query
    const trimmedSearch = searchQuery.trim();
    if (trimmedSearch) {
      const q = trimmedSearch.toLowerCase();
      result = result.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          getRepoName(item.repository_url).toLowerCase().includes(q) ||
          item.number.toString().includes(q),
      );
    }

    // 2. Type Tab Filter
    if (activeTab === "issues") {
      result = result.filter((item) => item.isIssue);
    } else if (activeTab === "prs") {
      result = result.filter((item) => !item.isIssue);
    }

    // 3. Status Filter
    if (statusFilter === "open") {
      result = result.filter(
        (item) => item.state === "open" && !item.pull_request?.merged_at,
      );
    } else if (statusFilter === "closed") {
      result = result.filter(
        (item) => item.state === "closed" && !item.pull_request?.merged_at,
      );
    } else if (statusFilter === "merged") {
      result = result.filter(
        (item) => !item.isIssue && item.pull_request?.merged_at,
      );
    }

    // 4. Role Filter
    if (roleFilter === "created") {
      result = result.filter((item) => item.isCreated);
    } else if (roleFilter === "assigned") {
      result = result.filter((item) => item.isAssigned);
    } else if (roleFilter === "review-requested") {
      result = result.filter((item) => !item.isIssue && item.isReviewRequested);
    }

    // 5. Sorting
    result.sort((a, b) => {
      if (sortBy === "newest") {
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      } else if (sortBy === "oldest") {
        return (
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
      } else if (sortBy === "comments") {
        return b.comments - a.comments;
      } else if (sortBy === "updated") {
        return (
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
      }
      return 0;
    });

    return result;
  }, [items, searchQuery, activeTab, statusFilter, roleFilter, sortBy]);

  // Loading Skeleton Component
  const SkeletonCard = () => (
    <div className="border border-zinc-900/60 bg-zinc-950/20 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-pulse">
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div className="w-4 h-4 bg-zinc-800 rounded-full mt-1.5 flex-shrink-0" />
        <div className="space-y-2.5 w-full">
          <div className="flex items-center gap-2">
            <div className="h-3.5 bg-zinc-800 rounded w-1/4" />
            <div className="h-4 bg-zinc-800 rounded w-2/3" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 bg-zinc-800 rounded w-1/5" />
            <div className="h-3 bg-zinc-800 rounded w-1/6" />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3.5 ml-8 md:ml-0 flex-shrink-0">
        <div className="h-6 w-12 bg-zinc-800 rounded-full" />
        <div className="h-6 w-6 bg-zinc-800 rounded-full" />
      </div>
    </div>
  );

  return (
    <div className="space-y-6 sm:space-y-8 select-none">
      {/* Header and Sync Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1
            className={`text-3xl sm:text-5xl md:text-6xl text-white font-bold tracking-tight ${montserrat.className}`}
          >
            Issues & Pull Requests
          </h1>
          <p
            className={`mt-1.5 sm:mt-2 text-sm sm:text-base md:text-lg text-zinc-400 font-light tracking-wide ${leagueSpartan.className}`}
          >
            Track conversations, code review requests, and assignments from your
            active repositories.
          </p>
        </div>
      </div>

      {/* Summary Widgets */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          {
            title: "Open Issues",
            value: counts.openIssues,
            color: "#ffffff",
          },
          {
            title: "Open PRs",
            value: counts.openPRs,
            color: "#e4e4e7",
          },
          {
            title: "Assigned to Me",
            value: counts.assigned,
            color: "#c4c4c7",
          },
          {
            title: "Review Requests",
            value: counts.reviewsRequested,
            color: "#a1a1aa",
          },
        ].map((stat) => (
          <SpotlightCard
            key={stat.title}
            spotlightColor={stat.color}
            className="h-auto min-h-[110px] sm:h-[140px] transition-all duration-300 hover:translate-y-[-2px]"
          >
            <div className="flex flex-col justify-between h-full w-full">
              {/* Top Row: Title + Status Dot */}
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{
                      backgroundColor: stat.color,
                      boxShadow: `0 0 8px ${stat.color}`,
                    }}
                  />
                  <span
                    className={`text-[9px] sm:text-[10px] font-mono font-medium tracking-wider text-zinc-500 uppercase ${leagueSpartan.className}`}
                  >
                    {stat.title}
                  </span>
                </div>
              </div>

              {/* Value Row with AnimatedCounter */}
              <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5">
                <span
                  className={`text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight ${leagueSpartan.className}`}
                  style={{ color: stat.color }}
                >
                  {loading ? (
                    <span className="text-xl sm:text-2xl font-mono text-zinc-500">
                      ...
                    </span>
                  ) : (
                    <AnimatedCounter value={stat.value} />
                  )}
                </span>
              </div>
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* Filter and Control Bar */}
      <div className="space-y-4 border-t border-zinc-900/60 pt-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Main Tabs */}
          <div className="flex border-b border-zinc-900/60 pb-px gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap">
            {(["all", "issues", "prs"] as const).map((tab) => {
              const isActive = activeTab === tab;
              const countText =
                tab === "all"
                  ? items.length
                  : tab === "issues"
                    ? items.filter((i) => i.isIssue).length
                    : items.filter((i) => !i.isIssue).length;

              return (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab);
                    // Reset sub-filters if incompatible
                    if (tab === "issues") {
                      if (statusFilter === "merged") setStatusFilter("all");
                      if (roleFilter === "review-requested")
                        setRoleFilter("all");
                    }
                  }}
                  className={`px-3 py-2 text-xs rounded-t font-mono transition-all border-b-2 cursor-pointer capitalize min-h-[36px] flex items-center ${
                    isActive
                      ? "border-white text-white font-medium bg-zinc-900/30"
                      : "border-transparent text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {tab === "prs" ? "Pull Requests" : tab}{" "}
                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800/80 font-normal text-zinc-500">
                    {loading ? "..." : countText}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Field */}
          <div className="relative w-full xl:max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-600">
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search title, number, repo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-zinc-950/40 border border-zinc-800/50 hover:border-zinc-700/80 focus:border-zinc-600 text-zinc-300 placeholder-zinc-600 rounded text-xs font-mono outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-600 hover:text-zinc-400 cursor-pointer min-h-[44px] min-w-[36px] justify-center"
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Sub-Filters and Sorters */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4 bg-zinc-950/15 border border-zinc-900/60 p-3 sm:p-3.5 rounded-lg text-xs font-mono">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {/* Status Filter */}
            <div className="flex items-center gap-2">
              <span className="text-zinc-600 text-[11px]">Status:</span>
              <div className="flex rounded border border-zinc-800/80 overflow-hidden bg-zinc-900/10">
                {(
                  [
                    "all",
                    "open",
                    "closed",
                    ...(activeTab !== "issues" ? (["merged"] as const) : []),
                  ] as const
                ).map((status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`px-2.5 py-1.5 text-[10px] capitalize transition-colors cursor-pointer border-r border-zinc-800/80 last:border-0 min-h-[30px] ${
                      statusFilter === status
                        ? "bg-zinc-900 text-white font-semibold"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {/* Role Filter */}
            <div className="flex items-center gap-2">
              <span className="text-zinc-600 text-[11px]">Relation:</span>
              <div className="flex rounded border border-zinc-800/80 overflow-hidden bg-zinc-900/10">
                {(
                  [
                    "all",
                    "created",
                    "assigned",
                    ...(activeTab !== "issues"
                      ? (["review-requested"] as const)
                      : []),
                  ] as const
                ).map((role) => (
                  <button
                    key={role}
                    onClick={() => setRoleFilter(role)}
                    className={`px-2.5 py-1.5 text-[10px] capitalize transition-colors cursor-pointer border-r border-zinc-800/80 last:border-0 min-h-[30px] ${
                      roleFilter === role
                        ? "bg-zinc-900 text-white font-semibold"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {role === "review-requested" ? "review req." : role}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sorter Selection */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 font-mono">
            <span>Sort by</span>
            <span className="relative inline-block z-30">
              <button
                type="button"
                onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)}
                className="font-semibold text-white hover:text-white focus:outline-none transition-colors underline underline-offset-4 cursor-pointer inline-flex items-center gap-1.5 align-baseline"
              >
                {SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label}
              </button>

              {isSortDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setIsSortDropdownOpen(false)}
                  />
                  <div className="absolute left-0 xl:left-auto xl:right-0 mt-1.5 w-44 bg-zinc-950/95 backdrop-blur-md border border-zinc-800/80 rounded-lg shadow-xl shadow-black/80 z-50 overflow-hidden py-1">
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSortBy(opt.value);
                          setIsSortDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] font-mono transition-colors cursor-pointer ${
                          sortBy === opt.value
                            ? "bg-gray-600 text-white font-semibold"
                            : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Main List Display */}
      {error && (
        <div className="rounded-lg border border-red-900/30 bg-red-950/10 p-5 text-center space-y-3 font-mono text-xs text-red-400">
          <p>{error}</p>
          <button
            onClick={handleRefresh}
            className="border border-red-900/30 bg-red-950/20 hover:bg-red-950/30 px-4 py-2 rounded text-red-300 font-semibold cursor-pointer transition-colors"
          >
            Retry Fetch
          </button>
        </div>
      )}

      {!error && (
        <div className="space-y-3.5">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)
          ) : filteredAndSortedItems.length === 0 ? (
            <div className="rounded-lg border border-zinc-800/60 border-dashed bg-zinc-950/10 py-12 text-center font-mono">
              <svg
                className="w-8 h-8 text-zinc-700 mx-auto mb-3"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <p className="text-xs text-zinc-500">
                No issues or pull requests match the active filters.
              </p>
              {(searchQuery ||
                statusFilter !== "all" ||
                roleFilter !== "all" ||
                activeTab !== "all") && (
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setRoleFilter("all");
                    setActiveTab("all");
                  }}
                  className="mt-3.5 text-[10px] text-zinc-400 hover:text-white hover:underline cursor-pointer transition-colors"
                >
                  Clear Filters & Search
                </button>
              )}
            </div>
          ) : (
            filteredAndSortedItems.map((item) => {
              const repoName = getRepoName(item.repository_url);
              const isPR = !item.isIssue;
              const isMerged = isPR && !!item.pull_request?.merged_at;
              const isOpen = item.state === "open" && !isMerged;

              return (
                <SpotlightCard
                  key={item.id}
                  spotlightColor="rgba(255, 255, 255, 0.08)"
                  className="rounded-lg transition-all duration-300"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full h-full">
                    {/* Left Side: Status Icon, Title, and Meta */}
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span className="mt-1 flex-shrink-0 flex items-center justify-center">
                        {isPR ? (
                          isMerged ? (
                            <GitMergeIcon
                              size={16}
                              className="text-purple-400"
                            />
                          ) : isOpen ? (
                            <GitPullRequestIcon
                              size={16}
                              className="text-emerald-500"
                            />
                          ) : (
                            <GitPullRequestClosedIcon
                              size={16}
                              className="text-rose-500"
                            />
                          )
                        ) : isOpen ? (
                          <IssueOpenedIcon
                            size={16}
                            className="text-emerald-500"
                          />
                        ) : (
                          <IssueClosedIcon
                            size={16}
                            className="text-purple-400"
                          />
                        )}
                      </span>

                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-[11px] font-mono text-zinc-500 group-hover:text-zinc-300 transition-colors">
                            {repoName}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-600">
                            #{item.number}
                          </span>
                          {item.isReviewRequested && (
                            <span className="text-[9px] bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono px-1.5 py-0.5 rounded-full">
                              Review Requested
                            </span>
                          )}
                          {item.isAssigned && (
                            <span className="text-[9px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono px-1.5 py-0.5 rounded-full">
                              Assigned
                            </span>
                          )}
                        </div>

                        <a
                          href={item.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors duration-150 leading-relaxed font-sans pr-4"
                        >
                          {item.title}
                        </a>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[10px] font-mono text-zinc-600">
                            by{" "}
                            <span className="text-zinc-500 font-medium">
                              {item.user?.login}
                            </span>
                          </span>
                          <span className="text-zinc-700 text-[10px] font-mono">
                            •
                          </span>
                          <span
                            className="text-[10px] font-mono text-zinc-600"
                            title={new Date(item.created_at).toLocaleString()}
                          >
                            opened {formatRelativeTime(item.created_at)}
                          </span>
                          {item.labels && item.labels.length > 0 && (
                            <>
                              <span className="text-zinc-700 text-[10px] font-mono">
                                •
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {item.labels.slice(0, 5).map((label) => {
                                  const styles = getLabelStyles(label.color);
                                  return (
                                    <span
                                      key={label.id}
                                      style={styles}
                                      className="text-[9px] font-mono px-1.5 py-0.5 rounded border leading-none font-medium"
                                      title={label.description}
                                    >
                                      {label.name}
                                    </span>
                                  );
                                })}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right Side: Comments and Assignees */}
                    <div className="flex items-center gap-4 sm:gap-5 ml-7 sm:ml-7.5 md:ml-0 flex-shrink-0 self-start sm:self-end md:self-center mt-1 sm:mt-0">
                      {/* Comments Indicator */}
                      {item.comments > 0 && (
                        <div className="flex items-center gap-1.5 text-zinc-600 group-hover:text-zinc-400 transition-colors font-mono text-[10px]">
                          <CommentIcon size={14} />
                          <span>{item.comments}</span>
                        </div>
                      )}

                      {/* Assignee Avatar Stack */}
                      {item.assignees && item.assignees.length > 0 && (
                        <div className="flex -space-x-1.5 overflow-hidden">
                          {item.assignees.slice(0, 3).map((assignee) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={assignee.login}
                              src={assignee.avatar_url}
                              className="w-5.5 h-5.5 rounded-full border border-zinc-950 bg-zinc-900 object-cover inline-block"
                              alt={assignee.login}
                              title={`Assigned to ${assignee.login}`}
                            />
                          ))}
                          {item.assignees.length > 3 && (
                            <div className="w-5.5 h-5.5 rounded-full border border-zinc-950 bg-zinc-900 text-zinc-500 font-mono text-[8px] flex items-center justify-center inline-block">
                              +{item.assignees.length - 3}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </SpotlightCard>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
