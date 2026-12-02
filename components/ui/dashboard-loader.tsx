"use client";

import React from "react";

export interface LoadStatus {
  status: "idle" | "loading" | "success" | "error";
  errorCount: number;
}

export interface LoadStates {
  user: LoadStatus;
  repos: LoadStatus;
  prs: LoadStatus;
  topRepos: LoadStatus;
  contributions: LoadStatus;
  notifications: LoadStatus;
}

interface DashboardLoaderProps {
  loadStates?: LoadStates;
}

export function DashboardLoader({ loadStates }: DashboardLoaderProps = {}) {
  const [showSlowMessage, setShowSlowMessage] = React.useState(false);

  const statuses = loadStates ? Object.values(loadStates) : [];
  const completedCount = statuses.filter((s) => s.status === "success").length;
  const hasErrors = statuses.some((s) => s.errorCount > 0 || s.status === "error");

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setShowSlowMessage(true);
    }, 10000);

    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      suppressHydrationWarning
      className="fixed inset-0 z-50 flex items-center justify-center bg-black select-none overflow-hidden"
    >
      {/* Pulse keyframes style block */}
      <style>{`
        @keyframes scale-pulse {
          0%, 100% {
            transform: scale(0.9);
            opacity: 0.8;
          }
          50% {
            transform: scale(1.1);
            opacity: 1;
          }
        }
        .animate-scale-pulse {
          animation: scale-pulse 3s ease-in-out infinite;
        }
        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fade-in {
          animation: fade-in 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      <div suppressHydrationWarning className="flex flex-col items-center">
        <div suppressHydrationWarning className="relative animate-scale-pulse">
          <img
            src="/logo.png"
            className="w-64 h-32 object-contain"
            alt="PRism Logo"
          />
        </div>
        <p className="text-zinc-500 font-mono text-[11px] tracking-wider uppercase">
          {statuses.length > 0
            ? `Syncing your GitHub data (${completedCount}/${statuses.length})`
            : "Syncing your GitHub data"}
        </p>
        {hasErrors && (
          <p className="text-amber-500/80 font-mono text-[10px] tracking-wider mt-1.5 text-center">
            retrying rate-limited or failed requests...
          </p>
        )}
        {showSlowMessage && (
          <p className="text-zinc-600 font-mono text-[10px] tracking-wider mt-2 animate-fade-in text-center">
            taking longer than usual..
          </p>
        )}
      </div>
    </div>
  );
}
