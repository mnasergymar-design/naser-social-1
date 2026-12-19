import bcrypt from "bcryptjs";
import { admin, publicClient, json, cleanUsername, validUsername, syntheticEmail } from "../_lib/supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
  try {
    const username = cleanUsername(req.body?.username);
    const password = req.body?.password;
    const pin = req.body?.pin;
    if (!validUsername(username) || typeof password !== "string") return json(res, 401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." });

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("id, username, display_name, pin_hash, pin_failed_attempts, pin_locked_until")
      .eq("username", username).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return json(res, 401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." });

    const email = syntheticEmail(username);
    const { error: authError } = await publicClient.auth.signInWithPassword({ email, password });
    if (authError) return json(res, 401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." });

    // Existing accounts are allowed to authenticate with their old password once,
    // then the client requires them to create a PIN without changing their account ID.
    if (!profile.pin_hash) return json(res, 200, { ok: true, needsPinSetup: true, email });

    if (profile.pin_locked_until && new Date(profile.pin_locked_until).getTime() > Date.now()) {
      return json(res, 429, { error: "تم إيقاف محاولات PIN مؤقتاً. حاول بعد انتهاء مهلة الحماية." });
    }
    if (!/^\d{6}$/.test(String(pin || ""))) return json(res, 400, { error: "أدخل الرقم السري المكوّن من 6 أرقام." });
    const matches = await bcrypt.compare(String(pin), profile.pin_hash);
    if (!matches) {
      const attempts = Number(profile.pin_failed_attempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      const { error: updateError } = await admin.from("profiles").update({
        pin_failed_attempts: attempts >= 5 ? 0 : attempts,
        pin_locked_until: lockedUntil
      }).eq("id", profile.id);
      if (updateError) throw updateError;
      return json(res, 401, { error: attempts >= 5 ? "محاولات PIN كثيرة. تم إيقاف الدخول 15 دقيقة." : "الرقم السري PIN غير صحيح." });
    }
    const { error: resetError } = await admin.from("profiles").update({ pin_failed_attempts: 0, pin_locked_until: null }).eq("id", profile.id);
    if (resetError) throw resetError;
    return json(res, 200, { ok: true, email, user: { id: profile.id, username: profile.username, display_name: profile.display_name } });
  } catch (error) {
    console.error("login:", error);
    return json(res, 500, { error: "تعذر تسجيل الدخول حالياً." });
  }
}
