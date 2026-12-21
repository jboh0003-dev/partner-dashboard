import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isDevAdminBypassEnabled, resolveIsAdmin } from "@/lib/auth/roles";

export type AdminAuthResult =
  | { ok: true; userId: string | null; role: string }
  | { ok: false; status: number; message: string };

export type ViewerAuthContext = {
  user: { id: string; email: string | null } | null;
  profile: { id: string; role: string | null; name: string | null; email: string | null } | null;
  role: string | null;
  isAdmin: boolean;
  devBypass: boolean;
};

export { isDevAdminBypassEnabled };

export function resolveViewerIsAdmin(role: string | null | undefined): boolean {
  return resolveIsAdmin(role);
}

function claimString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export async function getViewerAuthContext(): Promise<ViewerAuthContext> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = claimString(claims?.sub);
  const userEmail = claimString(claims?.email);

  let profile: ViewerAuthContext["profile"] = null;

  if (userId) {
    const { data } = await supabase
      .from("profiles")
      .select("id, role, name, email")
      .eq("id", userId)
      .maybeSingle();

    if (data) {
      profile = {
        id: String(data.id),
        role: data.role ? String(data.role) : null,
        name: data.name ? String(data.name) : null,
        email: data.email ? String(data.email) : userEmail
      };
    }
  }

  const role = profile?.role ?? null;
  const isAdmin = resolveIsAdmin(role);
  const devBypass = isDevAdminBypassEnabled() && !isAdminRoleSafe(role) && isAdmin;

  return {
    user: userId ? { id: userId, email: userEmail } : null,
    profile,
    role,
    isAdmin,
    devBypass
  };
}

function isAdminRoleSafe(role: string | null): boolean {
  return role === "admin";
}

export const getCachedViewerAuthContext = cache(getViewerAuthContext);

export async function getViewerRole(): Promise<string | null> {
  const context = await getCachedViewerAuthContext();
  if (context.isAdmin) return "admin";
  return context.role;
}

export function forbiddenJson(message = "관리자 권한이 필요합니다.") {
  return Response.json({ ok: false, message }, { status: 403 });
}

export async function rejectUnlessAdmin(): Promise<Response | null> {
  const auth = await requireAdmin();
  if (auth.ok) return null;
  if (auth.status === 401) {
    return Response.json({ ok: false, message: auth.message }, { status: 401 });
  }
  return forbiddenJson(auth.message);
}

export async function requireAdmin(): Promise<AdminAuthResult> {
  const supabase = await createClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = claimString(claims?.sub);

  if (userId) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (profileError) {
      return { ok: false, status: 500, message: profileError.message };
    }

    const role = profile?.role ? String(profile.role) : null;
    if (resolveIsAdmin(role)) {
      return { ok: true, userId, role: role ?? "admin" };
    }
  }

  if (authError || !userId) {
    return {
      ok: false,
      status: 401,
      message: "로그인이 필요합니다. 다시 로그인해주세요."
    };
  }

  return { ok: false, status: 403, message: "관리자 권한이 필요합니다." };
}

const PROFILE_ROLES = ["admin", "viewer", "user"];

/**
 * 사내 프로필(profiles 행 + 유효 role)이 있는 로그인 사용자만 허용.
 * Auth 계정만 있고 프로필이 없는 경우를 차단한다. admin/viewer/user는 기존대로 허용.
 * 로컬 dev bypass(프로덕션에서는 항상 비활성)에서는 기존 동작 유지.
 */
export async function requireProfileAuth(): Promise<
  | { ok: true; auth: ViewerAuthContext }
  | { ok: false; response: Response }
> {
  const auth = await getCachedViewerAuthContext();
  if (!auth.user) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, message: "로그인이 필요합니다. 다시 로그인해주세요." },
        { status: 401 }
      )
    };
  }
  if (auth.devBypass) return { ok: true, auth };
  if (!auth.profile || !PROFILE_ROLES.includes(auth.role ?? "")) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, message: "사내 계정 권한이 필요합니다. 관리자에게 문의해 주세요." },
        { status: 403 }
      )
    };
  }
  return { ok: true, auth };
}
