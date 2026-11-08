import { Suspense, type ReactNode } from "react";
import { AuthGate } from "@/components/shell/auth-gate";
import { Spinner } from "@/components/ui";

// Signed-in screens load their data in the browser after the session check,
// so navigations into them are not expected to render instantly.
export const instant = false;

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Spinner />}>
      <AuthGate>{children}</AuthGate>
    </Suspense>
  );
}
