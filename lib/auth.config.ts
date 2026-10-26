import type { NextAuthConfig } from "next-auth";

// Edge-safe auth config — no Node.js imports (no pg, bcrypt, drizzle)
// Used by middleware. The full auth.ts extends this with adapter + authorize.
export const authConfig: NextAuthConfig = {
  session: { strategy: "jwt" },
  // Embedded-preview support (opt-in via AUTH_COOKIE_EMBED=1): when the app
  // is shown inside another site's iframe (e.g. a hosted demo preview),
  // browsers block the default SameSite=Lax auth cookies in that cross-site
  // frame, so the CSRF cookie never reaches the login POST and Auth.js
  // rejects correct credentials as "Invalid email or password". SameSite=None
  // (with Secure, as required) lets sign-in work while embedded. Off by
  // default; normal deployments keep the stricter Lax cookies. Lives here
  // (not auth.ts) so middleware and the route handlers issue ONE consistent
  // set of cookies.
  ...(process.env.AUTH_COOKIE_EMBED === "1"
    ? {
        cookies: {
          sessionToken: { options: { sameSite: "none" as const, secure: true, partitioned: true } },
          csrfToken: { options: { sameSite: "none" as const, secure: true, partitioned: true } },
          callbackUrl: { options: { sameSite: "none" as const, secure: true, partitioned: true } },
        },
      }
    : {}),
  pages: {
    signIn: "/sign-in",
    newUser: "/onboarding",
  },
  providers: [],
  callbacks: {
    redirect({ url, baseUrl }) {
      // After OAuth sign-in (especially Apple form_post), the callbackUrl
      // can be lost. Default to /dashboard instead of landing on /.
      if (url === baseUrl || url === `${baseUrl}/` || url === "/") {
        return `${baseUrl}/dashboard`;
      }
      // Allow relative URLs
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      // Allow same-origin URLs
      if (url.startsWith(baseUrl)) return url;
      return `${baseUrl}/dashboard`;
    },
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      // Redirect logged-in users away from auth pages
      if (isLoggedIn && (pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up"))) {
        return Response.redirect(new URL("/dashboard", request.nextUrl.origin));
      }

      // Public routes
      if (
        pathname === "/" ||
        pathname.startsWith("/pricing") ||
        // A privacy notice and terms that require an account to read are not
        // published notices: RA 10173 expects the notice to be accessible
        // before data is collected, and BIR/CAS review reads them as a guest.
        pathname.startsWith("/privacy") ||
        pathname.startsWith("/terms") ||
        pathname.startsWith("/sign-in") ||
        pathname.startsWith("/sign-up") ||
        pathname.startsWith("/api/auth") ||
        // One-click Cafe Moto demo entry; both routes 403 unless explicitly
        // enabled for a local sandbox or a dedicated public demo stack.
        pathname.startsWith("/api/demo-login") ||
        pathname === "/demo/cafe-moto" ||
        pathname.startsWith("/api/health") ||
        pathname.startsWith("/api/stripe/webhook") ||
        pathname.startsWith("/api/currencies") ||
        pathname === "/api/mcp" ||
        pathname.startsWith("/api/mcp/") ||
        pathname.startsWith("/.well-known") ||
        pathname.startsWith("/docs") ||
        pathname.startsWith("/_next") ||
        pathname.startsWith("/favicon") ||
        pathname === "/sitemap.xml" ||
        pathname === "/robots.txt" ||
        pathname === "/manifest.json" ||
        pathname === "/og.jpg" ||
        pathname === "/og.png" ||
        pathname === "/logo.svg" ||
        pathname.endsWith(".ico") ||
        pathname.endsWith(".svg") ||
        pathname.endsWith(".png") ||
        pathname.endsWith(".jpg") ||
        pathname.endsWith(".webp") ||
        pathname.endsWith(".xml")
      ) {
        return true;
      }

      // API routes with Bearer auth — let the route handler check
      const authHeader = request.headers.get("authorization");
      if (pathname.startsWith("/api/") && authHeader?.startsWith("Bearer ")) {
        return true;
      }

      // Protected routes require session
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.iat = Math.floor(Date.now() / 1000);
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string;
      }
      // Pass token issued-at to session for revocation checks
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session as any).iat = token.iat;
      return session;
    },
  },
};
