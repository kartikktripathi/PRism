"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { League_Spartan, Montserrat } from "next/font/google";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import {
  GitPullRequestIcon,
  GitPullRequestClosedIcon,
  GitMergeIcon,
  CommentIcon,
} from "@primer/octicons-react";

const leagueSpartan = League_Spartan({
  subsets: ["latin"],
});

const montserrat = Montserrat({
  subsets: ["latin"],
});

interface ReviewsAndCommentsProps {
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

interface PendingReviewPR {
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
  assignees: GitHubUser[];
  repository_url: string;
  pull_request?: {
    url: string;
    html_url: string;
    merged_at?: string | null;
  };
}

export default function ReviewsAndComments({
  session,
  username,
  onLoadComplete,
}: ReviewsAndCommentsProps) {
  const [pendingPrs, setPendingPrs] = useState<PendingReviewPR[]>([]);
  const [commentedPrs, setCommentedPrs] = useState<PendingReviewPR[]>([]);
  const [reviewedPrs, setReviewedPrs] = useState<PendingReviewPR[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const onLoadCompleteRef = useRef(onLoadComplete);
  onLoadCompleteRef.current = onLoadComplete;
  const abortControllerRef = useRef<AbortController | null>(null);
  const accessToken = session?.accessToken;

  const fetchAllSearchPages = async (
    baseUrl: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<PendingReviewPR[]> => {
    const allItems: PendingReviewPR[] = [];
    for (let page = 1; page <= 3; page++) {
      const res = await fetch(`${baseUrl}&page=${page}`, { headers, signal });
      if (!res.ok) {
        throw new Error("Failed to fetch reviews and comments from GitHub.");
      }
      const data = await res.json();
      const pageItems: PendingReviewPR[] = data.items || [];
      allItems.push(...pageItems);
      if (pageItems.length < 100) break;
    }
    return allItems;
  };

  const fetchReviewsAndComments = useCallback(
    async (externalSignal?: AbortSignal) => {
      await Promise.resolve();
      if (externalSignal?.aborted) return;

      if (!username || !accessToken) {
        setError(
          "Please authenticate with GitHub to load reviews and comments.",
        );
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
      const encodedUser = encodeURIComponent(username);
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
      };

      try {
        const pendingUrl = `https://api.github.com/search/issues?q=is:pr+is:open+review-requested:${encodedUser}&sort=updated&order=desc&per_page=100`;
        const commentedUrl = `https://api.github.com/search/issues?q=is:pr+commenter:${encodedUser}&sort=updated&order=desc&per_page=100`;
        const reviewedUrl = `https://api.github.com/search/issues?q=is:pr+reviewed-by:${encodedUser}&sort=updated&order=desc&per_page=100`;

        const [pendingItems, commentedItems, reviewedItems] = await Promise.all([
          fetchAllSearchPages(pendingUrl, headers, signal),
          fetchAllSearchPages(commentedUrl, headers, signal),
          fetchAllSearchPages(reviewedUrl, headers, signal),
        ]);

        if (signal.aborted) return;

        setPendingPrs(pendingItems);
        setCommentedPrs(commentedItems);
        setReviewedPrs(reviewedItems);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (signal.aborted) return;
        console.error(err);
        const errMsg =
          err instanceof Error
            ? err.message
            : "Something went wrong while loading reviews and comments.";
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
      fetchReviewsAndComments(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchReviewsAndComments]);

  const handleRefresh = async () => {
    await fetchReviewsAndComments();
  };

  const getRepoName = (repoUrl: string) => {
    return repoUrl.replace("https://api.github.com/repos/", "");
  };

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
      <div className="flex flex-col gap-4">
        <div>
          <h1
            className={`text-3xl sm:text-5xl md:text-6xl text-white font-bold tracking-tight ${montserrat.className}`}
          >
            Reviews & Comments
          </h1>
          <p
            className={`mt-1.5 sm:mt-2 text-sm sm:text-base md:text-lg text-zinc-400 font-light tracking-wide ${leagueSpartan.className}`}
          >
            Manage incoming code reviews and actions assigned directly to you.
          </p>
        </div>
      </div>

      {/* Summary Widgets */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
        {[
          {
            title: "Awaiting Review",
            value: pendingPrs.length,
            color: "#ffffff",
          },
          {
            title: "Recently Reviewed",
            value: reviewedPrs.length,
            color: "#e4e4e7",
          },
          {
            title: "Commented PRs",
            value: commentedPrs.length,
            color: "#c4c4c7",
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
        <div className="space-y-8">
          {/* Review Requests Section */}
          {(loading || pendingPrs.length > 0) && (
            <div className="border-t border-zinc-900/60 pt-6 space-y-4">
              <div className="flex items-center gap-3">
                <h2
                  className={`text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
                >
                  Awaiting Your Review
                </h2>
                {!loading && pendingPrs.length > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/40 border border-amber-800/40 font-mono text-amber-400">
                    {pendingPrs.length} pending
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                Pull requests where your review has been requested, and you have
                not submitted it yet.
              </p>

              <div className="space-y-3.5">
                {loading
                  ? Array.from({ length: 2 }).map((_, i) => (
                      <SkeletonCard key={i} />
                    ))
                  : pendingPrs.map((item) => {
                      const repoName = getRepoName(item.repository_url);

                      return (
                        <SpotlightCard
                          key={item.id}
                          spotlightColor="rgba(255, 255, 255, 0.08)"
                          className="group rounded-lg transition-all duration-300"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full h-full">
                            {/* Left Side: Status Icon, Title, and Meta */}
                            <div className="flex items-start gap-3.5 min-w-0">
                              <span className="mt-1 flex-shrink-0 flex items-center justify-center">
                                <GitPullRequestIcon
                                  size={16}
                                  className="text-emerald-500"
                                />
                              </span>

                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="text-[11px] font-mono text-zinc-500 group-hover:text-zinc-300 transition-colors">
                                    {repoName}
                                  </span>
                                  <span className="text-[11px] font-mono text-zinc-600">
                                    #{item.number}
                                  </span>
                                  <span className="text-[9px] bg-amber-950/40 border border-amber-800/40 text-amber-400 font-mono px-1.5 py-0.5 rounded-full">
                                    Pending Review
                                  </span>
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
                                    title={new Date(
                                      item.created_at,
                                    ).toLocaleString()}
                                  >
                                    opened {formatRelativeTime(item.created_at)}
                                  </span>
                                  {item.labels && item.labels.length > 0 && (
                                    <>
                                      <span className="text-zinc-700 text-[10px] font-mono">
                                        •
                                      </span>
                                      <div className="flex flex-wrap gap-1">
                                        {item.labels
                                          .slice(0, 5)
                                          .map((label) => {
                                            const styles = getLabelStyles(
                                              label.color,
                                            );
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
                              {item.comments > 0 && (
                                <div className="flex items-center gap-1.5 text-zinc-600 group-hover:text-zinc-500 transition-colors font-mono text-[10px]">
                                  <CommentIcon size={14} />
                                  <span>{item.comments}</span>
                                </div>
                              )}

                              {item.assignees && item.assignees.length > 0 && (
                                <div className="flex -space-x-1.5 overflow-hidden">
                                  {item.assignees
                                    .slice(0, 3)
                                    .map((assignee) => (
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
                    })}
              </div>
            </div>
          )}

          {/* Recently Reviewed Section */}
          <div className="border-t border-zinc-900/60 pt-6 space-y-4">
            <div className="flex items-center gap-3">
              <h2
                className={`text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
              >
                Recently Reviewed
              </h2>
              {!loading && reviewedPrs.length > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800/80 font-mono text-zinc-400">
                  {reviewedPrs.length} total
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1">
              Pull requests you have reviewed and submitted feedback on.
            </p>

            <div className="space-y-3.5">
              {loading ? (
                Array.from({ length: 2 }).map((_, i) => (
                  <SkeletonCard key={i} />
                ))
              ) : reviewedPrs.length === 0 ? (
                <div className="rounded-lg border border-zinc-800/60 border-dashed bg-zinc-950/10 py-10 text-center font-mono">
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
                      d="M9 12l2 2 4-4"
                    />
                  </svg>
                  <p className="text-xs text-zinc-500">
                    You haven&apos;t reviewed any pull requests recently.
                  </p>
                </div>
              ) : (
                reviewedPrs.map((item) => {
                  const repoName = getRepoName(item.repository_url);
                  const isMerged = !!item.pull_request?.merged_at;
                  const isOpen = item.state === "open" && !isMerged;

                  return (
                    <SpotlightCard
                      key={item.id}
                      spotlightColor="rgba(255, 255, 255, 0.08)"
                      className="group rounded-lg transition-all duration-300"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full h-full">
                        {/* Left Side: Status Icon, Title, and Meta */}
                        <div className="flex items-start gap-3.5 min-w-0">
                          <span className="mt-1 flex-shrink-0 flex items-center justify-center">
                            {isMerged ? (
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
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full ${
                                  isMerged
                                    ? "bg-purple-950/40 border border-purple-800/40 text-purple-300"
                                    : isOpen
                                      ? "bg-emerald-950/40 border border-emerald-800/40 text-emerald-400"
                                      : "bg-red-950/40 border border-red-800/40 text-red-400"
                                }`}
                              >
                                {isMerged
                                  ? "Merged"
                                  : isOpen
                                    ? "Open"
                                    : "Closed"}
                              </span>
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
                                title={new Date(
                                  item.created_at,
                                ).toLocaleString()}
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
                                      const styles = getLabelStyles(
                                        label.color,
                                      );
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
                          {item.comments > 0 && (
                            <div className="flex items-center gap-1.5 text-zinc-600 group-hover:text-zinc-500 transition-colors font-mono text-[10px]">
                              <CommentIcon size={14} />
                              <span>{item.comments}</span>
                            </div>
                          )}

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
          </div>

          {/* Commented PRs Section */}
          <div className="border-t border-zinc-900/60 pt-6 space-y-4">
            <div className="flex items-center gap-3">
              <h2
                className={`text-xl text-white font-semibold tracking-wide ${leagueSpartan.className}`}
              >
                Commented Pull Requests
              </h2>
              {!loading && commentedPrs.length > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800/80 font-mono text-zinc-400">
                  {commentedPrs.length} total
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1">
              Pull requests you have commented on or participated in.
            </p>

            <div className="space-y-3.5">
              {loading ? (
                Array.from({ length: 2 }).map((_, i) => (
                  <SkeletonCard key={i} />
                ))
              ) : commentedPrs.length === 0 ? (
                <div className="rounded-lg border border-zinc-800/60 border-dashed bg-zinc-950/10 py-10 text-center font-mono">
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
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>
                  <p className="text-xs text-zinc-500">
                    You haven&apos;t commented on any pull requests yet.
                  </p>
                </div>
              ) : (
                commentedPrs.map((item) => {
                  const repoName = getRepoName(item.repository_url);
                  const isMerged = !!item.pull_request?.merged_at;
                  const isOpen = item.state === "open" && !isMerged;

                  return (
                    <SpotlightCard
                      key={item.id}
                      spotlightColor="rgba(255, 255, 255, 0.08)"
                      className="group rounded-lg transition-all duration-300"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full h-full">
                        {/* Left Side: Status Icon, Title, and Meta */}
                        <div className="flex items-start gap-3.5 min-w-0">
                          <span className="mt-1 flex-shrink-0 flex items-center justify-center">
                            {isMerged ? (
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
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full ${
                                  isMerged
                                    ? "bg-purple-950/40 border border-purple-800/40 text-purple-300"
                                    : isOpen
                                      ? "bg-emerald-950/40 border border-emerald-800/40 text-emerald-400"
                                      : "bg-red-950/40 border border-red-800/40 text-red-400"
                                }`}
                              >
                                {isMerged
                                  ? "Merged"
                                  : isOpen
                                    ? "Open"
                                    : "Closed"}
                              </span>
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
                                title={new Date(
                                  item.created_at,
                                ).toLocaleString()}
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
                                      const styles = getLabelStyles(
                                        label.color,
                                      );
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
                          {item.comments > 0 && (
                            <div className="flex items-center gap-1.5 text-zinc-600 group-hover:text-zinc-500 transition-colors font-mono text-[10px]">
                              <CommentIcon size={14} />
                              <span>{item.comments}</span>
                            </div>
                          )}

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
          </div>
        </div>
      )}
    </div>
  );
}
