(function(){
'use strict';
const M=window.PintarMonitor,$=s=>document.querySelector(s);
let cloud=null, member=null, remote=[], manual=new Map(), filtered=[], selected='', busy=false, generation=0;
const labels={current:'Terkirim hari ini',pending:'Belum terkirim hari ini',never:'Belum pernah terkirim'};
const dayLabels={tx:'Ada transaksi',none:'Tidak ada transaksi',empty:'Kosong',unknown:'Belum ada data'};
const status=s=>$('#message').textContent=s;
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const money=M.money, dash=v=>v==null?'—':money(v);
function mode(){
  const connected=!!member;window.PintarManage.setSession(connected?cloud:null,refresh);$('#access').hidden=connected;$('#logout').hidden=!connected;$('#refresh').hidden=!connected;
  $('#import').hidden=connected;$('#clear').hidden=connected;
  $('#modeTitle').textContent=connected?'Rekap online · '+member.name:'Rekap manual';
  $('#modeDesc').textContent=connected?'Ringkasan pengrajin yang terdaftar pada proyek ini.':'File yang diimpor hanya ditampilkan selama halaman ini terbuka.';
}
function range(){
  const a=$('#from').value,b=$('#to').value;
  if(!M.validDate(a)||!M.validDate(b)||a>b||b>M.date()||M.days(a,b).length>366)throw Error('Pilih periode valid, maksimal 366 hari hingga hari ini.');
  return [a,b];
}
function preset(){const n=Number($('#period').value);if(n){$('#to').value=M.date();$('#from').value=M.shift(M.date(),1-n);render();}}
function dataset(){return member?remote:[...manual.values()].map(p=>({member:{id:p.id,code:p.id.slice(0,12),name:p.name,start:p.start},snapshot:p}));}
function render(){
  closeShare();
  let a,b;try{[a,b]=range();}catch(e){status(e.message);$('#export').disabled=true;$('#shareWA').disabled=true;filtered=[];return;}
  const q=$('#search').value.trim().toLowerCase(),filter=$('#syncStatus').value;
  filtered=dataset().map(x=>M.summarize(x.member,x.snapshot,a,b)).filter(x=>(!q||(x.name+' '+x.code).toLowerCase().includes(q))&&(!filter||x.status===filter)).sort((x,y)=>x.name.localeCompare(y.name,'id'));
  const total=key=>filtered.reduce((v,x)=>v+x[key],0),recorded=total('recorded'),known=total('known'),expected=total('expected');
  $('#total').textContent=filtered.length;$('#totalHint').textContent='Dari '+dataset().length+' pengrajin';
  $('#rate').textContent=known?(recorded/known*100).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'—';
  $('#complianceHint').textContent=recorded+' dari '+known+' hari terpantau · '+(expected-known)+' belum ada data';
  $('#sales').textContent=known?money(total('sales')):'—';$('#cost').textContent=known?money(total('cost')):'—';$('#net').textContent=known?money(total('sales')-total('cost')):'—';
  $('#resultCount').textContent=filtered.length+' hasil';$('#export').disabled=!filtered.length;$('#shareWA').disabled=!filtered.length;
  $('#body').replaceChildren();$('#empty').hidden=!!filtered.length;
  for(const x of filtered){
    const tr=el('tr'),name=el('td'),btn=el('button',x.name,'name-btn');btn.onclick=()=>{selected=x.id;renderDetail();$('#detail').scrollIntoView({behavior:'smooth',block:'start'});};
    name.append(btn,el('small',x.code+(x.active===false?' · Nonaktif':'')));tr.append(name);
    const compliance=el('td',x.recorded+' / '+x.known+' terpantau'),bar=el('div',undefined,'mini-bar'),fill=el('span');fill.style.width=(x.known?x.recorded/x.known*100:0)+'%';bar.append(fill);compliance.append(bar,el('small',x.unknown+' belum ada data'));tr.append(compliance);
    tr.append(el('td',x.known?money(x.sales):'—','green'),el('td',x.known?money(x.cost):'—','red'),el('td',x.known?money(x.sales-x.cost):'—'));
    tr.append(el('td',x.last?new Date(x.last).toLocaleString('id-ID'):'—'));const td=el('td');td.append(el('span',labels[x.status],'pill '+x.status));tr.append(td);$('#body').append(tr);
  }
  renderDetail();
}
function closeShare(){
  $('#sharePanel').hidden=true;$('#shareWA').setAttribute('aria-expanded','false');
  $('#shareDetailOption').checked=false;$('#sharePreview').value='';
  $('#shareLink').removeAttribute('href');$('#shareLink').hidden=true;$('#shareHint').textContent='';
}
function updateShare(){
  const [a,b]=range(),message=M.shareReport(filtered,a,b,{detail:$('#shareDetailOption').checked,online:!!member});
  $('#sharePreview').value=message;
  const href=M.whatsappUrl(message),link=$('#shareLink');
  if(href){link.href=href;link.hidden=false;$('#shareHint').textContent='Pilih kontak atau grup di WhatsApp, lalu tekan Kirim.';}
  else{link.removeAttribute('href');link.hidden=true;$('#shareHint').textContent='Pesan terlalu panjang untuk tautan WhatsApp. Salin pesan utuh, lalu tempel di WhatsApp, atau persempit filter.';}
}
function renderDetail(){
  const x=filtered.find(r=>r.id===selected);$('#detail').hidden=!x;if(!x)return;
  $('#detailName').textContent=x.name+' · '+x.code;$('#detailNote').textContent=x.recorded+' hari tercatat dari '+x.known+' hari terpantau · '+x.unknown+' belum ada data';
  $('#daily').replaceChildren();$('#detailBody').replaceChildren();
  for(const d of x.detail){
    const day=el('div',d.date.slice(8)+'/'+d.date.slice(5,7),'day '+(d.status==='empty'?'emptyDay':d.status));day.title=d.date+' · '+dayLabels[d.status];day.setAttribute('aria-label',day.title);$('#daily').append(day);
    const tr=el('tr');tr.append(el('td',d.date),el('td',dayLabels[d.status]),el('td',dash(d.sales)),el('td',dash(d.cost)),el('td',d.kg==null?'—':d.kg.toLocaleString('id-ID')));$('#detailBody').append(tr);
  }
}
async function refresh(){
  if(!cloud||!member||busy)return;const g=generation,c=cloud;busy=true;$('#refresh').disabled=true;status('Memuat rekap dari database…');
  try{
    const membersQuery=c.all('pintar_members?select=id,code,name,start_date,active,role&role=eq.artisan&order=id').catch(e=>{if(e.status!==400)throw e;return c.all('pintar_members?select=id,code,name,start_date,role&role=eq.artisan&order=id');});
    const [members,snapshots]=await Promise.all([membersQuery,c.all('pintar_snapshots?select=member_id,start_date,as_of,rows,synced_at&order=member_id')]);
    if(g!==generation)return;
    const map=new Map(snapshots.map(s=>[s.member_id,s]));
    remote=members.map(m=>{
      const s=map.get(m.id);
      return {member:{id:m.id,code:m.code,name:m.name,start:m.start_date,active:m.active!==false},snapshot:s?{start:s.start_date,asOf:s.as_of,exportedAt:s.synced_at,rows:M.validateRows(s.rows,s.start_date,s.as_of)}:null};
    });render();status('Data diperbarui · '+new Date().toLocaleString('id-ID')+' · '+remote.length+' pengrajin terdaftar.');
  }catch(e){if(g===generation)status('Gagal memperbarui; rekap terakhir mungkin sudah tidak terkini. '+e.message);}
  finally{if(g===generation){busy=false;$('#refresh').disabled=false;}}
}
function logout(){generation++;cloud?.logout();cloud=null;member=null;remote=[];selected='';busy=false;$('#refresh').disabled=false;mode();render();status('Keluar dari akun tim. Rekap online telah dibersihkan dari halaman.');}
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;busy=true;$('#login').disabled=true;status('Memeriksa akun tim…');
  const pass=$('#password').value;$('#password').value='';
  try{const c=new M.Cloud(M.config()),m=await c.login($('#email').value.trim(),pass);if(m.role!=='team')throw Error('Akun ini tidak memiliki hak akses tim.');cloud=c;member=m;generation++;selected='';mode();render();}
  catch(e){status(e.message);}
  finally{busy=false;$('#login').disabled=false;if(member)refresh();}
});
$('#saveConfig').onclick=()=>{try{M.saveConfig($('#url').value,$('#key').value);status('Konfigurasi disimpan. Silakan masuk.');}catch(e){status(e.message);}};
$('#logout').onclick=logout;$('#refresh').onclick=refresh;
$('#import').onclick=()=>$('#files').click();
$('#files').addEventListener('change',async e=>{
  if(member)return;
  let count=0,failed=0,old=0;
  for(const f of e.target.files){
    try{if(f.size>1000000)throw Error('Berkas terlalu besar');const p=M.validatePacket(JSON.parse(await f.text()));const prev=manual.get(p.id);if(prev&&Date.parse(prev.exportedAt)>=Date.parse(p.exportedAt)){old++;continue;}manual.set(p.id,p);count++;}
    catch{failed++;}
  }
  e.target.value='';render();status(count+' rekap diterima · '+old+' versi lama/sama diabaikan · '+failed+' berkas tidak valid.');
});
$('#clear').onclick=()=>{if(manual.size&&confirm('Bersihkan semua rekap manual dari halaman ini?')){manual.clear();selected='';render();status('Rekap impor dibersihkan.');}};
$('#export').onclick=()=>{
  const [a,b]=range(),rows=[['id','nama','mulai','akhir','hari_tercatat','hari_terpantau','hari_belum_ada_data','hari_diharapkan','penjualan_rp','biaya_rp','sisa_rp','kedelai_kg','sinkronisasi_terakhir','status']];
  for(const x of filtered)rows.push([x.code,x.name,a,b,x.recorded,x.known,x.unknown,x.expected,x.known?x.sales:null,x.known?x.cost:null,x.known?x.sales-x.cost:null,x.known?x.kg:null,x.last,labels[x.status]]);
  M.download('pintar-rekap-tim-'+a+'_'+b+'.csv','text/csv;charset=utf-8',M.csv(rows));
};
$('#shareWA').onclick=()=>{
  if(!filtered.length)return;
  if(!$('#sharePanel').hidden){closeShare();return;}
  try{updateShare();$('#sharePanel').hidden=false;$('#shareWA').setAttribute('aria-expanded','true');$('#shareTitle').focus();$('#sharePanel').scrollIntoView({behavior:'smooth',block:'start'});}
  catch(e){closeShare();status(e.message);}
};
$('#shareClose').onclick=()=>{closeShare();$('#shareWA').focus();};
$('#shareDetailOption').onchange=()=>{try{updateShare();}catch(e){closeShare();status(e.message);}};
$('#shareCopy').onclick=async()=>{
  const box=$('#sharePreview'),message=box.value;if(!message)return;
  try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(message);
    if(!$('#sharePanel').hidden&&box.value===message)$('#shareHint').textContent='Pesan disalin. Tempel di chat WhatsApp.';
  }catch{
    if($('#sharePanel').hidden||box.value!==message)return;
    box.focus();box.select();box.setSelectionRange(0,message.length);
    let copied=false;try{copied=document.execCommand('copy');}catch{}
    $('#shareHint').textContent=copied?'Pesan disalin. Tempel di chat WhatsApp.':'Teks telah dipilih. Gunakan Salin pada perangkat, lalu tempel di WhatsApp.';
  }
};
$('#period').onchange=preset;for(const id of ['from','to'])$('#'+id).onchange=()=>{$('#period').value='custom';render();};$('#search').oninput=render;$('#syncStatus').onchange=render;
$('#closeDetail').onclick=()=>{selected='';renderDetail();};
const cfg=M.config();$('#url').value=cfg.url||'';$('#key').value=cfg.key||'';$('#from').max=$('#to').max=M.date();mode();preset();
})();
