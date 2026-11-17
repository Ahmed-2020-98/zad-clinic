import { NextResponse, type NextRequest } from "next/server";
import { serviceBySlug } from "@/content/site";

/**
 * A streamed page can only show "not found" after the 200 status is sent, so unknown service
 * slugs are answered with a real 404 here, before the page renders (search engines need it).
 */
export function proxy(request: NextRequest) {
  const slug = decodeURIComponent(request.nextUrl.pathname.split("/")[2] ?? "");
  if (serviceBySlug(slug)) return NextResponse.next();
  return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
}

export const config = { matcher: "/services/:slug" };
