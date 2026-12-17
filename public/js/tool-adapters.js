// Đăng ký adapter API khi tool đã có hợp đồng kiểm thử. Không coi iframe là API.
export const CAPABILITIES = [
 {id:'layout',label:'Phân tích mặt bằng',mode:'api',route:'space',endpoint:'/api/space/analyze'},
 {id:'boq',label:'Bóc tách hồ sơ',mode:'api',route:'boq',endpoint:'/api/boq/extract'},
 {id:'render',label:'Render phương án',mode:'manual',route:'rooms'},
 {id:'edit',label:'Thay vật liệu / sản phẩm',mode:'external',route:'tryon',url:'https://fursys-seven.vercel.app/gl/category/385'},
];
const adapters = new Map();
export function registerAdapter(id, adapter) {
 if (!['render','edit'].includes(id) || typeof adapter.start!=='function') throw new Error('Adapter không hợp lệ');
 adapters.set(id,adapter);
}
export const adapterFor = id => adapters.get(id);
export async function executeAdapter(id,input,onProgress=()=>{}) {
 const a=adapters.get(id); if(!a) throw new Error('Chưa nối API. Bạn có thể nhập ảnh kết quả từ công cụ ngoài.');
 let out=await a.start(structuredClone(input));
 if(out.jobId) onProgress({remoteId:out.jobId});
 for(let n=0;out.state==='running' && n<120;n++) {
  if(!a.poll || !out.jobId) throw new Error('Tool chưa hỗ trợ theo dõi tác vụ.');
  await new Promise(r=>setTimeout(r,2000)); out=await a.poll(out.jobId);
 }
 if(out.state!=='done' || !(out.blob instanceof Blob) || !out.blob.type.startsWith('image/')) throw new Error(out.message||'Tool chưa trả ảnh kết quả hợp lệ.');
 return out;
}
