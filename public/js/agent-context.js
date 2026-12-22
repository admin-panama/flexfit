import * as S from './store.js';
import { A, run, go } from './actions.js';
import { STYLE_QUESTIONS, FLEXFIT_PROJECTS, palettesFor, FLOWS, STYLE_STEPS } from './data.js';
export { STYLE_STEPS };
// Tên bước cũ vẫn nhận; nhu cầu sinh hoạt nay thuộc Tư vấn mặt bằng nên không còn bước riêng ở đây.
const STEP_ALIAS={needs:'dislike'};
// Màn trợ lý được mở: đọc FLOWS lúc gọi (partner.js đã bỏ module đang tắt, kể cả khi admin đổi giữa phiên).
export const ROUTES={has:(f)=>['entry','home','requests'].includes(f)||FLOWS.some(x=>x.id===f)};
export function styleChoices(){return Object.fromEntries(STYLE_QUESTIONS.filter(q=>q.options||['photos','palette'].includes(q.id)).map(q=>[q.id,q.id==='photos'?FLEXFIT_PROJECTS.map(p=>({value:p.id,label:p.caption})):q.id==='palette'?palettesFor(S.home()?.flows.style.answers.photos).map(p=>({value:p.v,label:p.label})):q.options.map(p=>({value:p.v,label:p.label}))]));}
A.agentRemember=({goal,scope,aspect,preference},via)=>{
  S.mutate('Ghi nhớ nhu cầu',{via,target:scope||'Ngôi nhà'},h=>{
    h.agent ||= {goal:null,preferences:[]};
    if(goal!=null)S.conversation(h).goal=String(goal).slice(0,1000);
 if(preference){const key=String(scope||'nhà')+'|'+String(aspect||'ưu tiên');const previous=h.agent.preferences.find(p=>p.key===key);if(previous)(h.agent.history ||= []).push(previous);h.agent.preferences=h.agent.preferences.filter(p=>p.key!==key);h.agent.preferences.push({key,scope:scope||'nhà',aspect:aspect||'ưu tiên',value:String(preference).slice(0,1500),source:'user',messageId:S.chat(h).findLast(m=>m.role==='user')?.id,conversationId:S.conversation(h).id,at:Date.now()});h.agent.preferences=h.agent.preferences.slice(-50);}
  });return {msg:'Đã giữ mục tiêu và sở thích để tiếp tục tư vấn.'};
};
A.agentStyle=({step,field,values=[]},via)=>{
  step=STEP_ALIAS[step]||step;
  const choices=styleChoices(),q=STYLE_QUESTIONS.find(q=>q.id===field);
  if(step!=null&&!STYLE_STEPS.includes(step))return {ok:false,msg:'Bước không hợp lệ.'};
  if(field && (!choices[field]||!Array.isArray(values)||values.some(v=>!choices[field].some(c=>c.value===v))||(!['multi','photos'].includes(q.kind)&&values.length!==1)))return {ok:false,msg:'Lựa chọn chưa hợp lệ. '+(choices[field]?`Mục ${field} chỉ nhận: ${choices[field].map(c=>`${c.value} (${c.label})`).join(', ')}.`:`Các mục có thể chọn: ${Object.keys(choices).join(', ')}.`)};
  S.mutate('Điều phối phong cách',{via,target:'Phong cách'},h=>{if(field)h.flows.style.answers[field]=['multi','photos'].includes(q.kind)?[...new Set(values)]:values[0];if(step!=null)h.flows.style.step=STYLE_STEPS.indexOf(step);});go('style');return {ok:true,msg:'Đã cập nhật và mở đúng bước phong cách.'};
};
export async function rememberContext(input){const r=await run('agentRemember',input,'chat');return {ok:r.ok!==false,message:r.msg};}
export async function interactStyle(input){const r=await run('agentStyle',input,'chat');return {ok:r.ok!==false,message:r.msg};}
