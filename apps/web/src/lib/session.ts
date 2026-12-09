import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "director" | "creator" | "client_viewer";

export interface Session {
  userId: string;
  email: string | null;
  tenantId: string;
  tenantName: string;
  role: Role;
}

/**
 * The signed-in user and their workspace. Redirects to /login when signed out
 * and to /onboarding when the user belongs to no workspace yet.
 * MVP: one workspace per user; a switcher comes with SaaS (Phase 7).
 */
export const requireSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: membership } = await supabase
    .from("members")
    .select("tenant_id, role, tenants(name)")
    .eq("user_id", auth.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!membership) redirect("/onboarding");

  const tenant = membership.tenants as unknown as { name: string } | null;
  return {
    userId: auth.user.id,
    email: auth.user.email ?? null,
    tenantId: membership.tenant_id,
    tenantName: tenant?.name ?? "",
    role: membership.role as Role,
  };
});

export function canWrite(role: Role): boolean {
  return role !== "client_viewer";
}
