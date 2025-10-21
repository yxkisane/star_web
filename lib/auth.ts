import type { NextAuthOptions, User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import CredentialsProvider from "next-auth/providers/credentials";
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';

interface BackendUser { id?: number; uid?: string; name?: string | null; email: string; role?: string; page_access_rev?: number; }
interface ExtendedUser extends User { id: string; dbid?: number; role?: string; page_access_rev?: number; }
interface ExtendedToken extends JWT { uid?: string; role?: string; dbid?: number; pageAccess?: Record<string, boolean>; page_access_rev?: number }
interface ExtendedSessionUser { name?: string | null; email?: string | null; uid?: string; role?: string; dbid?: number; pageAccess?: Record<string, boolean>; page_access_rev?: number }

export const authOptions: NextAuthOptions = {
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        try {
          const res = await fetch(`${BACKEND_URL}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: credentials.email, password: credentials.password }),
          });
          if (!res.ok) return null;
          const data = await res.json();
          if (data?.ok && data.user) {
            const bu: BackendUser = data.user;
            const user: ExtendedUser = {
              id: String(bu.uid ?? bu.id ?? bu.email),
              name: bu.name || bu.email,
              email: bu.email,
              dbid: bu.id,
              role: bu.role || 'user',
              page_access_rev: bu.page_access_rev || 0,
            };
            return user;
          }
          return null;
        } catch {
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as ExtendedUser;
        const t = token as ExtendedToken;
        token.name = u.name ?? token.name;
        token.email = u.email ?? token.email;
        t.uid = u.id;
        t.role = u.role || 'user';
        t.dbid = u.dbid;
        t.page_access_rev = u.page_access_rev || 0;
        try {
          if (u.dbid) {
            const r = await fetch(`${BACKEND_URL}/users/${u.dbid}/page-access`, { cache: 'no-store' });
            const d = await r.json().catch(()=>({}));
            if (d?.ok && d.pages) {
              t.pageAccess = d.pages;
            }
          }
        } catch {}
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const t = token as ExtendedToken;
        const su = session.user as unknown as ExtendedSessionUser;
        su.name = token.name ?? su.name;
        su.email = token.email ?? su.email;
        su.uid = t.uid ?? token.sub ?? undefined;
        su.role = t.role || 'user';
        su.dbid = t.dbid;
        su.pageAccess = t.pageAccess || {};
        su.page_access_rev = t.page_access_rev || 0;
      }
      return session;
    },
  },
};
