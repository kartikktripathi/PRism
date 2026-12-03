"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  HomeIcon,
  GitPullRequestIcon,
  CommentIcon,
  OrganizationIcon,
  GraphIcon,
  XIcon,
} from "@primer/octicons-react";
import { Montserrat } from "next/font/google";

const montserrat = Montserrat({ subsets: ["latin"] });

interface CommandMenuProps {
  isOpen: boolean;
  onClose: () => void;
  pages: readonly string[];
  activePage: string;
  onSelectPage: (page: string) => void;
}

const PAGE_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; size?: number }>
> = {
  Dashboard: HomeIcon,
  "Issues & PRs": GitPullRequestIcon,
  "Reviews & Comments": CommentIcon,
  Organizations: OrganizationIcon,
  GitStats: GraphIcon,
};

const PAGE_DESCRIPTIONS: Record<string, string> = {
  Dashboard: "Overview & streaks",
  "Issues & PRs": "Pull requests & issues",
  "Reviews & Comments": "Reviews & discussions",
  Organizations: "Teams & affiliated orgs",
  GitStats: "Velocity & developer stats",
};

export function CommandMenu({
  isOpen,
  onClose,
  pages,
  activePage,
  onSelectPage,
}: CommandMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedIndexRef = useRef(0);
  selectedIndexRef.current = selectedIndex;

  // Focus active page when modal opens
  useEffect(() => {
    if (isOpen) {
      const activeIdx = pages.indexOf(activePage);
      const nextIdx = activeIdx >= 0 ? activeIdx : 0;
      setSelectedIndex(nextIdx);
      selectedIndexRef.current = nextIdx;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activePage]);

  // Global window keydown listener for seamless arrow and enter navigation
  useEffect(() => {
    if (!isOpen) return;

    const getColumnCount = () => (window.innerWidth >= 640 ? 3 : 2);

    const handleKeyDown = (e: KeyboardEvent) => {
      const total = pages.length;
      if (total === 0) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % total);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const cols = getColumnCount();
        setSelectedIndex((prev) => {
          const next = prev + cols;
          if (next < total) return next;
          // Wrap to top of the same column (or last item if needed)
          const col = prev % cols;
          return col < total ? col : 0;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const cols = getColumnCount();
        setSelectedIndex((prev) => {
          const next = prev - cols;
          if (next >= 0) return next;
          // Wrap to bottom-most row in the same column
          const col = prev % cols;
          const lastRowStart = Math.floor((total - 1) / cols) * cols;
          const target = lastRowStart + col;
          return target < total ? target : total - 1;
        });
      } else if (e.key === "Enter") {
        e.preventDefault();
        const currentIdx = selectedIndexRef.current;
        if (pages[currentIdx]) {
          onSelectPage(pages[currentIdx]);
          onClose();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, pages, onSelectPage, onClose]);

  const renderCard = (page: string, index: number) => {
    const Icon = PAGE_ICONS[page] || HomeIcon;
    const isCurrent = page === activePage;
    const isHighlighted = index === selectedIndex;
    const description = PAGE_DESCRIPTIONS[page];

    return (
      <div
        key={page}
        onClick={() => {
          onSelectPage(page);
          onClose();
        }}
        onMouseEnter={() => setSelectedIndex(index)}
        className={`relative w-full h-[120px] sm:h-[135px] px-2 sm:px-2.5 py-2.5 sm:py-3 rounded-xl cursor-pointer border transition-all duration-150 flex flex-col items-center justify-center text-center select-none ${
          isHighlighted
            ? isCurrent
              ? "bg-zinc-800 border-zinc-500 ring-1 ring-white/20 shadow-xl text-white"
              : "bg-zinc-800/80 border-zinc-700 shadow-lg text-white"
            : isCurrent
              ? "bg-zinc-800/60 border-zinc-600 ring-1 ring-white/10 text-white shadow-sm hover:border-zinc-500 hover:bg-zinc-800/80"
              : "bg-zinc-900/60 border-zinc-800/80 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-900/90 hover:text-zinc-200"
        }`}
      >
        <div
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center mb-1.5 sm:mb-2 transition-colors border ${
            isHighlighted
              ? isCurrent
                ? "bg-zinc-800 text-white border-zinc-600"
                : "bg-zinc-800 text-white border-zinc-700"
              : isCurrent
                ? "bg-zinc-800/80 text-white border-zinc-700"
                : "bg-zinc-950/70 text-zinc-500 border-zinc-800"
          }`}
        >
          <Icon size={18} />
        </div>

        <span className="text-[11px] sm:text-xs font-semibold tracking-tight leading-tight text-center px-1 break-words">
          {page}
        </span>

        {description && (
          <span
            className={`text-[9.5px] sm:text-[10px] mt-1 leading-tight text-center px-1 max-w-full ${
              isCurrent ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            {description}
          </span>
        )}
      </div>
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-md cursor-pointer"
          />

          {/* Dialog Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8 }}
            transition={{ type: "spring", duration: 0.2, bounce: 0 }}
            className="relative w-full max-w-lg bg-[#0e0e11] border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden z-10 flex flex-col font-sans max-h-[90dvh]"
          >
            {/* Header with Title and Close Button */}
            <div
              className={`flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-800/80 ${montserrat.className}`}
            >
              <span className="text-sm sm:text-base font-semibold text-white tracking-wide">
                Navigation Menu
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Close command menu"
              >
                <XIcon size={14} />
              </button>
            </div>

            {/* Pages Grid Area */}
            <div className="p-4 sm:p-6 select-none overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 w-full">
                {pages.map((page, idx) => renderCard(page, idx))}
              </div>
            </div>

            {/* Footer with key hints (Desktop only) */}
            <div className="hidden sm:flex items-center justify-between px-6 py-3 bg-zinc-900/60 border-t border-zinc-800/80 text-[11px] font-mono text-zinc-400">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                    ←
                  </kbd>
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                    ↑
                  </kbd>
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                    ↓
                  </kbd>
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                    →
                  </kbd>
                  <span className="ml-1">Navigate</span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                    ↵
                  </kbd>
                  <span>Select</span>
                </span>
              </div>
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[10px]">
                  esc
                </kbd>
                <span>Close</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
