import * as S from "./store.js";
import { run, realPartners, itemPartners, itemRecipients, QUOTE_CONSENT } from "./actions.js";
import { hashOf } from "./engines.js";
import { net, loggedIn } from "./api.js";
import { contactMissing, CONSENT_TEXT } from "./contact-form.js";
import * as Sync from "./sync.js";

const basis = (h) =>
  hashOf({
    facts: h.facts,
    boq: h.flows.boq,
    experts: h.flows.experts,
    docs: h.docs,
    contact: S.db.account,
  });
export function prepareSend(kind = "quote") {
  const h = S.home(),
    account = {
      ...S.db.account,
      phone: S.db.account.phone || net.me?.phone,
      name: S.db.account.name || net.me?.name,
      ...h.contactDraft,
    };
  if (!loggedIn())
    return {
      ok: false,
      status: "needs_auth",
      message: "Bạn đăng nhập để xác nhận người nhận và gửi yêu cầu.",
    };
  const missing = kind === 'experts' ? contactMissing(account) : '';
  const items = h.flows.boq.items.filter((i) =>
    h.flows.boq.selected.includes(i.id),
  );
  if (kind === "quote" && !items.length)
    return { ok: false, message: "Cần chọn hạng mục trước khi gửi." };
  const recipients =
    kind === "quote"
      ? itemRecipients(items, h).map((p) => p.name)
      : realPartners()
          .filter((p) => h.flows.experts.chosen.includes(p.id))
          .map((p) => p.name);
  if (kind === "quote" && items.some((i) => !itemPartners(i, h).length))
    recipients.push("JEGA tiếp nhận và tìm đơn vị phù hợp");
  const preview = {
    id: S.uid("send"),
    homeId: h.id,
    conversationId:S.conversation(h).id,
    kind,
    basis: basis(h),
    items: items.map((i) => ({ id: i.id, name: i.desc })),
    recipients: recipients.length
      ? recipients
      : ["JEGA tiếp nhận và tìm đơn vị phù hợp"],
    contact: account,
    data: "Thông tin nhà, nhu cầu, các hạng mục đã chọn và tài liệu được chọn trong hồ sơ",
    consent: kind === "quote" ? QUOTE_CONSENT : CONSENT_TEXT,
    missing,
  };
  S.ui.sendPreview = preview;
  S.refresh("agent");
  return {
    ok: true,
    status: missing ? 'needs_input' : "needs_confirmation",
    preview:{recipients:[...preview.recipients],items:structuredClone(preview.items),data:preview.data},
    message:
      missing ? 'Đã chuẩn bị bản nháp và người nhận dự kiến. '+missing+' Chưa thể xác nhận gửi.' : "Đã chuẩn bị yêu cầu. Bạn kiểm tra người nhận và thông tin trong thẻ rồi bấm Xác nhận gửi.",
  };
}
export async function confirmSend(id) {
  const preview = S.ui.sendPreview,
    h = S.home();
  if (!preview || preview.id !== id || preview.homeId !== h.id || preview.conversationId!==S.conversation(h).id || preview.missing) return;
  if (preview.sending) return;
  if (preview.basis !== basis(h)) {
    S.ui.sendPreview = null;
    S.pushChat({
      role: "ai",
      text: "Thông tin đã thay đổi. Nhờ JEGA chuẩn bị lại bản gửi để bạn kiểm tra.",
    });
    return;
  }
  preview.sending = true;
  S.refresh("agent");
  const before = h.requests.length,
    expertBefore = h.flows.experts.at;
  try {
    const out = await run(
      preview.kind === "quote" ? "boqSend" : "expertsConfirm",
      {
        consent: true,
        ids: preview.items.map((i) => i.id).join(","),
        phone: preview.contact.phone,
        name: preview.contact.name,
        email: preview.contact.email,
      },
      "button",
    );
    if (
      out?.gated ||
      (preview.kind === "quote"
        ? h.requests.length === before
        : h.flows.experts.at === expertBefore)
    ) {
      preview.sending = false;
      S.pushChat({ role: "ai",conversationId:preview.conversationId, text: out?.msg || "Yêu cầu chưa được gửi." },h);
      return;
    }
    await Sync.flush(h, { quiet: true });
    const sent =
      preview.kind === "quote"
        ? h.requests.at(-1)?.status === "sent"
        : !!h.flows.experts.serverId;
    S.ui.sendPreview = null;
    S.pushChat(
      {
        role: "ai",
        conversationId:preview.conversationId,
        text: sent
          ? "Yêu cầu đã được máy chủ tiếp nhận. Bạn có thể theo dõi trong Hồ sơ nhà."
          : "Yêu cầu đã lưu trên thiết bị và đang chờ gửi. Bạn có thể theo dõi hoặc thử lại trong Hồ sơ nhà.",
        resultRoute: "requests",
      },
      h,
    );
  } catch (error) {
    preview.sending = false;
    S.pushChat({ role: "ai",conversationId:preview.conversationId, text: error.message }, h);
  }
}
