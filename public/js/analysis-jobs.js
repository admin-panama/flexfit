import * as S from "./store.js";
import {planningNote} from './project-context.js';
import {
  A,
  hasPlan,
  spaceBasis,
  spaceFile,
  spaceFacts,
  applyRead,
  autoSave,
  aiExtract,
  cropToFile,
} from "./actions.js";
import { net } from "./api.js";
import { needLogin, trialOk, useTrial } from "./gate.js";
import {
  hashOf,
  normalizeAiItems,
  touchedRow,
  dropDupOfKept,
  appliedArea,
  normalizeDetect,
} from "./engines.js";
import { boqCats, catOfGroup } from "./data.js";
import { launchJob, registerJobResult, applyJobChange } from "./remote-jobs.js";

registerJobResult("space", async (h, job, output) => {
  const st = h.flows.space;
  if (job.application.basis !== spaceBasis(h)) {
    job.message = "Nhu cầu đã đổi. Kết quả được giữ theo đầu vào trước.";
    (h.recoveredResults ||= []).push({ jobId: job.id, kind: "space", output });
    st.step = st.analyzedAt ? "result" : "needs";
    return { stale: true };
  }
  const ai = {
    ...output,
    at: Date.now(),
    basis: spaceBasis(h),
    hasImage: job.input.file.mime !== "application/pdf",
  };
  const option =
    output.options?.find((o) => o.recommended) || output.options?.[0];
  if (!option) throw new Error("Kết quả chưa có phương án bố trí hợp lệ.");
  applyJobChange(h, job, "Lưu phân tích mặt bằng", () => {
    st.ai = ai;
    applyRead(h, output.plan_read);
    ai.basis = spaceBasis(h);
    Object.assign(st, {
      step: "result",
      option: option.id,
      analyzedAt: Date.now(),
    });
    autoSave(h);
  });
});
registerJobResult("boq", async (h, job, output) => {
  const b = h.flows.boq,
    { docs, basis } = job.application;
  if (hashOf({ facts: h.facts, items: b.items, docIds: b.docIds }) !== basis) {
    (h.recoveredResults ||= []).push({ jobId: job.id, kind: "boq", output });
    job.message =
      "Danh mục đã được chỉnh. Kết quả mới giữ riêng để bạn xem lại.";
    return { stale: true };
  }
  const allRows = normalizeAiItems(output.items || [], docs);
  for (const detected of output.detections || []) {
    const doc = docs.find((d) => d.id === detected.docId);
    if (doc) allRows.push(...normalizeDetect(detected.items || [], doc, S.uid));
  }
  const scope = job.application.scope;
  const rows = allRows
    .filter(
      (row) =>
        !scope ||
        (scope.cats.includes(row.cat || catOfGroup(row.group)) &&
          (!scope.rooms.length ||
            scope.rooms.includes(row.room) ||
            row.room === "Toàn nhà" ||
            row.via !== "detect")),
    )
    .map((row, index) => ({
      ...row,
      id: `${job.id}-row-${index}`,
    }));
  for (const row of rows)
    if (row.crop && !row.cropFile) {
      row.cropFile = await cropToFile(row.crop.docId, row.crop.box);
      if (row.cropFile) {
        const blob = await (await import("./files.js")).getBlob(row.cropFile);
        h.docs.push({
          id: row.cropFile,
          name: "Chi tiết " + row.desc,
          type: blob.type,
          size: blob.size,
          kind: "detail",
          at: Date.now(),
        });
      }
    }
  if (!rows.length)
    throw new Error(
      "Chưa đọc được hạng mục trong tệp. Kết quả cũ được giữ để bạn kiểm tra lại.",
    );
  if (hashOf({ facts: h.facts, items: b.items, docIds: b.docIds }) !== basis) {
    job.message = "Danh mục vừa được sửa. Kết quả phân tích được giữ riêng.";
    (h.recoveredResults ||= []).push({ jobId: job.id, kind: "boq", output });
    return { stale: true };
  }
  const kept = b.items.filter(
    (i) =>
      i.sku || i.source === "Khách thêm" || i.via === "region" || touchedRow(i),
  );
  applyJobChange(h, job, "Lưu danh mục bóc tách", () => {
    b.items = [...dropDupOfKept(rows, kept), ...kept];
    b.selected = b.items.map((i) => i.id);
    b.step = "review";
    b.roomView = "";
    b.extract = {
      by: "ai",
      model: output.model,
      provider: output.provider,
      at: Date.now(),
      summary: output.summary,
      warnings: output.warnings || [],
    };
  });
});

const oldSpace = A.spaceAnalyze,
  oldBoq = A.boqGenerate;
A.spaceAnalyze = async (args, via) => {
  if (!net.available) return oldSpace(args, via);
  const h = S.home();
  if (!hasPlan(h)) return oldSpace(args, via);
  const trial = trialOk("space");
  if (!trial) {
    const gate = needLogin("space", () => A.spaceAnalyze(args, via));
    if (gate) return gate;
  }
  if (appliedArea(h.facts).conflict)
    return { ok: false, msg: "Chọn diện tích đúng trước khi phân tích." };
  const basis = spaceBasis(h),
    source = structuredClone(h.flows.space.source),
    facts = spaceFacts(h),
    note = planningNote(h);
  h.flows.space.step = "analyzing";
  S.touch("task", h);
  try {
    const file = await spaceFile(source);
    await launchJob(
      "space",
      { file, facts, note },
      { home: h, application: { basis }, via },
    );
    if (trial) useTrial("space");
    const job = h.jobs.at(-1);
    return job?.state === "stale"
      ? { ok: false, msg: job.message }
      : { msg: "Đã lưu kết quả phân tích mặt bằng." };
  } catch (error) {
    h.flows.space.step = h.flows.space.analyzedAt ? "result" : "needs";
    return { ok: false, msg: error.message };
  }
};
A.boqGenerate = async (args, via) => {
  if (!net.available) return oldBoq(args, via);
  const gate = needLogin("boq", () => A.boqGenerate(args, via));
  if (gate) return gate;
  const h = S.home(),
    b = h.flows.boq,
    docs = h.docs.filter((d) => (b.docIds || []).includes(d.id));
  if (!docs.length) return { ok: false, msg: "Cần chọn tệp để bóc tách." };
  const basis = hashOf({ facts: h.facts, items: b.items, docIds: b.docIds });
  const scope = {
    rooms: [...(b.rooms || [])],
    cats: [...boqCats(b)],
    docRoom: { ...(b.docRoom || {}) },
  };
  const input = await aiExtract(
    docs,
    h,
    { rooms: b.rooms || [], cats: b.cats || [] },
    true,
  );
  try {
    await launchJob(
      "boq",
      { ...input, scope },
      { home: h, application: { basis, docs, scope }, via },
    );
    const job = h.jobs.at(-1);
    return job?.state === "stale"
      ? { ok: false, msg: job.message }
      : { msg: "Đã lưu danh mục bóc tách." };
  } catch (error) {
    return { ok: false, msg: error.message };
  }
};
