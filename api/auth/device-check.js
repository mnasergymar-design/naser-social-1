import { admin, json } from "../_lib/supabase.js";

// Kept for compatibility with the existing front-end. Invitation-key device binding is removed.
export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return json(res, 401, { error: "يجب تسجيل الدخول أولاً." });
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth?.user) return json(res, 401, { error: "انتهت الجلسة. سجّل الدخول مجدداً." });
    const { data: profile, error } = await admin.from("profiles").select("pin_hash").eq("id", auth.user.id).maybeSingle();
    if (error) throw error;
    if (!profile) return json(res, 404, { error: "الحساب غير موجود." });
    return json(res, 200, { ok: true, needsPinSetup: !profile.pin_hash });
  } catch (error) {
    console.error("device-check:", error);
    return json(res, 500, { error: "تعذر التحقق من الجلسة." });
  }
}
