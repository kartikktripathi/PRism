"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { ReactLenis, type LenisRef } from "lenis/react";
import { LiquidOcean } from "@/components/ui/liquid-ocean";
import Dashboard from "@/components/pages/Dashboard";
import IssuesAndPRs from "@/components/pages/IssuesAndPRs";
import ReviewsAndComments from "@/components/pages/ReviewsAndComments";
import Organizations from "@/components/pages/Organizations";
import GitWrapped from "@/components/pages/GitStats";
import { DashboardLoader, LoadStates } from "@/components/ui/dashboard-loader";
import { Outfit, Montserrat } from "next/font/google";
import { LineHoverLink } from "@/components/ui/line-hover-link";
import { FolderPreview } from "@/components/ui/folder-preview";
import { motion, AnimatePresence } from "framer-motion";
import { Dither } from "@/components/ui/dither";
import { CommandMenu } from "@/components/ui/command-menu";
import {
  HomeIcon,
  GitPullRequestIcon,
  CommentIcon,
  OrganizationIcon,
  GraphIcon,
  SearchIcon,
  SignOutIcon,
} from "@primer/octicons-react";

const outfit = Outfit({
  subsets: ["latin"],
});

const montserrat = Montserrat({
  subsets: ["latin"],
});

const TABS = [
  "Dashboard",
  "Issues & PRs",
  "Reviews & Comments",
  "Organizations",
  "GitStats",
] as const;

