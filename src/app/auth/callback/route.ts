import { NextResponse, type NextRequest } from "next/server";
import { supabase } from "../../../server/auth";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const { error } = await (await supabase()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/admin", request.nextUrl.origin));
  }
  return NextResponse.redirect(new URL("/login?failed=1", request.nextUrl.origin));
}
