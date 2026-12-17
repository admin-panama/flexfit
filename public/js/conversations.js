// Messages keep stable IDs and remain in the project's existing evidence log.
// Conversation metadata is keyed by ID so independent edits merge across devices.
export const legacyConversationId = h => 'conversation-'+h.id;
export function ensureConversations(h) {
  const legacy=legacyConversationId(h);
  h.chat ||= [];
  h.conversations ||= {};
  const needsLegacy=!Object.keys(h.conversations).length || h.chat.some(m=>!m.conversationId) || (h.turns || []).some(t=>!t.conversationId) || (h.jobs || []).some(j=>!j.application?.conversationId);
  if(needsLegacy && !h.conversations[legacy])h.conversations[legacy]={id:legacy,title:null,createdAt:h.createdAt || h.chat[0]?.at || 0,archived:false,goal:h.agent?.goal || null};
  for(const m of h.chat)if(!m.conversationId)m.conversationId=legacy;
  for(const t of h.turns || [])if(!t.conversationId)t.conversationId=legacy;
  for(const job of h.jobs || [])if(!job.application?.conversationId)(job.application ||= {}).conversationId=h.turns?.find(t=>t.id===job.application.turnId)?.conversationId || legacy;
  for(const queued of h.queuedChat || [])if(!queued.conversationId)queued.conversationId=legacy;
  const active=h.conversations[h.activeConversationId];
  if(!active || active.archived){const latest=new Map(h.chat.map(m=>[m.conversationId,m.at || 0]));h.activeConversationId=Object.values(h.conversations).filter(c=>!c.archived).sort((a,b)=>(latest.get(b.id)||b.createdAt)-(latest.get(a.id)||a.createdAt) || a.id.localeCompare(b.id))[0]?.id || legacy;}
  if(!h.conversations[h.activeConversationId] || h.conversations[h.activeConversationId].archived){const id=legacy+'-new-'+Object.keys(h.conversations).length;h.conversations[id]={id,title:null,createdAt:h.createdAt || 0,archived:false,goal:null};h.activeConversationId=id;}
  return h;
}
export function activeConversation(h) {ensureConversations(h);return h.conversations[h.activeConversationId];}
export function messagesFor(h,id=activeConversation(h).id) {return h.chat.filter(m=>m.conversationId===id);}
export function conversationTitle(h,c) {
  return c.title || messagesFor(h,c.id).find(m=>m.role==='user')?.text.replace(/\s+/g,' ').trim().slice(0,70) || 'Hội thoại mới';
}
export function conversationList(h,{query='',archived=false}={}) {
  ensureConversations(h);
  const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLocaleLowerCase('vi');
  const term=normalize(query.trim());
  return Object.values(h.conversations).filter(c=>!!c.archived===archived).map(c=>{
    const messages=messagesFor(h,c.id),last=messages.at(-1);
    const preview=last?.text.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*_`#]/g,'').replace(/\s+/g,' ').trim().slice(0,220);
    return {...c,title:conversationTitle(h,c),updatedAt:last?.at || c.createdAt,preview:preview || 'Chưa có tin nhắn',messageCount:messages.filter(m=>m.role!=='note').length};
  }).filter(c=>!term || normalize(c.title).includes(term) || messagesFor(h,c.id).some(m=>normalize(m.text).includes(term))).sort((a,b)=>b.updatedAt-a.updatedAt || a.id.localeCompare(b.id));
}
