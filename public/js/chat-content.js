import { budgetCompute, stylePortrait } from "./engines.js";
import { esc, fileImg, range, money } from "./ui.js";
import {STYLES,INSPIRATION} from './data.js';
const safeUrl=value=>typeof value==='string' && (/^(https?:\/\/|assets\/|\/api\/img\?)/.test(value))?value:'';

// Store small result snapshots and file IDs so history keeps the result seen at that time.
export const documentCards = (docs) =>
  docs.map((d) => ({ type: "file", docId: d.id, name: d.name, mime: d.type }));
export function resultCards(home, turnId) {
  const turn = home.turns?.find((t) => t.id === turnId);
  if (!turn) return [];
  const paths = turn.patches.map((p) => p.path.join("."));
  const tools = turn.steps.filter((s) => s.ok).map((s) => s.tool);
  const cards = [];
  if (
    paths.some(
      (p) =>
        p.startsWith("flows.budget") ||
        p.startsWith("facts.area") ||
        p === "facts.budgetHint",
    ) ||
    tools.includes("budget_update")
  ) {
    const b = budgetCompute(home.facts, home.flows.budget);
    if (b.ready)
      cards.push({
        type: "budget",
        title: "Dự trù sau cập nhật",
        total: b.totals.total,
        contingency: home.flows.budget.contingency ?? 10,
        rows: b.items
          .filter((i) => i.inScope && i.on)
          .map((i) => ({
            name: i.name,
            room: i.room,
            quantity: i.qty,
            unit: i.unit,
            total: i.nodata ? null : i.mid,
          })),
        assumptions: b.assumptions,
      });
  }
  if (
    paths.some(
      (p) => p.startsWith("flows.style") || p.startsWith("facts.stylePrimary"),
    ) ||
    tools.includes("style_override")
  ) {
    const st = home.flows.style,
      portrait = stylePortrait(st.answers, home.facts, st.overrides);
    if (portrait?.primary)
      cards.push({
        type: "style",
        title: st.overrides?.primary ? "Phong cách đã chọn" : "Hướng phong cách gợi ý",
        primary: portrait.primary,
        secondary: portrait.secondary,
        colors: portrait.colors || [],
        materials: portrait.materials || [],
        photos:(STYLES[portrait.primary]?.photos || []).slice(0,2).map(id=>INSPIRATION.find(p=>p.id===id)).filter(Boolean).map(p=>({id:p.id,src:p.file,caption:p.caption})),
      });
  }
  const outputId = home.jobs.findLast(
    (j) => j.application?.turnId === turnId && j.resultId,
  )?.resultId;
  const variant = home.variants.find(
    (v) => v.id === (outputId || home.workspace.variantId),
  );
  if (
    variant &&
    paths.some((p) => p.startsWith("variants") || p.startsWith("rooms"))
  )
    cards.push({
      type: "variant",
      variantId: variant.id,
      title:
        home.rooms.find((r) => r.id === variant.roomId)?.name ||
        "Phương án phòng",
      label: variant.label,
      docId: variant.imageDocId,
      products: variant.products.map((p) => ({ sku: p.sku, quantity: p.qty })),
      brief: variant.brief,
    });
  if (paths.some((p) => p.startsWith("flows.boq")))
    cards.push({
      type: "table",
      title: "Danh mục đã cập nhật",
      route: "boq",
      columns: ["Hạng mục", "Phòng", "Số lượng"],
      rows: home.flows.boq.items.map((i) => [
        i.desc,
        i.room,
        i.qty == null ? "Cần kiểm chứng" : `${i.qty} ${i.unit || ""}`,
      ]),
    });
  for (const step of [turn.steps.findLast(s=>s.ok && s.products?.length),turn.steps.findLast(s=>s.ok && s.plans?.length)].filter(Boolean)) {
    if (step.products?.length)
      cards.push({
        type: "products",
        title: "Sản phẩm tìm được",
        products: step.products.slice(0, 6),
      });
    if (step.plans?.length)
      cards.push({
        type: "plans",
        title: "Mặt bằng tìm được",
        route: "space",
        plans:step.plans,
      });
  }
  return cards;
}
const open = (route, label, variantId = "") =>
  `<a class="chat-card-link" href="#/${esc(route)}" data-ui="openChatResult" data-route="${esc(route)}" data-variant="${esc(variantId)}">${esc(label)} →</a>`;
const table = (columns, rows) =>
  `<div class="chat-table-scroll" tabindex="0" role="region" aria-label="Bảng kết quả"><table><thead><tr>${columns.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
    .slice(0, 80)
    .map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>${rows.length>80?`<small>Hiện 80/${rows.length} dòng. Mở bảng đầy đủ để xem tiếp.</small>`:''}`;
