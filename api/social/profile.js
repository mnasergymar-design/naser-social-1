import { admin, json } from '../_lib/supabase.js';
import { requireUser } from '../_lib/auth.js';
export default async function handler(req,res) {
  if(req.method!=='PATCH') return json(res,405,{error:'Method not allowed.'});
  try {
    const user=await requireUser(req,res); if(!user) return;
    const updates={};
    if(typeof req.body?.displayName==='string') {
      const name=req.body.displayName.trim().slice(0,40);
      if(!name) return json(res,400,{error:'الاسم الظاهر لا يمكن أن يكون فارغاً.'});
      updates.display_name=name;
    }
    if(typeof req.body?.avatarUrl==='string') {
      const url=req.body.avatarUrl.trim();
      if(url && (!url.startsWith('https://') || !url.includes('/storage/v1/object/public/nasser-avatars/'))) return json(res,400,{error:'رابط الصورة غير صالح.'});
      updates.avatar_url=url||null;
    }
    if(!Object.keys(updates).length) return json(res,400,{error:'لا توجد تغييرات.'});
    const {data,error}=await admin.from('profiles').update(updates).eq('id',user.id).select('id,username,display_name,avatar_url').single();
    if(error) throw error;
    return json(res,200,{profile:data});
  } catch(e) { console.error('social-profile',e); return json(res,500,{error:'تعذر تحديث الملف الشخصي.'}); }
}
