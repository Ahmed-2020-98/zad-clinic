import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { DoctorEarningsView } from "./view";

// Client-rendered after the session check; see app/(app)/layout.tsx.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <DoctorEarningsView />
    </Suspense>
  );
}