export function renderCards(cards, home) {
  if (!Array.isArray(cards)) return "";
  return cards
    .map((card) => {
      if (card.type === "file") {
        const doc = home.docs.find((d) => d.id === card.docId);
        if (!doc) return "";
        return `<figure class="chat-card chat-file">${doc.type?.startsWith("image/") ? `<button class="chat-image zoomable" aria-label="Xem ảnh ${esc(doc.name)}">${fileImg(doc.id, doc.name)}</button>` : '<span aria-hidden="true">📎</span>'}<figcaption>${esc(doc.name)}</figcaption><button class="ghost small" data-ui="openChatFile" data-id="${esc(doc.id)}">Mở tệp này</button></figure>`;
      }
      if (card.type === "images")
        return `<section class="chat-card"><h4>${esc(card.title || "Kết quả tạo ảnh")}</h4><div class="chat-image-grid">${(
          card.docIds || []
        )
          .filter((id) => home.docs.some((d) => d.id === id))
          .map(
            (id, i) =>
              `<button class="chat-image zoomable" aria-label="Xem ảnh kết quả ${i + 1}">${fileImg(id, "Ảnh kết quả " + (i + 1))}</button>`,
          )
          .join(
            "",
          )}</div><small>${card.reference?'Ảnh tham khảo trong hồ sơ dự án.':'Ảnh giúp hình dung, cần kiểm chứng kích thước và SKU.'}</small>${open(card.route || "render", "Mở và sửa tiếp", card.variantId)}</section>`;
      if (card.type === "budget")
        return `<section class="chat-card"><h4>${esc(card.title)}</h4><strong class="chat-total">${esc(range(card.total.low, card.total.high))}</strong><small>Gồm ${esc(card.contingency)}% dự phòng · Giá tham khảo</small><details><summary>${card.rows.length} hạng mục · xem chi tiết</summary>${table(
          ["Hạng mục", "SL", "Dự kiến"],
          card.rows.map((r) => [
            `${r.room} · ${r.name}`,
            `${r.quantity ?? "—"} ${r.unit}`,
            r.total == null ? "Cần bổ sung" : money(r.total),
          ]),
        )}${card.assumptions?.length ? `<p class="fine">${card.assumptions.map(esc).join(" · ")}</p>` : ""}</details>${open("budget", "Xem bảng và chỉnh sửa")}</section>`;
      if (card.type === "style")
        return `<section class="chat-card"><h4>${esc(card.title)}</h4><b>${esc(card.primary)}${card.secondary ? " · " + esc(card.secondary) : ""}</b>${(card.photos || []).map(p=>`<img class="chat-style-photo" src="${esc(safeUrl(p.src))}" alt="${esc(p.caption)}" loading="lazy">`).join('')}<div class="chat-swatches" aria-label="Bảng màu tham khảo">${card.colors.filter(c=>/^#[\da-f]{6}$/i.test(c)).map(c=>`<span style="background:${c}" title="${esc(c)}"></span>`).join('')}</div><p>${card.materials.map(esc).join(" · ")}</p>${open("style", "Điều chỉnh gu của tôi")}</section>`;
      if (card.type === "variant")
        return `<section class="chat-card"><h4>${esc(card.title)} · ${esc(card.label)}</h4>${card.docId ? `<button class="chat-image zoomable" aria-label="Xem ảnh phương án">${fileImg(card.docId, "Ảnh phương án " + card.title)}</button>` : ""}<p>${esc(card.brief?.keep || card.brief?.needs || "Brief đã lưu theo hồ sơ hiện tại.")}</p>${card.products?.length ? `<small>${card.products.map((p) => esc(p.sku) + (p.quantity == null ? "" : ` × ${esc(p.quantity)}`)).join(" · ")}</small>` : ""}${open("rooms", "Mở phương án này", card.variantId)}</section>`;
      if (card.type === "table")
        return `<section class="chat-card"><h4>${esc(card.title)}</h4>${table(card.columns, card.rows)}${card.route?open(card.route, "Xem và chỉnh sửa"):''}</section>`;
      if(card.type==='inspiration')return `<section class="chat-card"><h4>${esc(card.title || 'Ảnh để bạn chọn')}</h4><div class="chat-visual-options">${card.photos.map(p=>`<button data-ui="say" data-text="${esc('Tôi chọn ảnh '+p.caption+' (mã '+p.id+'). Hỏi tôi điều cần làm rõ tiếp theo.')}" class="chat-photo-choice"><img src="${esc(safeUrl(p.src))}" alt="${esc(p.caption)}" loading="lazy"><span>${esc(p.caption)}</span></button>`).join('')}</div><small>Ảnh cảm hứng, chưa phải thiết kế nhà bạn.</small></section>`;
      if(card.type==='plans')return `<section class="chat-card"><h4>${esc(card.title)}</h4><div class="chat-visual-options">${card.plans.slice(0,4).map(p=>`<button class="chat-photo-choice" data-ui="say" data-text="${esc('Tôi muốn xem và dùng mặt bằng '+p.project+' '+p.name+' (mã '+p.id+').')}">${safeUrl(p.file)?`<img src="${esc(safeUrl(p.file))}" alt="${esc(p.name)}" loading="lazy">`:''}<span>${esc(p.project)} · ${esc(p.name)}${p.area?' · '+esc(p.area)+' m²':''}</span></button>`).join('')}</div></section>`;
      if (card.type === "products")
        return `<section class="chat-card chat-products"><h4>${esc(card.title)}</h4>${card.products.slice(0,6).map((p,index)=>`<article class="chat-product">${safeUrl(p.img)?`<img src="${esc(safeUrl(p.img))}" alt="${esc(p.name)}" loading="lazy">`:'<span class="chat-image-missing">Chưa có ảnh nguồn</span>'}<div><b>${index+1}. ${esc(p.name || p.title)}</b><p>${esc(p.priceLabel || (p.price==null?'Cần hỏi giá':Number(p.price).toLocaleString('vi-VN')+' đ'))}</p><small>${esc(p.size || 'Kích thước cần kiểm tra')} · ${esc(p.brand || '')}</small>${safeUrl(p.source)?`<a href="${esc(safeUrl(p.source))}" target="_blank" rel="noopener noreferrer">Xem nguồn sản phẩm</a>`:''}<button class="ghost small" data-ui="say" data-text="${esc('Chọn sản phẩm '+p.name+' (ID '+p.sku+') làm ứng viên trong phương án đang làm. Chưa chốt dùng hay gửi báo giá. Nếu chưa có phòng thì hỏi tôi.')}">Chọn mẫu ${index+1}</button></div></article>`).join('')}<small>Giá tham khảo; kiểm tra kích thước, tồn kho và báo giá trước khi quyết định.</small></section>`;
      return "";
    })
    .join("");
}
