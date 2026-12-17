// Current user decisions are shared by the chat and every planning tool.
// Keep scopes explicit: a preference for one room must not become a whole-home rule.
export function projectDecisions(h) {
  return (h.agent?.preferences || []).map(({scope,aspect,value})=>({scope,aspect,value}));
}
export function planningNote(h) {
  const decisions=projectDecisions(h);
  const rooms=(h.rooms || []).filter(r=>r.needs || r.keep || r.avoid).map(({name,needs,keep,avoid})=>({name,needs,keep,avoid}));
  return [h.flows.space.note || '',decisions.length?'Quyết định hiện hành của khách (áp dụng đúng phạm vi): '+JSON.stringify(decisions):'',rooms.length?'Yêu cầu từng phòng: '+JSON.stringify(rooms):''].filter(Boolean).join('\n').slice(0,6000);
}
