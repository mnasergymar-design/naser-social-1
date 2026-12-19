import { admin, json } from '../_lib/supabase.js';
import { requireUser } from '../_lib/auth.js';

export default async function handler(req, res) {
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    const isAdmin = Boolean(process.env.ADMIN_USER_ID && user.id === process.env.ADMIN_USER_ID);

    if (req.method === 'GET') {
      if (isAdmin) {
        const { data: rows, error } = await admin.from('support_messages')
          .select('id,user_id,subject,body,admin_reply,status,created_at,replied_at')
          .order('created_at', { ascending: false }).limit(200);
        if (error) throw error;
        const ids = [...new Set((rows || []).map(x => x.user_id))];
        let profiles = [];
        if (ids.length) {
          const p = await admin.from('profiles').select('id,username,display_name').in('id', ids);
          if (p.error) throw p.error;
          profiles = p.data || [];
        }
        const byId = Object.fromEntries(profiles.map(p => [p.id, p]));
        return json(res, 200, { isAdmin: true, messages: (rows || []).map(x => ({ ...x, user: byId[x.user_id] || null })) });
      }
      const { data, error } = await admin.from('support_messages')
        .select('id,subject,body,admin_reply,status,created_at,replied_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return json(res, 200, { isAdmin: false, messages: data || [] });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const { action, subject, body, messageId, reply } = req.body || {};

    if (action === 'send') {
      if (typeof subject !== 'string' || subject.trim().length < 3 || subject.trim().length > 100)
        return json(res, 400, { error: 'اكتب موضوعاً بين 3 و100 حرف.' });
      if (typeof body !== 'string' || body.trim().length < 10 || body.trim().length > 3000)
        return json(res, 400, { error: 'اكتب رسالة بين 10 و3000 حرف.' });
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recent = await admin.from('support_messages').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).gte('created_at', since);
      if (recent.error) throw recent.error;
      if ((recent.count || 0) >= 5) return json(res, 429, { error: 'أرسلت عدة رسائل مؤخراً. حاول بعد ساعة.' });
      const { data, error } = await admin.from('support_messages').insert({
        user_id: user.id, subject: subject.trim(), body: body.trim()
      }).select('id,subject,body,admin_reply,status,created_at,replied_at').single();
      if (error) throw error;
      return json(res, 201, { ok: true, message: data });
    }

    if (action === 'reply') {
      if (!isAdmin) return json(res, 403, { error: 'هذه الصلاحية للمدير فقط.' });
      if (typeof messageId !== 'string' || !/^[0-9a-f-]{36}$/i.test(messageId))
        return json(res, 400, { error: 'الرسالة المحددة غير صالحة.' });
      if (typeof reply !== 'string' || reply.trim().length < 2 || reply.trim().length > 3000)
        return json(res, 400, { error: 'اكتب رداً بين حرفين و3000 حرف.' });
      const { data, error } = await admin.from('support_messages').update({
        admin_reply: reply.trim(), status: 'replied', replied_at: new Date().toISOString()
      }).eq('id', messageId).select('id,status,admin_reply,replied_at').single();
      if (error) throw error;
      return json(res, 200, { ok: true, message: data });
    }
    return json(res, 400, { error: 'الطلب غير معروف.' });
  } catch (error) {
    console.error('support messages:', error);
    return json(res, 500, { error: 'حدث خطأ في خدمة التواصل. تحقق من إعدادات قاعدة البيانات.' });
  }
}
