import { admin, json } from '../_lib/supabase.js';
import { requireUser, blockedEitherWay, validUuid } from '../_lib/auth.js';

export default async function handler(req, res) {
  try {
    const user = await requireUser(req, res); if (!user) return;
    if (req.method === 'GET') {
      const { data: rows, error } = await admin.from('friend_requests')
        .select('id,sender_id,receiver_id,status,created_at,responded_at')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .order('created_at', { ascending: false }).limit(300);
      if (error) throw error;
      const ids = [...new Set((rows || []).flatMap(r => [r.sender_id, r.receiver_id]).filter(id => id !== user.id))];
      const { data: profiles, error: pErr } = ids.length ? await admin.from('profiles').select('id,username,display_name,avatar_url').in('id', ids) : { data: [], error: null };
      if (pErr) throw pErr;
      const map = new Map((profiles || []).map(p => [p.id, p]));
      return json(res, 200, { requests: (rows || []).map(r => ({ ...r, user: map.get(r.sender_id === user.id ? r.receiver_id : r.sender_id) })) });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
    const { action, username, requestId } = req.body || {};
    if (action === 'send') {
      const clean = typeof username === 'string' ? username.trim().toLowerCase() : '';
      if (!/^[a-z0-9_]{3,20}$/.test(clean)) return json(res, 400, { error: 'اسم المستخدم غير صحيح.' });
      const { data: target, error: tErr } = await admin.from('profiles').select('id,username,display_name,avatar_url').eq('username', clean).maybeSingle();
      if (tErr) throw tErr;
      if (!target || target.id === user.id) return json(res, 404, { error: 'لم يتم العثور على العضو.' });
      if (await blockedEitherWay(user.id, target.id)) return json(res, 403, { error: 'لا يمكن إرسال طلب بسبب وجود حظر بين الحسابين.' });
      const { data: reciprocal, error: rErr } = await admin.from('friend_requests').select('id').eq('sender_id', target.id).eq('receiver_id', user.id).eq('status', 'pending').maybeSingle();
      if (rErr) throw rErr;
      if (reciprocal) {
        const { data: accepted, error: aErr } = await admin.from('friend_requests').update({ status: 'accepted', responded_at: new Date().toISOString() }).eq('id', reciprocal.id).select().single();
        if (aErr) throw aErr;
        return json(res, 200, { request: accepted, autoAccepted: true });
      }
      const { data: existing, error: eErr } = await admin.from('friend_requests').select('id,status').eq('sender_id', user.id).eq('receiver_id', target.id).in('status', ['pending','accepted']).maybeSingle();
      if (eErr) throw eErr;
      if (existing) return json(res, 200, { request: existing, alreadyExists: true });
      const { data: created, error } = await admin.from('friend_requests').insert({ sender_id: user.id, receiver_id: target.id }).select().single();
      if (error) throw error;
      return json(res, 201, { request: created });
    }
    if (action === 'respond') {
      if (!validUuid(requestId) || !['accepted','rejected'].includes(req.body.status)) return json(res, 400, { error: 'طلب غير صالح.' });
      const { data: updated, error } = await admin.from('friend_requests').update({ status: req.body.status, responded_at: new Date().toISOString() })
        .eq('id', requestId).eq('receiver_id', user.id).eq('status', 'pending').select().maybeSingle();
      if (error) throw error;
      if (!updated) return json(res, 404, { error: 'الطلب غير موجود أو تمت معالجته.' });
      if (updated.status === 'accepted' && await blockedEitherWay(user.id, updated.sender_id)) {
        await admin.from('friend_requests').update({ status: 'rejected', responded_at: new Date().toISOString() }).eq('id', updated.id);
        return json(res, 403, { error: 'لا يمكن قبول الطلب ما دام الحظر موجوداً.' });
      }
      return json(res, 200, { request: updated });
    }
    if (action === 'cancel') {
      if (!validUuid(requestId)) return json(res, 400, { error: 'طلب غير صالح.' });
      const { data, error } = await admin.from('friend_requests').update({ status: 'cancelled', responded_at: new Date().toISOString() })
        .eq('id', requestId).eq('sender_id', user.id).eq('status', 'pending').select().maybeSingle();
      if (error) throw error;
      return json(res, 200, { ok: !!data });
    }
    return json(res, 400, { error: 'إجراء غير معروف.' });
  } catch (e) { console.error('social-friends', e); return json(res, 500, { error: 'تعذر تنفيذ طلب الصداقة.' }); }
}
