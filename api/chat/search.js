
import { admin, json } from "../_lib/supabase.js";
import { requireUser } from "../_lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed." });
  try {
    const user = await requireUser(req, res);
    if (!user) return;

    // قراءة كلمة البحث
    const rawQuery = req.query.q;
    const query = typeof rawQuery === "string"
      ? rawQuery.trim().toLowerCase()
      : "";

    if (!/^[a-z0-9_]{2,20}$/.test(query)) {
      return json(res, 400, {
        error: "اكتب اسم مستخدم صحيحاً، حرفين على الأقل."
      });
    }

    // البحث عن الأعضاء
    const { data: users, error } = await admin
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .ilike("username", `%${query}%`)
      .neq("id", user.id)
      .order("username")
      .limit(10);

    if (error) throw error;

    const candidates = users || [];
    const ids = candidates.map(item => item.id);
    const { data: blockedRows, error: blockError } = ids.length
      ? await admin.from("user_blocks").select("blocker_id, blocked_id")
          .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`)
          .in("blocker_id", [user.id, ...ids])
      : { data: [], error: null };
    if (blockError) throw blockError;
    const blocked = new Set();
    for (const row of blockedRows || []) {
      if (row.blocker_id === user.id) blocked.add(row.blocked_id);
      if (row.blocked_id === user.id) blocked.add(row.blocker_id);
    }

    return json(res, 200, {
      users: candidates.filter(item => !blocked.has(item.id))
    });

  } catch (error) {
    console.error("chat-search:", error);

    return json(res, 500, {
      error: "حدث خطأ أثناء البحث عن الأعضاء."
    });
  }
}
