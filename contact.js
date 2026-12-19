import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const supabase = createClient('https://euhoritaozmchhsllqbp.supabase.co','sb_publishable_3ZQk9T6x0ubLm6jqSMeZyA_iWTWAnBh');
const $ = s => document.querySelector(s);
const status = $('#status');
let token = '';
async function request(method='GET', payload) {
  const res = await fetch('/api/support/messages', { method, headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}` }, ...(payload ? {body:JSON.stringify(payload)} : {}) });
  const data = await res.json().catch(()=>({error:'استجابة غير مفهومة من الخادم.'}));
  if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب.');
  return data;
}
function el(tag, cls, text) { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; }
function drawMine(items) {
 const root=$('#myMessages'); root.replaceChildren();
 if(!items.length){root.append(el('p','support-muted','لا توجد رسائل بعد.'));return;}
 for(const m of items){const card=el('article','support-card');card.append(el('div','support-row',m.subject),el('p','support-muted',new Date(m.created_at).toLocaleString('ar')) ,el('p','support-body',m.body));
  if(m.admin_reply)card.append(el('div','support-reply','رد الإدارة: '+m.admin_reply));else card.append(el('p','support-muted','بانتظار رد الإدارة.'));root.append(card);}
}
function drawInbox(items) {
 const root=$('#inbox'); root.replaceChildren();
 if(!items.length){root.append(el('p','support-muted','صندوق الوارد فارغ.'));return;}
 for(const m of items){const card=el('article','support-card');const username=m.user?.display_name||m.user?.username||'عضو';card.append(el('div','support-row',m.subject),el('p','support-muted',`من: ${username} · @${m.user?.username||'unknown'} · ${new Date(m.created_at).toLocaleString('ar')}`),el('p','support-body',m.body));
  if(m.admin_reply)card.append(el('div','support-reply','ردك السابق: '+m.admin_reply));
  const form=el('form');const area=el('textarea');area.required=true;area.minLength=2;area.maxLength=3000;area.placeholder='اكتب ردك الخاص لهذا المستخدم...';area.value=m.admin_reply||'';const btn=el('button',null,'إرسال الرد');btn.type='submit';form.append(area,btn);form.addEventListener('submit',async e=>{e.preventDefault();btn.disabled=true;try{await request('POST',{action:'reply',messageId:m.id,reply:area.value});await load();}catch(err){alert(err.message);btn.disabled=false;}});card.append(form);root.append(card);}
}
async function load(){const data=await request();if(data.isAdmin){$('#adminPanel').hidden=false;$('#userPanel').hidden=true;drawInbox(data.messages||[]);}else{$('#userPanel').hidden=false;$('#adminPanel').hidden=true;drawMine(data.messages||[]);}}
(async()=>{try{const {data,error}=await supabase.auth.getSession();if(error)throw error;if(!data.session){status.textContent='يجب تسجيل الدخول أولاً من الصفحة الرئيسية، ثم افتح صفحة التواصل.';return;}token=data.session.access_token;await load();status.textContent='تم الاتصال بنظام التواصل الخاص.';status.className='support-success';}catch(e){status.textContent=e.message;status.className='support-error';}})();
$('#sendForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const btn=form.querySelector('button');btn.disabled=true;try{const fd=new FormData(form);await request('POST',{action:'send',subject:fd.get('subject'),body:fd.get('body')});form.reset();await load();status.textContent='تم إرسال رسالتك إلى الإدارة بنجاح.';status.className='support-success';}catch(err){status.textContent=err.message;status.className='support-error';}finally{btn.disabled=false;}});
$('#refreshBtn').addEventListener('click',()=>load().catch(e=>{status.textContent=e.message;status.className='support-error';}));
