import type { ReactNode } from "react";
import { SettingsTabs } from "@/components/settings/settings-tabs";

export const instant = false;

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsTabs />
      {children}
    </>
  );
}
