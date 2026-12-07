import { auth } from "@/lib/auth";
import { isSessionUserValid } from "@/lib/session-validity";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ valid: false }, { status: 401 });
  }

  if (!(await isSessionUserValid(session.user.id, session.user.role))) {
    return NextResponse.json({ valid: false }, { status: 401 });
  }

  return NextResponse.json({ valid: true });
}
