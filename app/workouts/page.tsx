import { getCatalogues } from "@/lib/queries";
import { SetupNotice } from "@/components/SetupNotice";
import { WorkoutEditor } from "@/components/workouts/WorkoutEditor";

export const dynamic = "force-dynamic";

/**
 * The lists the loggers choose from, and how much history each entry holds.
 * Settings said this arrived with Phase 2; this is it.
 */
export default async function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  // Read here rather than from useSearchParams, so the page arrives on the
  // right list instead of switching to it after it has drawn.
  const [{ tab }, catalogues] = await Promise.all([searchParams, getCatalogues()]);
  if (catalogues.error) return <SetupNotice error={catalogues.error} />;
  return <WorkoutEditor {...catalogues} initialTab={tab} />;
}
