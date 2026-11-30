import { getCatalogues } from "@/lib/queries";
import { SetupNotice } from "@/components/SetupNotice";
import { WorkoutEditor } from "@/components/workouts/WorkoutEditor";

export const dynamic = "force-dynamic";

/**
 * The lists the loggers choose from, and how much history each entry holds.
 * Settings said this arrived with Phase 2; this is it.
 */
export default async function WorkoutsPage() {
  const catalogues = await getCatalogues();
  if (catalogues.error) return <SetupNotice error={catalogues.error} />;
  return <WorkoutEditor {...catalogues} />;
}
