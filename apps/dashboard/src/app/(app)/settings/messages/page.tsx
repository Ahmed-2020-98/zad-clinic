import { MessageTemplatesView } from "./view";

// Client-rendered after the session check; see app/(app)/layout.tsx.
export const instant = false;

export default function Page() {
  return <MessageTemplatesView />;
}
