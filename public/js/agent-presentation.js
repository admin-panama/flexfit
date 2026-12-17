import * as S from './store.js';
import {INSPIRATION} from './data.js';
import {PLANS} from './plans-index.js';

// Model selects source IDs, never invents image URLs or action handler names.
export function presentResponse({text='',question='',choices=[],sections=[]}) {
  question ??= '';
  if(typeof text!=='string' || text.length>6000 || typeof question!=='string' || question.length>500)return {ok:false,message:'Nội dung trình bày quá dài.'};
  if(!Array.isArray(choices) || choices.length>4 || choices.some(c=>!c?.label || !c?.value || c.label.length>100 || c.value.length>400))return {ok:false,message:'Chỉ đưa tối đa bốn lựa chọn ngắn, có nội dung trả lời.'};
  if(!Array.isArray(sections) || sections.length>4)return {ok:false,message:'Chỉ trình bày các phần hữu ích cho câu hỏi hiện tại.'};
  const h=S.home(),cards=[];
  for(const section of sections) {
    const ids=section.ids || [],title=String(section.title || '').slice(0,160);
    if(section.type==='table') {
      if(!section.columns?.length || section.columns.length>6 || !Array.isArray(section.rows) || section.rows.length>80 || section.rows.some(r=>!Array.isArray(r) || r.length!==section.columns.length))return {ok:false,message:'Bảng cần tối đa sáu cột và các dòng khớp số cột.'};
      cards.push({type:'table',title,columns:section.columns,rows:section.rows});
    }else if(section.type==='products') {
      const products=ids.map(id=>(h.catalogProducts || []).find(p=>p.sku===id));
      if(!products.length || products.some(p=>!p))return {ok:false,message:'Dùng ID sản phẩm trong kết quả catalog gần đây.'};
      cards.push({type:'products',title,products:structuredClone(products.slice(0,6))});
    }else if(section.type==='images') {
      if(!ids.length)return {ok:false,message:'Cần ID ảnh trong hồ sơ hoặc thư viện cảm hứng.'};
      const photos=ids.map(id=>INSPIRATION.find(p=>p.id===id && p.pick));
      if(photos.every(Boolean))cards.push({type:'inspiration',title,photos:photos.slice(0,4).map(p=>({id:p.id,src:p.file,caption:p.caption}))});
      else {
        if(ids.some(id=>!h.docs.some(d=>d.id===id && d.type.startsWith('image/'))))return {ok:false,message:'Dùng ID tệp ảnh của dự án hoặc type=inspiration với mã phong_cach.lua_chon.photos.value.'};
        cards.push({type:'images',title,docIds:ids.slice(0,4),route:'home',reference:true});
      }
    }else if(section.type==='inspiration') {
      const photos=ids.map(id=>INSPIRATION.find(p=>p.id===id && p.pick));
      if(!photos.length || photos.some(p=>!p))return {ok:false,message:'Dùng ID ảnh có trong phong_cach.lua_chon.photos.'};
      cards.push({type:'inspiration',title,photos:photos.slice(0,4).map(p=>({id:p.id,src:p.file,caption:p.caption}))});
    }else if(section.type==='plans') {
      const plans=ids.map(id=>PLANS.find(p=>p.id===id));
      if(!plans.length || plans.some(p=>!p))return {ok:false,message:'Dùng ID mặt bằng vừa tìm được.'};
      cards.push({type:'plans',title,plans:plans.slice(0,4).map(p=>({id:p.id,name:p.name,project:p.project,file:p.file,area:p.area}))});
    }else return {ok:false,message:'Loại nội dung chưa hỗ trợ.'};
  }
  return {ok:true,presentation:{text:[text,question].filter(Boolean).join('\n\n'),question,choices:structuredClone(choices),cards}};
}
