import { admin, json } from '../_lib/supabase.js';
import { requireUser, validUuid } from '../_lib/auth.js';
export default async function handler(req,res) {
  try {
    const user=await requireUser(req,res); if(!user) return;
    if(req.method==='PATCH') {
      const id=req.body?.conversationId;
      if(!validUuid(id)) return json(res,400,{error:'معرّف المحادثة غير صحيح.'});
      const {error}=await admin.from('conversation_participants').update({hidden_at:new Date().toISOString()}).eq('conversation_id',id).eq('user_id',user.id);
      if(error) throw error;
      return json(res,200,{ok:true});
    }
    if(req.method!=='GET') return json(res,405,{error:'Method not allowed.'});
    const {data:members,error:mErr}=await admin.from('conversation_participants').select('conversation_id,hidden_at').eq('user_id',user.id).is('hidden_at',null); if(mErr) throw mErr;
    const ids=[...new Set((members||[]).map(x=>x.conversation_id))];
    if(!ids.length) return json(res,200,{conversations:[]});
    const {data:convs,error:cErr}=await admin.from('conversations').select('id,type,title,created_at').in('id',ids).order('created_at',{ascending:false}); if(cErr) throw cErr;
    const {data:parts,error:pErr}=await admin.from('conversation_participants').select('conversation_id,user_id').in('conversation_id',ids); if(pErr) throw pErr;
    const userIds=[...new Set((parts||[]).map(x=>x.user_id))];
    const {data:profiles,error:prErr}=await admin.from('profiles').select('id,username,display_name,avatar_url').in('id',userIds); if(prErr) throw prErr;
    const map=new Map((profiles||[]).map(p=>[p.id,p]));
    return json(res,200,{conversations:(convs||[]).map(c=>({...c,participants:(parts||[]).filter(p=>p.conversation_id===c.id).map(p=>map.get(p.user_id)).filter(Boolean)}))});
  } catch(e) { console.error('chat-conversations',e); return json(res,500,{error:'تعذر تحميل المحادثات.'}); }
}
