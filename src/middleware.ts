import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { authConfig } from "@/lib/auth.config";
import { routing } from "@/i18n/routing";
import { hasPermission, type Action, type Resource } from "@/lib/permissions";

const { auth } = NextAuth(authConfig);
const intlMiddleware = createMiddleware(routing);

// The permission a page needs; "read" unless stated otherwise.
const routeResources: Record<string, Resource | [Resource, Action]> = {
  "/depots": "depots",
  "/vehicles": "vehicles",
  "/drivers": "drivers",
  "/routes": "routes",
  "/dispatches": "dispatches",
  "/users": "users",
  "/planning": ["dispatches", "update"],
};

function getPermissionForPath(pathname: string): [Resource, Action] | null {
  const firstSegment = "/" + (pathname.split("/")[1] ?? "");
  const entry = routeResources[firstSegment];
  if (!entry) return null;
  return Array.isArray(entry) ? entry : [entry, "read"];
}

function stripLocale(pathname: string): string {
  const segments = pathname.split("/");
  const maybeLocale = segments[1] ?? "";
  if ((routing.locales as readonly string[]).includes(maybeLocale)) {
    return "/" + segments.slice(2).join("/") || "/";
  }
  return pathname;
}

function getLocaleFromPath(pathname: string): string {
  const maybeLocale = pathname.split("/")[1] ?? "";
  return (routing.locales as readonly string[]).includes(maybeLocale)
    ? maybeLocale
    : routing.defaultLocale;
}

export default auth((req) => {
  const demoExpiresAt = req.auth?.user?.demoExpiresAt;
  const isDemoExpired = typeof demoExpiresAt === "number" && Date.now() > demoExpiresAt;
  const isLoggedIn = !!req.auth && !isDemoExpired;
  const pathWithoutLocale = stripLocale(req.nextUrl.pathname);

  const isOnLogin = pathWithoutLocale === "/login";
  const isOnRegister = pathWithoutLocale === "/register";
  const isOnForgotPassword = pathWithoutLocale === "/forgot-password";
  const isOnResetPassword = pathWithoutLocale === "/reset-password";
  const isPublicRoute = isOnLogin || isOnRegister || isOnForgotPassword || isOnResetPassword;
  const locale = getLocaleFromPath(req.nextUrl.pathname);

  if (!isLoggedIn && !isPublicRoute) {
    return NextResponse.redirect(new URL(`/${locale}/login`, req.url));
  }

  if (isLoggedIn && (isOnLogin || isOnRegister)) {
    return NextResponse.redirect(new URL(`/${locale}`, req.url));
  }

  if (isLoggedIn && !isPublicRoute) {
    const required = getPermissionForPath(pathWithoutLocale);
    if (required && !hasPermission(req.auth?.user?.role, ...required)) {
      return NextResponse.redirect(new URL(`/${locale}`, req.url));
    }
  }

  return intlMiddleware(req);
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|monitoring|.*\\..*).*)"],
};
