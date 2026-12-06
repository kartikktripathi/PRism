"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { League_Spartan, Montserrat } from "next/font/google";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { AnimatedCounter } from "@/components/ui/animated-counter";
import {
  GitCommitIcon,
  GitPullRequestIcon,
  IssueOpenedIcon,
  EyeIcon,
  CommentIcon,
  RepoIcon,
  ArrowUpRightIcon,
} from "@primer/octicons-react";

const leagueSpartan = League_Spartan({
  subsets: ["latin"],
});

const montserrat = Montserrat({
  subsets: ["latin"],
});

interface OrganizationsProps {
  session: {
    accessToken?: string;
  } | null;
  username: string | null;
  onLoadComplete?: () => void;
}

interface OrganizationData {
  login: string;
  name: string;
  avatarUrl: string;
  commits: number;
  issues: number;
  pullRequests: number;
  reviews: number;
  comments: number;
  totalContributions: number;
  reposCount: number;
}

const SORT_OPTIONS = [
  { value: "total", label: "Total Contributions" },
  { value: "commits", label: "Commits" },
  { value: "prs", label: "Pull Requests" },
  { value: "issues", label: "Issues" },
  { value: "reviews", label: "Code Reviews" },
  { value: "comments", label: "Comments" },
  { value: "alphabetical", label: "Alphabetical" },
] as const;

