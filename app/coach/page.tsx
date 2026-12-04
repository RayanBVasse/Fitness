import { randomUUID } from "node:crypto";
import { CoachChat } from "@/components/coach/CoachChat";
import { CoachReports } from "@/components/coach/CoachReports";
import { Card, SectionTitle } from "@/components/ui";
import { getPublishedReports } from "@/lib/queries";
import { addDaysIso, mondayOf } from "@/lib/coach/report";
import { londonToday } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * The Coach: the record of what each week was read as, and the conversation
 * about it.
 *
 * The reviews come first. They are the part that persists and the part that
 * next Sunday is checked against; the chat is where a question about them
 * gets asked, and it keeps working exactly as it did.
 */
export default async function CoachPage() {
  const today = londonToday();
  // The last Monday that has a finished week behind it.
  const lastFinishedWeek = mondayOf(addDaysIso(mondayOf(today), -1));
  const reports = await getPublishedReports();

  return (
    <div className="mx-auto max-w-[900px] space-y-3.5 pt-5">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight">Coach</h1>
        <p className="mt-0.5 text-sm text-text-dim">
          What each week was read as, what was asked for, and what happened.
        </p>
      </header>

      <CoachReports reports={reports} lastFinishedWeek={lastFinishedWeek} />

      <Card>
        <SectionTitle aside="not stored against a week">Ask your coach</SectionTitle>
        {/* A fresh conversation per visit, as before; history lives in
            coach_messages and a conversation picker is still to come. */}
        <CoachChat conversationId={randomUUID()} />
      </Card>
    </div>
  );
}
