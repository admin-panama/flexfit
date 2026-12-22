// Trang đối tác white-label (/flexfit…): phải nạp ĐẦU TIÊN (gắn ?p= vào mọi lời gọi /api, bỏ tính năng tắt khỏi FLOWS) — xem partner.js.
import * as P from './partner.js';
// Trang đối tác: trợ lý mang tên đối tác ("Trợ lý Flexfit", "Hỏi Flexfit…").
const ASK = P.partner?.name || 'Flexfit', BOT = 'Trợ lý ' + ASK;
import * as S from './store.js';
import { run, A, tryRoom, allPartners, spaceResult, hasPlan, addFiles } from './actions.js';
import { interpret, quickFor } from './copilot.js?v=20261217-budget2';
import * as AI from './copilot-ai.js';
import { esc, btn, attr, when, hydrateFiles, tag, icon, img, brandLogo } from './ui.js?v=20261217-budget2';
import { FLOWS, MILESTONES, px, NEED_TAGS, NEED_PHOTOS } from './data.js';
import { appliedArea, budgetCompute, spaceAnalysis, stylePortrait, hashOf } from './engines.js';
import * as Home from './flows/home.js?v=20261218-dossier1';
import * as Space from './flows/space.js?v=20261215-space-library-no-description1';
import * as Style from './flows/style.js?v=20261218-rooms1';
import * as Budget from './flows/budget.js?v=20261218-budget4';
import * as Estimate3D from './flows/estimate3d.js?v=20261218-e3d5';
import * as Tryon from './flows/tryon.js?v=20261218-compose1';
import * as Render from './flows/render.js?v=render-progress3';
import * as Rooms from './flows/rooms.js';
import * as Experts from './flows/experts.js?v=20261217-inquiry3';
import * as Boq from './flows/boq.js';
import * as Combo from './flows/combo.js?v=plan1';
import * as Brief from './flows/brief.js';
import * as Pro from './pro.js';
  import * as Portal from './pro-portal.js?v=20261215-portal-otp-verification1';
import './project.js';
import * as Dir from './flows/directory.js';
import * as Net from './api.js';
import * as Sync from './sync.js';
import * as Admin from './admin.js';
import * as Claim from './claim.js';
import * as Gate from './gate.js';
import { knownPhone } from './contact-form.js';
import { paintWait } from './wait.js?v=render-progress3';
import { enterThroughDoor } from './entry-door.js';
import * as Welcome from './welcome.js';
import * as Share from './share.js?v=20261218-dossier4';
import * as Help from './help.js';
import { open as openGallery } from './zoom.js?v=20261217-photos1';
import * as Cloud from './cloud-sync.js';
import { resumeJobs, retryJob, renderPreview } from './remote-jobs.js';
import './analysis-jobs.js';
import { confirmSend } from './send-preview.js';
import { resultCards, renderCards, documentCards } from './chat-content.js';
import { readPath } from './change-set.js';
import { updateWorkspace } from './workspace-dom.js';
import { chatMarkdown as md } from './chat-markdown.js';
import {fileUrl} from './files.js';
import {conversationTitle,conversationList} from './conversations.js';