export default function Organizations({
  session,
  username,
  onLoadComplete,
}: OrganizationsProps) {
  const [orgs, setOrgs] = useState<OrganizationData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter and Sorting state
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<
    | "total"
    | "commits"
    | "prs"
    | "issues"
    | "reviews"
    | "comments"
    | "alphabetical"
  >("total");
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);

  const onLoadCompleteRef = useRef(onLoadComplete);
  onLoadCompleteRef.current = onLoadComplete;
  const abortControllerRef = useRef<AbortController | null>(null);
  const accessToken = session?.accessToken;

  const fetchOrganizationsData = useCallback(
    async (externalSignal?: AbortSignal) => {
      await Promise.resolve();
      if (externalSignal?.aborted) return;

      if (!username || !accessToken) {
        setError("Please authenticate with GitHub to view organizations.");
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
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json",
      };

      try {
        const now = new Date();
        const oneYearAgo = new Date(now);
        oneYearAgo.setDate(oneYearAgo.getDate() - 365);
        const fromISO = oneYearAgo.toISOString();
        const toISO = now.toISOString();

        // 1. GraphQL Query for Orgs & Contributions Collection
        const graphqlQuery = {
          query: `
          query userOrgsAndContributions($LOGIN: String!, $FROM: DateTime!, $TO: DateTime!) {
            user(login: $LOGIN) {
              organizations(first: 100) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  login
                  name
                  avatarUrl
                }
              }
              contributionsCollection(from: $FROM, to: $TO) {
                commitContributionsByRepository(maxRepositories: 100) {
                  repository {
                    nameWithOwner
                    owner {
                      login
                      avatarUrl
                      __typename
                    }
                  }
                  contributions {
                    totalCount
                  }
                }
                issueContributionsByRepository(maxRepositories: 100) {
                  repository {
                    nameWithOwner
                    owner {
                      login
                      avatarUrl
                      __typename
                    }
                  }
                  contributions {
                    totalCount
                  }
                }
                pullRequestContributionsByRepository(maxRepositories: 100) {
                  repository {
                    nameWithOwner
                    owner {
                      login
                      avatarUrl
                      __typename
                    }
                  }
                  contributions {
                    totalCount
                  }
                }
                pullRequestReviewContributionsByRepository(maxRepositories: 100) {
                  repository {
                    nameWithOwner
                    owner {
                      login
                      avatarUrl
                      __typename
                    }
                  }
                  contributions {
                    totalCount
                  }
                }
              }
            }
          }
        `,
          variables: {
            LOGIN: username,
            FROM: fromISO,
            TO: toISO,
          },
        };

        // 2. REST Search API for commenter activity in the past year (paginated up to 3 pages)
        const encodedUser = encodeURIComponent(username);
        const restSearchBase = `https://api.github.com/search/issues?q=commenter:${encodedUser}+updated:>=${fromISO.split("T")[0]}&per_page=100`;

        const fetchAllComments = async () => {
          const allItems: any[] = [];
          for (let page = 1; page <= 3; page++) {
            const res = await fetch(`${restSearchBase}&page=${page}`, {
              headers,
              signal,
            });
            if (!res.ok) {
              throw new Error(
                "Failed to fetch comment activity from GitHub Search API.",
              );
            }
            const data = await res.json();
            const items = data.items || [];
            allItems.push(...items);
            if (items.length < 100) break;
          }
          return allItems;
        };

        const [graphqlRes, commentedItems] = await Promise.all([
          fetch("https://api.github.com/graphql", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(graphqlQuery),
            signal,
          }),
          fetchAllComments(),
        ]);

        if (signal.aborted) return;

        if (!graphqlRes.ok) {
          throw new Error(
            "Failed to fetch contribution details from GitHub GraphQL API.",
          );
        }

        const graphqlData = await graphqlRes.json();
        if (graphqlData.errors) {
          throw new Error(
            graphqlData.errors[0]?.message || "GraphQL error occurred.",
          );
        }

        const userOrgs: any[] = [
          ...(graphqlData.data?.user?.organizations?.nodes || []),
        ];
        let orgPageInfo = graphqlData.data?.user?.organizations?.pageInfo;
        while (orgPageInfo?.hasNextPage && orgPageInfo?.endCursor) {
          const nextOrgRes = await fetch("https://api.github.com/graphql", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `
                query userOrgsPage($LOGIN: String!, $CURSOR: String!) {
                  user(login: $LOGIN) {
                    organizations(first: 100, after: $CURSOR) {
                      pageInfo {
                        hasNextPage
                        endCursor
                      }
                      nodes {
                        login
                        name
                        avatarUrl
                      }
                    }
                  }
                }
              `,
              variables: {
                LOGIN: username,
                CURSOR: orgPageInfo.endCursor,
              },
            }),
            signal,
          });
          if (!nextOrgRes.ok) break;
          const nextOrgJson = await nextOrgRes.json();
          const nextNodes =
            nextOrgJson.data?.user?.organizations?.nodes || [];
          userOrgs.push(...nextNodes);
          orgPageInfo = nextOrgJson.data?.user?.organizations?.pageInfo;
        }

        if (signal.aborted) return;

        const collections =
          graphqlData.data?.user?.contributionsCollection || {};

      // Map of organization login (lowercase) to organization statistics
      const orgsMap = new Map<
        string,
        OrganizationData & { reposSet: Set<string> }
      >();

      const getOrCreateOrg = (
        login: string,
        name?: string,
        avatarUrl?: string,
      ) => {
        const key = login.toLowerCase();
        let org = orgsMap.get(key);
        if (!org) {
          org = {
            login,
            name: name || login,
            avatarUrl: avatarUrl || `https://github.com/${login}.png`,
            commits: 0,
            issues: 0,
            pullRequests: 0,
            reviews: 0,
            comments: 0,
            totalContributions: 0,
            reposCount: 0,
            reposSet: new Set<string>(),
          };
          orgsMap.set(key, org);
        }
        return org;
      };

      // Initialize with user's official memberships
      userOrgs.forEach((o: any) => {
        getOrCreateOrg(o.login, o.name, o.avatarUrl);
      });

      // Parse Commit Contributions
      (collections.commitContributionsByRepository || []).forEach(
        (item: any) => {
          const owner = item.repository?.owner;
          if (owner && owner.__typename === "Organization") {
            const org = getOrCreateOrg(owner.login, undefined, owner.avatarUrl);
            org.commits += item.contributions?.totalCount || 0;
            org.reposSet.add(item.repository.nameWithOwner);
          }
        },
      );

      // Parse Issue Contributions
      (collections.issueContributionsByRepository || []).forEach(
        (item: any) => {
          const owner = item.repository?.owner;
          if (owner && owner.__typename === "Organization") {
            const org = getOrCreateOrg(owner.login, undefined, owner.avatarUrl);
            org.issues += item.contributions?.totalCount || 0;
            org.reposSet.add(item.repository.nameWithOwner);
          }
        },
      );

      // Parse Pull Request Contributions
      (collections.pullRequestContributionsByRepository || []).forEach(
        (item: any) => {
          const owner = item.repository?.owner;
          if (owner && owner.__typename === "Organization") {
            const org = getOrCreateOrg(owner.login, undefined, owner.avatarUrl);
            org.pullRequests += item.contributions?.totalCount || 0;
            org.reposSet.add(item.repository.nameWithOwner);
          }
        },
      );

      // Parse Pull Request Review Contributions
      (collections.pullRequestReviewContributionsByRepository || []).forEach(
        (item: any) => {
          const owner = item.repository?.owner;
          if (owner && owner.__typename === "Organization") {
            const org = getOrCreateOrg(owner.login, undefined, owner.avatarUrl);
            org.reviews += item.contributions?.totalCount || 0;
            org.reposSet.add(item.repository.nameWithOwner);
          }
        },
      );

      // Parse Comment activity from issues/PRs search
      commentedItems.forEach((item: any) => {
        const repoUrl = item.repository_url;
        const parts = repoUrl.split("/repos/");
        if (parts.length > 1) {
          const path = parts[1];
          const owner = path.split("/")[0];
          const key = owner.toLowerCase();

          // Increment comments count if this organization is in our map
          const org = orgsMap.get(key);
          if (org) {
            org.comments++;
            org.reposSet.add(path);
          }
        }
      });

      // Convert map to array and calculate total contributions and repos count
      const finalOrgsList: OrganizationData[] = Array.from(
        orgsMap.values(),
      ).map((org) => {
        const totalContributions =
          org.commits +
          org.issues +
          org.pullRequests +
          org.reviews +
          org.comments;
        return {
          login: org.login,
          name: org.name,
          avatarUrl: org.avatarUrl,
          commits: org.commits,
          issues: org.issues,
          pullRequests: org.pullRequests,
          reviews: org.reviews,
          comments: org.comments,
          totalContributions,
          reposCount: org.reposSet.size,
        };
      });

      setOrgs(finalOrgsList);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (signal.aborted) return;
      console.error(err);
      const errMsg =
        err instanceof Error
          ? err.message
          : "Something went wrong while loading organizations.";
      setError(errMsg);
    } finally {
      if (!signal.aborted) {
        setLoading(false);
        onLoadCompleteRef.current?.();
      }
    }
  }, [username, accessToken]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchOrganizationsData(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchOrganizationsData]);

  const handleRefresh = async () => {
    await fetchOrganizationsData();
  };

  // Filter and Sort Logic
  const filteredAndSortedOrgs = useMemo(() => {
    let result = [...orgs];

    // 1. Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (o) =>
          o.name.toLowerCase().includes(q) || o.login.toLowerCase().includes(q),
      );
    }

    // 2. Sorting
    result.sort((a, b) => {
      if (sortBy === "total") {
        return b.totalContributions - a.totalContributions;
      } else if (sortBy === "commits") {
        return b.commits - a.commits;
      } else if (sortBy === "prs") {
        return b.pullRequests - a.pullRequests;
      } else if (sortBy === "issues") {
        return b.issues - a.issues;
      } else if (sortBy === "reviews") {
        return b.reviews - a.reviews;
      } else if (sortBy === "comments") {
        return b.comments - a.comments;
      } else if (sortBy === "alphabetical") {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });

    return result;
  }, [orgs, searchQuery, sortBy]);

  // Calculate dynamic counts based on currently loaded orgs
  const counts = useMemo(() => {
    return {
      totalOrgs: orgs.length,
      totalContributions: orgs.reduce(
        (acc, o) => acc + o.totalContributions,
        0,
      ),
      totalRepos: orgs.reduce((acc, o) => acc + o.reposCount, 0),
    };
  }, [orgs]);

  // Loading skeleton card matching the modern minimalist style
  const SkeletonCard = () => (
    <div className="border border-zinc-900/80 bg-zinc-950/40 rounded-xl p-5 flex flex-col justify-between gap-5 animate-pulse min-h-[250px]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-12 bg-zinc-800/80 rounded-xl flex-shrink-0" />
          <div className="space-y-2 flex-1 min-w-0">
            <div className="h-4 bg-zinc-800 rounded w-1/3" />
            <div className="h-3 bg-zinc-850 rounded w-1/4" />
          </div>
        </div>
      </div>

      <div className="flex items-baseline justify-between pt-1">
        <div className="space-y-1.5">
          <div className="h-2.5 bg-zinc-850 rounded w-24" />
          <div className="h-7 bg-zinc-800 rounded w-16" />
        </div>
        <div className="w-20 h-6 bg-zinc-850 rounded-md" />
      </div>

      <div className="h-12 bg-zinc-900/30 border border-zinc-800/60 rounded-md" />

      <div className="space-y-2 pt-2 border-t border-zinc-900/40">
        <div className="flex justify-between">
          <div className="h-2.5 bg-zinc-850 rounded w-1/4" />
          <div className="h-2.5 bg-zinc-850 rounded w-1/6" />
        </div>
        <div className="h-1.5 bg-zinc-900 rounded-full w-full" />
        <div className="h-3 bg-zinc-900/60 rounded w-1/2" />
      </div>
    </div>
  );

  return (
    <div className="space-y-6 sm:space-y-8 select-none">
      {/* Header */}
      <div>
        <h1
          className={`text-3xl sm:text-5xl md:text-6xl text-white font-bold tracking-tight ${montserrat.className}`}
        >
          Organizations
        </h1>
        <p
          className={`mt-1.5 sm:mt-2 text-sm sm:text-base md:text-lg text-zinc-400 font-light tracking-wide ${leagueSpartan.className}`}
        >
          Track and analyze your contributions (commits, PRs, issues, reviews,
          comments) in organization codebases in the past year.
        </p>
      </div>

      {/* Summary Widgets */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
        {[
          {
            title: "Total Organizations",
            value: counts.totalOrgs,
            color: "#ffffff",
          },
          {
            title: "Total Contributions",
            value: counts.totalContributions,
            color: "#e4e4e7",
          },
          {
            title: "Repositories Contributed",
            value: counts.totalRepos,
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

      {/* Sorter and Search Control Bar */}
      <div className="space-y-4 border-t border-zinc-900/60 pt-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
            {/* Search Input */}
            <div className="relative w-full sm:w-80">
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
                placeholder="Search organizations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-zinc-950/40 border border-zinc-800/50 hover:border-zinc-700/80 focus:border-zinc-600 text-zinc-300 placeholder-zinc-600 rounded text-xs font-mono outline-none transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-600 hover:text-zinc-400 cursor-pointer"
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

      {/* Main Grid View */}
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
        <>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : filteredAndSortedOrgs.length === 0 ? (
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
                No organizations match the search term.
              </p>
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery("");
                  }}
                  className="mt-3.5 text-[10px] text-emerald-500 hover:text-emerald-400 hover:underline cursor-pointer transition-colors"
                >
                  Clear Search
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredAndSortedOrgs.map((org) => {
                const total = org.totalContributions;

                // Percentages for the breakdown bar (prevent division by zero)
                const pctCommits = total > 0 ? (org.commits / total) * 100 : 0;
                const pctPrs = total > 0 ? (org.pullRequests / total) * 100 : 0;
                const pctIssues = total > 0 ? (org.issues / total) * 100 : 0;
                const pctReviews = total > 0 ? (org.reviews / total) * 100 : 0;
                const pctComments =
                  total > 0 ? (org.comments / total) * 100 : 0;

                const displayName = org.name || org.login;

                return (
                  <SpotlightCard
                    key={org.login}
                    spotlightColor="rgba(255, 255, 255, 0.08)"
                    className="rounded-xl transition-all duration-300 hover:translate-y-[-2px] hover:shadow-xl hover:shadow-black/50"
                  >
                    <a
                      href={`https://github.com/${org.login}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col justify-between h-full w-full gap-5"
                    >
                      {/* Header info */}
                      <div className="flex items-center justify-between gap-3 w-full">
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          {org.avatarUrl ? (
                            <img
                              src={org.avatarUrl}
                              className="w-12 h-12 rounded-xl ring-1 ring-white/10 bg-zinc-950 object-cover flex-shrink-0 transition-transform duration-300 group-hover:scale-105"
                              alt={displayName}
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl ring-1 ring-white/10 bg-zinc-900 flex items-center justify-center text-zinc-400 font-mono text-sm font-semibold flex-shrink-0">
                              {displayName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h2 className="text-base font-semibold text-zinc-100 group-hover:text-white transition-colors truncate tracking-tight">
                                {displayName}
                              </h2>
                              <ArrowUpRightIcon className="w-3.5 h-3.5 text-zinc-500 opacity-60 group-hover:opacity-100 group-hover:text-zinc-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all flex-shrink-0" />
                            </div>
                            <p className="text-xs text-zinc-500 font-mono truncate">
                              @{org.login}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Primary Stats Header Row: Total & Repos */}
                      <div className="flex items-baseline justify-between pt-1">
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 block mb-0.5">
                            Total Contributions
                          </span>
                          <div className="flex items-baseline gap-2">
                            <span
                              className={`text-3xl font-semibold tracking-tight text-white ${leagueSpartan.className}`}
                            >
                              {total.toLocaleString()}
                            </span>
                            <span className="text-xs text-zinc-500 font-mono">
                              past year
                            </span>
                          </div>
                        </div>

                        {org.reposCount > 0 ? (
                          <div className="flex items-center gap-1.5 text-xs font-mono text-zinc-400 bg-zinc-900/60 border border-zinc-800/60 px-2.5 py-1 rounded-md">
                            <RepoIcon className="w-3.5 h-3.5 text-zinc-400" />
                            <span>
                              {org.reposCount}{" "}
                              {org.reposCount === 1 ? "repo" : "repos"}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs font-mono text-zinc-600 bg-zinc-950/40 border border-zinc-900/80 px-2.5 py-1 rounded-md">
                            <RepoIcon className="w-3.5 h-3.5 text-zinc-600" />
                            <span>0 repos</span>
                          </div>
                        )}
                      </div>

                      {/* Subtle & Rigid Modern Minimalist Metrics Bar */}
                      <div className="grid grid-cols-5 rounded-md bg-zinc-950/40 border border-zinc-800/60 divide-x divide-zinc-800/60 font-mono py-2">
                        <div className="flex flex-col items-center justify-center px-0.5 sm:px-1 text-center">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1 text-zinc-500 mb-0.5">
                            <GitCommitIcon className="w-3 h-3 text-zinc-400 flex-shrink-0" />
                            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-zinc-500">
                              Commits
                            </span>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors ${org.commits > 0 ? "text-zinc-200 group-hover:text-white" : "text-zinc-600"}`}
                          >
                            {org.commits}
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-0.5 sm:px-1 text-center">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1 text-zinc-500 mb-0.5">
                            <GitPullRequestIcon className="w-3 h-3 text-emerald-500/80 flex-shrink-0" />
                            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-zinc-500">
                              PRs
                            </span>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors ${org.pullRequests > 0 ? "text-zinc-200 group-hover:text-white" : "text-zinc-600"}`}
                          >
                            {org.pullRequests}
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-0.5 sm:px-1 text-center">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1 text-zinc-500 mb-0.5">
                            <IssueOpenedIcon className="w-3 h-3 text-amber-500/80 flex-shrink-0" />
                            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-zinc-500">
                              Issues
                            </span>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors ${org.issues > 0 ? "text-zinc-200 group-hover:text-white" : "text-zinc-600"}`}
                          >
                            {org.issues}
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-0.5 sm:px-1 text-center">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1 text-zinc-500 mb-0.5">
                            <EyeIcon className="w-3 h-3 text-purple-400/80 flex-shrink-0" />
                            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-zinc-500">
                              Reviews
                            </span>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors ${org.reviews > 0 ? "text-zinc-200 group-hover:text-white" : "text-zinc-600"}`}
                          >
                            {org.reviews}
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-0.5 sm:px-1 text-center">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1 text-zinc-500 mb-0.5">
                            <CommentIcon className="w-3 h-3 text-blue-400/80 flex-shrink-0" />
                            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-zinc-500">
                              Comments
                            </span>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-semibold tabular-nums transition-colors ${org.comments > 0 ? "text-zinc-200 group-hover:text-white" : "text-zinc-600"}`}
                          >
                            {org.comments}
                          </span>
                        </div>
                      </div>

                      {/* Stacked Breakdown Bar & Footer */}
                      <div className="space-y-2 pt-2 border-t border-zinc-900/60">
                        <div className="flex justify-between items-center text-[10px] font-mono text-zinc-500">
                          <span>Activity Distribution</span>
                          {total > 0 ? (
                            <span className="text-zinc-400">
                              {pctCommits >= pctPrs &&
                                pctCommits >= pctIssues &&
                                pctCommits >= pctReviews &&
                                pctCommits >= pctComments &&
                                "Mainly Commits"}
                              {pctPrs > pctCommits &&
                                pctPrs >= pctIssues &&
                                pctPrs >= pctReviews &&
                                pctPrs >= pctComments &&
                                "Mainly Pull Requests"}
                              {pctIssues > pctCommits &&
                                pctIssues > pctPrs &&
                                pctIssues >= pctReviews &&
                                pctIssues >= pctComments &&
                                "Mainly Issues"}
                              {pctReviews > pctCommits &&
                                pctReviews > pctPrs &&
                                pctReviews > pctIssues &&
                                pctReviews >= pctComments &&
                                "Mainly Reviews"}
                              {pctComments > pctCommits &&
                                pctComments > pctPrs &&
                                pctComments > pctIssues &&
                                pctComments > pctReviews &&
                                "Mainly Discussions"}
                            </span>
                          ) : (
                            <span className="text-zinc-600">No activity</span>
                          )}
                        </div>

                        <div className="w-full h-1.5 rounded-full overflow-hidden bg-zinc-900/80 flex gap-[1px]">
                          {total === 0 ? (
                            <div
                              className="w-full h-full bg-zinc-850/40 rounded-full"
                              title="No contributions in past year"
                            />
                          ) : (
                            <>
                              {org.commits > 0 && (
                                <div
                                  className="bg-zinc-300 h-full transition-all duration-300"
                                  style={{ width: `${pctCommits}%` }}
                                  title={`Commits: ${org.commits} (${Math.round(pctCommits)}%)`}
                                />
                              )}
                              {org.pullRequests > 0 && (
                                <div
                                  className="bg-emerald-400 h-full transition-all duration-300"
                                  style={{ width: `${pctPrs}%` }}
                                  title={`Pull Requests: ${org.pullRequests} (${Math.round(pctPrs)}%)`}
                                />
                              )}
                              {org.issues > 0 && (
                                <div
                                  className="bg-amber-400 h-full transition-all duration-300"
                                  style={{ width: `${pctIssues}%` }}
                                  title={`Issues: ${org.issues} (${Math.round(pctIssues)}%)`}
                                />
                              )}
                              {org.reviews > 0 && (
                                <div
                                  className="bg-purple-400 h-full transition-all duration-300"
                                  style={{ width: `${pctReviews}%` }}
                                  title={`Reviews: ${org.reviews} (${Math.round(pctReviews)}%)`}
                                />
                              )}
                              {org.comments > 0 && (
                                <div
                                  className="bg-blue-400 h-full transition-all duration-300"
                                  style={{ width: `${pctComments}%` }}
                                  title={`Comments: ${org.comments} (${Math.round(pctComments)}%)`}
                                />
                              )}
                            </>
                          )}
                        </div>

                        {/* Minimalist Micro-Legend */}
                        <div className="min-h-[1.25rem] flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[9px] font-mono text-zinc-500">
                          {total > 0 ? (
                            <>
                              {org.commits > 0 && (
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-300" />
                                  Commits {Math.round(pctCommits)}%
                                </span>
                              )}
                              {org.pullRequests > 0 && (
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                  PRs {Math.round(pctPrs)}%
                                </span>
                              )}
                              {org.issues > 0 && (
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                                  Issues {Math.round(pctIssues)}%
                                </span>
                              )}
                              {org.reviews > 0 && (
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                                  Reviews {Math.round(pctReviews)}%
                                </span>
                              )}
                              {org.comments > 0 && (
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                                  Comments {Math.round(pctComments)}%
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-zinc-600 text-[9px]">
                              No contributions in the past year
                            </span>
                          )}
                        </div>
                      </div>
                    </a>
                  </SpotlightCard>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
