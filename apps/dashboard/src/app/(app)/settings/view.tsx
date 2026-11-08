"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSettingsTabs } from "@/components/settings/settings-tabs";
import { EmptyState, Spinner } from "@/components/ui";

/** /settings opens the first tab this user may see. */
export function SettingsIndexView() {
  const router = useRouter();
  const tabs = useSettingsTabs();
  const first = tabs[0]?.id;

  useEffect(() => {
    if (first) router.replace(`/settings/${first}`);
  }, [first, router]);

  return first ? <Spinner /> : <EmptyState>—</EmptyState>;
}
