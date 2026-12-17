import * as S from './store.js';
import {projectDecisions} from './project-context.js';
import { A, run, addFiles, go, spaceFile } from './actions.js';
import { needLogin } from './gate.js';
import { CATALOG, PRODUCTS } from './data.js';
import { getBlob, putFile, validate, toDataUrl } from './files.js';
import { net } from './api.js';
import { launchJob, registerJobResult, saveJobImages, applyJobChange } from './remote-jobs.js';
import { download } from './ui.js';
import { roomBasis, roomSelected, variantLines, variantStale } from './project-model.js';
import { adapterFor, executeAdapter } from './tool-adapters.js';
export const room = (h=S.home()) => h.rooms.find(r=>r.id===h.workspace.roomId) || h.rooms[0] || null;
export const variant = (h=S.home()) => h.variants.find(v=>v.id===h.workspace.variantId && v.roomId===room(h)?.id) || roomSelected(h,room(h));
export const catalog = [...PRODUCTS,...CATALOG.filter(c=>!PRODUCTS.some(p=>p.sku===c.sku))];
function makeVariant(h,r,props={},focus=true) {
 const v={ id:S.uid('variant'), roomId:r.id, label:'Phương án '+(h.variants.filter(v=>v.roomId===r.id).length+1), at:Date.now(),
  parentId:variant(h)?.id||null, products:[], imageDocId:null, origin:'brief',
  basis:roomBasis(h,r), brief:{ needs:r.needs, keep:r.keep, avoid:r.avoid, facts:structuredClone(h.facts), style:S.chosen('style',h)?.data||null, space:S.chosen('space',h)?.data||null }, ...props };
 h.variants.push(v); if(focus && S.home().id===h.id && h.workspace.roomId===r.id) h.workspace.variantId=v.id;
 return v;
}
registerJobResult('edit',async(h,job,output)=> {
  const images=await saveJobImages(h,job,output), input=job.application;
  const existing=h.variants.find(v=>v.remoteJobId === job.id);
  if(existing){job.resultId=existing.id;return;}
  const target=h.rooms.find(r=>r.id===input.roomId);
  if(!target)throw new Error('Phòng đã được xóa. Ảnh vẫn được giữ trong tài liệu dự án.');
  const result=applyJobChange(h,job,'Lưu ảnh phương án',()=>makeVariant(h,target,{imageDocId:images[0].docId,origin:'tool',parentId:input.variantId,basis:input.basis,
    brief:input.brief,products:input.products,remoteJobId:job.id,imageProductMismatch:!!input.products?.length},false));
  job.resultId=result.id;
  if(variantStale(h,result)){job.message='Ảnh đã lưu theo brief trước khi bạn chỉnh sửa. Mở kết quả để xem riêng.';return {stale:true};}
});
A.roomCreate=({name='Phòng khách'},via)=>{
 name=String(name).trim().slice(0,80); if(!name) return {msg:'Nhập tên phòng.'};
 S.mutate('Thêm phòng',{via,target:name},h=>{const r={id:S.uid('room'),name,needs:'',keep:'',avoid:'',selectedVariantId:null};h.rooms.push(r);h.workspace={roomId:r.id,variantId:null,objectId:null};});go('rooms'); return {msg:'Đã thêm '+name+'.'};
};
A.roomSelect=({id,value})=>{const h=S.home(),r=h.rooms.find(r=>r.id===(id||value));if(r){h.workspace={roomId:r.id,variantId:r.selectedVariantId,objectId:null};S.touch();}return {};};
A.roomField=({field,value},via)=>{if(!['needs','keep','avoid'].includes(field)||!room())return {};S.mutate('Cập nhật nhu cầu phòng',{via,target:room().name},()=>{room()[field]=String(value||'').slice(0,2000);});return {};};
A.referenceUpload=async({files})=>{const h=S.home(),r=room(h);const {ok,errs}=await addFiles(files,'photo',undefined,h);for(const d of ok)h.references.push({id:S.uid('ref'),docId:d.id,roomId:r?.id||null,like:'',dislike:'',at:Date.now()});S.touch('state',h);return {msg:`Đã lưu ${ok.length} ảnh/tệp tham khảo. Ghi điều thích và không thích để Flexfit hiểu đúng.${errs.join(' ')}`};};
A.referenceField=({id,field,value})=>{if(!['like','dislike','roomId'].includes(field))return {};const ref=S.home().references.find(r=>r.id===id);if(ref)S.mutate('Ghi chú ảnh tham khảo',{target:id},()=>ref[field]=String(value||'').slice(0,1500));return {};};
A.variantCreate=(_,via)=>{const h=S.home(),r=room();if(!r)return {msg:'Thêm một phòng trước nhé.'};S.mutate('Tạo brief phương án',{via,target:r.name},()=>makeVariant(h,r));return {msg:'Đã tạo brief phương án từ bố trí, phong cách và nhu cầu hiện có. Chưa có ảnh render; bạn có thể nhập ảnh từ tool ngoài.'};};
A.variantView=({id,value})=>{const v=S.home().variants.find(v=>v.id===(id||value));if(v){S.home().workspace.roomId=v.roomId;S.home().workspace.variantId=v.id;S.touch();}return {};};
A.variantChoose=({id},via)=>{const h=S.home(),v=h.variants.find(v=>v.id===id),r=h.rooms.find(r=>r.id===v?.roomId);if(!r)return {};S.mutate('Chọn phương án phòng',{via,target:r.name},()=>{r.selectedVariantId=v.id;h.workspace.variantId=v.id;});S.track('choose','rooms');return {msg:'Đã chọn '+v.label+' cho '+r.name+'. Bản tóm tắt gửi Flexfit sẽ dùng bản này.'};};
A.resultChoose=({kind,id,value})=>{if(!['style','space','budget'].includes(kind))return {};S.mutate('Chọn kết quả cho brief',{target:kind},h=>{if(id||value)S.chooseResult(kind,id||value,h);else delete h.selectedResults[kind];});return {msg:'Đã chọn phiên bản cho brief.'};};
A.variantImage=async({files})=>{
 const h=S.home(),r=room(h),base=variant(h),f=files?.[0];if(!r||!f)return {msg:'Chọn phòng và ảnh kết quả.'};
 const error=validate(f);if(error||!f.type.startsWith('image/'))return {msg:error||'Chỉ nhận ảnh JPG/PNG/WEBP.'};
 const basis=roomBasis(h,r),parent=base?.id||null,products=structuredClone(base?.products||[]),brief=structuredClone(base?.brief||{needs:r.needs,keep:r.keep,avoid:r.avoid,facts:h.facts}),rid=r.id;
 const {ok}=await addFiles([f],'perspective',undefined,h);
 if(!ok.length)return {msg:'Không lưu được ảnh; đầu vào vẫn được giữ.'};
 const target=h.rooms.find(r=>r.id===rid);if(!target)return {msg:'Phòng không còn tồn tại.'};
 S.mutate('Nhập ảnh phương án',{target:target.name,homeId:h.id},()=>makeVariant(h,target,{imageDocId:ok[0].id,origin:'imported',parentId:parent,products,basis,brief},h.workspace.variantId===parent));
 S.track('value','rooms',{home:h.id});return {msg:'Đã lưu ảnh nhập từ công cụ ngoài thành phiên bản mới. Ảnh chưa được xác minh kích thước/SKU.'};
};
A.variantProduct=({sku,choice,qty,variant:variantId=''},via)=>{
 if(choice)[sku,variantId='']=choice.split('|');
 const h=S.home(),r=room(h),v=variant(h),p=[...catalog,...(h.catalogProducts || [])].find(p=>p.sku===sku);if(!r||!v||!p?.real)return {ok:false,msg:'Chọn phương án và SKU thật.'};
 const q=qty===''||qty==null?null:Number(qty);if(q!=null&&(!Number.isFinite(q)||q<=0))return {ok:false,msg:'Số lượng phải lớn hơn 0 hoặc để trống.'};
 const pv=p.variants?.find(x=>x.id===variantId);if(variantId&&!pv)return {ok:false,msg:'Biến thể không có trong catalog.'};
 const products=v.products.filter(x=>!(x.sku===sku&&x.variant===variantId)).concat({sku,variant:variantId,variantLabel:pv?.label||'',qty:q,price:p.price??null,...(sku.startsWith('db:')?{product:structuredClone(p)}:{})});
 S.mutate('Chọn sản phẩm cho phương án',{via,target:r.name},()=>makeVariant(h,r,{parentId:v.id,imageDocId:v.imageDocId,origin:v.origin,products,basis:v.basis,brief:structuredClone(v.brief),imageProductMismatch:true}));
 return {msg:'Đã tạo bản lựa chọn sản phẩm mới. Bạn có thể yêu cầu Flexfit tạo ảnh thử với lựa chọn này; hình dáng SKU cần kiểm chứng.'};
};
A.variantToBoq=(_,via)=>{
 const h=S.home(),r=room(h),v=variant(h);if(!v)return {msg:'Chọn phương án trước.'};const lines=variantLines(v,r,catalog);let count=0;
 S.mutate('Đưa sản phẩm phòng sang BOQ',{via,target:r.name},()=>{for(const line of lines){const exists=h.flows.boq.items.some(i=>i.roomId===r.id&&i.sku===line.sku&&(i.variant||'')===line.variant);if(exists)continue;const id=S.uid('L');h.flows.boq.items.push({...line,id});h.flows.boq.selected.push(id);count++;}if(count)h.flows.boq.step='review';});
 if(count)go('boq');return {msg:count?`Đã thêm ${count} sản phẩm, giữ đúng phòng và mã hàng.`:'Không có sản phẩm mới. Sản phẩm đã có trong danh mục được giữ nguyên.'};
};
A.variantRun=async({capability='render',sourceDocId,editPrompt},via)=>{
 {const g=needLogin('render',()=>run('variantRun',{capability,sourceDocId,editPrompt}));if(g)return g;}
 const h=S.home(),r=room(h),v=variant(h);if(!r||!v)return {ok:false,msg:'Tạo brief phương án trước.'};
 if(net.available && !adapterFor(capability)) {
  const refId=sourceDocId || v.imageDocId || h.references.find(x=>x.roomId===r.id)?.docId || h.references.find(x=>!x.roomId)?.docId;
  let reference;
  if(refId) { const blob=await getBlob(refId);if(blob && blob.type.startsWith('image/')) {const url=await toDataUrl(blob);if(url)reference={mime:'image/jpeg',data:url.split(',')[1]};} }
  if(!reference && h.flows.space.source)reference=await spaceFile(h.flows.space.source,{image:true});
  if(!reference)return {ok:false,msg:'Cần ảnh phòng, ảnh phương án hoặc mặt bằng để tạo ảnh sát nhà bạn.'};
  const references=[reference];
  for(const selected of v.products.slice(0,2)) {
    const p=selected.product || catalog.find(p=>p.sku===selected.sku);
    if(!p?.img || !/^(\/api\/img\?|assets\/)/.test(p.img))continue;
    try {const response=await fetch(p.img);if(response.ok){const blob=await response.blob();if(blob.type.startsWith('image/')){const url=await toDataUrl(blob,800,180000);if(url)references.push({mime:'image/jpeg',data:url.split(',')[1]});}}}catch{}
  }
  const brief={...v.brief,needs:r.needs,keep:r.keep,avoid:r.avoid,facts:structuredClone(h.facts),decisions:projectDecisions(h)};
  const prompt=`Create a concept for ${r.name}. ${r.needs}. Keep: ${r.keep}. Avoid: ${r.avoid}. User changes: ${editPrompt || v.editPrompt || ''}. Style and brief: ${JSON.stringify(brief)}. Selected products: ${JSON.stringify(v.products)}. When the reference is a floor plan, make an eye-level view of this room respecting its layout. Product appearance is an illustration, not verified exact SKU geometry.`;
  try { const completed=await launchJob('edit',{prompt:prompt.slice(0,6000),references},{home:h,via,application:{roomId:r.id,variantId:v.id,basis:roomBasis(h,r),brief,products:structuredClone(v.products)}});return {msg:'Đã lưu ảnh phương án mới.',resultId:completed.resultId}; }
  catch(error){return {ok:false,msg:error.message};}
 }
 if(!adapterFor(capability))return {ok:false,msg:'Chưa nối API render/chỉnh ảnh. Mở công cụ ngoài rồi nhập ảnh kết quả vào phương án này.'};
 if(h.jobs.filter(j=>j.kind===capability&&j.at>Date.now()-3600000).length>=10)return {msg:'Đã đạt hạn mức thử nghiệm 10 tác vụ/giờ trên dự án này.'};
 const input={projectId:h.id,roomId:r.id,variantId:v.id,inputVersion:v.basis,brief:structuredClone(v.brief),products:structuredClone(v.products),keep:r.keep,files:h.docs.map(d=>({id:d.id,name:d.name}))};
 const job={id:S.uid('job'),homeId:h.id,application:{conversationId:S.conversation(h).id},roomId:r.id,variantId:v.id,kind:capability,state:'running',at:Date.now(),input};h.jobs.push(job);S.touch();
 try{const out=await executeAdapter(capability,input,progress=>{Object.assign(job,progress);S.touch('task',h);});const id=S.uid('file');await putFile(id,out.blob);h.docs.push({id,name:'Kết quả '+capability,type:out.blob.type,size:out.blob.size,kind:'perspective',at:Date.now()});
 const currentRoom=h.rooms.find(x=>x.id===input.roomId);if(!currentRoom)throw new Error('Phòng đã được hoàn tác hoặc xóa; ảnh kết quả vẫn giữ trong hồ sơ.');
 const result=makeVariant(h,currentRoom,{imageDocId:id,origin:'tool',parentId:v.id,basis:input.inputVersion,brief:input.brief,products:input.products},false);job.resultId=result.id;job.state='done';S.pushChat({role:'ai',conversationId:job.application.conversationId,text:'Có kết quả mới cho '+r.name+'.',resultRoute:'rooms'},h);
 }catch(e){job.state='error';job.message=e.message;}S.touch('task',h);return {ok:job.state==='done',msg:job.state==='done'?'Đã lưu kết quả tool.':job.message};
};
const toBase64=async blob=>{const bytes=new Uint8Array(await blob.arrayBuffer());let out='';for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(out);};
A.projectExport=async()=>{const h=structuredClone(S.home()),files=[];for(const d of h.docs){const blob=await getBlob(d.id);if(!blob)throw new Error('Thiếu tệp '+d.name+'. Không xuất bản sao thiếu dữ liệu.');files.push({id:d.id,mime:blob.type,data:await toBase64(blob)});}download('jega-project-'+h.id+'.json',JSON.stringify({format:'jega-project',version:1,home:h,files}),'application/json');return {msg:'Đã xuất dự án kèm tệp. Hãy giữ bản sao để chuyển máy hoặc phục hồi.'};};
A.projectImport=async({files})=>{
 const f=files?.[0];if(!f)return {};if(f.size>100*1024*1024)return {msg:'Gói dự án quá 100 MB.'};
 const pack=JSON.parse(await f.text());if(pack.format!=='jega-project'||pack.version!==1||!pack.home?.facts||!pack.home?.flows?.boq||!Array.isArray(pack.home.docs)||!Array.isArray(pack.files))throw new Error('Gói dự án không hợp lệ');
 const h=pack.home;
 if(!h.facts.name || typeof h.facts.name.value!=='string' || !h.results || !['needs','space','style','budget','tryon'].every(k=>Array.isArray(h.results[k])) || !['space','style','budget','tryon','boq'].every(k=>h.flows[k]&&typeof h.flows[k]==='object') || !Array.isArray(h.flows.boq.items) || !Array.isArray(h.flows.boq.selected) || !h.milestones)throw new Error('Thiếu dữ liệu cốt lõi của dự án');
 for(const key of ['rooms','references','variants','jobs','chat','requests','changelog'])if(h[key]!=null&&!Array.isArray(h[key]))throw new Error('Sai cấu trúc dự án');
 const ids=new Map();for(const x of pack.files){if(!['image/jpeg','image/png','image/webp','application/pdf','text/csv','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',''].includes(x.mime))throw new Error('Loại tệp không được hỗ trợ');ids.set(x.id,S.uid('file'));}
 const remap=x=>Array.isArray(x)?x.map(remap):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).filter(([k])=>!['__proto__','constructor','prototype'].includes(k)).map(([k,v])=>[k,remap(v)])):typeof x==='string'?(ids.get(x)||(x.startsWith('doc:')&&ids.has(x.slice(4))?'doc:'+ids.get(x.slice(4)):x)):x;
 for(const x of pack.files){const raw=atob(x.data);await putFile(ids.get(x.id),new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:x.mime}));}
 const currentIds=new Set((h.variants||[]).filter(v=>!variantStale(h,v)).map(v=>v.id));
 const imported=remap(h);for(const v of imported.variants||[])if(currentIds.has(v.id))v.basis=roomBasis(imported,imported.rooms.find(r=>r.id===v.roomId));imported.id=S.uid('home');imported.jobs=[];imported.facts.name.value+=' (bản nhập)';S.addImportedHome(imported);go('rooms');return {msg:'Đã nhập thành dự án riêng; dự án hiện có vẫn được giữ.'};
};
A.projectIntake=async({files})=>{const h=S.home();const {ok,errs}=await addFiles(files,null,{sheets:true},h);h.intakeIds=[...(h.intakeIds||[]),...ok.map(d=>d.id)];if(S.home().id===h.id)go('rooms');return {msg:`Đã lưu ${ok.length} tệp. Chọn cách dùng từng tệp: mặt bằng hay ảnh tham khảo. ${errs.join(' ')}`};};
A.docUse=({id,kind})=>{const h=S.home(),d=h.docs.find(d=>d.id===id);if(!d)return {};if(kind==='plan'){d.kind='plan';h.flows.space.source={type:'upload',docId:id,name:d.name,isPdf:d.type==='application/pdf'};h.flows.space.step='needs';S.setFact('planRef','doc:'+id,'doc');go('space');}else if(!h.references.some(r=>r.docId===id)){h.references.push({id:S.uid('ref'),docId:id,roomId:room()?.id||null,like:'',dislike:'',at:Date.now()});}h.intakeIds=(h.intakeIds||[]).filter(x=>x!==id);S.touch();return {msg:'Đã phân loại tệp, các luồng sẽ dùng lại dữ liệu này.'};};

A.stylePhotoNote=({id,field,value})=>{if(!['like','dislike'].includes(field))return {};S.mutate('Ghi chú ảnh phong cách',{target:id},h=>{const notes=(h.flows.style.answers.photoNotes ||= {});(notes[id] ||= {like:'',dislike:''})[field]=String(value||'').slice(0,1500);});return {};};
