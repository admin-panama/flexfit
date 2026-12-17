const el = id => document.getElementById(id);
let items = [], selected, room, busy = false, result, showingBefore = false;
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db = new Promise((resolve,reject) => { const request = indexedDB.open('jega-collection',1); request.onupgradeneeded = () => request.result.createObjectStore('results',{keyPath:'id'}); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
async function storage(mode, operation) { const database = await db; return new Promise((resolve,reject) => { const tx = database.transaction('results',mode); const request = operation(tx.objectStore('results')); tx.oncomplete = () => resolve(request.result); tx.onerror = () => reject(tx.error); }); }
function ready() { el('generate').disabled = busy || !room || !selected; }
function catalog() {
  const query = el('search').value.toLocaleLowerCase('vi');
  const visible = items.filter(item => (!el('filter').value || item.room === el('filter').value) && item.name.toLocaleLowerCase('vi').includes(query));
  el('count').textContent = `${visible.length} bộ sản phẩm`;
  el('catalog').innerHTML = visible.map(item => `<button class="collection-card" data-id="${escape(item.id)}" aria-pressed="${selected?.id === item.id}" ${busy?'disabled':''}><img loading="lazy" src="${escape(item.image)}" alt="${escape(item.name)}"><div><span>${escape(item.brand)} · ${escape(item.room)}</span><h3>${escape(item.name)}</h3></div></button>`).join('');
}
el('filter').onchange = catalog; el('search').oninput = catalog;
el('catalog').onclick = event => { const button = event.target.closest('[data-id]'); if (!button || busy) return; selected = items.find(item => item.id === button.dataset.id); el('source-note').hidden = selected.brand !== 'SHOME'; el('reference').src = selected.image; el('selected-name').textContent = selected.name; el('workspace').hidden = false; catalog(); ready(); el('workspace').scrollIntoView({behavior:'smooth',block:'start'}); };
el('file').onchange = async () => {
  room = null; ready(); el('preview').hidden = true;
  const file = el('file').files[0]; el('file-name').textContent = file ? file.name : 'Chưa chọn ảnh'; if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 20000000) { el('status').textContent = 'Chọn ảnh JPG, PNG hoặc WebP dưới 20 MB.'; return; }
  el('file').disabled = true;
  try { const bitmap = await createImageBitmap(file); const scale = Math.min(1,1600/Math.max(bitmap.width,bitmap.height)); const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width*scale); canvas.height = Math.round(bitmap.height*scale); canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close(); const url = canvas.toDataURL('image/jpeg',.9); room = {mime:'image/jpeg',data:url.split(',')[1],w:canvas.width,h:canvas.height}; el('preview').src=url; el('preview').hidden=false; el('status').textContent=''; }
  catch { el('status').textContent='Không đọc được ảnh. Hãy chọn ảnh khác.'; }
  finally { el('file').disabled=false; ready(); }
};
function showResult(value) { result=value; showingBefore=false; el('output').src=result.image; el('download').href=result.image; el('result-name').textContent=result.name; el('before').textContent='Xem ảnh gốc'; el('share-status').textContent=''; el('result').hidden=false; el('result').scrollIntoView({behavior:'smooth'}); }
el('generate').onclick = async () => {
  busy=true; ready(); catalog(); el('file').disabled=true; el('status').textContent='AI đang kiểm tra ảnh phòng và thử bộ nội thất. Có thể mất vài phút…';
  try { const response = await fetch('/api/collection',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({collection:selected.id,room}),signal:AbortSignal.timeout(300000)}); const data=await response.json(); if(!response.ok || !data.image) throw new Error(data.message || 'Chưa tạo được ảnh. Hãy thử lại.'); showResult({id:crypto.randomUUID(),name:selected.name,source:selected.source,image:data.image,before:`data:${room.mime};base64,${room.data}`,createdAt:Date.now()}); el('status').textContent='Đã thử bộ nội thất trong phòng của bạn.'; }
  catch(error){ el('status').textContent=error.name==='TimeoutError'?'Tạo ảnh mất nhiều thời gian. Vui lòng thử lại.':error.message; }
  finally{busy=false;el('file').disabled=false;ready();catalog();}
};
el('before').onclick=()=>{showingBefore=!showingBefore;el('output').src=showingBefore?result.before:result.image;el('before').textContent=showingBefore?'Xem kết quả':'Xem ảnh gốc';};
async function saved(){const list=await storage('readonly',store=>store.getAll());el('saved-section').hidden=!list.length;el('saved').replaceChildren();for(const value of list.sort((a,b)=>b.createdAt-a.createdAt)){const button=document.createElement('button');button.className='collection-card';button.innerHTML=`<img src="${escape(value.image)}" alt="Kết quả đã lưu"><div><h3>${escape(value.name)}</h3></div>`;button.onclick=()=>showResult(value);el('saved').append(button);}}
el('save').onclick=async()=>{try{await storage('readwrite',store=>store.put(result));await saved();el('share-status').textContent='Đã lưu kết quả trên thiết bị này.';}catch{el('share-status').textContent='Không đủ bộ nhớ để lưu. Bạn có thể tải ảnh về.';}};
el('share').onclick=async()=>{try{const blob=await(await fetch(result.image)).blob();const file=new File([blob],'jega-collection.png',{type:blob.type});if(navigator.canShare?.({files:[file]})){await navigator.share({title:result.name,text:'Phối cảnh thử bộ nội thất trên JEGA Living',files:[file]});}else{el('download').click();el('share-status').textContent='Đã tải ảnh để bạn gửi qua Zalo, Messenger hoặc email.';}}catch(error){if(error.name!=='AbortError')el('share-status').textContent='Chưa chia sẻ được. Bạn có thể tải ảnh về để gửi.';}};
try{const response=await fetch('/collections.json');if(!response.ok)throw new Error();items=await response.json();catalog();await saved();}catch{el('status').textContent='Chưa tải được thư viện hoặc kết quả đã lưu. Hãy tải lại trang.';}
