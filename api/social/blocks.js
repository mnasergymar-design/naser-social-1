import { admin, json } from '../_lib/supabase.js';
import { requireUser, validUuid } from '../_lib/auth.js';
export default async function handler(req, res) {
  try {
    const user = await requireUser(req, res); if (!user) return;
    if (req.method === 'GET') {
      const { data, error } = await admin.from('user_blocks').select('id,blocked_id,created_at').eq('blocker_id', user.id).order('created_at', { ascending: false });
      if (error) throw error;
      const ids = (data || []).map(x => x.blocked_id);
      const { data: profiles, error: pErr } = ids.length ? await admin.from('profiles').select('id,username,display_name,avatar_url').in('id', ids) : { data: [], error: null };
      if (pErr) throw pErr;
      const map = new Map((profiles || []).map(p => [p.id,p]));
      return json(res, 200, { blocks: (data || []).map(x => ({ ...x, user: map.get(x.blocked_id) })) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const { action, username, blockedId } = req.body || {};
    if (action === 'block') {
      const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
      if (!/^[a-z0-9_]{3,20}$/.test(name)) return json(res, 400, { error: 'اسم المستخدم غير صحيح.' });
      const { data: target, error: tErr } = await admin.from('profiles').select('id').eq('username', name).maybeSingle();
      if (tErr) throw tErr;
      if (!target || target.id === user.id) return json(res, 404, { error: 'العضو غير موجود.' });
      const { error } = await admin.from('user_blocks').upsert({ blocker_id: user.id, blocked_id: target.id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true });
      if (error) throw error;
      await admin.from('friend_requests').update({ status: 'cancelled', responded_at: new Date().toISOString() }).or(`and(sender_id.eq.${user.id},receiver_id.eq.${target.id}),and(sender_id.eq.${target.id},receiver_id.eq.${user.id})`).in('status',['pending','accepted']);
      return json(res, 200, { ok: true });
    }
    if (action === 'unblock') {
      if (!validUuid(blockedId)) return json(res, 400, { error: 'معرّف غير صالح.' });
      const { error } = await admin.from('user_blocks').delete().eq('blocker_id', user.id).eq('blocked_id', blockedId);
      if (error) throw error;
      return json(res, 200, { ok: true });
    }
    return json(res, 400, { error: 'إجراء غير معروف.' });
  } catch (e) { console.error('social-blocks',e); return json(res,500,{error:'تعذر تنفيذ الحظر.'}); }
}
