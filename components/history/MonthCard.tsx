"use client";

import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui";

/**
 * One month: a header that is always readable, and a plot that folds away.
 *
 * The strip of days stays out of the fold. Collapsed, a year of these is a
 * year of training density at a glance, which is what the page is scrolled
 * for; the lanes underneath are what one month is studied with, and twelve
 * stacks of them at once is the thing that made scrolling useless.
 *
 * The toggle is the month's own heading rather than the strip, because the
 * strip's days are links to those days and a link inside a control is a
 * click with two meanings.
 */
export function MonthCard({
  label,
  stats,
  strip,
  defaultOpen = false,
  children,
}: {
  label: string;
  stats: string;
  strip: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Card className="!p-3">
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-expanded={open}
        className="mb-2 flex w-full items-baseline justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-1.5">
          <svg
            viewBox="0 0 10 10"
            className="h-2.5 w-2.5 shrink-0 text-text-faint transition-transform"
            style={{ transform: open ? "rotate(90deg)" : "none" }}
            aria-hidden
          >
            <path d="M3 1.5 L7.5 5 L3 8.5 Z" fill="currentColor" />
          </svg>
          <span className="text-sm font-bold">{label}</span>
        </span>
        <span className="tnum text-[11px] text-text-faint">{stats}</span>
      </button>

      {strip}

      {open ? <div className="mt-2 border-t border-border pt-2">{children}</div> : null}
    </Card>
  );
}
