import { esc } from './ui.js';

function inline(text) {
  return esc(text)
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*|#[^\s)]*)\)/g,(_all,label,url)=>`<a href="${url}"${/^https?:/.test(url)?' target="_blank" rel="noopener noreferrer"':''}>${label}</a>`)
    .replace(/`([^`\n]+)`/g,'<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s.,!?)]|$)/g,'$1<i>$2</i>');
}
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
const separator=line=>/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
export function chatMarkdown(text) {
  const lines=String(text || '').split('\n');let out='',list=false;
  const closeList=()=>{if(list){out+='</ul>';list=false;}};
  for(let i=0;i<lines.length;i++) {
    const line=lines[i];
    if(line.trim().startsWith('```')) {
      closeList();const code=[];while(++i<lines.length && !lines[i].trim().startsWith('```'))code.push(lines[i]);
      out+=`<pre><code>${esc(code.join('\n'))}</code></pre>`;continue;
    }
    if(line.includes('|') && separator(lines[i+1] || '')) {
      closeList();const headings=cells(line),rows=[];i++;
      while(i+1<lines.length && lines[i+1].includes('|') && lines[i+1].trim())rows.push(cells(lines[++i]));
      out+=`<div class="chat-table-scroll" tabindex="0" role="region" aria-label="Bảng trong câu trả lời"><table><thead><tr>${headings.map(h=>`<th scope="col">${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${headings.map((_h,j)=>`<td>${inline(row[j] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;continue;
    }
    const item=line.match(/^\s*[-•]\s+(.*)/);
    if(item){if(!list){out+='<ul>';list=true;}out+=`<li>${inline(item[1])}</li>`;continue;}
    closeList();out+=(out && !out.endsWith('</ul>') && !out.endsWith('</div>')?'<br>':'')+inline(line);
  }
  closeList();return out;
}