const $ = (s, r = document) => r.querySelector(s);
const route = () => (location.hash.replace(/^#\/?/, '') || '').split('?')[0];

let workTimer, workIndex = 0;
function mountFlexfitWorks(ws) {
  const card = P.partner?.slug === 'flexfit' && ws.querySelector('.experts-choice .ptrack[data-ui="expert"]');
  if (!card) {
    clearInterval(workTimer);
    workTimer = null;
    return;
  }
  const works = Experts.flexfitPhotos;
  const show = (el) => {
    const work = Experts.flexfitWork(workIndex);
    const img = el.querySelector('.brief-cover');
    if (img.getAttribute('src') !== work.cover) img.src = work.cover;
    const title = work.title || 'Công trình tiêu biểu';
    el.querySelector('small').textContent = title;
    el.setAttribute('aria-label', title);
    el.dataset.work = work.cover;
    el.dataset.index = workIndex;
    el.dataset.photos = JSON.stringify(works);
  };
  show(card);
  if (workTimer || works.length < 2) return;
  workTimer = setInterval(() => {
    const el = ws.querySelector('.experts-choice .ptrack[data-ui="expert"]');
    if (!el || document.hidden || document.querySelector('dialog[open]') ||
        el.matches(':focus-visible') || (matchMedia('(hover:hover)').matches && el.matches(':hover'))) return;
    workIndex = (workIndex + 1) % works.length;
    show(el);
  }, 5000);
}
const FLOW_VIEWS = { space: Space, style: Style, render: Render, budget: Budget, estimate3d: Estimate3D, tryon: Tryon, boq: Boq };

// ---------- Khung trang ----------
function renderTop() {
  const h = S.home(), r = route();
  const j = S.journey(), have = j.filter(HAVE), stale = j.filter((m) => m.status === 'stale').length;
  const cloud=S.ui.cloudProjectId===h.id?S.ui.cloudState:null;
  const save = cloud === 'synced' && S.ui.saveState === 'saved' ? 'Đã đồng bộ' : cloud==='syncing'?'Đang đồng bộ…':cloud==='error'?'Đã lưu trên thiết bị · Chờ đồng bộ':{ saved: 'Đã lưu trên thiết bị', saving: 'Đang lưu…', error: 'Lưu thất bại, thử lại' }[S.ui.saveState];
  const pro = r.startsWith('pro') || r.startsWith('admin');
  const links = [];
  if (Net.loggedIn()) {
    const areas = Net.net.me.proAreas || [Net.net.me.proArea];
    if (areas.includes('pro') || areas.includes('supplier')) links.push(['rooms', 'Khách lẻ', 'Không gian khách lẻ']);
    if (areas.includes('pro')) links.push(['pro/leads', 'KTS', 'KTS / Nhà thầu']);
    if (areas.includes('supplier')) links.push(['pro/requests', 'NCC', 'Nhà cung cấp']);
    // Quản trị trang đối tác white-label (gán ở Admin → Đối tác white-label); admin JEGA đã có lối vào qua Admin.
    if (Net.net.me.partners?.length && !Net.isStaff()) links.push([Portal.adminUrl(Net.net.me.partners[0]), 'Đối tác', 'Trang quản trị đối tác']);
    if (Net.isStaff()) links.push(['admin', Net.isAdmin() ? 'Admin' : 'Vận hành', 'Quản trị Flexfit']);
  }
  $('#top').innerHTML = `
    ${brandLogo()}
    ${pro ? `<span class="crumb">${r.startsWith('admin') ? 'Quản trị Flexfit' : 'Flexfit Pro'}</span>` : `
    <div class="homepick">
      <button class="ghost homename" data-ui="homes" data-tip="Đổi tên, chuyển hoặc tạo ngôi nhà khác"><span class="hn-text">${esc(homeLabel(h))} ▾</span></button>
      <span data-tip="${save}" aria-label="${save}" class="save ${S.ui.saveState}" ${S.ui.saveState === 'error' ? 'data-ui="retrysave" role="button"' : ''}>${S.ui.saveState === 'saved' ? icon('check') : S.ui.saveState === 'saving' ? '◌' : save}</span>
    </div>
    <a class="ghost small icon-button home-btn" href="#/" aria-label="Trang chính" data-tip="Trang chính — xem tất cả các việc">${icon('grid')}<span class="hide-m">Trang chính</span></a>`}
    <div class="grow"></div>
    ${links.length ? `<nav class="role-nav" aria-label="Khu vực theo quyền tài khoản">${links.map(([path, label, title]) =>
      `<a href="${path.startsWith('/') ? path : '#/' + path}" aria-label="${title}" title="${title}" ${r === path || r.startsWith(path + '/') ? 'aria-current="location"' : ''}>${label}</a>`).join('')}</nav>` : ''}
    ${pro ? `<a class="ghost small" href="#/">← Về Flexfit</a>` : `
    <button class="journey-btn" aria-label="Hồ sơ nhà${have.length ? ` — đã có ${have.length} kết quả` : ''}" data-tip="Hồ sơ nhà: những gì đã làm và còn có thể làm" data-tip-end data-ui="journey" aria-expanded="${S.ui.journeyOpen}">
      ${have.length ? `<span class="jthumbs" aria-hidden="true">${have.slice(-3).map((m) => img(px(flowOf(m).photo), '')).join('')}</span>` : ''}
      <span class="jlabel">Hồ sơ nhà</span>${have.length ? `<b>${have.length}</b>` : ''}${stale ? `<em title="Có kết quả cần cập nhật">!</em>` : ''}
    </button>`}
    ${themeToggleButton()}
    <button class="avatar ${Net.loggedIn() ? 'in' : ''}" data-ui="account" aria-label="${Net.loggedIn() ? 'Tài khoản' : 'Đăng nhập'}" data-tip-end data-tip="${Net.loggedIn() ? `Tài khoản: ${esc(Net.net.me.phone || Net.net.me.email)}` : 'Đăng nhập để lưu và xem trên máy khác'}">${Net.loggedIn() ? esc((S.db.account.name || Net.net.me.email || 'J')[0].toUpperCase()) : icon('user')}</button>`;
}

function themeToggleButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const label = `Chuyển sang giao diện ${dark ? 'sáng' : 'tối'}`;
  return `<button class="theme-toggle" data-ui="toggleTheme" aria-label="${label}" title="${label}" aria-pressed="${dark}">${dark ? '☀' : '☾'}</button>`;
}

// “Hồ sơ nhà”: chỉ đếm những gì đã có, không có mẫu số — không bước nào là bắt buộc, làm phần nào trước cũng được.
const HAVE = (m) => ['done', 'stale', 'confirmed'].includes(m.status);
const flowOf = (m) => FLOWS.find((f) => f.id === m.flow) || {};
function renderJourney() {
  const el = $('#journey');
  el.classList.toggle('open', S.ui.journeyOpen && !route().startsWith('pro'));
  if (!S.ui.journeyOpen) return;
  const j = S.journey(), have = j.filter(HAVE), more = j.filter((m) => !HAVE(m));
  const sub = (m) => ({ done: m.detail, stale: 'Có thay đổi — mở để cập nhật', confirmed: 'Bạn đã có sẵn', doing: 'Đang làm dở' }[m.status] || '');
  const row = (m, name) => `<li class="st-${m.status}${Welcome.locked(m.flow) ? ' locked' : ''}"><button class="jrow" data-a="openFlow" data-args="${attr({ flow: m.flow })}">${img(px(flowOf(m).photo), '', 'jimg')}
      <span class="jt"><b>${esc(name)}</b>${sub(m) ? `<small>${esc(sub(m))}</small>` : ''}</span><span class="jgo" aria-hidden="true">›</span></button>
      ${m.status === 'confirmed' ? btn('Hoàn tác', 'milestone', { id: m.id }, 'tiny ghost jundo') : ''}</li>`;
  el.innerHTML = `<div class="jp-head"><div><b>Hồ sơ nhà</b><small>Làm phần nào trước cũng được</small></div><button class="ghost" data-ui="journey" aria-label="Đóng">✕</button></div>
  <h4 class="jp-sec">Đã có</h4>
  ${have.length ? `<ul class="jp-list have">${have.map((m) => row(m, flowOf(m).name || m.label)).join('')}</ul>` : '<p class="fine jp-empty">Chưa có gì. Chọn một việc bên dưới để bắt đầu.</p>'}
  ${more.length ? `<h4 class="jp-sec">Có thể làm thêm</h4><ul class="jp-list">${more.map((m) => row(m, m.label)).join('')}</ul>` : ''}
  <div class="jp-foot">
    <a href="#/home">Xem đầy đủ: thông tin nhà, tài liệu →</a>
    <button type="button" class="share-btn jp-share" data-ui="shareDossier" aria-label="Chia sẻ hồ sơ nhà" title="Tạo link chia sẻ tổng thể mặt bằng, phong cách, 3D sơ bộ và dự toán">${icon('share')}<span>Chia sẻ hồ sơ</span></button>
  </div>`;
}

// Markdown tối thiểu cho câu trả lời AI: **đậm**, *nghiêng*, dòng bắt đầu bằng “- ” thành gạch đầu dòng. Luôn escape trước.
function chatResultLink(message) {
  if(message.cards?.length && !message.suggestedRoute)return '';
  if (!message.resultRoute) return '';
  if (message.role === 'user' && message.resultRoute === 'home') return '<p><a href="#/home" data-ui="chatFiles">Xem tệp trong hồ sơ nhà</a></p>';
  const flow = FLOWS.find((item) => item.id === message.resultRoute);
  return `<p><a href="#/${esc(message.resultRoute)}" data-ui="openChatResult" data-variant="${esc(message.resultVariantId || '')}" data-route="${esc(message.resultRoute)}">${flow ? `Xem ${esc(flow.name)}` : 'Xem kết quả'}</a></p>`;
}
let lastChatLen = -1, lastChatHome = null, followChat = true;
function saveConversationDraft(){const input=$('#chatinput'),h=S.db.homes[input?.dataset.home],id=input?.dataset.conversation;if(!h || !id)return;h.conversationDrafts ||= {};if(input.value)h.conversationDrafts[id]=input.value;else delete h.conversationDrafts[id];S.persist();}
function restoreConversationDraft(h,id){saveConversationDraft();const input=$('#chatinput');input.dataset.home=h.id;input.dataset.conversation=id;input.value=h.conversationDrafts?.[id] || '';}
function conversationRows(){const h=S.home(),state=S.ui.conversationHistory || {},rows=conversationList(h,state);return rows.length?rows.map(c=>`<article class="conversation-item ${c.id===S.conversation(h).id?'is-current':''}"><button class="conversation-open" data-ui="conversationOpen" data-id="${esc(c.id)}" ${c.id===S.conversation(h).id?'aria-current="true"':''}><b>${esc(c.title)}</b><span>${esc(c.preview)}</span><small>${c.messageCount} tin nhắn · ${esc(new Date(c.updatedAt).toLocaleDateString('vi-VN'))}${h.jobs.some(j=>j.application?.conversationId===c.id && j.state==='running')?' · Đang xử lý':''}</small></button><div class="conversation-actions"><button class="ghost small" data-ui="conversationRename" data-id="${esc(c.id)}" aria-label="Đổi tên ${esc(c.title)}">Đổi tên</button><button class="ghost small" data-ui="conversationArchive" data-id="${esc(c.id)}" data-archived="${!c.archived}" aria-label="${c.archived?'Khôi phục':'Lưu trữ'} ${esc(c.title)}">${c.archived?'Khôi phục':'Lưu trữ'}</button></div></article>`).join(''):`<p class="conversation-empty">${state.query?'Không tìm thấy hội thoại phù hợp.':state.archived?'Chưa có hội thoại được lưu trữ.':'Chưa có hội thoại. Bắt đầu một cuộc trò chuyện mới nhé.'}</p>`;}
function showConversationHistory(){const state=S.ui.conversationHistory ||= {query:'',archived:false};dialog(`<section class="conversation-history"><div class="conversation-heading"><div><h2>Các hội thoại</h2><p>${esc(homeLabel(S.home()))}</p></div><button class="ghost small" data-ui="close" aria-label="Đóng danh sách hội thoại">Đóng</button></div><p class="fine">Mỗi hội thoại có lịch sử riêng. Hồ sơ và quyết định của dự án được dùng chung.</p><div class="conversation-tools"><button class="primary" data-ui="conversationNew">+ Hội thoại mới</button><button class="ghost" data-ui="conversationArchived" aria-pressed="${state.archived}">${state.archived?'Đang xem lưu trữ':'Đã lưu trữ'}</button></div><label class="conversation-search">Tìm hội thoại<input id="conversation-search" type="search" placeholder="Tìm theo tên hoặc nội dung…" value="${esc(state.query)}" autocomplete="off"></label><div id="conversation-results" class="conversation-results">${conversationRows()}</div></section>`);}
function renderChat(force) {
  const h = S.home();
  const conversation=S.conversation(h),history=S.chat(h),chatKey=h.id+':'+conversation.id;
  const list = $('#chatlist');
  const changedHome = lastChatHome !== chatKey;
  if(changedHome)followChat=true;
  const nearBottom = followChat;
  const receivedNew = history.length > lastChatLen;
  if (!force && history.length === lastChatLen && !changedHome) return;
  lastChatLen = history.length; lastChatHome = chatKey;
  if(changedHome){restoreConversationDraft(h,conversation.id);}
  const msgs = history.length ? history : [{ role: 'ai', text: 'Bạn muốn trao đổi điều gì trong hội thoại này? Hồ sơ, tài liệu và quyết định đã lưu của dự án vẫn được dùng chung.', at: Date.now() }];
  // Ghi chú hệ thống liên tiếp (khách bấm trên màn hình) chỉ hiện dòng mới nhất, các dòng trước gom vào “thay đổi khác”.
  const out = [];
  for (const m of msgs) { const last = out.at(-1); if (m.role === 'note' && last?.role === 'note') { last.older = [...(last.older || []), last.text]; last.text = m.text; } else out.push({ ...m }); }
  const wanted = new Set();
  const auxiliary=(id,cls,html)=>{wanted.add(id);let node=[...list.children].find(el=>el.dataset.message===id);if(!node){node=document.createElement('section');node.dataset.message=id;list.append(node);}node.className=cls;if(html!=null && node._html!==html){updateWorkspace(node,html);node._html=html;}return node;};
  if (changedHome) list.replaceChildren();
  for (const m of out) {
    const id = m.id || 'welcome'; wanted.add(id);
    let node = [...list.children].find(el => el.dataset.message === id);
    if (!node) { node = document.createElement('div'); node.dataset.message = id; list.append(node); }
    const turn = h.turns?.find(t => t.id === m.turnId);
    const html = `<div class="bubble">${m.role === 'note' ? esc(m.text) : md(m.text)}${renderCards(m.cards, h)}${chatResultLink(m)}${turn?.patches.length && !turn.undone ? `<div class="chat-turn-actions"><button class="ghost small" data-ui="undoChatTurn" data-id="${esc(turn.id)}">Hoàn tác lượt này</button></div>` : ''}</div>`;
    node.className = `msg ${m.role}`;
    if (node._html !== html) { node.innerHTML = html; node._html = html; }
  }
  const progress = S.ui.agentProgress;
  for(const pending of (h.queuedChat || []).filter(q=>q.conversationId===conversation.id))auxiliary('queued-'+pending.id,'chat-card',`<b>Tin nhắn đã xếp hàng</b><p>${esc(pending.text)}</p><small>Trợ lý sẽ xử lý sau tác vụ hiện tại.</small><button class="ghost small" data-ui="cancelQueuedChat" data-id="${esc(pending.id)}">Bỏ tin đang chờ</button>`);
  for(const job of h.jobs.filter(j=>j.application?.conversationId===conversation.id && j.remoteId && ['running','error','interrupted'].includes(j.state)).slice(-3)) {
    auxiliary('job-'+job.id,'chat-card',`<div role="status"><b>${esc(job.state==='running'?job.label:'Tác vụ chưa hoàn tất')}</b><p>${esc(job.message || 'Bạn có thể tiếp tục chỉnh sửa trong khi hệ thống xử lý.')}</p></div>${job.state!=='running'?`<button class="small" data-ui="retryRemoteJob" data-id="${esc(job.id)}">Thử lại bước này</button>`:''}`);
  }
  if (typing && progress?.homeId === h.id && progress?.conversationId===conversation.id) {
    auxiliary('progress','msg ai',`<div class="bubble" role="status" aria-live="${progress.text?'off':'polite'}">${progress.text ? md(progress.text) : esc(progress.label || `${ASK} đang xử lý yêu cầu…`)}</div>`);
  }
  const conflict=S.ui.cloudConflict;
  if(conflict?.projectId === h.id) {
    const node=auxiliary('conflict','cloud-conflict',null);
    const label=field=>({'facts.areaApartment':'Diện tích căn hộ','facts.budgetHint':'Mức đầu tư','facts.stylePrimary':'Phong cách','facts.location':'Khu vực','facts.needs':'Nhu cầu','flows.budget':'Bảng dự trù','flows.boq.items':'Danh mục hạng mục','rooms':'Thông tin phòng','variants':'Phương án phòng','project':'Dự án'}[field] || (field.startsWith('facts.')?'Thông tin nhà':'Nội dung công cụ'));
    const value=(source,field)=>{const v=field==='project'?{name:source.facts.name?.value,messages:source.chat.length}:readPath(source,field.split('.'));return esc(String(typeof v==='object'?JSON.stringify(v?.value ?? v):v ?? 'Chưa có').slice(0,240));};
    auxiliary('conflict','cloud-conflict',`<p>Dự án thay đổi trên thiết bị khác. Chọn giá trị cần giữ. Hệ thống sẽ lưu bản sao để khôi phục.</p>${conflict.fields.map(field=>`<fieldset><legend>${esc(label(field))}</legend><button class="ghost small" data-ui="cloudField" data-field="${esc(field)}" data-remote="false" aria-pressed="${conflict.choices?.[field]===false}">Trên máy này · ${value(conflict.local,field)}</button><button class="ghost small" data-ui="cloudField" data-field="${esc(field)}" data-remote="true" aria-pressed="${conflict.choices?.[field]===true}">Đã đồng bộ · ${value(conflict.remote,field)}</button></fieldset>`).join('')}<button data-ui="cloudApply" ${conflict.fields.some(f=>!(f in (conflict.choices || {})))?'disabled':''}>Áp dụng lựa chọn</button><p><button class="ghost small" data-ui="cloudLocal">Giữ toàn bộ giá trị trên máy</button> <button class="ghost small" data-ui="cloudRemote">Dùng toàn bộ giá trị đã đồng bộ</button></p>`);
    list.append(node);
  }
  const preview=S.ui.sendPreview;
  if(preview?.homeId===h.id && preview.conversationId===conversation.id) {
    auxiliary('send-preview','cloud-conflict',`<b>Kiểm tra yêu cầu trước khi gửi</b><p>Người nhận ${preview.recipients.map(esc).join(', ')}</p><p>${esc(preview.data)}</p><p>${preview.items.map(i=>esc(i.name)).join(', ')}</p><p>Liên hệ ${esc(preview.contact.name || '')} · ${esc(preview.contact.phone || '')}</p>${preview.missing?`<p role="status">${esc(preview.missing)} Bản nháp chưa thể gửi.</p>`:''}<p>${esc(preview.consent)}</p><button data-ui="confirmAgentSend" data-id="${esc(preview.id)}" ${preview.sending || preview.missing?'disabled':''}>${preview.sending?'Đang gửi…':'Đồng ý và xác nhận gửi'}</button> <button data-ui="cancelAgentSend">Để sau</button>`);
  }
  if(S.ui.preferenceConflict)auxiliary('preference-conflict','cloud-conflict','<p>Sở thích cá nhân đã thay đổi trên thiết bị khác.</p><button data-ui="preferencesLocal">Dùng sở thích trên máy</button> <button data-ui="preferencesRemote">Dùng sở thích đã đồng bộ</button>');
  for (const node of [...list.children]) if (!wanted.has(node.dataset.message)) node.remove();
  let cursor=list.firstChild;for(const id of wanted){const node=[...list.children].find(n=>n.dataset.message===id);if(node!==cursor)list.insertBefore(node,cursor);cursor=node.nextSibling;}
  if (nearBottom || changedHome) { list.scrollTop = list.scrollHeight; $('#chatnew').hidden = true; }
  else if(receivedNew) $('#chatnew').hidden = false;
  $('#chatcontext').textContent = [homeLabel(h), h.rooms.find(r => r.id === h.workspace.roomId)?.name].filter(Boolean).join(' · ');
  $('#conversation-title').textContent=conversationTitle(h,conversation);
  hydrateFiles(list);
  renderQuick();
}
function quickCtx() {
  const h = S.home();
  const facts = Object.fromEntries(Object.entries(h.facts).map(([k, v]) => [k, v.value]));
  const status = Object.fromEntries(S.journey().map((m) => [m.id, m.status]));
  return { route: route(), facts, flows: h.flows, status, chatted: S.chat(h).some((m) => m.role === 'user') };
}
function renderQuick() {
  const last = S.chat().findLast(m => m.role === 'ai');
  const q = route().startsWith('pro') ? [] : last?.choices?.length?last.choices:S.chat().some(m=>m.role==='user')?[]:quickFor(quickCtx()).map(text=>({label:text,value:text}));
  const html=q.map((x) => `<button class="chip" data-ui="say" data-text="${esc(x.value)}">${esc(x.label)}</button>`).join('');if($('#quick')._html!==html){$('#quick').innerHTML=html;$('#quick')._html=html;}
  const sending=$('#composer button[type="submit"]');if(sending){sending.title=typing?'Gửi vào hàng chờ':'Gửi tin nhắn';sending.setAttribute('aria-label',sending.title);}
}

// Tên nhà trên thanh đầu: ngắn để không bị cắt trên điện thoại. Nhà cũ còn tên mặc định cũ thì hiện tên mới.
const homeLabel = (h) => { const n = h.facts.name?.value; return !n || n === 'Ngôi nhà của tôi' ? 'Nhà tôi' : n; };
let wsRoute = null, wsStep = null;
// Bước hiện tại trong một luồng (quiz phong cách, mặt bằng, bóc tách…): đổi bước thì cuộn về đầu để khách thấy câu hỏi mới.
const stepKey = (r) => { const fl = S.home()?.flows?.[r]; return fl && 'step' in fl ? `${r}:${fl.step}` : r; };
function renderWs() {
  const r = route(), ws = $('#ws');
  if (P.partner?.slug === 'flexfit' && /^(pro|admin|claim)(\/|$)/.test(r)) {
    location.replace('/flexfit/admin'); return;
  }
  if (P.partner?.slug === 'flexfit' && r === 'start') { location.hash = '/'; return; }
  // Module đang tắt (link cũ, trợ lý gợi ý nhầm) → mở module thay thế hợp lý (ưu tiên bước ra lead), không còn gì thì về trang chính.
  const base = r.split('/')[0];
  if (P.off(base)) { const alt = P.next(base); location.hash = '/' + (alt || ''); return; }
  if (P.noChat && r === 'welcome') { location.hash = '/'; return; }
  const sk = stepKey(r);
  const keepScroll = wsRoute === r && wsStep === sk ? ws.scrollTop : 0;
  wsStep = sk;
  if (wsRoute !== r) S.ui.briefFix = null;
  const activeElement=document.activeElement, active=activeElement?.id;
  const selection=activeElement?.selectionStart==null?null:[activeElement.selectionStart,activeElement.selectionEnd];
  document.body.classList.toggle('pro-mode', r.startsWith('pro') || r.startsWith('admin'));
  // Pro / quản trị / nhận hồ sơ không có khung chat: trên điện thoại luôn hiện tab nội dung (trước đây có thể bị trống).
  if (/^(pro|admin|claim)/.test(r) && S.ui.mobileTab !== 'ws') { S.ui.mobileTab = 'ws'; document.body.dataset.tab = 'ws'; }
  let html;
  if (r.startsWith('pro')) html = Pro.render(r);
  else if (r === 'admin' || r.startsWith('admin/')) html = Admin.render(r);
  else if (r.startsWith('claim/')) html = Claim.render(r.slice(6));
  else if (r === 'combo' || r.startsWith('combo/')) html = Combo.render(r);
  else if (r === 'tryon/compose') html = '<section class="canvas jc-host" aria-label="Phối nội thất"></section>';
  else if (FLOW_VIEWS[r]) html = shell(r, FLOW_VIEWS[r].render(S.home()));
  else if (DIRS[r]) html = directoryView(r, DIRS[r]);
  else if (r === 'materials') { S.ui.tryTab = 'products'; html = shell('tryon', Tryon.render(S.home())); }
  else if (r === 'rooms') html = Rooms.render(S.home());
  else if (r === 'brief') html = directoryView('experts', DIRS.experts);
  else if (r === 'home') html = Home.renderKnown();
  else if (r === 'requests') html = Boq.renderRequests(S.home());
  else if (r === 'start') html = Home.renderStart();
  else if (r.startsWith('partner/')) html = Pro.renderPublic(r.split('/')[1]);
  else if (r.startsWith('help/')) html = `<div class="ws-head"><div><a class="back-home" href="#/">← Trang chính</a></div></div>${Help.render(r.slice(5))}`;
  else if (r === 'metrics') html = Home.renderMetrics();
  else html = Home.renderEntry();
  if (ws._html !== html) {
    if(wsRoute===r && !/^(pro|admin|claim)/.test(r))updateWorkspace(ws,html);
    else ws.innerHTML = html;
    ws._html = html;
  }
  if(S.ui.loadError) ws.insertAdjacentHTML('afterbegin',`<p role="alert">Không ghi đè dữ liệu cũ: ${esc(S.ui.loadError)}</p>`);
  ws.scrollTop = keepScroll;
  wsRoute = r;
  if (active) { const el = document.getElementById(active);if(el && el!==activeElement){el.focus({preventScroll:true});if(selection && el.setSelectionRange)try{el.setSelectionRange(...selection);}catch{}} }
  FLOW_VIEWS[r]?.mount?.(ws);
  if (r === 'tryon/compose') Tryon.mountComposer(ws);
  mountFlexfitWorks(ws);
  // Kết quả vừa xuất hiện phía dưới màn hình điện thoại → cuộn tới để khách thấy ngay.
  // scrollAny: cuộn cả trên máy tính (vd. "Tự chọn đơn vị" → xuống danh bạ chuyên gia).
  if (S.ui.scrollTo) { const t = ws.querySelector(S.ui.scrollTo), any = S.ui.scrollAny; S.ui.scrollTo = null; S.ui.scrollAny = false; if (t && (any || window.matchMedia('(max-width: 820px)').matches)) ws.scrollTo({ top: ws.scrollTop + t.getBoundingClientRect().top - ws.getBoundingClientRect().top - 8 }); }
  if (r.startsWith('pro')) Pro.mount?.(ws);
  if (r.startsWith('admin')) Admin.mount?.(ws);
  if (r === 'combo' || r.startsWith('combo/')) Combo.mount?.(ws, r);
  hydrateFiles(ws);
  syncFlexfitCta(ws, r);
}

// Check the mounted view because a flow can gain a consultation button without changing routes.
function syncFlexfitCta(ws, r) {
  const bar = $('#flexfit-mobile-cta');
  if (!bar) return;
  // The home menu keeps its shortcut. The full-screen welcome survey stays separate.
  if (!r || r === 'entry') {
    bar.hidden = P.partner?.slug !== 'flexfit' || !!ws.querySelector('.ff-chat');
    return;
  }
  bar.hidden = P.partner?.slug !== 'flexfit' || /^(pro|admin|claim|portal|experts|brief)(\/|$)/.test(r) || r === 'tryon/compose'
    || Array.from(ws.querySelectorAll('button[data-a="ctaPro"], button[data-a="openFlow"], button[data-ui="flexfitNeeds"], a.cb-sub-cta[href="#/experts"]'))
      .some(el => {
        if (el.disabled || !el.getClientRects().length) return false;
        if (el.dataset.a !== 'openFlow') return true;
        try { return JSON.parse(el.dataset.args || '{}').flow === 'experts'; }
        catch { return false; }
      });
}
const DIRS = Object.fromEntries(MILESTONES.filter((m) => m.directory).map((m) => [m.flow, m]));
// Ở bước Tìm người làm: tải bản tóm tắt nhu cầu để gửi KTS và nhắc phần còn thiếu, ngay lúc khách sắp liên hệ.
// Diện tích / số người / nhu cầu: điền ngay tại đây, không bắt quay lại bước cũ.
// Mục đã hiện thì giữ nguyên đến khi rời trang (chọn nhu cầu đầu tiên không làm cả khối biến mất).
// Phong cách, Bố trí nhà cần cả một bước (chọn ảnh / mặt bằng) nên vẫn là nút chuyển bước.
// Chỉ hỏi phần khách CHƯA từng khai: đã tải mặt bằng (dù chưa phân tích) thì không nhắc "Bố trí nhà" nữa — file mặt bằng tự gửi kèm cho KTS.
const INLINE_FIX = { 'Diện tích căn hộ': 'area', 'Số người ở': 'members', 'Nhu cầu ưu tiên': 'needs', 'Bố trí nhà': 'plan' };
const AREA_PICK = [45, 60, 75, 90, 110, 140];
// Một khối hỏi thông tin duy nhất, đặt trên 3 lựa chọn: khu vực (bắt buộc) + ngân sách + phần tóm tắt còn thiếu.
function briefBar() {
  const h = S.home(), c = Brief.compose(h), e = h.flows.experts, content = Brief.hasContent(c);
  const keep = (S.ui.briefFix ||= new Set());
  if (!e.confirmed && Experts.needsBudget(h)) keep.add('budget');
  if (content) c.missing.forEach((m) => INLINE_FIX[m.label] && !(m.label === 'Bố trí nhà' && hasPlan(h)) && keep.add(INLINE_FIX[m.label]));
  const jumps = content ? c.missing.filter((m) => !INLINE_FIX[m.label]) : [];
  const placeNeutral = P.partner?.slug === 'flexfit' && !Experts.locGuess(h) ? ' flexfit-place-neutral' : '';
  // Chưa có gì để tóm tắt: JEGA chọn giúp vẫn cần phong cách để xếp hạng → giữ nút Phong cách.
  if (!content && Experts.expertsPicked(e) && e.mode === 'jega' && !Experts.homeLead(h).style) jumps.push({ label: 'Phong cách', flow: 'style' });
  const ns = h.facts.needs?.value || [];
  const parts = [];
  // Tỉnh/thành đã khai → chỉ một dòng nhỏ, không bọc khối màu. Đã chọn cách kết nối → các câu hỏi phụ (ngân sách, diện tích…) cũng thôi hiện.
  const place = e.confirmed || P.partner?.slug === 'flexfit' ? '' : Experts.placeBox(h);
  if (Experts.expertsPicked(e) || e.confirmed) return Experts.placeDone(h) ? place : place && `<div class="space-banner brief-fix ask-box${placeNeutral}">${place}</div>`;
  const mini = Experts.placeDone(h) && !place.includes('place-box');
  if (place && !mini) parts.push(place);
  if (keep.has('budget')) parts.push(Experts.budgetRow(h));
  if (keep.has('area')) parts.push(`<div class="fix-row"><b>Nhà rộng khoảng?</b><div class="chips">${AREA_PICK.map((v, i) => { const on = h.facts.areaApartment?.value === v; return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-a="setFact" data-args="${attr({ key: 'areaApartment', value: v, label: 'diện tích' })}">${i === 0 ? 'Dưới 50' : i === AREA_PICK.length - 1 ? 'Trên 120' : `~${v}`} m²</button>`; }).join('')}</div></div>`);
  if (keep.has('members')) parts.push(`<div class="fix-row"><b>Nhà mấy người?</b><div class="row"><label>Người lớn ${Home.factInput('adults')}</label><label>Trẻ em ${Home.factInput('children')}</label></div></div>`);
  if (keep.has('needs')) parts.push(`<div class="fix-row"><b>Bạn cần gì?</b><div class="needtiles">${NEED_TAGS.map((n) => `<button class="needtile ${ns.includes(n) ? 'on' : ''}" data-a="toggleNeed" data-args="${attr({ tag: n })}" aria-pressed="${ns.includes(n)}">${NEED_PHOTOS[n] ? img(px(NEED_PHOTOS[n], 400), '') : '<i class="needph" aria-hidden="true"></i>'}<span>${esc(n)}</span></button>`).join('')}</div></div>`);
  if (keep.has('plan')) parts.push(`<div class="fix-row" data-pick><b>Có mặt bằng nhà?</b>${hasPlan(h) ? `<span class="tag ok">✓ ${esc(h.flows.space.source?.name || 'Đã nhận')}</span>` : Space.planPick('small')}</div>`);
  if (jumps.length) parts.push(`<div class="fix-row jumps">${jumps.map((m) => btn(esc(m.label) + ' →', 'openFlow', { flow: m.flow }, 'tiny')).join(' ')}</div>`);
  return `${mini ? place : ''}${parts.length ? `<div class="space-banner brief-fix ask-box${placeNeutral}">${parts.join('')}</div>` : ''}`;
}
// Nút về trang chính trên đầu mỗi màn (logo JEGA ở góc trái nhiều khách không nhận ra là nút).
const homeLink = `<a class="back-home" href="#/" aria-label="Về trang chính">← Trang chính</a>`;
function directoryView(r, m) {
  const brief = r === 'experts' && Brief.briefFor();
  const title = r === 'experts' && P.partner?.slug === 'flexfit' ? 'Gửi nhu cầu cho Flexfit' : m.label;
  return `<div class="ws-head">
    <div>${homeLink}<h1>${esc(title)}</h1></div>
    <div class="ws-tools">${brief ? btn('Tải tóm tắt', 'briefDownload', {}, 'ghost small') : ''}</div></div>
    ${r === 'experts' ? `${briefBar()}${Experts.renderChoice()}` : ''}
    ${r !== 'experts' ? `<section class="canvas" aria-label="${esc(m.label)}">${Dir.renderMaterials()}</section>`
      : Experts.showDirectory() ? `<section class="canvas" aria-label="${esc(m.label)}">${Dir.renderExperts()}</section>` : ''}`;
}
function shell(r, body) {
  const f = FLOWS.find((x) => x.id === r);
  const job = S.home().jobs?.filter(j=>j.kind===r).at(-1);
  const preview = r === 'render' && renderPreview(job);
  const t = job && job.state==='running' ? {state:'running',label:job.label} : job && ['error','interrupted','stale'].includes(job.state) ? {state:'error',msg:job.message,retry:r} : null;
  const m = MILESTONES.find((x) => x.flow === r && x.id !== 'needs') || MILESTONES.find((x) => x.flow === r);
  const st = S.journey().find((x) => x.id === m.id);
  return `<div class="ws-head">
    <div>${homeLink}<h1>${esc(f.title)}</h1></div>
    <div class="ws-tools">
      ${st.status === 'stale' ? `<span class="tag warn">Cần cập nhật</span>` : st.status === 'done' ? `<span class="tag ok">✓ Đã lưu</span>` : ''}
      <button class="ghost small" data-a="undo" ${S.canUndo() ? '' : 'disabled'} title="Hoàn tác thay đổi gần nhất" aria-label="Hoàn tác">${icon('undo')}</button>
      <button class="ghost small hide-m" data-ui="expand" title="${S.ui.chatCollapsed ? 'Hiện trò chuyện' : 'Mở rộng vùng làm việc'}" aria-label="${S.ui.chatCollapsed ? 'Hiện trò chuyện' : 'Mở rộng vùng làm việc'}">${icon('expand')}</button>
    </div></div>
    ${t ? `<div class="taskbar ${t.state}">${t.state === 'running' ? `<span class="spin"></span>${esc(t.label)}` : `⚠ ${esc(t.msg)} ${r === 'render' && job.remoteId && job.state !== 'stale'
      ? `<button class="small" data-ui="retryRemoteJob" data-id="${esc(job.id)}">${preview ? 'Thử lại phần phòng' : 'Thử lại'}</button>`
      : btn('Thử lại', r === 'render' ? 'renderGenerate' : t.retry === 'space' ? 'spaceAnalyze' : 'boqGenerate', {}, 'small')}`}</div>` : ''}
    ${preview ? `<div class="card"><b>Ảnh cắt mái đã lưu</b><button class="render-view zoomable" type="button"><img src="${esc(preview)}" alt="Ảnh cắt mái" style="max-height:60dvh;object-fit:contain"></button></div>` : ''}
    <section class="canvas" aria-label="Không gian làm việc">${body}</section>`;
}

function renderToast() {
  const el = $('#toast');
  if (!S.ui.toast) return;
  el.textContent = S.ui.toast; el.classList.add('on');
  S.ui.toast = null;
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 3200);
}
let previousChatLayout;
function renderTabs() {
  if (route() === 'tryon/compose') {
    if (previousChatLayout === undefined) {
      previousChatLayout = !!S.ui.chatCollapsed;
      if (matchMedia('(min-width: 821px)').matches) S.ui.chatCollapsed = true;
    }
  } else if (previousChatLayout !== undefined) {
    S.ui.chatCollapsed = previousChatLayout;
    previousChatLayout = undefined;
  }
  if (P.noChat) { S.ui.mobileTab = 'ws'; S.ui.chatCollapsed = true; S.ui.unseen = 0; }
  const r = route(), work = !['', 'entry', 'home'].includes(r);
  const item = (label, glyph, active, action, badge = '') => `<button type="button" class="${active ? 'on' : ''}" data-ui="${action}" ${action === 'tab' ? 'data-tab="chat"' : ''} ${active ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span>${badge}</button>`;
  $('#mtabs').innerHTML = `${item('Trang chủ', 'home', S.ui.mobileTab === 'ws' && (!r || r === 'entry'), 'mobileHome')}
    ${P.noChat ? '' : item('Trò chuyện', 'chat', S.ui.mobileTab === 'chat', 'tab')}
    ${item('Đang làm', 'space', S.ui.mobileTab === 'ws' && work, 'mobileWork', S.ui.unseen ? `<b>${S.ui.unseen}</b>` : '')}
    ${item('Hồ sơ', 'user', S.ui.mobileTab === 'ws' && r === 'home', 'mobileProfile')}`;
  document.body.dataset.tab = S.ui.mobileTab;
  document.body.classList.toggle('chat-collapsed', S.ui.chatCollapsed);
}

let portalDraw = null;   // trang quản trị đối tác: mọi lần vẽ lại đi qua bootPortal (không có khung chat, hồ sơ nhà…)
function renderAll(why) {
  if (portalDraw) return portalDraw();
  if (why === 'agent') { const undo=$('#ws [data-a="undo"]');if(undo)undo.disabled=!S.canUndo();renderChat(true); return; }
  if (why === 'chat') { renderChat(true); return; }
  if (why === 'save') { renderTop(); return; }
  renderTop(); renderJourney(); renderTabs(); renderWs(); renderChat(why === 'all'); renderQuick(); renderToast(); renderWait(); renderWelcome();
}
// Màn chào 4 tính năng nổi bật (lần đầu vào trang chủ) phủ lên toàn bộ app cho tới khi khách chọn.
// Background refreshes may redraw Home while someone is typing their first message.
const portalMarkup = new WeakMap();
function renderPortal(container, html) {
  const field = container.querySelector('jega-home-question');
  if (field && !S.ui.loadError && portalMarkup.get(container) === html) return;
  portalMarkup.set(container, html);
  const focused = field?.contains(document.activeElement) ? document.activeElement : null;
  const selection = focused?.tagName === 'TEXTAREA' ? [focused.selectionStart, focused.selectionEnd] : null;
  container.innerHTML = html;
  const replacement = container.querySelector('jega-home-question');
  if (!field || !replacement || field.dataset.home !== replacement.dataset.home || field.dataset.label !== replacement.dataset.label) return;
  replacement.replaceWith(field);
  focused?.focus({preventScroll:true});
  if (selection) focused.setSelectionRange(...selection);
}
function renderWelcome(force) {
  const el = $('#welcome'), on = Welcome.showWelcome(route());
  document.body.classList.toggle('welcoming', on);
  for (const selector of ['#top', '.shell', '#mtabs', '#journey', '.chat-launcher']) $(selector).inert = on;
  if (on && (force || !el.childElementCount)) renderPortal(el, Welcome.renderWelcome());
  else if (!on && el.childElementCount) el.innerHTML = '';
}
// Popup chờ AI: chỉ cho 3 việc chạy lâu (đọc mặt bằng, tạo ảnh 3D, AI bóc tách hồ sơ).
function renderWait() {
  const run = (S.home().jobs || []).filter((j) => j.state === 'running');
  // Tác vụ nền (remoteId) vẫn giữ popup tới khi xong — trước đây bị ẩn ngay khi tạo tác vụ nên popup chỉ lóe lên rồi tắt.
  const renderJob = run.find(j => j.kind === 'render');
  paintWait(Render.isBusy() || run.some((j) => j.kind === 'render') ? 'render' : S.ui.e3dBusy ? 'estimate3d' : run.some((j) => j.kind === 'space') ? 'space' : run.some((j) => j.kind === 'boq' && (j.remoteId || /^AI/.test(j.label))) ? 'boq' : null, renderJob?.label || (S.ui.e3dBusy ? S.ui.e3dProgress : ''), renderPreview(renderJob));
}

// ---------- Copilot ----------
let typing = false;
async function sendHomeQuestion(form, {files,setError}) {
  const input = form.elements.message;
  const text = input.value.trim();
  if (typing) {
    S.ui.toast = `${ASK} đang trả lời. Bạn đợi một chút rồi gửi nhé.`;
    renderToast();
    return;
  }
  if (!text && !files.length) return;
  const home = S.home();
  let documents = [];
  if (files.length) {
    try {
      // Keep successful uploads if navigation fails and the same draft is retried.
      const saved = form.savedUploads ??= new WeakMap();
      const pending = files.filter(file => !saved.has(file));
      if (pending.length) {
        const {ok,errs} = await addFiles(pending,null,undefined,home);
        if (errs.length) { setError(errs.join(' ')); return; }
        pending.forEach((file,i) => saved.set(file,ok[i]));
      }
      documents = files.map(file => saved.get(file));
    } catch {
      setError('Chưa lưu được tệp. Bạn kiểm tra dung lượng trống rồi gửi lại nhé.');
      return;
    }
    if (S.home().id !== home.id || !form.isConnected) return;
  }
  const passage = enterThroughDoor();
  if (passage) await passage.covered;
  if (!form.isConnected || S.home().id !== home.id) {
    passage?.close();
    return;
  }
  S.ui.chatCollapsed = false;
  S.ui.mobileTab = 'chat';
  S.ui.unseen = 0;
  try {
    if (!S.db.path) await run('pickPath', {path:'skip'});
    else if (route() === 'welcome') location.hash = '/';
    if (Welcome.showWelcome(route())) location.hash = '/rooms';
  } catch {
    passage?.close();
    setError('Chưa mở được không gian làm việc. Bạn nhấn Gửi để thử lại nhé.');
    return;
  }
  form.reset();
  // say() writes the message synchronously, then lets the existing copilot choose the workspace.
  const originRoute = route(), homeId = S.home().id;
  const mobile = matchMedia('(max-width:820px)').matches;
  const reply = say(text, documents).then(() => {
    if (mobile && route() !== originRoute && S.home().id === homeId && !$('#dlg').open && S.ui.mobileTab === 'chat') {
      S.ui.mobileTab = 'ws';
      S.ui.unseen = 0;
      renderTabs();
    }
  });
  if (passage) await passage.finished;
  if (!$('#dlg').open) {
    const destination = mobile ? (S.ui.mobileTab === 'ws' ? '#ws' : '#chatlist') : '#chatinput';
    $(destination).focus({preventScroll:true});
  }
  await reply;
}
async function say(text, documents) {
  if(typing){const value=String(text || '').trim();if(value || documents?.length){const h=S.home();(h.queuedChat ||= []).push({id:S.uid('queued'),conversationId:S.conversation(h).id,text:value,documents});S.touch('chat',h);}return;}
  try{return await performSay(text,documents);}finally{typing=false;delete S.ui.agentProgress;S.refresh('chat');drainQueuedChat();}
}
let queueScheduled=false;
function drainQueuedChat(){const h=S.home(),id=S.conversation(h).id;const index=(h.queuedChat || []).findIndex(q=>q.conversationId===id);if(typing || queueScheduled || index<0 || h.jobs.some(j=>j.state==='running' && j.application?.conversationId===id))return;queueScheduled=true;queueMicrotask(()=>{queueScheduled=false;if(typing || S.home().id!==h.id || S.conversation(h).id!==id)return;const [next]=h.queuedChat.splice(index,1);S.touch('chat',h);say(next.text,next.documents);});}
async function performSay(text, documents) {
  const fromWelcome = documents !== undefined;
  documents ??= [];
  text = text.trim(); if ((!text && !documents.length) || typing) return;
  const message = [text, ...documents.map(doc => '📎 ' + doc.name)].filter(Boolean).join('\n');
  S.pushChat({ role: 'user', text:message, ...(documents.length ? {resultRoute:'home', cards:documentCards(documents)} : {}) });
  if (!text) {
    S.pushChat({role:'ai',text:'Mình đã lưu tệp vào hồ sơ nhà. Bạn muốn dùng tệp này để làm gì?'});
    return;
  }
  typing = true; const conversationId=S.conversation().id;S.ui.agentProgress = { homeId: S.home().id,conversationId, label: 'Đã nhận yêu cầu. Trợ lý đang kiểm tra dữ liệu…' }; renderChat(true);
  const h = S.home(), r = route();
  const originFocus = hashOf(h.workspace);
  const stillHere = () => S.home().id===h.id && S.conversation(h).id===conversationId && hashOf(h.workspace)===originFocus;
  const write = msg => S.pushChat({...msg,conversationId},h);
  const mobileNotice = (changed) => { if (changed && window.matchMedia('(max-width: 820px)').matches && S.ui.mobileTab === 'chat') { S.ui.unseen++; renderTabs(); } };
  if (AI.ai.mode === 'unknown') await AI.probe();
  if (!Net.net.checked) await Net.refreshMe();
  if(S.home().id!==h.id || S.conversation(h).id!==conversationId){write({role:'ai',text:'Bạn đã chuyển dự án hoặc hội thoại. Lượt này được dừng trước khi sửa dữ liệu.'});return;}
  if (AI.ai.mode === 'ai') {
    try {
      const out = await AI.turn(message, r, update => { S.ui.agentProgress = {homeId:h.id,conversationId,...update}; S.refresh('agent'); });
      // Tool logs remain in changelog; one natural reply per turn.
      typing = false;
      write({ role: 'ai', text: out.text || 'Đã xử lý yêu cầu.', turnId: out.turnId, cards:[...resultCards(h,out.turnId).filter(c=>!out.cards?.some(p=>p.type===c.type)),...(out.cards || [])],choices:out.choices,question:out.question, ...(out.suggestedRoute ? { resultRoute: out.suggestedRoute, suggestedRoute: true } : out.notes.length || route() !== r ? { resultRoute: route() } : {}) });
      mobileNotice(out.notes.length > 0);
      return;
    } catch (e) {
      if (S.home().id!==h.id || e.code==='context_changed') { typing=false; write({role:'ai',text:'Bạn đã chuyển nội dung đang làm. Mình dừng thao tác của lượt này để tránh sửa sai đối tượng.'}); return; }
      if(!['config','auth',404].includes(e.code)){typing=false;write({role:'ai',text:e.notes?.length?'Một phần đã cập nhật. '+e.message+' Các thay đổi đã làm được giữ để bạn tiếp tục.':e.message,cards:resultCards(h,h.turns?.at(-1)?.id),turnId:h.turns?.at(-1)?.id});return;}
      if (['config', 'auth', 404].includes(e.code)) { AI.ai.mode = 'rules'; renderChatHead(); write({ role: 'note', text: 'Trợ lý AI đang bận — mình trả lời ở chế độ cơ bản.' }); }
      else write({ role: 'note', text: `${e.message} Mình trả lời bằng chế độ cơ bản.` });
      // Đã có thao tác áp dụng dở thì không chạy lại bằng luật để tránh làm hai lần.
      if (e.notes?.length) { typing = false; write({ role: 'ai', text: 'Mình đã cập nhật một phần trong công cụ. Bạn xem lại nhé.' }); return; }
    }
  } else await new Promise((res) => setTimeout(res, 450));
  if(!stillHere()){typing=false;write({role:'ai',text:'Đã đổi ngữ cảnh, lượt này được dừng trước khi sửa dữ liệu.'});return;}
  const next = S.journey().find((m) => ['todo', 'doing', 'stale'].includes(m.status));
  const res = interpret(fromWelcome ? Welcome.routingText(text) : text, { route: FLOW_VIEWS[r] ? r : 'start', next, hasRoom: !!tryRoom(), needs: h.facts.needs?.value || [], scopes: h.flows.budget.scopes });
  const msgs = [], facts = [];
  if (res.special === 'changes') msgs.push(changesText());
  if (res.special === 'explain') msgs.push(explainText(r));
  for (const x of res.actions) {
    const out = await run(x.a, x.args || {}, 'chat');
    // Gộp các thông tin nhà vừa ghi thành một câu xác nhận.
    if (x.a === 'setFact') { if (out?.msg) facts.push(`${x.args.label} ${Array.isArray(x.args.value) ? x.args.value.join(', ') : x.args.value}`); }
    else if (out?.msg) msgs.push(out.msg);
  }
  if (facts.length) msgs.unshift(`Đã ghi nhớ: ${facts.join(' · ')}.`);
  typing = false;
  write({ role: 'ai', text: [res.reply, ...msgs].filter(Boolean).join('\n\n') || 'Đã xong.', ...(res.suggestedRoute ? {resultRoute:res.suggestedRoute} : route() !== r ? { resultRoute: route() } : {}) });
  mobileNotice(res.actions.length > 0);
}
function renderChatHead() {
  const el = $('#chatmode'); if (!el) return;
  el.innerHTML = '';
}
function changesText() {
  const c = S.home().changelog.slice(-6).reverse();
  if (!c.length) return 'Chưa có thay đổi nào.';
  return 'Thay đổi gần đây:\n' + c.map((x) => `• ${when(x.at)} — ${x.label}${x.target ? ` (${x.target})` : ''} · qua ${x.via === 'chat' ? 'chat' : 'thao tác'}`).join('\n');
}
function explainText(r) {
  const h = S.home();
  if (r === 'budget') { const b = budgetCompute(h.facts, h.flows.budget); return `Đây là ước tính sơ bộ theo giá tham khảo (${b.source.asOf}), chưa phải báo giá.\nChưa gồm: ${b.excluded.join(', ')}.`; }
  if (r === 'space') { const a = spaceResult(h); return (a.ai ? 'AI đọc mặt bằng và nhu cầu của bạn:\n' : 'Gợi ý theo nhu cầu bạn chọn:\n') + a.issues.slice(0, 3).map((i) => `• ${i.title}: ${i.detail}`).join('\n') + '\nTrợ lý không đề xuất phá tường.'; }
  if (r === 'style') { const p = stylePortrait(h.flows.style.answers, h.facts, h.flows.style.overrides); return p ? `Bạn hợp ${p.primary} vì: ${p.reasons.join('; ')}.` : 'Bạn trả lời thêm 1–2 câu nhé.'; }
  if (r === 'render') return 'Flexfit dựng ảnh phối cảnh từ phong cách và bố trí bạn đã chọn. Ảnh để hình dung, không dùng để đo đạc hay tính giá.';
  if (r === 'tryon') return 'Bấm “Thử vào không gian” ở sản phẩm, chọn ảnh phòng, khoanh vùng rồi bấm “Tạo ảnh”. Ảnh chỉ để hình dung. Ưng mẫu nào thì bấm “Nhận báo giá”.';
  if (r === 'boq') return 'Trợ lý đọc bản vẽ và liệt kê những thứ cần làm. Số lượng có thể sai — bạn sửa lại nhé. Giá chỉ hiện khi nhà cung cấp gửi báo giá.';
  return 'Bạn muốn hỏi phần nào: bố trí, phong cách, chi phí hay báo giá?';
}

// ---------- Hộp thoại ----------
export function dialog(html) { const d = $('#dlg'); d.innerHTML = `<div class="dlg-in">${html}</div>`; if (!d.open) d.showModal(); hydrateFiles(d); }
export function closeDialog() { $('#dlg').close(); }

const UI = {
  toggleTheme(el) {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const label = `Chuyển sang giao diện ${dark ? 'sáng' : 'tối'}`;
    el.textContent = dark ? '☀' : '☾';
    el.setAttribute('aria-label', label);
    el.title = label;
    el.setAttribute('aria-pressed', String(dark));
  },
  flexfitNeeds() { S.ui.mobileTab = 'ws'; return run('openFlow', { flow: 'experts' }, 'button'); },
  conversationHistory(){S.ui.conversationHistory={query:'',archived:false};showConversationHistory();},
  conversationNew(){saveConversationDraft();S.newConversation();if($('#dlg').open)closeDialog();S.ui.chatCollapsed=false;S.ui.mobileTab='chat';renderAll('all');$('#chatinput').focus({preventScroll:true});},
  conversationOpen(el){saveConversationDraft();const c=S.home().conversations?.[el.dataset.id];if(!c)return;if(c.archived)S.archiveConversation(c.id,false);S.switchConversation(c.id);closeDialog();S.ui.mobileTab='chat';renderAll('all');$('#chatinput').focus({preventScroll:true});},
  conversationArchived(){S.ui.conversationHistory.archived=!S.ui.conversationHistory.archived;showConversationHistory();},
  conversationArchive(el){saveConversationDraft();S.archiveConversation(el.dataset.id,el.dataset.archived==='true');showConversationHistory();},
  conversationRename(el){const c=S.home().conversations?.[el.dataset.id];if(c)dialog(`<h2>Đổi tên hội thoại</h2><form data-form="conversationRename"><input name="id" type="hidden" value="${esc(c.id)}"><label>Tên hội thoại<input name="title" value="${esc(conversationTitle(S.home(),c))}" required maxlength="120" autocomplete="off"></label><div class="row"><button class="primary">Lưu tên</button><button type="button" class="ghost" data-ui="conversationBack">Quay lại</button></div></form>`);},
  conversationBack(){showConversationHistory();},
  async openChatFile(el){const doc=S.home().docs.find(d=>d.id===el.dataset.id);if(!doc)return;const url=await fileUrl(doc.id);if(!url){S.pushChat({role:'ai',text:'Tệp chưa tải về đầy đủ. Chờ đồng bộ rồi mở lại nhé.'});return;}const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';if(!doc.type.startsWith('image/') && doc.type!=='application/pdf')link.download=doc.name;link.click();},
  cancelQueuedChat(el){const h=S.home();h.queuedChat=(h.queuedChat || []).filter(item=>item.id!==el.dataset.id);S.touch('chat',h);},
  cloudField(el) { Cloud.chooseConflictField(el.dataset.field,el.dataset.remote==='true'); },
  cloudApply() { return Cloud.resolveConflict(null); },
  async retryRemoteJob(el) {
    const h = S.home(), render = h.jobs.find(j => j.id === el.dataset.id)?.kind === 'render';
    if (render) S.ui.renderMsg = null;
    try { await retryJob(el.dataset.id,h); }
    catch(e) {
      if (render) S.ui.renderMsg = e.message;
      S.pushChat({role:'ai',text:e.message},h);
    }
  },
  preferencesLocal() {Cloud.resolvePreferences(false);},
  preferencesRemote() {Cloud.resolvePreferences(true);},
  viewRecovered(el) {const r=S.home().recoveredResults?.find(r=>r.jobId===el.dataset.id);if(r)dialog(`<h2>Kết quả từ đầu vào trước</h2><p>${esc(r.output.summary || '')}</p>${r.kind==='space'?(r.output.options || []).map(o=>`<p><b>${esc(o.name)}</b> ${esc(o.summary || '')}</p>`).join(''):(r.output.items || []).map(i=>`<p>${esc(i.desc || i.name || '')} · ${esc(i.qty ?? 'Chưa xác định')} ${esc(i.unit || '')}</p>`).join('')}<button data-ui="close">Đóng</button>`);},
  confirmAgentSend(el) {confirmSend(el.dataset.id);},
  cancelAgentSend() {S.ui.sendPreview=null;S.refresh('agent');},
  openChatResult(el) { const variant=S.home().variants.find(v=>v.id===el.dataset.variant);if(variant){S.home().workspace={roomId:variant.roomId,variantId:variant.id,objectId:null};S.ui.scrollTo='.variant-images';S.ui.scrollAny=true;} if(!['','entry','home'].includes(el.dataset.route))S.home().lastFlow=el.dataset.route;S.ui.mobileTab='ws';location.hash='/'+el.dataset.route;S.touch(); },
  cloudLocal() { Cloud.resolveConflict(false); },
  cloudRemote() { Cloud.resolveConflict(true); },
  preferenceRemove(el) { S.db.personalPreferences=(S.db.personalPreferences || []).filter(p=>p.id!==el.dataset.id);S.touch(); },
  preferenceEdit(el) { const p=S.db.personalPreferences?.find(p=>p.id===el.dataset.id);if(p)dialog(`<h2>Sở thích cá nhân</h2><form data-form="preferenceSave"><input type="hidden" name="id" value="${esc(p.id)}"><textarea name="text" required maxlength="1500">${esc(p.text)}</textarea><button class="primary">Lưu</button></form>`); },
  chatLatest() { const list = $('#chatlist'); followChat=true; list.scrollTop = list.scrollHeight; $('#chatnew').hidden = true; },
  undoChatTurn(el) { const out = S.undoTurn(el.dataset.id); S.ui.toast = out.skipped ? 'Đã hoàn tác phần phù hợp, giữ các chỉnh sửa mới hơn.' : 'Đã hoàn tác thao tác của trợ lý.'; renderAll('all'); },
  mobileHome() { S.ui.mobileTab = 'ws'; S.ui.unseen = 0; if (route()) location.hash = '/'; renderTabs(); },
  mobileWork() { S.ui.mobileTab = 'ws'; S.ui.unseen = 0; const target = !['','entry','home'].includes(route())?route():S.home().lastFlow || 'start'; if (route() !== target) location.hash = '/' + target; renderTabs(); },
  mobileProfile() { S.ui.mobileTab = 'ws'; S.ui.unseen = 0; if (route() !== 'home') location.hash = '/home'; renderTabs(); },
  chatFiles() {
    S.ui.scrollTo = '#home-documents';
    S.ui.scrollAny = true;
    S.ui.mobileTab = 'ws';
    if (route() === 'home') renderAll();
    else location.hash = '/home';
  },
  journey() { S.ui.journeyOpen = !S.ui.journeyOpen; renderTop(); renderJourney(); },
  expand() { S.ui.chatCollapsed = !S.ui.chatCollapsed; if(!S.ui.chatCollapsed)S.ui.mobileTab='chat'; renderAll(); if(!S.ui.chatCollapsed)$('#chatinput').focus({preventScroll:true}); },
  collapse() { S.ui.chatCollapsed = true; renderAll(); },
  tab(el) { S.ui.mobileTab = el.dataset.tab; if (S.ui.mobileTab === 'ws') S.ui.unseen = 0; renderTabs(); },
  say(el) { say(el.dataset.text); if (window.matchMedia('(max-width: 820px)').matches) { S.ui.mobileTab = 'chat'; renderTabs(); } },
  close() { closeDialog(); },
  zoom(el) { const i = el.querySelector('img'); if (i?.src) dialog(`<img class="zoomimg" src="${esc(i.src)}" alt="Mặt bằng"><button class="primary" data-ui="close">Đóng</button>`); },
  retrysave() { S.persist(); },
  homes() { dialog(Home.homesDialog()); },
  account() { Gate.clear(); dialog(Home.accountDialog()); },
  async portalLogout() {
    if (!Portal.cfg) return;
    await Net.logout();
    location.reload();
  },
  gate() { dialog(Home.gateDialog()); },
  partners(el) { dialog(Home.partnersDialog(JSON.parse(el.dataset.q || '{}'))); },
  top3(el) { dialog(Home.top3Dialog(el.dataset.type)); },
  browse() { document.querySelector('.canvas .dir')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },

  async expert(el) {
    const id = el.dataset.id;
    if (el.dataset.work) return openGallery(el.dataset.work, 'Công trình thực tế Flexfit', el);
    if (!Dir.expertById(id)?.cardOnly) return dialog(Dir.expertDialog(id));
    dialog('<p role="status">Đang tải công trình…</p>');
    const pending = $('#dlg').firstElementChild;
    try {
      const response = await fetch('/api/experts/' + encodeURIComponent(id));
      if (!response.ok) throw Error();
      const detail = await response.json();
      if (pending.isConnected && $('#dlg').open) dialog(Dir.expertDetail({ ...detail, location: detail.province || '' }));
    } catch {
      if (pending.isConnected && $('#dlg').open) dialog('<p>Chưa tải được hồ sơ. Vui lòng mở lại.</p>');
    }
  },
  consult(el) {
    const id = el.dataset.id, phone = knownPhone();
    if (phone && S.F('location')) {
      closeDialog();
      return run('consult', { id, phone, consent: 'on' });
    }
    dialog(Home.consultDialog(id));
  },
  boqInfo(el) { dialog(Boq.infoDialog(el.dataset.id)); },
  async boqQuote(el) {
    if (el.disabled) return;
    const ids = el.dataset.ids, phone = knownPhone();
    if (!phone) {
      if (!Gate.needLogin('quote', () => UI.boqQuote(el))) dialog(Boq.quoteDialog(ids.split(',')));
      return;
    }
    const send = () => run('boqSend', { ids, phone, consent: 'on', deadline: Boq.quoteDeadline(), marketing: S.db.account.marketing });
    if (!await Gate.needLoginWithPhone('quote', send, phone)) return send();
  },
  boqRegion(el) { if (!Gate.needLogin('boq', () => UI.boqRegion(el))) dialog(Boq.regionDialog(el?.dataset?.doc)); },
  async boqRegionGo() { const p = Boq.regionGo(); dialog(Boq.regionDialog()); await p; if ($('#dlg').open && $('#dlg .rgn-stage')) dialog(Boq.regionDialog()); },
  focusChat() { S.ui.mobileTab='chat'; renderTabs(); $('#chatinput').focus(); },
  attach() { $('#chatfile').click(); },
  tryOpen(el) { if ($('#dlg').open) closeDialog(); Tryon.openTryon(el.dataset.id); },
  // Báo giá đúng mẫu (white-label Flexfit gửi về Flexfit; bản chung gửi NCC của mẫu).
  quoteProduct(el) { const p = Dir.productById(el.dataset.id); if (!p) return; if ($('#dlg').open) closeDialog(); Tryon.quoteProduct(p); },
  // Báo giá chung gửi thẳng một NCC (thẻ NCC khi lọc sản phẩm theo NCC).
  quoteSupplier(el) { Tryon.quoteProduct({ id: 'ncc-' + el.dataset.key, name: 'Báo giá sản phẩm ' + el.dataset.name, supplier: el.dataset.name, supplierKey: el.dataset.key }); },
  // Chi tiết sản phẩm catalog: mở ngay với thông tin trên thẻ, nạp xong thông số thì vẽ lại (nếu khách vẫn đang xem mẫu đó).
  async product(el) {
    const id = el.dataset.id, html = Dir.productDialog(id); if (!html) return;
    dialog(html); $('#dlg').dataset.product = id;
    if (await Dir.loadProductDetail(id) && $('#dlg').open && $('#dlg').dataset.product === id) dialog(Dir.productDialog(id));
  },
  async share(el) { const html = await Share.share(el); if (html) dialog(html); },
  async shareDossier(el) { const html = await Share.shareDossier(el); if (S.ui.journeyOpen) { S.ui.journeyOpen = false; renderJourney(); renderTop(); } if (html) dialog(html); },
  shareNative() { Share.native(); },
  shareCopy(el) { Share.copy(el); },
  shareFb(el) { window.open(el.href, '_blank', 'noopener,width=640,height=560'); Share.opened('facebook'); },
  shareOpen(el) { window.open(el.href, '_blank', 'noopener'); Share.opened('open'); },
  pick(el) { el.closest('[data-pick]')?.querySelector('input[type=file]')?.click(); },
};

// ---------- Ủy quyền sự kiện: mọi nút/biểu mẫu đi qua run() ----------
// Hold to preview. A short tap still selects the feeling.
document.addEventListener('pointerdown', (e) => {
  const image = e.target.closest?.('.feeling-option img');
  if (!image || !e.isPrimary || e.button !== 0) return;
  const controller = new AbortController();
  const options = { signal: controller.signal, capture: true };
  const hold = setTimeout(() => {
    cancel();
    if (!image.isConnected) return;
    const card = image.closest('button');
    const guard = new AbortController();
    card.addEventListener('click', click => {
      click.preventDefault();
      click.stopPropagation();
      guard.abort();
    }, {capture:true, signal:guard.signal});
    window.addEventListener('pointerdown', () => guard.abort(), {capture:true, once:true, signal:guard.signal});
    window.addEventListener('keydown', () => guard.abort(), {capture:true, once:true, signal:guard.signal});
    openGallery(image.src, card.innerText);
  }, 550);
  function cancel() {
    clearTimeout(hold);
    controller.abort();
  }
  document.addEventListener('pointermove', p => {
    if (Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) > 10) cancel();
  }, options);
  for (const event of ['pointerup', 'pointercancel', 'pointerdown', 'scroll', 'blur'])
    window.addEventListener(event, cancel, options);
});
document.addEventListener('contextmenu', e => {
  if (e.target.closest?.('.feeling-option img')) e.preventDefault();
});
document.addEventListener('click', async (e) => {
  const u = e.target.closest('[data-ui]');
  if (u && UI[u.dataset.ui]) { e.preventDefault(); UI[u.dataset.ui](u); return; }
  const el = e.target.closest('[data-a]');
  if (!el || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.disabled) return;
  e.preventDefault();
  const args = el.dataset.args ? JSON.parse(el.dataset.args) : {};
  // Ô “Mặt bằng” ở màn chào hứa “Tải mặt bằng”: mở hộp chọn tệp ngay trong cú bấm (trình duyệt chỉ cho mở khi đang bấm),
  // đồng thời mở luồng mặt bằng phía sau — khách bấm Hủy thì vẫn thấy thư viện mặt bằng có sẵn.
  if (el.dataset.a === 'pickPath' && args.path === 'space') $('#wk-plan-file')?.click();
  S.ui.fromDialog = !!el.closest('dialog');
  if (S.ui.fromDialog && !el.dataset.keep) closeDialog();
  await run(el.dataset.a, args, 'button');
  reopen();
});
// Khách vừa gõ một ô rồi bấm ngay vào ảnh/nút: trình duyệt bắn 'change' (rời ô) lúc nhấn chuột xuống → màn hình vẽ lại
// giữa lúc nhấn và thả → cú click rơi vào phần tử mới và bị mất (phải bấm lần hai). Khi chuột đang nhấn, hoãn việc lưu ô
// tới ngay sau cú click để click luôn ăn ở lần đầu.
let pressing = false, deferred = [];
const flushDeferred = () => { pressing = false; const q = deferred; deferred = []; setTimeout(() => q.forEach((f) => f()), 0); };
document.addEventListener('pointerdown', () => { pressing = true; }, true);
document.addEventListener('pointerup', flushDeferred, true);
document.addEventListener('pointercancel', flushDeferred, true);
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'chatfile') return chatAttach(el);
  if (!el.dataset.a) return;
  if (pressing && el.type !== 'file' && el.type !== 'checkbox' && el.tagName !== 'SELECT') { const args0 = el.dataset.args, v0 = el.value; deferred.push(() => onChange(el, args0, v0)); return; }
  return onChange(el, el.dataset.args, el.value);
});
async function onChange(el, rawArgs, value) {
  const args = rawArgs ? JSON.parse(rawArgs) : {};
  if (el.type === 'file') { args.files = [...el.files]; el.value = ''; }
  else if (el.type === 'checkbox') args.value = el.checked;
  else args.value = el.type === 'number' ? (value === '' ? '' : Number(value)) : value;
  if (args.factValue) { args.value = args.value === '' ? null : args.value; }
  await run(el.dataset.a, args.fact ? { key: args.fact, value: args.value === '' ? null : args.value, label: args.label } : args, 'button');
}
// Báo lỗi biểu mẫu bằng tiếng Việt (trình duyệt mặc định có thể hiện tiếng Anh): ưu tiên data-msg của từng ô.
document.addEventListener('invalid', (e) => {
  const el = e.target; if (!el.setCustomValidity) return;
  const v = el.validity;
  el.setCustomValidity(el.dataset.msg || (el.type === 'checkbox' ? 'Bạn tick ô này để tiếp tục nhé.' : v.valueMissing ? 'Bạn điền ô này nhé.' : v.patternMismatch || v.typeMismatch ? 'Chưa đúng định dạng, bạn kiểm tra lại nhé.' : v.rangeUnderflow || v.rangeOverflow ? 'Số chưa hợp lệ, bạn kiểm tra lại nhé.' : 'Bạn kiểm tra lại ô này nhé.'));
}, true);
['input', 'change'].forEach((t) => document.addEventListener(t, (e) => { if (e.target.setCustomValidity) e.target.setCustomValidity(''); }, true));
// Trước mỗi lần gửi: xóa thông báo cũ để ô đã sửa (kể cả do trình duyệt tự điền) không bị chặn nhầm.
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b?.form && b.type === 'submit') [...b.form.elements].forEach((x) => x.setCustomValidity?.('')); }, true);
// Ô có data-live: chạy hành động khi đang gõ (chờ 250 ms), không phải đợi Enter.
let liveT = null;
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.form?.dataset.form === 'styleDob' && ['d', 'm'].includes(el.name) && !e.isComposing && !e.inputType?.startsWith('delete')) {
    const max = el.name === 'd' ? 31 : 12;
    if (/^\d{1,2}$/.test(el.value) && +el.value > 0 && +el.value <= max && (el.value.length === 2 || +el.value * 10 > max)) {
      const next = el.form.elements.namedItem(el.name === 'd' ? 'm' : 'y');
      next.focus();
      next.select();
    }
  }
  if (!el.dataset?.a || !('live' in el.dataset)) return;
  clearTimeout(liveT);
  liveT = setTimeout(() => run(el.dataset.a, { ...(el.dataset.args ? JSON.parse(el.dataset.args) : {}), value: el.value }, 'button'), 250);
});
let sendingHomeQuestion = false;
document.addEventListener('jega-home-send', async e => {
  if (sendingHomeQuestion || !e.target.closest('#welcome')) return;
  sendingHomeQuestion = true;
  const form = e.target;
  form.inert = true;
  try { await sendHomeQuestion(form,e.detail); }
  finally { form.inert = false; sendingHomeQuestion = false; }
});
function checkFollowUp(event) {
  const f = event.target.form;
  if (event.type === 'change' && event.target.matches?.('.ff-file input[type=file]')) {
    f.querySelector('.ff-filename').textContent = event.target.files[0]?.name || 'Chưa chọn tệp';
  }
  if (f?.dataset.form !== 'expertsConfirm' || !f.elements.followUp) return;
  const { note, attachment, consent } = f.elements;
  f.querySelector('button[type="submit"]').disabled = !consent.checked || !(note.value.trim() || attachment.files[0]?.size);
}
document.addEventListener('input', checkFollowUp);
document.addEventListener('change', checkFollowUp);
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const data = {};
  // Ô chọn nhiều tệp (multiple) → mảng tệp; mọi ô khác giữ như Object.fromEntries (giá trị cuối).
  for (const [k, v] of new FormData(f)) data[k] = v instanceof File && data[k] instanceof File && v.size ? [data[k], v] : v instanceof File && Array.isArray(data[k]) ? (v.size ? [...data[k], v] : data[k]) : v;
  for (const k of Object.keys(data)) if (data[k] === '') delete data[k];
  if (f.dataset.form === 'expertsConfirm' && f.elements.location) data.location = f.elements.location.value;
  if (Portal.cfg && f.dataset.form === 'portalAdminLogin') {
    const r = await Net.adminLogin(data.username, data.password);
    if (!r.ok) { Portal.PO.loginError = Net.msgOf(r, 'Đăng nhập chưa thành công.'); portalDraw?.(); }
    else Portal.PO.loginError = '';
    return;
  }
  if(f.dataset.form === 'preferenceSave') {const p=S.db.personalPreferences?.find(p=>p.id===data.id);if(p && data.text)p.text=String(data.text).slice(0,1500);S.touch();closeDialog();return;}
  if(f.dataset.form === 'conversationRename'){if(S.renameConversation(data.id,data.title))showConversationHistory();return;}
  S.ui.fromDialog = !!f.closest('dialog');
  if (S.ui.fromDialog) closeDialog();
  if (f.dataset.form === 'expertsConfirm') {
    if (f.dataset.sending) return;
    f.dataset.sending = '1';
    try { await run(f.dataset.form, data, 'button'); }
    finally { delete f.dataset.sending; }
  } else await run(f.dataset.form, data, 'button');
  reopen();
});

// Thao tác nhiều bước trong hộp thoại (đăng nhập): mở lại đúng hộp thoại sau khi chạy xong.
function reopen() { const k = S.ui.reopen; S.ui.reopen = null; S.ui.fromDialog = false; if (k && UI[k]) UI[k](); }

async function chatAttach(el) {

  const files = [...el.files]; el.value = '';

  if (!files.length) return;
  // Chat chỉ nhận ảnh/PDF; bảng tính (Excel/CSV) làm lệch luồng AI phía sau nên không nhận ở đây.
  const sheets = files.filter((f) => !/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type));
  if (sheets.length) { S.pushChat({ role: 'ai', text: `Chưa nhận ${sheets.map((f) => f.name).join(', ')} — chat chỉ nhận ảnh hoặc PDF.` }); files.splice(0, files.length, ...files.filter((f) => !sheets.includes(f))); if (!files.length) return; }

  const r = route(), h = S.home(),conversationId=S.conversation().id;

  const added=await addFiles(files,['space','render'].includes(r)?'plan':'photo',undefined,h);
  if(r==='boq')h.flows.boq.docIds=[...new Set([...(h.flows.boq.docIds || []),...added.ok.map(d=>d.id)])];
  else if(['space','render'].includes(r) && added.ok[0])h.flows.space.source={type:'upload',docId:added.ok[0].id,name:added.ok[0].name};
  else for(const doc of added.ok.filter(d=>d.type.startsWith('image/')))h.references.push({id:S.uid('ref'),docId:doc.id,roomId:h.workspace.roomId,like:'',dislike:'',at:Date.now()});
  S.touch('state',h);
  if(added.ok.length) S.pushChat({role:'user',conversationId,text:'Đã đính kèm tệp',cards:documentCards(added.ok),resultRoute:'home'},h);
  S.pushChat({role:'ai',conversationId,text:`Đã lưu ${added.ok.length} tệp vào dự án. ${added.errs.join(' ')} Bạn muốn trợ lý thực hiện điều gì với các tệp này?`,resultRoute:'home'},h);

}



// ---------- Khởi động ----------
// Trang quản trị đối tác /<slug>/admin (server chèn #portal-config): chỉ thanh trên + nội dung quản trị, không có app của khách.
function bootPortal() {
  const c = Portal.cfg;
  document.body.classList.add('pro-mode', 'portal-page');
  document.body.innerHTML = `<header id="top" class="top"></header><main id="ws" class="ws po-page" tabindex="-1"></main><div id="toast" class="toast" role="status"></div><dialog id="dlg"></dialog>`;
  $('#dlg').addEventListener('click', (e) => { if (e.target.id === 'dlg') closeDialog(); });
  const top = () => { $('#top').innerHTML = `<a class="po-brand" href="${Portal.adminUrl(c.slug)}">${c.slug === "flexfit" ? `<img class="po-logo" src="/assets/brand/logo-ngang-mau.svg" alt="Flexfit Living">` : c.logo ? `<img class="po-logo" src="${esc(c.logo)}" alt="">` : ''}<b>${esc(c.name)}</b><span class="crumb">Quản trị</span></a>
    <div class="grow"></div>${Net.loggedIn() ? `<span class="fine hide-m">${esc(Net.net.me.username || Net.net.me.email || Net.net.me.phone || '')}</span>` : ''}
    ${themeToggleButton()}
    ${Net.loggedIn() ? '<button class="small ghost" data-ui="portalLogout">Đăng xuất</button>' : ''}`; };
  let frame;
  const draw = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (Net.loggedIn() && $('#dlg').open && $('#dlg .gate')) closeDialog();
      top();
      const ws = $('#ws'), html = Portal.page(route()), act = document.activeElement, id = act?.id;
      const sel = act?.selectionStart == null ? null : [act.selectionStart, act.selectionEnd];
      if (ws._html !== html) { ws.innerHTML = html; ws._html = html; hydrateFiles(ws); }
      if (id) { const el = document.getElementById(id); if (el && el !== act) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch {} } }
      renderToast();
    });
  };
  portalDraw = draw;
  window.addEventListener('storage', e => { if (e.key === 'ff.admin.event') location.reload(); });
  S.on(draw); Net.onNet(draw);
  window.addEventListener('hashchange', () => { $('#ws').scrollTop = 0; draw(); });
  draw();
  Net.refreshMe().then(draw);
}

function boot() {
  if (Portal.cfg) return bootPortal();
  document.body.innerHTML = `
  <header id="top" class="top"></header>
  <div class="shell">
    <main id="ws" class="ws" tabindex="-1"></main>
    <div class="chat-resize" role="separator" aria-label="Độ rộng trò chuyện" aria-orientation="vertical" aria-valuemin="340" aria-valuemax="560" aria-valuenow="400" tabindex="0"></div>
    <aside id="chatpanel" class="chat" aria-label="${esc(BOT)}">
      <div class="chat-head"><div><b>${esc(BOT)}</b> <span id="chatmode"></span><small id="chatcontext"></small></div><button class="ghost small hide-m" data-ui="collapse" title="Ẩn trò chuyện" aria-label="Ẩn trò chuyện">⇥</button></div>
      <div class="chat-conversation-bar"><button class="ghost conversation-current" data-ui="conversationHistory" title="Mở danh sách hội thoại" aria-label="Mở danh sách hội thoại"><span aria-hidden="true">☷</span><span id="conversation-title">Hội thoại mới</span><span aria-hidden="true">⌄</span></button><button class="ghost small" data-ui="conversationNew" aria-label="Tạo hội thoại mới" title="Tạo hội thoại mới">＋ Mới</button></div>
      <div id="chatlist" class="chatlist" aria-live="polite" tabindex="-1"></div>
      <button id="chatnew" class="ghost small" data-ui="chatLatest" hidden>Có tin nhắn mới ↓</button>
      <div id="quick" class="quick"></div>
      <form id="composer" class="composer">
        <button type="button" class="ghost icon" data-ui="attach" title="Gửi ảnh hoặc bản vẽ" aria-label="Gửi ảnh hoặc bản vẽ">${icon('attach')}</button>
        <input type="file" id="chatfile" hidden multiple accept="image/jpeg,image/png,image/webp,application/pdf">
        <input id="chatinput" aria-label="Tin nhắn cho ${esc(ASK)}" autocomplete="off" placeholder="Hỏi ${esc(ASK)} về ngôi nhà của bạn…">
        <button class="primary" type="submit" aria-label="Gửi tin nhắn" title="Gửi tin nhắn">↑</button>
      </form>
    </aside>
  </div>
  <button class="chat-launcher" data-ui="expand" aria-label="Mở trò chuyện với Flexfit" aria-controls="chatpanel" title="Trò chuyện với Flexfit">${icon('chat')}</button>
  <nav id="mtabs" class="mtabs"></nav>
  <div id="flexfit-mobile-cta" class="flexfit-mobile-cta" hidden>
    <button type="button" data-ui="flexfitNeeds" aria-label="Gửi nhu cầu cho Flexfit">
      <span><b>Gửi nhu cầu cho Flexfit</b><small>Để Flexfit tư vấn phù hợp với bạn</small></span>
      <span class="flexfit-mobile-cta-arrow" aria-hidden="true">→</span>
    </button>
  </div>
  <section id="journey" class="journey" aria-label="Hồ sơ nhà"></section>
  <div id="toast" class="toast" role="status"></div>
  <section id="welcome" class="welcome"></section>
  <dialog id="dlg"></dialog>
  <input type="file" id="wk-plan-file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" data-a="spaceUpload">`;
  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#chatinput'); const v = i.value; i.value = '';saveConversationDraft(); say(v); });
  $('#chatinput').addEventListener('input',saveConversationDraft);
  document.addEventListener('input',e=>{if(e.target.id!=='conversation-search')return;S.ui.conversationHistory.query=e.target.value;$('#conversation-results').innerHTML=conversationRows();});
  const resize = $('.chat-resize');
  const setChatWidth = width => {
    const value = Math.max(340, Math.min(560, window.innerWidth - 400, width));
    document.documentElement.style.setProperty('--chat-width', `${value}px`);
    resize.setAttribute('aria-valuenow', value);
    try { localStorage.setItem('jega.chat.width', value); } catch {}
  };
  try { setChatWidth(Number(localStorage.getItem('jega.chat.width')) || 400); } catch {}
  resize.addEventListener('pointerdown', event => { resize.setPointerCapture(event.pointerId); });
  resize.addEventListener('pointermove', event => { if (resize.hasPointerCapture(event.pointerId)) setChatWidth(window.innerWidth - event.clientX); });
  resize.addEventListener('keydown', event => { if (!['ArrowLeft','ArrowRight'].includes(event.key)) return; event.preventDefault(); setChatWidth(Number(resize.getAttribute('aria-valuenow')) + (event.key === 'ArrowLeft' ? 20 : -20)); });
  $('#dlg').addEventListener('click', (e) => { if (e.target.id === 'dlg') closeDialog(); });
  // Khách bấm “Để sau” (hoặc Esc / bấm ra ngoài) ở hộp đăng nhập khi tạo ảnh 3D → hiện ảnh tham khảo thay vì không có gì xảy ra.
  // Chờ một nhịp: hộp có thể đóng rồi mở lại ngay (chuyển sang bước nhập mã) — khi đó vẫn đang mở, không tính là bỏ.
  $('#dlg').addEventListener('close', () => setTimeout(() => {
    if ($('#dlg').open || Net.loggedIn() || S.ui.gate?.kind !== 'render') return;
    Gate.clear(); run('renderPreview', {}, 'button');
  }, 0));
  let renderFrame;
  S.on(why=> {
    drainQueuedChat();
    if(['save','agent','chat'].includes(why)){renderAll(why);return;}
    cancelAnimationFrame(renderFrame);
    renderFrame=requestAnimationFrame(()=>renderAll('all'));
  });
  Cloud.startCloudSync();
  const chatScroll=$('#chatlist');
  chatScroll.addEventListener('wheel',()=>{followChat=false;},{passive:true});
  chatScroll.addEventListener('touchmove',()=>{followChat=false;},{passive:true});
  chatScroll.addEventListener('pointerdown',e=>{if(e.clientX>=chatScroll.getBoundingClientRect().right-16)followChat=false;});
  chatScroll.addEventListener('keydown',e=>{if(['ArrowUp','PageUp','Home'].includes(e.key))followChat=false;});
  chatScroll.addEventListener('scroll',()=>{if(chatScroll.scrollHeight-chatScroll.scrollTop-chatScroll.clientHeight<40){followChat=true;$('#chatnew').hidden=true;}});
  chatScroll.addEventListener('load',()=>{if(followChat)chatScroll.scrollTop=chatScroll.scrollHeight;},true);
  // Dữ liệu tải nền (danh bạ, thư viện mặt bằng, lead mẫu) vừa về → vẽ lại màn đang mở.
  addEventListener('jega:data', () => renderAll());
  Gate.setOpener(() => UI.gate());
  window.addEventListener('hashchange', () => { S.ui.journeyOpen = false; if (Net.net.me && LIVE.includes(route())) Sync.pull(); if (window.matchMedia('(max-width: 820px)').matches && !typing) S.ui.mobileTab = 'ws'; renderAll(); });
  if (window.matchMedia('(max-width: 820px)').matches) S.ui.mobileTab = 'ws';
  // Đối tác tắt trợ lý AI: bỏ màn chào như khách bấm “Vào ứng dụng” (cùng luật mở tính năng khi chưa đăng nhập).
  if (P.noChat && !S.db.path) { S.db.path = 'skip'; S.persist(); }
  renderAll('all');
  // Admin đổi công tắc module giữa phiên (partner.js đã dựng lại FLOWS/MILESTONES) → vẽ lại; đang đứng ở module vừa tắt thì renderWs tự chuyển hướng.
  P.onModulesChange(() => renderAll('all'));
  Tryon.restoreToolRoute();
  S.track('visit', route() || 'entry');
  renderChatHead();
  AI.probe().then(renderChatHead);
  // Tài khoản & đồng bộ: kiểm tra phiên, gửi phần còn treo, kéo trạng thái; định kỳ 60 giây khi đang ở màn có yêu cầu.
  // Đã đăng nhập (ở hộp này hay tab khác) mà hộp “lưu hồ sơ” còn mở → đóng, để khách không gửi mã lần nữa.
  Net.onNet(() => {
    if (Net.loggedIn()) Home.syncAccountFromMe(Net.net.me);
    else if (Net.net.available && S.db.account.ownerId) Home.clearAccountContact(); // mất mạng thoáng qua (status 0) không được xóa dữ liệu trên máy
    if (Net.loggedIn() && $('#dlg').open && $('#dlg .gate')) closeDialog();
    renderTop(); renderJourney(); renderWelcome(true);
    if (!route() || route() === 'rooms') renderWs();
    if (route().startsWith('pro') || route().startsWith('admin') || route().startsWith('claim')) renderWs();
  });
  window.addEventListener('storage', (e) => { if (e.key === 'jega.auth.event' && Net.net.available) void Net.refreshMe(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Net.net.available) void Net.refreshMe(); });
  Net.refreshMe().then(async () => {
    if (!Net.net.available) return;
    // Quay lại từ Zalo mà trang đã tải lại → mở lại hộp nhập mã; ảnh 3D / mặt bằng thì đăng nhập xong tự chạy tiếp.
    googleReturn();
    Gate.restorePending({ render: () => run('renderGenerate', {}, 'button'), space: () => run('spaceAnalyze', {}, 'button') });
    await Sync.flush(S.home(), { quiet: true }); await Sync.pull();
    resumeJobs();
  });
  setInterval(() => { if (Net.net.me && LIVE.includes(route())) Sync.pull(); }, 60e3);
}
// Quay về từ Google (?glogin=ok|fail|expired|cancel|disabled|off): báo kết quả rồi bỏ tham số khỏi địa chỉ.
const G_MSG = { ok: 'Đã đăng nhập bằng Google.', fail: 'Chưa đăng nhập được bằng Google, bạn thử lại nhé.', expired: 'Phiên đăng nhập Google đã hết hạn, bạn bấm lại nhé.', disabled: 'Tài khoản này đang bị khóa. Vui lòng liên hệ Flexfit để được hỗ trợ.', off: 'Đăng nhập Google chưa được bật.' };
function googleReturn() {
  const u = new URL(location.href), g = u.searchParams.get('glogin');
  if (!g) return;
  u.searchParams.delete('glogin');
  history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  if (G_MSG[g]) { S.ui.toast = G_MSG[g]; renderToast(); }
}
const LIVE = ['experts', 'boq', 'requests', 'brief'];
boot();
export { say, route, A, allPartners, appliedArea };







