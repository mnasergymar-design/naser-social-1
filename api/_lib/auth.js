import { admin, json } from './supabase.js';

export async function requireUser(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) { json(res, 401, { error: 'يجب تسجيل الدخول أولاً.' }); return null; }
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) { json(res, 401, { error: 'انتهت الجلسة. سجّل الدخول مجدداً.' }); return null; }
  const { data: profile, error: profileError } = await admin.from('profiles').select('pin_hash').eq('id', data.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile?.pin_hash) { json(res, 403, { error: 'يجب إعداد الرقم السري PIN قبل استخدام الموقع.' }); return null; }
  return data.user;
}

export async function blockedEitherWay(a, b) {
  const { data, error } = await admin.from('user_blocks').select('id')
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`).limit(1);
  if (error) throw error;
  return !!data?.length;
}

export async function areFriends(a, b) {
  const { data, error } = await admin.from('friend_requests').select('id')
    .eq('status', 'accepted')
    .or(`and(sender_id.eq.${a},receiver_id.eq.${b}),and(sender_id.eq.${b},receiver_id.eq.${a})`).limit(1);
  if (error) throw error;
  if (data?.length) return true;
  // Preserve existing one-to-one conversations as grandfathered friendships.
  const { data: mine, error: mineError } = await admin.from('conversation_participants')
    .select('conversation_id').eq('user_id', a);
  if (mineError) throw mineError;
  const ids = (mine || []).map(x => x.conversation_id);
  if (!ids.length) return false;
  const { data: theirs, error: theirError } = await admin.from('conversation_participants')
    .select('conversation_id').eq('user_id', b).in('conversation_id', ids);
  if (theirError) throw theirError;
  const shared = (theirs || []).map(x => x.conversation_id);
  if (!shared.length) return false;
  const { data: oldChats, error: oldError } = await admin.from('conversations')
    .select('id').eq('type', 'private').in('id', shared).limit(1);
  if (oldError) throw oldError;
  if (!oldChats?.length) return false;
  // Existing private chats remain usable; no old messages or participants are changed.
  return true;
}

export async function isMember(userId, conversationId) {
  const { data, error } = await admin.from('conversation_participants').select('conversation_id')
    .eq('conversation_id', conversationId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return !!data;
}

export function validUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
