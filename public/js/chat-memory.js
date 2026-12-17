import {messagesFor,activeConversation} from './conversations.js';
// Keep original messages as evidence. A new conversation does not replay another one's transcript.
export function recall(home, query, limit = 8) {
  const terms =
    String(query)
      .toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[\p{L}\p{N}]{3,}/gu) || [];
  const current=activeConversation(home);
  const history = messagesFor(home,current.id).filter((m) => ["user", "ai"].includes(m.role));
  const recent = history.slice(-20);
  const earlier = history
    .slice(0, -20)
    .map((m, index) => {
      const text = m.text
        .toLocaleLowerCase("vi")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const decision =
        m.role === "user" &&
        /giữ|không|trần|tối đa|chốt|ưu tiên|triệu|tỷ/i.test(m.text);
      return {
        messageId: m.id,
        text: m.text.slice(0, 2000),
        score:
          terms.filter((t) => text.includes(t)).length * 3 + (decision ? 1 : 0),
        index,
      };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, limit);
  return {
    recent,
    earlier,
    decisions: home.agent?.preferences || [],
    goal: current.goal || null,
  };
}
