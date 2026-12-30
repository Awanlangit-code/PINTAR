/* PINTAR v1.4: UI pengelolaan (hanya terhubung setelah login tim). */
(function(root){
'use strict';
const M=root.PintarMonitor,$=id=>document.getElementById(id);
let cloud=null, onChange=()=>{}, roster=[], editId='', busy=false, generation=0, loaded=false;
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
function notice(message,error=false){$('manageMessage').textContent=message;$('manageMessage').dataset.error=String(error);}
function controls(){
  for(const id of ['manageSubmit','manageRefresh','manageSaveEdit','manageGenerate','manageShow'])$(id).disabled=busy||!cloud||((id==='manageSubmit'||id==='manageSaveEdit')&&!loaded);
  for(const btn of $('manageList').querySelectorAll('button'))btn.disabled=busy;
}
function clearPassword(){
  $('managePassword').value='';$('managePassword').type='password';$('manageShow').textContent='Tampilkan';
}
function clearEdit(){editId='';$('manageEdit').hidden=true;$('manageEditName').value='';$('manageEditStart').value='';}
function setSession(client,refresh){
  if(client===cloud&&client)return;
  generation++;cloud=client;onChange=refresh||(()=>{});busy=false;loaded=false;roster=[];
  $('manageOpen').hidden=!cloud;$('managePanel').hidden=true;$('manageCreate').reset();clearPassword();clearEdit();$('manageSearch').value='';$('manageList').replaceChildren();
  $('manageStart').value=M.date();notice('Buka menu untuk memuat daftar pengrajin.');controls();
}
function render(){
  const needle=$('manageSearch').value.trim().toLowerCase(), rows=roster.filter(x=>(x.code+' '+x.name).toLowerCase().includes(needle));
  const list=$('manageList');list.replaceChildren();$('manageEmpty').hidden=rows.length>0;
  $('manageEmpty').textContent=loaded?(needle?'Tidak ada hasil pencarian.':'Belum ada pengrajin.'):'Daftar belum dimuat.';
  for(const x of rows){
    const card=el('div',undefined,'manage-member'),text=el('div'),actions=el('div',undefined,'manage-member-actions');
    text.append(el('div',x.name,'manage-member-name'),el('div',x.code+' · mulai '+x.start_date,'manage-member-meta'));
    const badge=el('span',x.active?'Aktif':'Nonaktif','pill '+(x.active?'current':'manage-inactive'));
    const edit=el('button','Ubah','secondary');edit.type='button';edit.onclick=()=>beginEdit(x);
    const toggle=el('button',x.active?'Nonaktifkan':'Aktifkan','secondary');toggle.type='button';toggle.onclick=()=>setActive(x);
    actions.append(badge,edit,toggle);card.append(text,actions);list.append(card);
  }
  controls();
}
function beginEdit(x){
  if(busy||!cloud)return;
  editId=x.id;$('manageEditTitle').textContent='Ubah '+x.code+' · '+x.name;$('manageEditName').value=x.name;$('manageEditStart').value=x.start_date;
  $('manageEdit').hidden=false;$('manageEdit').scrollIntoView({behavior:'smooth',block:'start'});$('manageEditName').focus({preventScroll:true});
}
function put(row){
  const i=roster.findIndex(x=>x.id===row.id);if(i>=0)roster[i]=row;else roster.push(row);
  roster.sort((a,b)=>a.code.localeCompare(b.code,'id',{numeric:true}));render();
}
async function run(action,payload,onSuccess){
  if(!cloud||busy)return;
  const g=generation,c=cloud;busy=true;controls();notice(action==='list'?'Memuat daftar pengrajin…':'Menyimpan perubahan…');
  try{
    const response=await c.manage(action,payload);
    if(g!==generation)return;
    onSuccess(response);
  }catch(e){
    if(g!==generation)return;
    if(action==='list'){loaded=false;render();}
    const msg=e.name==='AbortError'?'Permintaan melewati batas waktu. Segarkan daftar sebelum mencoba lagi.':(e.message||'Gagal menghubungi server.');
    notice(msg,true);
  }finally{if(g===generation){busy=false;controls();}}
}
function load(){return run('list',{},response=>{
  if(!Array.isArray(response?.members))throw Error('Respons daftar tidak valid.');
  roster=response.members.filter(x=>x&&x.role==='artisan'&&typeof x.active==='boolean');loaded=true;
  if(editId&&!roster.some(x=>x.id===editId))clearEdit();
  render();notice(roster.length+' pengrajin terdaftar · '+roster.filter(x=>x.active).length+' aktif.');
});}
function setActive(x){
  if(!cloud||!loaded||busy)return;
  const message=x.active?'Nonaktifkan '+x.name+' ('+x.code+')? Pengiriman ringkasan akan berhenti, tetapi rekap lama tetap tersimpan.':'Aktifkan kembali '+x.name+' ('+x.code+')? Pengrajin dapat masuk dan menyinkronkan data kembali.';
  if(!confirm(message))return;
  run('set_active',{id:x.id,active:!x.active},response=>{
    if(!response?.member)throw Error('Respons perubahan tidak valid.');
    put(response.member);notice(response.member.code+(response.member.active?' diaktifkan kembali.':' dinonaktifkan.'));onChange();
  });
}
$('manageOpen').onclick=()=>{if(!cloud)return;$('managePanel').hidden=false;$('managePanel').scrollIntoView({behavior:'smooth',block:'start'});if(!loaded)load();};
$('manageClose').onclick=()=>{clearPassword();$('managePanel').hidden=true;clearEdit();};
$('manageRefresh').onclick=load;
$('manageSearch').oninput=render;
$('manageCancelEdit').onclick=clearEdit;
$('manageShow').onclick=()=>{const v=$('managePassword').type==='password';$('managePassword').type=v?'text':'password';$('manageShow').textContent=v?'Sembunyikan':'Tampilkan';};
$('manageGenerate').onclick=()=>{
  // 18 random characters; no storage, no password sent until create is submitted.
  const bytes=new Uint8Array(18);root.crypto.getRandomValues(bytes);
  const alphabets=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%&*+-'];
  const alphabet=alphabets.join('');
  let value='';for(let i=0;i<bytes.length;i++){const group=i<4?alphabets[i]:alphabet;value+=group[bytes[i]%group.length];}
  $('managePassword').value=value;$('managePassword').type='text';$('manageShow').textContent='Sembunyikan';$('managePassword').focus();
};
$('manageCreate').addEventListener('submit',e=>{
  e.preventDefault();if(!cloud||!loaded||busy)return;
  const name=$('manageName').value.trim(), email=$('manageEmail').value.trim(), password=$('managePassword').value, start_date=$('manageStart').value,consent=$('manageConsent').checked;
  if(!name||!M.validDate(start_date)||password.length<12||new TextEncoder().encode(password).length>72||!consent){notice('Periksa nama, tanggal, kata sandi, dan persetujuan.',true);return;}
  if(!confirm('Buat akun untuk '+name+' dengan email '+email+'? Pastikan kata sandi awal sudah dicatat dengan aman.'))return;
  clearPassword();
  run('create',{name,email,password,start_date,consent},response=>{
    if(!response?.member)throw Error('Respons pendaftaran tidak valid. Segarkan daftar.');
    put(response.member);$('manageCreate').reset();clearPassword();$('manageStart').value=M.date();notice('Akun '+response.member.code+' · '+response.member.name+' berhasil dibuat. Berikan email dan kata sandi awal kepada pengrajin secara privat.');onChange();
  });
});
$('manageEdit').addEventListener('submit',e=>{
  e.preventDefault();if(!cloud||!loaded||busy||!editId)return;
  const name=$('manageEditName').value.trim(),start_date=$('manageEditStart').value,x=roster.find(r=>r.id===editId);
  if(!x||!name||!M.validDate(start_date)){notice('Periksa kembali nama dan tanggal mulai.',true);return;}
  if(start_date!==x.start_date&&!confirm('Ubah tanggal mulai pemantauan? Cakupan rekap akan berubah setelah sinkronisasi berikutnya.'))return;
  run('update',{id:editId,name,start_date},response=>{
    if(!response?.member)throw Error('Respons perubahan tidak valid.');
    put(response.member);clearEdit();notice('Profil '+response.member.code+' berhasil diperbarui.');onChange();
  });
});
root.PintarManage={setSession};
setSession(null);
})(window);
