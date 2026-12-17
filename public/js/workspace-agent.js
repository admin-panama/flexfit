import * as S from "./store.js";
import { A, run, go, hasPlan } from "./actions.js";
import { room, variant, catalog } from "./project.js";
import { getBlob } from "./files.js";
import { budgetCompute } from "./engines.js";
import {variantLines} from './project-model.js';
import {okPhone} from './contact-form.js';
import { prepareSend } from "./send-preview.js";

const bad = (message) => ({ ok: false, status: "needs_input", message });
const done = (message, extra = {}) => ({
  ok: true,
  status: "done",
  message,
  ...extra,
});
async function act(name, args) {
  if (!A[name]) return bad("Công cụ chưa sẵn sàng.");
  const result = await run(name, args, "chat");
  if (result?.gated || result?.ok === false)
    return {
      ok: false,
      status: result.gated ? "needs_auth" : "error",
      message: result.msg,
    };
  return done(
    result?.msg || "Đã cập nhật.",
    result?.resultId ? { resultId: result.resultId } : {},
  );
}

// Explicit allowlist. The model cannot call arbitrary UI handlers or send to partners.
export async function workspaceAction({
  action,
  target_id,
  secondary_id,
  field,
  value,
  number,
  ids = [],
}) {
  const h = S.home();
  switch (action) {
    case "budget_quantity": {
      if (
        !budgetCompute(h.facts, h.flows.budget).items.some(
          (i) => i.id === target_id,
        )
      )
        return bad("Không có hạng mục này trong dự trù.");
      if (number != null && (!Number.isFinite(number) || number < 0))
        return bad("Số lượng phải từ 0 trở lên.");
      return act("budgetQty", { id: target_id, value: number });
    }
    case "select_file": {
      const doc = h.docs.find((d) => d.id === target_id);
      if (!doc || !(await getBlob(doc.id)))
        return bad("Chọn một tệp đã lưu trong dự án.");
      if (
        !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
          doc.type,
        )
      )
        return bad("Tệp này không dùng làm mặt bằng được.");
      S.mutate("Chọn mặt bằng đã lưu", { via: "chat" }, () => {
        h.flows.space.source = {
          type: "upload",
          docId: doc.id,
          name: doc.name,
        };
        h.flows.space.step = "needs";
        h.flows.space.ai = null;
      });
      return done("Đã chọn " + doc.name + " làm mặt bằng.");
    }
    case "search_plans": {
      const { PLANS } = await import("./plans-index.js");
      const terms = (value || "").toLowerCase().split(/\s+/).filter(Boolean);
      const plans = PLANS.filter((p) =>
        terms.every((t) =>
          `${p.project} ${p.name} ${p.id}`.toLowerCase().includes(t),
        ),
      ).slice(0, 12);
      return done("Các mặt bằng phù hợp.", {
        plans: plans.map((p) => ({
          id: p.id,
          name: p.name,
          project: p.project,
          area: p.area,
          file:p.file,
        })),
      });
    }
    case "select_plan": {
      const { PLANS } = await import("./plans-index.js");
      if (!PLANS.some((p) => p.id === target_id))
        return bad("Chọn mã mặt bằng từ thư viện.");
      return act("spaceLibrary", { id: target_id });
    }
    case "room_create":
      if (!value?.trim()) return bad("Cần tên phòng.");
      if (h.rooms.some((r) => r.name === value))
        return bad("Phòng này đã có. Hãy chọn phòng theo mã.");
      return act("roomCreate", { name: value });
    case "room_select":
      if (!h.rooms.some((r) => r.id === target_id))
        return bad("Không có phòng này trong dự án.");
      return act("roomSelect", { id: target_id });
    case "room_update":
      if (!room(h) || !["needs", "keep", "avoid"].includes(field))
        return bad(
          "Chọn phòng và mục nhu cầu, đồ giữ lại hoặc điều cần tránh.",
        );
      return act("roomField", { field, value });
    case "variant_create":
      if (!room(h)) return bad("Cần chọn hoặc tạo phòng trước.");
      return act("variantCreate", {});
    case "variant_select":
      if (!h.variants.some((v) => v.id === target_id))
        return bad("Không có phương án này.");
      return act("variantChoose", { id: target_id });
    case 'variant_view':
      if(!h.variants.some(v=>v.id===target_id))return bad('Không có phương án này.');
      go('rooms');return act('variantView',{id:target_id});
    case 'show_products': {
      const products=ids.map(id=>(h.catalogProducts || []).find(p=>p.sku===id));
      if(!products.length || products.some(p=>!p))return bad('Chọn mã từ các sản phẩm vừa tìm được.');
      return done('Các ứng viên để bạn đối chiếu giá và kích thước.',{products:products.slice(0,6),presentation:true});
    }
    case "search_products": {
      const response = await fetch(
        "/api/catalog?q=" + encodeURIComponent(value || ""),
      );
      if (!response.ok) return bad("Chưa tìm được sản phẩm từ catalog.");
      const data = await response.json();
      const products = (data.items || []).slice(0, 8).map((p) => ({
        sku: "db:" + p.id,
        code: p.code,
        name: p.name,
        brand: p.brand,
        cat: p.cat,
        price: p.priceValue ?? (typeof p.price === "number" ? p.price : null),
          priceLabel: p.price,
          size:p.size,
        img: p.img,
        source: p.url,
        real: true,
      }));
      h.catalogProducts = [
        ...(h.catalogProducts || []).filter(
          (p) => !products.some((x) => x.sku === p.sku),
        ),
        ...products,
      ];
      S.touch("state", h);
      return done(
        "Kết quả catalog. Giá niêm yết cần kiểm tra lại với nhà cung cấp.",
        { products },
      );
    }
    case "catalog_to_boq": {
      const product=[...catalog,...(h.catalogProducts || [])].find(p=>p.sku===target_id && p.real);
      const targetRoom=h.rooms.find(r=>r.id===(secondary_id || h.workspace.roomId));
      if(!product || !targetRoom)return bad('Cần mã catalog thật và phòng nhận hạng mục.');
      if(number!=null && (!Number.isFinite(number) || number<=0))return bad('Số lượng phải lớn hơn 0.');
      const [line]=variantLines({id:null,label:'từ catalog',products:[{sku:product.sku,product,qty:number ?? 1}]},targetRoom,catalog);
      if(h.flows.boq.items.some(i=>i.roomId===targetRoom.id && i.catalogId===product.sku))return done('Sản phẩm đã có trong phòng này; không thêm trùng.');
      S.mutate('Thêm sản phẩm catalog vào danh mục',{via:'chat',target:targetRoom.name},()=>{
        const id=S.uid('L');h.flows.boq.items.push({...line,id});h.flows.boq.selected.push(id);h.flows.boq.step='review';
      });
      return done('Đã lưu sản phẩm, mã catalog, nguồn và giá hiện có vào danh mục nháp. Chưa gửi yêu cầu.');
    }
    case "variant_product":
      if (
        !variant(h) ||
        ![...catalog, ...(h.catalogProducts || [])].some(
          (p) => p.sku === target_id && p.real,
        )
      )
        return bad("Cần phương án và SKU thật trong catalog.");
      if (number != null && (!Number.isFinite(number) || number <= 0))
        return bad("Số lượng phải lớn hơn 0 hoặc để trống.");
      return act("variantProduct", {
        sku: target_id,
        variant: secondary_id || "",
        qty: number,
      });
    case "variant_to_boq":
      if (!variant(h)) return bad("Cần chọn phương án trước.");
      return act("variantToBoq", {});
    case "variant_render":
    case "image_edit": {
      const v = variant(h);
      if (!room(h) || !v)
        return bad("Cần chọn phòng và tạo brief phương án trước.");
      if (target_id) {
        const doc = h.docs.find(
          (d) => d.id === target_id && d.type.startsWith("image/"),
        );
        if (!doc) return bad("Ảnh không thuộc dự án hiện tại.");
      }
      return act("variantRun", {
        capability: action === "image_edit" ? "edit" : "render",
        sourceDocId:target_id || null,editPrompt:value?.slice(0,3000),
      });
    }
    case "render": {
      if (!hasPlan(h))
        return bad(
          "Cần mặt bằng đã tải lên hoặc chọn trong thư viện để dựng 3D đúng nhà.",
        );
      if (
        !h.facts.stylePrimary?.value &&
        !S.chosen("style", h) &&
        !value &&
        !h.flows.render.note
      )
        return bad("Cần phong cách hoặc mô tả mong muốn.");
      if (value) await act("renderField", { field: "note", value });
      go("render");
      const before = h.results.render.length;
      const result = await act("renderGenerate", {});
      if (!result.ok) return result;
      const output = h.results.render.at(-1);
      if (h.results.render.length === before || !output?.data?.ai)
        return bad(result.message || "Chưa tạo được ảnh thật.");
      return done("Đã tạo và lưu ảnh 3D.", { resultId: output.id });
    }
    case "boq_extract": {
      if (!h.docs.length)
        return bad("Cần tệp thiết kế trong hồ sơ trước khi bóc tách.");
      if (ids.some((id) => !h.docs.some((d) => d.id === id)))
        return bad("Tệp không thuộc dự án hiện tại.");
      if (!ids.length && !h.flows.boq.docIds?.length)
        return bad("Cần chọn tệp từ danh sách file_da_co để bóc tách.");
      if (ids.length)
        S.mutate("Chọn tệp bóc tách", { via: "chat" }, () => {
          h.flows.boq.docIds = [...ids];
        });
      const result = await act("boqGenerate", {});
      const job = h.jobs.findLast((j) => j.kind === "boq");
      return job?.state === "running"
        ? {
            ok: true,
            status: "running",
            jobId: job.id,
            message:
              "Đang đọc hồ sơ. Kết quả sẽ xuất hiện trong bảng bóc tách.",
          }
        : result;
    }
    case "boq_update":
      if (
        !h.flows.boq.items.some((i) => i.id === target_id) ||
        !["desc", "room", "spec", "qty", "unit", "group"].includes(field)
      )
        return bad("Dòng hoặc trường cần sửa không hợp lệ.");
      if (
        field === "qty" &&
        number != null &&
        (!Number.isFinite(number) || number < 0)
      )
        return bad("Số lượng phải từ 0 trở lên.");
      return act("boqEdit", {
        id: target_id,
        field,
        value: field === "qty" ? number : value,
      });
    case "boq_select":
      if (ids.some((id) => !h.flows.boq.items.some((i) => i.id === id)))
        return bad("Hạng mục không thuộc bảng hiện tại.");
      S.mutate("Chọn hạng mục báo giá", { via: "chat" }, () => {
        h.flows.boq.selected = [...ids];
      });
      return done("Đã chọn các hạng mục để chuẩn bị yêu cầu.");
    case "experts_prepare":
      go("experts");
      return act("expertsMode", { mode: "jega" });
    case "experts_preview":
      return prepareSend("experts");
    case "contact_update": {
      if(!['name','phone','email'].includes(field) || typeof value!=='string' || !value.trim() || value.length>200)return bad('Cần trường liên hệ và giá trị hợp lệ do khách cung cấp.');
      if(field==='phone' && !okPhone(value))return bad('Số điện thoại chưa đúng định dạng.');
      if(field==='email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return bad('Email chưa đúng định dạng.');
      S.mutate('Cập nhật liên hệ dự án',{via:'chat'},()=>{(h.contactDraft ||= {})[field]=value.trim();});
      return done('Đã lưu liên hệ khách vừa cung cấp vào bản nháp dự án; chưa gửi cho ai.');
    }
    case "remember_personal":
      if (!value?.trim())
        return bad("Cần sở thích bạn muốn lưu cho những dự án sau.");
      S.db.personalPreferences ||= [];
      if (target_id) {
        const preference=S.db.personalPreferences.find(p=>p.id===target_id);
        if(!preference)return bad('Không tìm thấy sở thích cá nhân cần sửa.');
        preference.history=[...(preference.history || []),{text:preference.text,at:preference.at}];
        preference.text=value.slice(0,1500);preference.at=Date.now();
        S.touch();
        return done('Đã cập nhật sở thích cá nhân và giữ dấu vết giá trị trước.');
      }
      S.db.personalPreferences.push({
        id: S.uid("preference"),
        text: value.slice(0, 1500),
        at: Date.now(),
        source: "user",
      });
      S.touch();
      return done(
        "Đã lưu sở thích cá nhân. Bạn có thể sửa hoặc xóa trong Hồ sơ nhà.",
      );
    default:
      return bad("Thao tác chưa được hỗ trợ.");
  }
}
