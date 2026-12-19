import { admin, json, cleanUsername, validUsername } from '../_lib/supabase.js';
import { requireUser, blockedEitherWay, areFriends } from '../_lib/auth.js';
export default async function handler(req,res) {
  if(req.method!=='POST') return json(res,405,{error:'Method not allowed.'});
  let createdId=null;
  try {
    const user=await requireUser(req,res); if(!user) return;
    const body=req.body||{}, type=body.type;
    if(!['private','group'].includes(type)) return json(res,400,{error:'نوع المحادثة غير صحيح.'});
    let usernames=[];
    if(type==='private') { const name=cleanUsername(body.username); if(!validUsername(name)) return json(res,400,{error:'اسم المستخدم غير صحيح.'}); usernames=[name]; }
    else { if(!Array.isArray(body.usernames)) return json(res,400,{error:'أرسل أسماء أعضاء المجموعة.'}); usernames=[...new Set(body.usernames.map(cleanUsername))]; if(usernames.length<2||usernames.length>49||!usernames.every(validUsername)) return json(res,400,{error:'اختر عضوين على الأقل وبحد أقصى 49.'}); }
    const {data:profiles,error:pErr}=await admin.from('profiles').select('id,username,display_name,avatar_url').in('username',usernames); if(pErr) throw pErr;
    if(!profiles||profiles.length!==usernames.length) return json(res,404,{error:'لم يتم العثور على جميع الأعضاء.'});
    if(profiles.some(p=>p.id===user.id)) return json(res,400,{error:'لا يمكنك إنشاء محادثة مع نفسك.'});
    if(type==='private') {
      const other=profiles[0];
      if(await blockedEitherWay(user.id,other.id)) return json(res,403,{error:'لا يمكن التواصل بسبب وجود حظر بين الحسابين.'});
      if(!await areFriends(user.id,other.id)) return json(res,403,{error:'يجب أن تكون الصداقة مقبولة قبل بدء المراسلة.'});
      const {data:mine,error:mErr}=await admin.from('conversation_participants').select('conversation_id').eq('user_id',user.id); if(mErr) throw mErr;
      const ids=(mine||[]).map(x=>x.conversation_id);
      if(ids.length) {
        const {data:theirs,error:tErr}=await admin.from('conversation_participants').select('conversation_id').eq('user_id',other.id).in('conversation_id',ids); if(tErr) throw tErr;
        const shared=(theirs||[]).map(x=>x.conversation_id);
        if(shared.length) {
          const {data:existing,error:eErr}=await admin.from('conversations').select('id,type,title,created_at').eq('type','private').in('id',shared).limit(1).maybeSingle(); if(eErr) throw eErr;
          if(existing) {
            await admin.from('conversation_participants').update({hidden_at:null}).eq('conversation_id',existing.id).eq('user_id',user.id);
            return json(res,200,{conversation:{...existing,participants:[{id:user.id},...profiles]},alreadyExists:true});
          }
        }
      }
    } else {
      for(const p of profiles) if(await blockedEitherWay(user.id,p.id)) return json(res,403,{error:`لا يمكن إضافة ${p.display_name||p.username} بسبب وجود حظر.`});
    }
    const title=type==='group'?(String(body.title||'').trim().slice(0,80)||'مجموعة جديدة'):null;
    const {data:conversation,error:cErr}=await admin.from('conversations').insert({type,title}).select('id,type,title,created_at').single(); if(cErr) throw cErr;
    createdId=conversation.id;
    const rows=[user.id,...profiles.map(p=>p.id)].map(user_id=>({conversation_id:createdId,user_id}));
    const {error:partErr}=await admin.from('conversation_participants').insert(rows); if(partErr) throw partErr;
    return json(res,201,{conversation:{...conversation,participants:[{id:user.id},...profiles]},alreadyExists:false});
  } catch(e) { if(createdId) await admin.from('conversations').delete().eq('id',createdId); console.error('chat-create',e); return json(res,500,{error:'تعذر إنشاء المحادثة. حاول مرة أخرى.'}); }
}