const MAX_RETRIES = 4;

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function calculateStreak(contributions: { count: number; date: string }[]) {
  if (!contributions || contributions.length === 0) return 0;

  const countsByDate = new Map<string, number>();
  for (const entry of contributions) {
    if (entry.date) {
      countsByDate.set(
        entry.date,
        Math.max(countsByDate.get(entry.date) ?? 0, entry.count),
      );
    }
  }

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  const todayStr = formatLocalDate(cursor);

  const yesterday = new Date(cursor);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatLocalDate(yesterday);

  if ((countsByDate.get(todayStr) ?? 0) > 0) {
    // start from today
  } else if ((countsByDate.get(yesterdayStr) ?? 0) > 0) {
    cursor.setDate(cursor.getDate() - 1);
  } else {
    return 0;
  }

  let streak = 0;
  while (true) {
    const dateStr = formatLocalDate(cursor);
    const count = countsByDate.get(dateStr) ?? 0;
    if (count <= 0) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

function isPageReload(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const navEntries = window.performance?.getEntriesByType?.("navigation");
    if (navEntries && navEntries.length > 0) {
      return (navEntries[0] as PerformanceNavigationTiming).type === "reload";
    }
    return (window.performance as any)?.navigation?.type === 1;
  } catch {
    return false;
  }
}

export default function Home() {
  const { data: session, status } = useSession();
  const [prs, setPrs] = useState<any[]>([]);
  const [username, setUsername] = useState<string | null>(null);
  const [githubUser, setGithubUser] = useState<any>(null);
  const [userRepos, setUserRepos] = useState<any[]>([]);
  const [topRepos, setTopRepos] = useState<any[]>([]);
  const [commitsCount30Days, setCommitsCount30Days] = useState<number>(0);
  const [commitDuration, setCommitDuration] = useState<
    "week" | "month" | "year"
  >("week");
  const [contributionData, setContributionData] = useState<any[]>([]);
  const [streak, setStreak] = useState<number>(0);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loadStates, setLoadStates] = useState<LoadStates>({
    user: { status: "idle", errorCount: 0 },
    repos: { status: "idle", errorCount: 0 },
    prs: { status: "idle", errorCount: 0 },
    topRepos: { status: "idle", errorCount: 0 },
    contributions: { status: "idle", errorCount: 0 },
    notifications: { status: "idle", errorCount: 0 },
  });
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);

  const [minimumTimeElapsed, setMinimumTimeElapsed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinimumTimeElapsed(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  const isSessionChecking = status === "loading" || !minimumTimeElapsed;

  const [position, setPosition] = useState({
    x: 0,
    y: 0,
  });
  const lenisRef = useRef<LenisRef>(null);

  const [selectedTab, setSelectedTab] = useState<string>("Dashboard");
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);

  const retryTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const isTabRestoredRef = useRef(false);
  const sessionTokenRef = useRef<string | undefined>(session?.accessToken);
  const usernameRef = useRef<string | null>(username);
  const commitDurationRef = useRef<"week" | "month" | "year">(commitDuration);
  const selectedTabRef = useRef<string>(selectedTab);

  sessionTokenRef.current = session?.accessToken;
  usernameRef.current = username;
  commitDurationRef.current = commitDuration;
  selectedTabRef.current = selectedTab;

  const clearRetryTimer = useCallback((key: string) => {
    if (retryTimersRef.current[key]) {
      clearTimeout(retryTimersRef.current[key]);
      delete retryTimersRef.current[key];
    }
  }, []);

  const clearAllRetries = useCallback(() => {
    Object.values(retryTimersRef.current).forEach(clearTimeout);
    retryTimersRef.current = {};
  }, []);

  useEffect(() => {
    return () => clearAllRetries();
  }, [clearAllRetries]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!session || isSessionChecking) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandMenuOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [session, isSessionChecking]);
  const [isTabLoading, setIsTabLoading] = useState<boolean>(false);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);

  useEffect(() => {
    try {
      localStorage.removeItem("prism_selected_tab");
      if (isPageReload()) {
        const savedTab = sessionStorage.getItem("prism_selected_tab");
        if (savedTab && (TABS as readonly string[]).includes(savedTab)) {
          if (savedTab !== "Dashboard") {
            setSelectedTab(savedTab);
            setIsTabLoading(true);
          }
        }
      } else {
        sessionStorage.setItem("prism_selected_tab", "Dashboard");
      }
    } catch {}
    isTabRestoredRef.current = true;
  }, []);

  useEffect(() => {
    if (!isTabRestoredRef.current) return;
    try {
      if (selectedTab && (TABS as readonly string[]).includes(selectedTab)) {
        sessionStorage.setItem("prism_selected_tab", selectedTab);
      }
    } catch {}
  }, [selectedTab]);

  useEffect(() => {
    if (lenisRef.current?.lenis) {
      lenisRef.current.lenis.scrollTo(0, { immediate: true });
    }
  }, [selectedTab]);
  const [quoteData, setQuoteData] = useState<{
    quote: string;
    author: string;
  } | null>(null);

  useEffect(() => {
    async function fetchQuote() {
      try {
        const res = await fetch(
          "https://raw.githubusercontent.com/mudroljub/programming-quotes-api/master/data/quotes.json",
        );
        if (!res.ok) throw new Error("Failed to fetch quotes database");
        const quotesList = await res.json();
        if (Array.isArray(quotesList) && quotesList.length > 0) {
          const randomIndex = Math.floor(Math.random() * quotesList.length);
          const item = quotesList[randomIndex];
          setQuoteData({ quote: item.text, author: item.author });
        }
      } catch (error) {
        console.error("Error fetching programming quotes:", error);
      }
    }
    fetchQuote();
  }, []);

  const [dragging, setDragging] = useState(false);

  const [dragOffset, setDragOffset] = useState({
    x: 0,
    y: 0,
  });

  function handleTabChange(tab: string) {
    if (tab === selectedTab) return;
    try {
      sessionStorage.setItem("prism_selected_tab", tab);
    } catch {}
    if (tab !== "Dashboard") {
      setIsTabLoading(true);
    } else {
      setIsTabLoading(false);
    }
    setSelectedTab(tab);
  }

  const handleIssuesLoadComplete = useCallback(() => {
    if (selectedTabRef.current === "Issues & PRs") {
      setIsTabLoading(false);
    }
  }, []);

  const handleReviewsLoadComplete = useCallback(() => {
    if (selectedTabRef.current === "Reviews & Comments") {
      setIsTabLoading(false);
    }
  }, []);

  const handleOrgsLoadComplete = useCallback(() => {
    if (selectedTabRef.current === "Organizations") {
      setIsTabLoading(false);
    }
  }, []);

  const handleGitStatsLoadComplete = useCallback(() => {
    if (selectedTabRef.current === "GitStats") {
      setIsTabLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) {
      if (loadStates.user.status === "idle") {
        fetchUserWithRetry(0);
      }
    } else {
      clearAllRetries();
      setLoadStates({
        user: { status: "idle", errorCount: 0 },
        repos: { status: "idle", errorCount: 0 },
        prs: { status: "idle", errorCount: 0 },
        topRepos: { status: "idle", errorCount: 0 },
        contributions: { status: "idle", errorCount: 0 },
        notifications: { status: "idle", errorCount: 0 },
      });
      setUsername(null);
      setGithubUser(null);
      setPrs([]);
      setUserRepos([]);
      setTopRepos([]);
      setCommitsCount30Days(0);
      setContributionData([]);
      setStreak(0);
      setNotifications([]);
      setCommitDuration("week");
      setSelectedTab("Dashboard");
      setIsCommandMenuOpen(false);
      setIsTabLoading(false);
      setInitialLoadComplete(false);
    }

    if (session || isSessionChecking) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Enter") {
        signIn("github");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [session, isSessionChecking, clearAllRetries]);

  useEffect(() => {
    if (username) {
      if (loadStates.repos.status === "idle") fetchReposWithRetry(0);
      if (loadStates.prs.status === "idle") fetchPRsWithRetry(0);
      if (loadStates.contributions.status === "idle")
        fetchContributionCalendarWithRetry(0);
      if (loadStates.notifications.status === "idle")
        fetchNotificationsWithRetry(0);
    }
  }, [
    username,
    loadStates.repos.status,
    loadStates.prs.status,
    loadStates.contributions.status,
    loadStates.notifications.status,
  ]);

  useEffect(() => {
    if (username) {
      fetchRecentCommitsWithRetry(0, commitDuration);
    }
  }, [username, commitDuration]);

  useEffect(() => {
    const isTerminal = (s: { status: string; errorCount: number }) =>
      s.status === "success" ||
      (s.status === "error" && s.errorCount >= MAX_RETRIES);
    if (
      loadStates.user.status === "success" &&
      isTerminal(loadStates.repos) &&
      isTerminal(loadStates.prs) &&
      isTerminal(loadStates.topRepos) &&
      isTerminal(loadStates.contributions) &&
      isTerminal(loadStates.notifications)
    ) {
      setInitialLoadComplete(true);
    }
  }, [
    loadStates.user.status,
    loadStates.user.errorCount,
    loadStates.repos.status,
    loadStates.repos.errorCount,
    loadStates.prs.status,
    loadStates.prs.errorCount,
    loadStates.topRepos.status,
    loadStates.topRepos.errorCount,
    loadStates.contributions.status,
    loadStates.contributions.errorCount,
    loadStates.notifications.status,
    loadStates.notifications.errorCount,
  ]);

  function isRetryableError(err: unknown): boolean {
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      return false;
    }
    return true;
  }

  function scheduleRetry(key: string, retryCount: number, fn: () => void) {
    clearRetryTimer(key);
    if (retryCount >= MAX_RETRIES) return;
    const delay = 3000 * Math.pow(2, retryCount);
    retryTimersRef.current[key] = setTimeout(() => {
      delete retryTimersRef.current[key];
      if (!sessionTokenRef.current) return;
      fn();
    }, delay);
  }

  async function fetchUserWithRetry(retryCount = 0) {
    const token = sessionTokenRef.current;
    if (!token) return;
    clearRetryTimer("user");
    setLoadStates((prev) => ({
      ...prev,
      user: { ...prev.user, status: "loading" },
    }));
    try {
      const res = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        throw new ApiError(`Failed to fetch user: ${res.status}`, res.status);
      }
      const data = await res.json();
      if (!sessionTokenRef.current) return;
      setGithubUser(data);
      setUsername(data.login);
      setLoadStates((prev) => ({
        ...prev,
        user: { status: "success", errorCount: 0 },
      }));
    } catch (err) {
      console.error("fetchUser failed:", err);
      const nextRetry = isRetryableError(err) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        user: { status: "error", errorCount: nextRetry },
      }));
      if (isRetryableError(err)) {
        scheduleRetry("user", retryCount, () => fetchUserWithRetry(retryCount + 1));
      }
    }
  }

  async function fetchReposWithRetry(retryCount = 0) {
    const token = sessionTokenRef.current;
    if (!token) return;
    clearRetryTimer("repos");
    setLoadStates((prev) => ({
      ...prev,
      repos: { ...prev.repos, status: "loading" },
    }));
    try {
      const allRepos: any[] = [];
      let page = 1;
      while (page <= 10) {
        const res = await fetch(
          `https://api.github.com/user/repos?per_page=100&type=all&page=${page}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );
        if (!res.ok) {
          throw new ApiError(`Failed to fetch repos: ${res.status}`, res.status);
        }
        const data = await res.json();
        if (!Array.isArray(data)) {
          throw new Error("Expected array for repos");
        }
        allRepos.push(...data);
        if (data.length < 100) break;
        page++;
      }
      if (!sessionTokenRef.current) return;
      setUserRepos(allRepos);
      setLoadStates((prev) => ({
        ...prev,
        repos: { status: "success", errorCount: 0 },
      }));
    } catch (err) {
      console.error("fetchRepos failed:", err);
      const nextRetry = isRetryableError(err) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        repos: { status: "error", errorCount: nextRetry },
      }));
      if (isRetryableError(err)) {
        scheduleRetry("repos", retryCount, () => fetchReposWithRetry(retryCount + 1));
      }
    }
  }

  async function fetchPRsWithRetry(retryCount = 0) {
    const token = sessionTokenRef.current;
    const currentUsername = usernameRef.current;
    if (!currentUsername || !token) return;
    clearRetryTimer("prs");
    setLoadStates((prev) => ({
      ...prev,
      prs: { ...prev.prs, status: "loading" },
    }));
    try {
      const allPRs: any[] = [];
      const encodedUser = encodeURIComponent(currentUsername);
      let page = 1;
      while (page <= 5) {
        const res = await fetch(
          `https://api.github.com/search/issues?q=is:pr+author:${encodedUser}&sort=created&order=desc&per_page=100&page=${page}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );
        if (!res.ok) {
          throw new ApiError(`Failed to fetch PRs: ${res.status}`, res.status);
        }
        const data = await res.json();
        const items = Array.isArray(data.items) ? data.items : [];
        allPRs.push(...items);
        if (items.length < 100) break;
        page++;
      }
      if (!sessionTokenRef.current) return;
      setPrs(allPRs);
      setLoadStates((prev) => ({
        ...prev,
        prs: { status: "success", errorCount: 0 },
      }));
    } catch (err) {
      console.error("fetchPRs failed:", err);
      const nextRetry = isRetryableError(err) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        prs: { status: "error", errorCount: nextRetry },
      }));
      if (isRetryableError(err)) {
        scheduleRetry("prs", retryCount, () => fetchPRsWithRetry(retryCount + 1));
      }
    }
  }

  async function fetchRecentCommitsWithRetry(
    retryCount = 0,
    targetDuration: "week" | "month" | "year" = commitDurationRef.current,
  ) {
    const token = sessionTokenRef.current;
    const currentUsername = usernameRef.current;
    if (!currentUsername || !token) return;
    clearRetryTimer("topRepos");
    setLoadStates((prev) => ({
      ...prev,
      topRepos: { ...prev.topRepos, status: "loading" },
    }));
    try {
      const now = new Date();

      let daysAgo = 7;
      if (targetDuration === "month") {
        daysAgo = 30;
      } else if (targetDuration === "year") {
        daysAgo = 365;
      }

      const sinceDate = new Date(now);
      sinceDate.setDate(sinceDate.getDate() - daysAgo);

      const thirtyDaysAgo = new Date(now);
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const res = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: `
            query userTopRepos($LOGIN: String!, $FROM: DateTime!, $TO: DateTime!, $FROM_30: DateTime!) {
              user(login: $LOGIN) {
                contributionsCollection(from: $FROM, to: $TO) {
                  commitContributionsByRepository(maxRepositories: 100) {
                    repository {
                      name
                      nameWithOwner
                      url
                    }
                    contributions {
                      totalCount
                    }
                  }
                }
                contributions30Days: contributionsCollection(from: $FROM_30, to: $TO) {
                  totalCommitContributions
                }
              }
            }
          `,
          variables: {
            LOGIN: currentUsername,
            FROM: sinceDate.toISOString(),
            TO: now.toISOString(),
            FROM_30: thirtyDaysAgo.toISOString(),
          },
        }),
      });

      if (!res.ok) {
        throw new ApiError(
          `GraphQL request failed: ${res.statusText}`,
          res.status,
        );
      }

      const json = await res.json();
      if (json.errors) {
        throw new Error(JSON.stringify(json.errors));
      }

      if (!sessionTokenRef.current || commitDurationRef.current !== targetDuration) {
        return;
      }

      const totalCommits30Days =
        json.data?.user?.contributions30Days?.totalCommitContributions || 0;
      setCommitsCount30Days(totalCommits30Days);

      const reposList =
        json.data?.user?.contributionsCollection
          ?.commitContributionsByRepository || [];
      const repoCounts = reposList.map((item: any) => ({
        name: item.repository.name,
        fullName: item.repository.nameWithOwner,
        url: item.repository.url,
        count: item.contributions.totalCount,
      }));

      const sorted = repoCounts
        .sort((a: any, b: any) => b.count - a.count)
        .slice(0, 3);

      setTopRepos(sorted);
      setLoadStates((prev) => ({
        ...prev,
        topRepos: { status: "success", errorCount: 0 },
      }));
    } catch (error) {
      console.error("Error fetching top repos from GraphQL:", error);
      const nextRetry = isRetryableError(error) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        topRepos: { status: "error", errorCount: nextRetry },
      }));
      if (isRetryableError(error)) {
        scheduleRetry("topRepos", retryCount, () => {
          if (commitDurationRef.current !== targetDuration) return;
          fetchRecentCommitsWithRetry(retryCount + 1, targetDuration);
        });
      }
    }
  }

  async function fetchContributionCalendarWithRetry(retryCount = 0) {
    const token = sessionTokenRef.current;
    const currentUsername = usernameRef.current;
    if (!currentUsername || !token) return;
    clearRetryTimer("contributions");
    setLoadStates((prev) => ({
      ...prev,
      contributions: { ...prev.contributions, status: "loading" },
    }));
    try {
      const now = new Date();

      const oneYearAgo = new Date(now);
      oneYearAgo.setDate(oneYearAgo.getDate() - 365);

      const oneYearAgoEnd = new Date(oneYearAgo.getTime() - 1);

      const twoYearsAgo = new Date(now);
      twoYearsAgo.setDate(twoYearsAgo.getDate() - 730);

      const twoYearsAgoEnd = new Date(twoYearsAgo.getTime() - 1);

      const threeYearsAgo = new Date(now);
      threeYearsAgo.setDate(threeYearsAgo.getDate() - 1095);

      const fetchYear = (from: Date, to: Date) => {
        return fetch("https://api.github.com/graphql", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: `
              query userInfo($LOGIN: String!, $FROM: DateTime!, $TO: DateTime!) {
                user(login: $LOGIN) {
                  contributionsCollection(from: $FROM, to: $TO) {
                    contributionCalendar {
                      weeks {
                        contributionDays {
                          contributionCount
                          date
                        }
                      }
                    }
                  }
                }
              }
            `,
            variables: {
              LOGIN: currentUsername,
              FROM: from.toISOString(),
              TO: to.toISOString(),
            },
          }),
        }).then(async (res) => {
          if (!res.ok) {
            throw new ApiError(
              `GraphQL request failed: ${res.statusText}`,
              res.status,
            );
          }
          const json = await res.json();
          if (json.errors) {
            throw new Error(JSON.stringify(json.errors));
          }
          return json;
        });
      };

      const [y1, y2, y3] = await Promise.all([
        fetchYear(oneYearAgo, now),
        fetchYear(twoYearsAgo, oneYearAgoEnd),
        fetchYear(threeYearsAgo, twoYearsAgoEnd),
      ]);

      if (!sessionTokenRef.current) return;

      const contributions: any[] = [];
      const processWeeks = (weeks: any[]) => {
        weeks.forEach((week: any) => {
          week.contributionDays.forEach((day: any) => {
            contributions.push({
              count: day.contributionCount,
              date: day.date,
            });
          });
        });
      };

      processWeeks(
        y1.data?.user?.contributionsCollection?.contributionCalendar?.weeks ||
          [],
      );
      processWeeks(
        y2.data?.user?.contributionsCollection?.contributionCalendar?.weeks ||
          [],
      );
      processWeeks(
        y3.data?.user?.contributionsCollection?.contributionCalendar?.weeks ||
          [],
      );

      const uniqueContributionsMap: { [date: string]: number } = {};
      contributions.forEach((c) => {
        if (!c.date) return;
        uniqueContributionsMap[c.date] = Math.max(
          uniqueContributionsMap[c.date] ?? 0,
          c.count,
        );
      });

      const uniqueContributions = Object.entries(uniqueContributionsMap).map(
        ([date, count]) => ({
          date,
          count,
        }),
      );

      uniqueContributions.sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      );

      const streakValue = calculateStreak(uniqueContributions);
      setStreak(streakValue);

      const todayStr = formatLocalDate(now);
      const oneYearAgoStr = formatLocalDate(oneYearAgo);

      const past365Days = uniqueContributions.filter((c: any) => {
        return c.date >= oneYearAgoStr && c.date <= todayStr;
      });

      past365Days.sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      );
      setContributionData(past365Days);
      setLoadStates((prev) => ({
        ...prev,
        contributions: { status: "success", errorCount: 0 },
      }));
    } catch (error) {
      console.error("Error fetching contribution calendar:", error);
      const nextRetry = isRetryableError(error) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        contributions: {
          status: "error",
          errorCount: nextRetry,
        },
      }));
      if (isRetryableError(error)) {
        scheduleRetry("contributions", retryCount, () =>
          fetchContributionCalendarWithRetry(retryCount + 1),
        );
      }
    }
  }

  async function fetchNotificationsWithRetry(retryCount = 0) {
    const token = sessionTokenRef.current;
    const currentUsername = usernameRef.current;
    if (!currentUsername || !token) return;
    clearRetryTimer("notifications");
    setLoadStates((prev) => ({
      ...prev,
      notifications: { ...prev.notifications, status: "loading" },
    }));
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const sinceISO = thirtyDaysAgo.toISOString();

      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
      };

      const fetchWithCheck = async (url: string) => {
        const res = await fetch(url, { headers });
        if (!res.ok) {
          throw new ApiError(
            `Failed to fetch ${url}: Status ${res.status}`,
            res.status,
          );
        }
        return res.json();
      };

      const encodedUser = encodeURIComponent(currentUsername);

      // 1. Fetch Inbox Notifications
      const notifs = await fetchWithCheck(
        `https://api.github.com/notifications?all=true&per_page=100&since=${sinceISO}`,
      );

      // 2. Fetch Received Events (stars, forks)
      const events = await fetchWithCheck(
        `https://api.github.com/users/${encodedUser}/received_events?per_page=100`,
      );

      // 3. Fetch User's Merged PRs
      const sinceDateOnly = sinceISO.split("T")[0];
      const mergedPRsData = await fetchWithCheck(
        `https://api.github.com/search/issues?q=is:pr+author:${encodedUser}+is:merged+merged:>=${sinceDateOnly}&per_page=50`,
      );
      const mergedPRs = mergedPRsData?.items || [];

      // 4. Fetch User's Opened PRs
      const openedPRsData = await fetchWithCheck(
        `https://api.github.com/search/issues?q=is:pr+author:${encodedUser}+created:>=${sinceDateOnly}&per_page=50`,
      );
      const openedPRs = openedPRsData?.items || [];

      if (!sessionTokenRef.current) return;

      const feed: any[] = [];

      // Parse Inbox Notifications (cap latest_comment_url enrichment to top 15 recent items)
      if (Array.isArray(notifs)) {
        const allowedReasons = [
          "mention",
          "review_requested",
          "author",
          "comment",
          "subscribed",
          "assign",
        ];
        const relevantNotifs = notifs.filter((n: any) => {
          const notifDate = new Date(n.updated_at);
          return notifDate >= thirtyDaysAgo && allowedReasons.includes(n.reason);
        });

        const parsedNotifs: any[] = [];
        for (let idx = 0; idx < relevantNotifs.length; idx++) {
          const n = relevantNotifs[idx];
          let actor = {
            login: n.repository.owner.login,
            avatarUrl: n.repository.owner.avatar_url,
          };
          let type =
            n.reason === "review_requested"
              ? "review_requested"
              : n.reason === "assign"
                ? "assign"
                : "mention";
          let actionText =
            n.reason === "review_requested"
              ? "requested your review on"
              : n.reason === "assign"
                ? "assigned you to"
                : "mentioned you in";
          let url = n.subject.url
            ? n.subject.url
                .replace("api.github.com/repos", "github.com")
                .replace("/pulls/", "/pull/")
            : `https://github.com/${n.repository.full_name}`;

          if (
            n.reason === "author" ||
            n.reason === "comment" ||
            n.reason === "subscribed"
          ) {
            type = "comment";
            const subjectType = n.subject?.type;
            actionText =
              subjectType === "PullRequest"
                ? "commented on your pull request"
                : subjectType === "Issue"
                  ? "commented on an issue"
                  : "updated";
          }

          if (n.subject.latest_comment_url && idx < 15) {
            try {
              const commentRes = await fetch(n.subject.latest_comment_url, {
                headers,
              });
              if (commentRes.ok) {
                const commentData = await commentRes.json();
                if (commentData.user) {
                  if (
                    commentData.user.login.toLowerCase() ===
                    currentUsername.toLowerCase()
                  ) {
                    continue;
                  }
                  actor = {
                    login: commentData.user.login,
                    avatarUrl: commentData.user.avatar_url,
                  };
                }
                if (commentData.html_url) {
                  url = commentData.html_url;
                  if (url.includes("#pullrequestreview")) {
                    type = "review";
                    actionText = "reviewed your pull request";
                  } else if (url.includes("#discussion_r")) {
                    type = "comment";
                    actionText = "commented on your pull request";
                  } else if (url.includes("#issuecomment")) {
                    type = "comment";
                    actionText =
                      n.subject?.type === "Issue"
                        ? "commented on an issue"
                        : "commented on your pull request";
                  }
                }
              }
            } catch (e) {
              console.error("Error fetching latest comment details:", e);
            }
          }

          parsedNotifs.push({
            id: `notif-${n.id}`,
            type,
            reason: n.reason,
            title: n.subject.title,
            actionText,
            repo: n.repository.full_name,
            actor,
            createdAt: n.updated_at,
            url,
          });
        }

        feed.push(...parsedNotifs);
      }

      // Parse Events (Stars & Forks)
      if (Array.isArray(events)) {
        events.forEach((e: any) => {
          const eventDate = new Date(e.created_at);
          if (eventDate >= thirtyDaysAgo) {
            if (e.type === "WatchEvent" && e.payload?.action === "started") {
              const repoOwner = e.repo.name.split("/")[0];
              if (repoOwner.toLowerCase() === currentUsername.toLowerCase()) {
                feed.push({
                  id: `event-${e.id}`,
                  type: "star",
                  title: "starred your repository",
                  repo: e.repo.name,
                  actor: {
                    login: e.actor.login,
                    avatarUrl: e.actor.avatar_url,
                  },
                  createdAt: e.created_at,
                  url: `https://github.com/${e.repo.name}`,
                });
              }
            } else if (e.type === "ForkEvent") {
              const repoOwner = e.repo.name.split("/")[0];
              if (repoOwner.toLowerCase() === currentUsername.toLowerCase()) {
                feed.push({
                  id: `event-${e.id}`,
                  type: "fork",
                  title: "forked your repository",
                  repo: e.repo.name,
                  actor: {
                    login: e.actor.login,
                    avatarUrl: e.actor.avatar_url,
                  },
                  createdAt: e.created_at,
                  url:
                    e.payload?.forkee?.html_url ||
                    `https://github.com/${e.repo.name}`,
                });
              }
            }
          }
        });
      }

      // Parse Merged PRs
      if (Array.isArray(mergedPRs)) {
        mergedPRs.forEach((pr: any) => {
          const prMergedAt =
            pr.pull_request?.merged_at || pr.closed_at || pr.updated_at;
          const prMergedDate = new Date(prMergedAt);
          if (prMergedDate >= thirtyDaysAgo) {
            const repoFullName = pr.repository_url.replace(
              "https://api.github.com/repos/",
              "",
            );
            feed.push({
              id: `merged-${pr.id}`,
              type: "merged",
              title: pr.title,
              repo: repoFullName,
              actor: {
                login: pr.user?.login || currentUsername,
                avatarUrl:
                  pr.user?.avatar_url ||
                  `https://github.com/${currentUsername}.png`,
              },
              createdAt: prMergedAt,
              url: pr.html_url,
            });
          }
        });
      }

      // Parse Opened PRs
      if (Array.isArray(openedPRs)) {
        openedPRs.forEach((pr: any) => {
          const prCreatedAt = pr.created_at;
          const prCreatedDate = new Date(prCreatedAt);
          if (prCreatedDate >= thirtyDaysAgo) {
            const repoFullName = pr.repository_url.replace(
              "https://api.github.com/repos/",
              "",
            );
            feed.push({
              id: `opened-${pr.id}`,
              type: "opened",
              title: pr.title,
              repo: repoFullName,
              actor: {
                login: pr.user?.login || currentUsername,
                avatarUrl:
                  pr.user?.avatar_url ||
                  `https://github.com/${currentUsername}.png`,
              },
              createdAt: prCreatedAt,
              url: pr.html_url,
            });
          }
        });
      }

      feed.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      if (!sessionTokenRef.current) return;
      setNotifications(feed);
      setLoadStates((prev) => ({
        ...prev,
        notifications: { status: "success", errorCount: 0 },
      }));
    } catch (error) {
      console.error("Error fetching notifications:", error);
      const nextRetry = isRetryableError(error) ? retryCount + 1 : MAX_RETRIES;
      setLoadStates((prev) => ({
        ...prev,
        notifications: {
          status: "error",
          errorCount: nextRetry,
        },
      }));
      if (isRetryableError(error)) {
        scheduleRetry("notifications", retryCount, () =>
          fetchNotificationsWithRetry(retryCount + 1),
        );
      }
    }
  }

  function handleMouseDown(e: React.MouseEvent) {
    setDragging(true);

    setDragOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    });
  }

  useEffect(() => {
    if (!dragging) return;

    function handleMouseMove(e: MouseEvent) {
      setPosition({
        x: e.clientX - dragOffset.x,
        y: e.clientY - dragOffset.y,
      });
    }

    function handleMouseUp() {
      setDragging(false);
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("blur", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("blur", handleMouseUp);
    };
  }, [dragging, dragOffset]);

  if (isSessionChecking) {
    return <DashboardLoader loadStates={loadStates} />;
  }

  if (!session) {
    return (
      <main className="relative min-h-screen bg-[#09090b] text-[#a1a1aa] font-mono flex flex-col items-center justify-center p-4 overflow-hidden select-none">
        <div className="absolute inset-0 z-0">
          <LiquidOcean
            oceanFragments={100}
            boatCount={0}
            boatSpread={8}
            waveAmplitude={0.1}
            showGrid={false}
          />
        </div>

        <div
          className="w-full max-w-lg relative z-10 px-3 sm:px-4"
          style={{
            left: position.x,
            top: position.y,
          }}
        >
          <div className="rounded-lg bg-zinc-950/70 backdrop-blur-md shadow-2xl overflow-hidden border border-zinc-800/80">
            <div
              onMouseDown={handleMouseDown}
              className="cursor-move flex items-center justify-between px-4 py-3 border-b border-zinc-800/60 bg-zinc-900/20"
            >
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 cursor-pointer" />
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-500 cursor-pointer" />
                <span className="w-2.5 h-2.5 rounded-full bg-green-500 cursor-pointer" />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 justify-center font-mono">
                <span>http://localhost:3000/</span>
              </div>
              <div className="w-10" />
            </div>

            <div className="p-5 sm:p-6 md:p-8 space-y-6">
              <div className="space-y-2 text-center flex flex-col items-center">
                <img
                  src="/logo.png"
                  className="w-36 sm:w-48 h-18 sm:h-24 object-contain"
                  alt="PRism Logo"
                />
                <h1 className="text-sm sm:text-base text-zinc-200 font-semibold tracking-wide font-sans">
                  <span className="text-emerald-500 font-bold">❯</span> PRism —
                  An Open Sourcerer's Playground
                </h1>
                <p className="text-xs text-zinc-500 leading-relaxed font-sans max-w-sm">
                  A simple dashboard to track, review, and merge pull requests.
                  No bloat, no complex tracking. Just your repo queue in one
                  spot.
                </p>
              </div>

              <div className="pt-2">
                <button
                  onClick={() => signIn("github")}
                  className="group relative w-full min-h-[48px] flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-900/30 hover:bg-white hover:text-black hover:border-white p-3.5 transition-all duration-150 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <svg
                      className="w-4 h-4 fill-current flex-shrink-0"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        fillRule="evenodd"
                        clipRule="evenodd"
                        d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.483 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.579.688.481C19.137 20.162 22 16.418 22 12c0-5.523-4.477-10-10-10z"
                      />
                    </svg>
                    <span className="text-xs font-semibold tracking-wide font-mono">
                      Authenticate with GitHub
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-zinc-500 group-hover:text-black">
                    <span className="text-[10px] font-mono hidden sm:inline">Enter</span>
                    <span className="px-1 py-0.5 rounded border border-zinc-800 group-hover:border-zinc-300 text-[9px] font-mono">
                      ⏎
                    </span>
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] text-zinc-600 border-t border-zinc-900/60 pt-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500/80 animate-pulse" />
                  <span>status: unauthenticated</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="hidden sm:inline">press [Enter] anywhere to continue</span>
                  <span className="sm:hidden">tap button to sign in</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (session && !initialLoadComplete) {
    return <DashboardLoader loadStates={loadStates} />;
  }

  const tabs = TABS;

  return (
    <main className="h-[100dvh] w-full bg-black text-[#a1a1aa] flex flex-col font-sans overflow-hidden select-none">
      {/* Top Header */}
      <header className="h-16 bg-black backdrop-blur-md flex items-center justify-between px-3 sm:px-6 flex-shrink-0 z-20 shadow-2xl shadow-[#000000] border-b border-zinc-900/40">
        {/* Left Side: PRism Logo */}
        <div
          onClick={() => {
            try {
              sessionStorage.setItem("prism_selected_tab", selectedTab);
            } catch {}
            window.location.reload();
          }}
          className="flex justify-start -ml-3 sm:-ml-8 md:-ml-15 translate-y-[8px] sm:translate-y-[13px] hover:cursor-pointer hover:scale-105 sm:hover:scale-125 transition-transform duration-300"
        >
          <img
            src="/logo.png"
            className="w-28 sm:w-36 h-12 sm:h-16 object-contain"
            alt="PRism Logo"
          />
        </div>

        {/* Right Side: GitHub Avatar, Quick Search & Profile */}
        <div className="flex items-center gap-2 sm:gap-3.5">
          {/* Quick Command Menu trigger on mobile */}
          <button
            onClick={() => setIsCommandMenuOpen(true)}
            className="md:hidden flex items-center justify-center w-9 h-9 rounded-full border border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Open command menu"
            title="Command Menu (⌘K)"
          >
            <SearchIcon size={15} />
          </button>

          {/* User profile & streak */}
          <div className="group/profile relative flex items-center h-full pr-1">
            <div className="flex items-center gap-2 sm:gap-3.5 transition-transform duration-300 ease-out md:group-hover/profile:-translate-x-10 z-10">
              {streak > 0 && (
                <div
                  className="flex items-center gap-1 text-amber-500 font-mono text-xs font-semibold"
                  title={`${streak} day contribution streak`}
                >
                  <span className={`${outfit.className} text-base sm:text-lg`}>
                    {streak >= 1000 ? "1000+" : streak}
                  </span>
                  <img
                    className="w-5 h-5 sm:w-6 sm:h-6 object-contain"
                    src="/fire.gif"
                    alt="fire"
                  />
                </div>
              )}

              <div
                className={`${montserrat.className} hidden sm:flex flex-col items-end text-[8px] leading-none gap-0.5 uppercase`}
              >
                <span className="text-zinc-300 text-xs font-medium">
                  {session?.user?.name || "Open Sourcerer"}
                </span>
                <span className="text-zinc-500">
                  {username || "Username Unavailable"}
                </span>
              </div>

              {session?.user?.image ? (
                <img
                  src={session.user.image}
                  className="w-8 h-8 rounded-full object-cover hover:cursor-pointer ring-1 ring-zinc-800"
                  alt="avatar"
                  onClick={() => {
                    if (username) {
                      window.open(
                        `https://github.com/${encodeURIComponent(username)}`,
                        "_blank",
                        "noopener,noreferrer",
                      );
                    }
                  }}
                />
              ) : (
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-mono text-zinc-400 bg-zinc-900 border border-zinc-800">
                  {session?.user?.name?.[0] || "User"}
                </div>
              )}
            </div>

            {/* Desktop Logout Button (revealed on hover) */}
            <button
              onClick={() => signOut()}
              className="hidden md:flex absolute right-1 z-0 w-8 h-8 rounded-full border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-all cursor-pointer items-center justify-center top-1/2 -translate-y-1/2"
              title="Sign out"
            >
              <SignOutIcon size={14} />
            </button>
          </div>

          {/* Mobile-only Logout Button */}
          <button
            onClick={() => signOut()}
            className="md:hidden flex items-center justify-center w-9 h-9 rounded-full border border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-rose-400 hover:border-rose-900/50 transition-colors cursor-pointer"
            aria-label="Sign out"
            title="Sign out"
          >
            <SignOutIcon size={15} />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 overflow-hidden w-full relative">
        {/* Sidebar Nav (Desktop only) */}
        <aside
          onMouseEnter={() => setIsSidebarHovered(true)}
          onMouseLeave={() => setIsSidebarHovered(false)}
          className="hidden md:flex w-60 bg-black py-8 px-4 flex-col justify-end h-[calc(100dvh-80px)] mt-4 flex-shrink-0 relative overflow-hidden border-r border-t rounded-tr-2xl border-zinc-900"
        >
          {/* Dither Background Shader */}
          <div
            className={`absolute inset-0 z-0 transition-opacity duration-700 ease-in-out ${
              isSidebarHovered ? "opacity-35" : "opacity-25"
            }`}
          >
            <Dither
              waveSpeed={isSidebarHovered ? 0.008 : 0.03}
              waveFrequency={3.5}
              waveAmplitude={0.35}
              waveColor={[0.5, 0.5, 0.5]}
              colorNum={6}
              pixelSize={1}
              disableAnimation={false}
              enableMouseInteraction={false}
              mouseRadius={0.1}
              className="w-full h-full"
            />
            {/* Smooth gradient fade to black at the bottom to blend into the folder zone */}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/40 to-black pointer-events-none" />
          </div>

          <nav className="flex-1 flex flex-col justify-end w-full relative z-10 pointer-events-none">
            {/* Programming Quote (visible when sidebar is not hovered) */}
            {quoteData && (
              <div
                className={`absolute top-16 left-0 right-0 px-4 text-center flex flex-col items-center justify-center transition-all duration-700 ease-in-out pointer-events-auto ${
                  isSidebarHovered
                    ? "opacity-0 scale-95 pointer-events-none"
                    : "opacity-100 scale-100"
                }`}
              >
                <p className="text-[13px] font-mono leading-relaxed text-zinc-400 tracking-tight italic select-text">
                  "{quoteData.quote}"
                </p>
                <p
                  className={`${outfit.className} text-[9px] uppercase tracking-wider text-zinc-500 mt-2 select-text`}
                >
                  {quoteData.author}
                </p>
              </div>
            )}

            <AnimatePresence>
              {isSidebarHovered && (
                <motion.div
                  initial="hidden"
                  animate="visible"
                  exit="hidden"
                  variants={{
                    visible: {
                      transition: {
                        staggerChildren: 0.08,
                        staggerDirection: -1,
                      },
                    },
                    hidden: {
                      transition: {
                        staggerChildren: 0.05,
                        staggerDirection: 1,
                      },
                    },
                  }}
                  className="space-y-6 mb-8 flex flex-col items-center justify-end pointer-events-auto"
                >
                  {tabs.map((tab) => {
                    const isActive = selectedTab === tab;
                    const isMultiLine =
                      tab === "Issues & PRs" || tab === "Reviews & Comments";
                    return (
                      <motion.div
                        key={tab}
                        variants={{
                          hidden: { opacity: 0, y: 180, scale: 0.8 },
                          visible: { opacity: 1, y: 0, scale: 1 },
                        }}
                        transition={{
                          type: "spring",
                          stiffness: 220,
                          damping: 20,
                        }}
                        className="w-full flex justify-center py-1"
                      >
                        <LineHoverLink
                          onClick={(e) => {
                            e.preventDefault();
                            handleTabChange(tab);
                          }}
                          variant={tab === "GitStats" ? "scribble" : "pulse"}
                          className={`${outfit.className} uppercase text-md transition-all cursor-pointer text-center ${
                            isActive
                              ? "text-white font-bold"
                              : "text-zinc-500 hover:text-zinc-300"
                          } ${isMultiLine ? "flex flex-col items-center whitespace-normal gap-0.5" : ""}`}
                        >
                          {tab === "Issues & PRs" ? (
                            <>
                              <span>Issues</span>
                              <span className="text-[12px]">&</span>
                              <span>PRs</span>
                            </>
                          ) : tab === "Reviews & Comments" ? (
                            <>
                              <span>Reviews</span>
                              <span className="text-[12px]">&</span>
                              <span>Comments</span>
                            </>
                          ) : (
                            tab
                          )}
                        </LineHoverLink>
                      </motion.div>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Folder at the bottom */}
            <div
              onMouseEnter={() => setIsSidebarHovered(true)}
              className="flex flex-col items-center justify-center mt-auto pt-4 border-t border-zinc-900/40 w-full pointer-events-auto"
            >
              <FolderPreview
                variant="ardra"
                size="md"
                label={
                  isSidebarHovered ? (
                    <span className="flex flex-col items-center justify-center min-h-[28px]">
                      MENU
                    </span>
                  ) : (
                    <span className="flex flex-col items-center justify-center min-h-[28px] gap-0.5 leading-tight">
                      <span>HOVER ME</span>
                      <span className="text-[10px] text-zinc-500 font-mono tracking-wider">
                        ⌘ + K
                      </span>
                    </span>
                  )
                }
                isHovered={isSidebarHovered}
                className="text-zinc-400 cursor-pointer"
                onClick={() => setIsCommandMenuOpen(true)}
              />
            </div>
          </nav>
        </aside>

        {/* Content Area */}
        <ReactLenis
          ref={lenisRef}
          root="asChild"
          className="flex-1 overflow-y-auto p-3.5 sm:p-6 md:p-8 pb-24 md:pb-8 bg-black w-full"
          options={{
            autoRaf: true,
            duration: 1.2,
            lerp: 0.09,
            smoothWheel: true,
          }}
        >
          <main
            className="w-full"
            style={{ visibility: isTabLoading ? "hidden" : "visible" }}
          >
            {selectedTab === "Dashboard" && (
              <Dashboard
                prs={prs}
                session={session}
                data={githubUser}
                repos={userRepos}
                topRepos={topRepos}
                contributionData={contributionData}
                notifications={notifications}
                commitDuration={commitDuration}
                setCommitDuration={setCommitDuration}
                commitsCount30Days={commitsCount30Days}
              />
            )}
            {selectedTab === "Issues & PRs" && (
              <IssuesAndPRs
                session={session}
                username={username}
                onLoadComplete={handleIssuesLoadComplete}
              />
            )}
            {selectedTab === "Reviews & Comments" && (
              <ReviewsAndComments
                session={session}
                username={username}
                onLoadComplete={handleReviewsLoadComplete}
              />
            )}
            {selectedTab === "Organizations" && (
              <Organizations
                session={session}
                username={username}
                onLoadComplete={handleOrgsLoadComplete}
              />
            )}
            {selectedTab === "GitStats" && (
              <GitWrapped
                session={session}
                username={username}
                onLoadComplete={handleGitStatsLoadComplete}
              />
            )}
          </main>
        </ReactLenis>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-900/80 px-2 py-1 flex items-center justify-around shadow-2xl"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))" }}
      >
        {tabs.map((tab) => {
          const isActive = selectedTab === tab;
          const Icon =
            tab === "Dashboard"
              ? HomeIcon
              : tab === "Issues & PRs"
                ? GitPullRequestIcon
                : tab === "Reviews & Comments"
                  ? CommentIcon
                  : tab === "Organizations"
                    ? OrganizationIcon
                    : GraphIcon;

          const shortLabel =
            tab === "Dashboard"
              ? "Home"
              : tab === "Issues & PRs"
                ? "Issues/PRs"
                : tab === "Reviews & Comments"
                  ? "Reviews"
                  : tab === "Organizations"
                    ? "Orgs"
                    : "GitStats";

          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabChange(tab)}
              className={`flex flex-col items-center justify-center min-w-[56px] min-h-[44px] py-1 px-1 rounded-lg transition-all cursor-pointer relative ${
                isActive
                  ? "text-white font-semibold"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Icon
                size={18}
                className={
                  isActive
                    ? "text-white scale-110 transition-transform"
                    : "text-zinc-500"
                }
              />
              <span className="text-[10px] mt-1 tracking-tight leading-none font-mono">
                {shortLabel}
              </span>
              {isActive && (
                <span className="absolute bottom-0.5 w-4 h-0.5 bg-white rounded-full shadow-[0_0_8px_white]" />
              )}
            </button>
          );
        })}
      </nav>

      <AnimatePresence>
        {isTabLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 pointer-events-auto"
          >
            <DashboardLoader loadStates={loadStates} />
          </motion.div>
        )}
      </AnimatePresence>

      <CommandMenu
        isOpen={isCommandMenuOpen}
        onClose={() => setIsCommandMenuOpen(false)}
        pages={TABS}
        activePage={selectedTab}
        onSelectPage={(page) => handleTabChange(page)}
      />
    </main>
  );
}
