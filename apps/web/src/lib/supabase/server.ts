import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** Supabase client for Server Components, Server Actions and Route Handlers. Uses the signed-in user's session, so RLS applies. */
export async function createClient() {
  const cookieStore = await cookies();
  // The auth client reads the clock to check token expiry; that must happen per request, never in a prerender.
  await io();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are read-only there. The proxy refreshes the session instead.
        }
      },
    },
  });
}
