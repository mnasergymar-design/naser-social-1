import { admin, json } from '../_lib/supabase.js';
import { requireUser, validUuid, isMember, blockedEitherWay, areFriends } from '../_lib/auth.js';
export default async function handler(req,res) {
  if(!['GET','POST','PATCH','DELETE'].includes(req.method)) return json(res,405,{error:'Method not allowed.'});
  try {
    const user=await requireUser(req,res); if(!user) return;
    const conversationId=req.method==='GET'?req.query.conversationId:req.body?.conversationId;
    if(!validUuid(conversationId)) return json(res,400,{error:'معرّف المحادثة غير صحيح.'});
    if(!await isMember(user.id,conversationId)) return json(res,403,{error:'ليس لديك إذن لفتح هذه المحادثة.'});
    const {data:conv,error:convErr}=await admin.from('conversations').select('id,type').eq('id',conversationId).single(); if(convErr) throw convErr;
    const {data:participants,error:partErr}=await admin.from('conversation_participants').select('user_id').eq('conversation_id',conversationId); if(partErr) throw partErr;
    const others=(participants||[]).map(x=>x.user_id).filter(id=>id!==user.id);
    if(conv.type==='private' && others[0]) {
      if(await blockedEitherWay(user.id,others[0])) return json(res,403,{error:'التواصل متوقف بسبب الحظر.'});
      if(!await areFriends(user.id,others[0])) return json(res,403,{error:'لم تعد الصداقة مقبولة. لا يمكن إرسال أو قراءة الرسائل.'});
    }
    if(req.method==='GET') {
      const {data:deleted,error:dErr}=await admin.from('message_user_deletions').select('message_id').eq('user_id',user.id); if(dErr) throw dErr;
      const hidden=new Set((deleted||[]).map(x=>x.message_id));
      const {data:rows,error}=await admin.from('messages').select('id,conversation_id,sender_id,content,created_at,reply_to_message_id,deleted_for_everyone_at').eq('conversation_id',conversationId).order('created_at',{ascending:true}).limit(200); if(error) throw error;
      const replyIds=[...new Set((rows||[]).map(x=>x.reply_to_message_id).filter(Boolean))];
      const {data:replies,error:rErr}=replyIds.length?await admin.from('messages').select('id,content,sender_id,deleted_for_everyone_at').in('id',replyIds):{data:[],error:null}; if(rErr) throw rErr;
      const replyMap=new Map((replies||[]).map(x=>[x.id,x]));
      const messages=(rows||[]).filter(m=>!hidden.has(m.id)).map(m=>({...m,content:m.deleted_for_everyone_at?'تم حذف هذه الرسالة لدى الجميع':m.content,reply:m.reply_to_message_id?replyMap.get(m.reply_to_message_id)||null:null}));
      return json(res,200,{messages});
    }
    if(req.method==='POST') {
      const content=typeof req.body?.content==='string'?req.body.content.trim():'';
      const clientMessageId=req.body?.clientMessageId;
      const replyTo=req.body?.replyToMessageId||null;
      if(!content||content.length>5000) return json(res,400,{error:'الرسالة فارغة أو طويلة جداً.'});
      if(!validUuid(clientMessageId)) return json(res,400,{error:'تعذر تأكيد الإرسال. حدّث الصفحة وحاول مجدداً.'});
      if(replyTo) {
        if(!validUuid(replyTo)) return json(res,400,{error:'الرسالة المشار إليها غير صحيحة.'});
        const {data:parent,error:pErr}=await admin.from('messages').select('id,conversation_id').eq('id',replyTo).maybeSingle(); if(pErr) throw pErr;
        if(!parent||parent.conversation_id!==conversationId) return json(res,400,{error:'لا يمكن الرد على رسالة من محادثة أخرى.'});
      }
      const {data:existing,error:eErr}=await admin.from('messages').select('id,conversation_id,sender_id,content,created_at,reply_to_message_id,deleted_for_everyone_at').eq('sender_id',user.id).eq('client_message_id',clientMessageId).maybeSingle(); if(eErr) throw eErr;
      if(existing) return json(res,200,{message:existing,duplicate:true});
      const {data:message,error}=await admin.from('messages').insert({conversation_id:conversationId,sender_id:user.id,content,client_message_id:clientMessageId,reply_to_message_id:replyTo}).select('id,conversation_id,sender_id,content,created_at,reply_to_message_id,deleted_for_everyone_at').single(); if(error) throw error;
      return json(res,201,{message});
    }
    const action=req.body?.action, messageId=req.body?.messageId;
    if(!validUuid(messageId)) return json(res,400,{error:'معرّف الرسالة غير صحيح.'});
    const {data:message,error:mErr}=await admin.from('messages').select('id,sender_id,conversation_id').eq('id',messageId).eq('conversation_id',conversationId).maybeSingle(); if(mErr) throw mErr;
    if(!message) return json(res,404,{error:'الرسالة غير موجودة.'});
    if(req.method==='DELETE' || action==='delete_mine') {
      const {error}=await admin.from('message_user_deletions').upsert({message_id:messageId,user_id:user.id},{onConflict:'message_id,user_id'}); if(error) throw error;
      return json(res,200,{ok:true,scope:'mine'});
    }
    if(action==='delete_everyone') {
      if(message.sender_id!==user.id) return json(res,403,{error:'يمكن لمرسل الرسالة فقط حذفها لدى الجميع.'});
      const {error}=await admin.from('messages').update({deleted_for_everyone_at:new Date().toISOString()}).eq('id',messageId); if(error) throw error;
      return json(res,200,{ok:true,scope:'everyone'});
    }
    return json(res,400,{error:'إجراء غير معروف.'});
  } catch(e) { console.error('chat-messages',e); return json(res,500,{error:'تعذر تنفيذ طلب الرسائل.'}); }
}
