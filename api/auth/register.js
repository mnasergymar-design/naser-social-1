import bcrypt from "bcryptjs";
import { admin, json, cleanUsername, validUsername, syntheticEmail } from "../_lib/supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
  try {
    const { username: rawUsername, password, confirmPassword, pin, confirmPin, displayName } = req.body || {};
    const username = cleanUsername(rawUsername);
    if (!validUsername(username)) return json(res, 400, { error: "اسم المستخدم يجب أن يكون 3-20 حرفاً إنجليزياً أو رقماً أو _." });
    if (typeof password !== "string" || password.length < 8 || password.length > 72) return json(res, 400, { error: "كلمة المرور يجب أن تكون بين 8 و72 حرفاً." });
    if (password !== confirmPassword) return json(res, 400, { error: "كلمتا المرور غير متطابقتين." });
    if (!/^\d{6}$/.test(String(pin || ""))) return json(res, 400, { error: "الرقم السري يجب أن يتكون من 6 أرقام." });
    if (pin !== confirmPin) return json(res, 400, { error: "الرقمان السريان غير متطابقين." });

    const email = syntheticEmail(username);
    const shown = (typeof displayName === "string" && displayName.trim() ? displayName.trim() : username).slice(0, 40);
    const pinHash = await bcrypt.hash(String(pin), 12);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { username, display_name: shown }
    });
    if (createError) {
      if (createError.message?.toLowerCase().includes("already")) return json(res, 409, { error: "اسم المستخدم محجوز." });
      throw createError;
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: created.user.id, username, display_name: shown,
      pin_hash: pinHash, pin_failed_attempts: 0, pin_locked_until: null
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      if (profileError.code === "23505") return json(res, 409, { error: "اسم المستخدم محجوز." });
      throw profileError;
    }
    return json(res, 201, { ok: true, message: "تم إنشاء الحساب بنجاح. يمكنك الآن تسجيل الدخول." });
  } catch (error) {
    console.error("register:", error);
    return json(res, 500, { error: "حدث خطأ في إنشاء الحساب. تأكد من تنفيذ تحديث قاعدة البيانات." });
  }
}
