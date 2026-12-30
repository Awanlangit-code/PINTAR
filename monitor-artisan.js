/* Integrasi PINTAR artisan; pencatatan lokal tetap independen dari jaringan. */
(function(){
'use strict';
const M=window.PintarMonitor, $=s=>document.querySelector(s);
let cloud=null, member=null, timer=null, busy=false, dirty=false, generation=0, lastPayload='', connectedAt='', signed=false;
const status=t=>{$('#monitorStatus').textContent=t;$('#monitorHomeStatus').textContent=t;};
const buttons=()=>{$('#monitorLogin').hidden=signed;$('#monitorLoginForm').hidden=signed;$('#monitorConnected').hidden=!signed;$('#monitorSync').disabled=busy;$('#monitorLogout').disabled=busy;$('#monitorConfigSave').disabled=signed||busy;};
function stop(){
  generation++;clearTimeout(timer);cloud?.logout();cloud=null;member=null;signed=false;busy=false;lastPayload='';connectedAt='';dirty=false;
  $('#monitorConsent').checked=false;buttons();status('Pemantauan belum terhubung. Data tetap di HP.');
}
function schedule(){
  if(!signed)return;
  dirty=true;clearTimeout(timer);timer=setTimeout(sync,900);
}
async function sync(){
  if(!signed||!cloud||!member)return;
  if(busy){dirty=true;return;}
  const g=generation, c=cloud;
  if(!navigator.onLine){dirty=true;status('Offline · rekap menunggu koneksi. Catatan tetap tersimpan.');return;}
  busy=true;dirty=false;buttons();
  try{
    // Periksa ulang nama/tanggal/peran agar edit dan penonaktifan diterapkan tanpa login ulang.
    const m=await c.member();
    if(g!==generation)return;
    if(m.role!=='artisan')throw Object.assign(Error('Akun ini bukan pengrajin.'),{status:403});
    member=m;$('#monitorAccount').textContent=m.name+' · '+m.code+' · mulai '+m.start_date;
    if(m.start_date>M.date()){status('Tanggal mulai pemantauan belum tiba.');return;}
    const asOf=M.date(), rows=M.summary(window.state,m.start_date,asOf);
    const payload=JSON.stringify({asOf,start:m.start_date,rows});
    if(lastPayload===payload){status('Terkirim · '+connectedAt);return;}
    status('Mengirim ringkasan…');
    const result=await c.push(asOf,rows);
    if(g!==generation)return;
    lastPayload=payload;connectedAt=new Date(result||Date.now()).toLocaleString('id-ID');
    status('Terkirim · '+connectedAt);
  }catch(e){if(g===generation){if(e.status===403||e.status===401){stop();status('Akses sinkronisasi tidak aktif atau sesi habis. Hubungi tim atau masuk ulang. Catatan tetap di HP.');}else{dirty=true;status('Belum tersinkron · akan dicoba lagi saat aplikasi aktif.');}}}
  finally{if(g===generation){busy=false;buttons();}}
}
function exportPacket(){
  const name=String(window.state.profile.name||'').trim();
  if(!name){window.toast('Isi nama pengrajin di Profil terlebih dahulu');return;}
  if(!confirm('Bagikan ringkasan harian penjualan, biaya, berat kedelai, dan status mencatat kepada tim? Catatan rinci tidak disertakan.'))return;
  try{
    let id=M.read('pintar_manual_export_id');
    if(typeof id!=='string'){id=globalThis.crypto?.randomUUID?.()||('lokal-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));M.write('pintar_manual_export_id',id);}
    const asOf=M.date();
    const earliest=[...Object.keys(window.state.nodays||{}),...window.state.tx.map(t=>t.date),M.read('pintar_manual_export_start'),asOf].filter(d=>M.validDate(d)&&d<=asOf).sort()[0];
    const start=earliest||asOf;M.write('pintar_manual_export_start',start);
    const packet=M.validatePacket({format:'PINTAR-REKAP-1',id,name,start,asOf,exportedAt:new Date().toISOString(),rows:M.summary(window.state,start,asOf)});
    M.download('rekap-pintar-'+asOf+'.json','application/json',JSON.stringify(packet));window.toast('Rekap siap dibagikan ke tim');
  }catch(e){status(e.message);}
}
function init(){
  const cfg=M.config();$('#monitorUrl').value=cfg.url||'';$('#monitorKey').value=cfg.key||'';
  $('#monitorConfigSave').addEventListener('click',()=>{
    try{M.saveConfig($('#monitorUrl').value,$('#monitorKey').value);status('Konfigurasi disimpan. Masuk dengan akun pengrajin.');}catch(e){status(e.message);}
  });
  $('#monitorLoginForm').addEventListener('submit',async e=>{
    e.preventDefault();if(busy||signed)return;
    if(!$('#monitorConsent').checked){status('Centang persetujuan sebelum menyinkronkan.');return;}
    const pass=$('#monitorPassword').value;$('#monitorPassword').value='';
    busy=true;$('#monitorLogin').disabled=true;buttons();status('Memeriksa akun…');
    try{
      const c=new M.Cloud(M.config()), m=await c.login($('#monitorEmail').value.trim(),pass);
      if(m.role!=='artisan')throw Error('Akun ini bukan akun pengrajin.');
      if(!confirm('Hubungkan data HP ini dengan '+m.name+' ('+m.code+')? Gunakan satu HP utama. Ringkasan sejak '+m.start_date+' akan dikirim dan diganti saat ada perubahan.')){await c.logout();status('Koneksi dibatalkan.');return;}
      cloud=c;member=m;signed=true;$('#monitorAccount').textContent=m.name+' · '+m.code+' · mulai '+m.start_date;lastPayload='';generation++;dirty=true;status('Terhubung. Menyiapkan rekap…');
    }catch(e){status(e.message||'Login gagal.');}
    finally{busy=false;$('#monitorLogin').disabled=false;buttons();if(signed)sync();}
  });
  $('#monitorSync').addEventListener('click',()=>{lastPayload='';sync();});
  $('#monitorLogout').addEventListener('click',()=>{if(confirm('Hentikan pengiriman otomatis? Ringkasan yang sudah dikirim tetap tersimpan di server.'))stop();});
  $('#monitorExport').addEventListener('click',exportPacket);
  window.addEventListener('online',sync);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
  setInterval(()=>{if(signed&&!document.hidden&&(dirty||navigator.onLine))sync();},60000);
  buttons();
}
window.pintarScheduleSync=schedule;
document.addEventListener('DOMContentLoaded',init);
})();
