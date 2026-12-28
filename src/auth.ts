import { randomBytes } from "node:crypto";
import { compare } from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { normalizeEmail, validPassword } from "./lib/account";
import { storage } from "./lib/storage";

// A single-process demo can start without configuration. Restarting expires its sessions.
const runtime = globalThis as typeof globalThis & { preflightSessionKey?: string };
const authSecret = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

export const { handlers, auth } = NextAuth({
  secret: authSecret || (runtime.preflightSessionKey ??= randomBytes(32).toString("base64url")),
  trustHost: true,
  useSecureCookies: process.env.NODE_ENV === "production" && process.env.AUTH_URL?.startsWith("https://") === true,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: "/login", error: "/login" },
  logger: { error: () => {}, warn: () => {}, debug: () => {} },
  providers: [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(credentials) {
        const email = normalizeEmail(credentials.email);
        if (!email || !validPassword(credentials.password)) return null;
        const account = await storage.account(email);
        if (!account || !await compare(credentials.password, account.passwordHash)) return null;
        return { id: account.id, email: account.email, name: account.name };
      }
    }),
    ...(clientId && clientSecret ? [Google({ clientId, clientSecret })] : [])
  ],
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider !== "google" || profile?.email_verified === true;
    },
    jwt({ token, account, user }) {
      // A matching email alone must never link two identities.
      if (account?.provider === "google") token.sub = "google:" + account.providerAccountId;
      else if (user) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    }
  }
});
