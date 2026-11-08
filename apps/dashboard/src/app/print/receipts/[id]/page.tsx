import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { PrintReceiptView } from "./view";

// Client-rendered after the session check; reads the URL, so it needs a Suspense boundary.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <PrintReceiptView />
    </Suspense>
  );
}
