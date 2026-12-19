import { admin, json } from '../_lib/supabase.js';
import { requireUser, validUuid } from '../_lib/auth.js';
export default async function handler(req, res) {
  try {
    const user = await requireUser(req, res); if (!user) return;
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const { reportedUserId, reason, details = '' } = req.body || {};
    const allowed = ['harassment','spam','impersonation','inappropriate_media','threats','other'];
    if (!validUuid(reportedUserId) || reportedUserId === user.id) return json(res, 400, { error: 'العضو المحدد غير صالح.' });
    if (!allowed.includes(reason)) return json(res, 400, { error: 'اختر سبباً صحيحاً للإبلاغ.' });
    if (typeof details !== 'string' || details.trim().length > 1000) return json(res, 400, { error: 'التفاصيل طويلة جداً.' });
    const { data: target, error: targetError } = await admin.from('profiles').select('id').eq('id', reportedUserId).maybeSingle();
    if (targetError) throw targetError;
    if (!target) return json(res, 404, { error: 'العضو غير موجود.' });
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await admin.from('user_reports').select('id', { count: 'exact', head: true }).eq('reporter_id', user.id).gte('created_at', since);
    if (countError) throw countError;
    if ((count || 0) >= 5) return json(res, 429, { error: 'وصلت إلى الحد الأقصى للإبلاغات. حاول لاحقاً.' });
    const { error } = await admin.from('user_reports').insert({ reporter_id: user.id, reported_user_id: reportedUserId, reason, details: details.trim() });
    if (error) throw error;
    return json(res, 201, { ok: true, message: 'تم استلام بلاغك وسيبقى قيد المراجعة.' });
  } catch (error) { return json(res, 500, { error: error.message || 'حدث خطأ أثناء إرسال البلاغ.' }); }
}
