import type { NextAuthConfig } from "next-auth";

// Edge-safe auth config — no Node.js imports (no pg, bcrypt, drizzle)
// Used by middleware. The full auth.ts extends this with adapter + authorize.
export const authConfig: NextAuthConfig = {
  session: { strategy: "jwt" },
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

      // Demo instance (SUSI_DEMO_LOGIN=1): there is one shared mock workspace,
      // so sign-up leads to the passwordless demo entry instead of registration.
      if (!isLoggedIn && process.env.SUSI_DEMO_LOGIN === "1" && pathname.startsWith("/sign-up")) {
        const url = new URL("/sign-in", request.nextUrl.origin);
        url.search = request.nextUrl.search;
        return Response.redirect(url);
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
