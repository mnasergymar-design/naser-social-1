import bcrypt from "bcryptjs";
import { admin, json } from "../_lib/supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const { pin, confirmPin } = req.body || {};
    if (!token) return json(res, 401, { error: "سجّل الدخول أولاً." });
    if (!/^\d{6}$/.test(String(pin || ""))) return json(res, 400, { error: "الرقم السري يجب أن يتكون من 6 أرقام." });
    if (pin !== confirmPin) return json(res, 400, { error: "الرقمان السريان غير متطابقين." });
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth?.user) return json(res, 401, { error: "انتهت الجلسة. سجّل الدخول مجدداً." });
    const pinHash = await bcrypt.hash(String(pin), 12);
    const { data, error } = await admin.from("profiles")
      .update({ pin_hash: pinHash, pin_failed_attempts: 0, pin_locked_until: null })
      .eq("id", auth.user.id).is("pin_hash", null).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return json(res, 409, { error: "تم إعداد PIN لهذا الحساب مسبقاً. أعد تسجيل الدخول." });
    return json(res, 200, { ok: true });
  } catch (error) {
    console.error("set-pin:", error);
    return json(res, 500, { error: "تعذر حفظ الرقم السري." });
  }
}
