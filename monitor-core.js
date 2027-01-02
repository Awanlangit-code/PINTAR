/* PINTAR v1.3: ringkasan minimum, tanpa catatan transaksi mentah. */
(function(root){
  'use strict';
  const MAX = 1e12, LIMIT = 3660, CFG = 'pintar_monitor_config_v1';
  const date = (d=new Date()) => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  function validDate(s){
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d=new Date(s+'T00:00:00Z');
    return !isNaN(d)&&d.toISOString().slice(0,10)===s;
  }
  function shift(s,n){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
  function days(a,b){if(!validDate(a)||!validDate(b)||a>b)return [];const n=(Date.parse(b)-Date.parse(a))/86400000+1;if(n>LIMIT)throw Error('Periode terlalu panjang.');return Array.from({length:n},(_,i)=>shift(a,i));}
  function amount(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=MAX;}
  function summary(state, start, end=date()){
    if(!validDate(start)||!validDate(end)||start>end) return [];
    const map=new Map();
    const row=d=>{if(!map.has(d))map.set(d,{date:d,status:'none',sales:0,cost:0,kg:0});return map.get(d);};
    const inRange=d=>validDate(d)&&d>=start&&d<=end;
    Object.entries(state.nodays||{}).forEach(([d,v])=>{if(v&&inRange(d))row(d);});
    for(const t of state.tx||[]){
      if(!t||!inRange(t.date))continue;
      if(!['income','expense'].includes(t.type)||!amount(t.amount)||t.amount<=0)throw Error('Ada nominal catatan yang tidak valid. Periksa transaksi pada '+t.date+'.');
      const r=row(t.date);r.status='tx';r[t.type==='income'?'sales':'cost']+=t.amount;
      if(t.type==='expense'&&t.category==='kedelai'&&amount(t.kg))r.kg+=t.kg;
    }
    return validateRows([...map.values()].sort((a,b)=>a.date.localeCompare(b.date)),start,end);
  }
  function validateRows(rows,start,end){
    if(!Array.isArray(rows)||rows.length>LIMIT)throw Error('Format rekap tidak valid.');
    const seen=new Set();
    return rows.map(r=>{
      if(!r||!validDate(r.date)||r.date<start||r.date>end||seen.has(r.date)||!['none','tx'].includes(r.status)||
        !amount(r.sales)||!amount(r.cost)||!amount(r.kg)||
        (r.status==='none'&&(r.sales||r.cost||r.kg))||(r.status==='tx'&&r.sales+r.cost<=0))throw Error('Isi rekap tidak valid.');
      seen.add(r.date);
      return {date:r.date,status:r.status,sales:r.sales,cost:r.cost,kg:r.kg};
    });
  }
  function validatePacket(p){
    if(!p||p.format!=='PINTAR-REKAP-1'||typeof p.id!=='string'||!/^[-\w]{8,80}$/.test(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||
      !validDate(p.start)||!validDate(p.asOf)||p.start>p.asOf||p.asOf>date()||typeof p.exportedAt!=='string'||isNaN(Date.parse(p.exportedAt)))throw Error('Berkas rekap tidak valid.');
    return {format:'PINTAR-REKAP-1',id:p.id,name:p.name,start:p.start,asOf:p.asOf,exportedAt:p.exportedAt,rows:validateRows(p.rows,p.start,p.asOf)};
  }
  function summarize(member,snapshot,start,end){
    let eligible=days(start,end).filter(d=>d>=member.start);
    const asOf=snapshot?.asOf||'', coverageStart=snapshot?.start||'';
    const map=new Map((snapshot?.rows||[]).map(r=>[r.date,r]));
    const detail=eligible.map(d=>{
      const r=map.get(d);
      if(!snapshot||d<coverageStart||d>asOf)return {date:d,status:'unknown',sales:null,cost:null,kg:null};
      return r||{date:d,status:'empty',sales:0,cost:0,kg:0};
    });
    const recorded=detail.filter(x=>x.status==='tx'||x.status==='none').length;
    const known=detail.filter(x=>x.status!=='unknown').length;
    return {...member, recorded,known,expected:eligible.length,unknown:eligible.length-known,
      sales:detail.reduce((a,r)=>a+(r.sales||0),0),cost:detail.reduce((a,r)=>a+(r.cost||0),0),kg:detail.reduce((a,r)=>a+(r.kg||0),0),
      last:snapshot?.exportedAt||'',status:!snapshot?'never':asOf<date()?'pending':'current',detail};
  }
  function read(key){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
  function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
  function normalizeConfig(url,key){
    let u;try{u=new URL(String(url).trim());}catch{throw Error('URL Supabase tidak valid.');}
    if(u.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Gunakan Project URL https://….supabase.co.');
    key=String(key).trim();
    if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)){
      try{const p=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(p.role!=='anon'||key.split('.').length!==3)throw Error();}catch{throw Error('Gunakan publishable key atau anon key, bukan secret/service_role.');}
    }
    return {url:u.origin,key};
  }
  function config(){return read(CFG)||root.PINTAR_MONITOR_CONFIG||{url:'',key:''};}
  function saveConfig(url,key){const c=normalizeConfig(url,key);if(!write(CFG,c))throw Error('Penyimpanan konfigurasi tidak tersedia.');return c;}
  class Cloud{
    constructor(c){this.c=normalizeConfig(c.url,c.key);this.session=null;this.refreshing=null;}
    async req(path,{method='GET',body,token,headers={}}={}){
      const h={apikey:this.c.key,Accept:'application/json',...headers};
      if(token)h.Authorization='Bearer '+token;
      if(body!==undefined)h['Content-Type']='application/json';
      const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),path.startsWith('/functions/v1/')?45000:20000);
      let res;try{res=await fetch(this.c.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal});}finally{clearTimeout(timeout);}
      let payload;try{payload=await res.json();}catch{payload=null;}
      if(!res.ok){
        let message=res.status===401?'Sesi atau login tidak valid.':res.status===403?'Akses tidak diizinkan.':'Server menolak permintaan ('+res.status+'). Periksa konfigurasi dan akun.';
        if(path.startsWith('/functions/v1/')){
          if(res.status===404 && !payload?.message)message='Edge Function Kelola Pengrajin belum dipasang.';
          else if(typeof payload?.message==='string'&&payload.message.length<=250)message=payload.message;
          if(res.status===404 && (payload?.code==='NOT_FOUND'||/function not found/i.test(message)))message='Edge Function Kelola Pengrajin belum dipasang di Supabase.';
        }
        if(path.startsWith('/auth/v1/token')&&payload?.error_code==='invalid_credentials')message='Email atau kata sandi tidak sesuai.';
        if(path.startsWith('/auth/v1/token')&&payload?.error_code==='email_not_confirmed')message='Email akun belum dikonfirmasi di Supabase.';
        const e=Error(message);e.status=res.status;throw e;
      }
      return payload;
    }
    set(s){if(!s?.access_token||!s?.refresh_token||!s?.user?.id)throw Error('Sesi tidak valid.');this.session={access:s.access_token,refresh:s.refresh_token,id:s.user.id,expires:Date.now()+Number(s.expires_in||3600)*1000};}
    async login(email,password){this.set(await this.req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}));return this.member();}
    async token(){if(!this.session)throw Error('Masuk terlebih dahulu.');if(Date.now()<this.session.expires-60000)return this.session.access;
      if(!this.refreshing)this.refreshing=this.req('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:this.session.refresh}}).then(s=>{this.set(s);return this.session.access;}).finally(()=>{this.refreshing=null;});
      return this.refreshing;
    }
    async get(path){return this.req('/rest/v1/'+path,{token:await this.token()});}
    async member(){const rows=await this.get('pintar_members?select=id,code,name,role,start_date&id=eq.'+encodeURIComponent(this.session.id));if(rows?.length!==1){const e=Error('Akun belum terdaftar atau telah dinonaktifkan oleh tim.');e.status=403;throw e;}return rows[0];}
    async all(path){
      const all=[];for(let offset=0;;offset+=200){const batch=await this.get(path+'&limit=200&offset='+offset);if(!Array.isArray(batch))throw Error('Respons tidak valid.');all.push(...batch);if(batch.length<200)return all;if(offset>=19800)throw Error('Data terlalu banyak. Hubungi pengelola.');}
    }
    async push(asOf,rows){return this.req('/rest/v1/rpc/pintar_sync',{method:'POST',body:{p_as_of:asOf,p_rows:rows},token:await this.token()});}
    async manage(action,payload={}){return this.req('/functions/v1/pintar-manage-artisans',{method:'POST',body:{...payload,action},token:await this.token()});}
    async logout(){this.session=null;}
  }
  function csv(rows){return '\ufeff'+rows.map(r=>r.map(v=>{if(v==null)return '';let s=String(v);if(typeof v==='string'&&/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');}
  function download(name,mime,content){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function money(n){return 'Rp '+Number(n).toLocaleString('id-ID');}
  // Bagikan hanya ringkasan yang sedang dilihat tim, bukan data transaksi mentah.
  function shareReport(rows,start,end,{detail=false,online=false}={}){
    if(!Array.isArray(rows)||!rows.length||!validDate(start)||!validDate(end)||start>end)throw Error('Tidak ada hasil pemantauan yang dapat dibagikan.');
    const sum=k=>rows.reduce((n,r)=>n+r[k],0);
    const known=sum('known'),recorded=sum('recorded'),unknown=sum('unknown'),sales=sum('sales'),cost=sum('cost');
    const fmt=s=>s.slice(8)+'/'+s.slice(5,7)+'/'+s.slice(0,4);
    const val=(n,k)=>k?money(n):'Belum ada data';
    // Prevent profile names from introducing additional lines or WhatsApp formatting.
    const single=s=>String(s??'').replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,' ').replace(/[*_`~]/g,'').replace(/\s+/g,' ').trim();
    const percent=known?(recorded/known*100).toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'Belum ada data';
    const lines=['*PINTAR — HASIL PEMANTAUAN*','Periode: '+fmt(start)+' – '+fmt(end),'Sumber: '+(online?'Rekap online':'Impor rekap manual'),'','*Ringkasan*',
      'Jumlah pengrajin: '+rows.length,'Kepatuhan terpantau: '+percent,'Hari tercatat: '+recorded+' dari '+known+' hari terpantau','Hari belum ada data: '+unknown,
      'Penjualan: '+val(sales,known),'Biaya: '+val(cost,known),'Sisa kas: '+val(sales-cost,known)];
    if(detail){
      lines.push('','*Rekap per pengrajin*');
      const status={current:'Terkirim hari ini',pending:'Belum terkirim hari ini',never:'Belum pernah terkirim'};
      rows.forEach((r,i)=>{
        lines.push((i+1)+'. '+single(r.name)+' ('+single(r.code)+')'+(r.active===false?' · Nonaktif':''),'   Hari tercatat: '+r.recorded+'/'+r.known+' terpantau; '+r.unknown+' belum ada data',
          '   Penjualan: '+val(r.sales,r.known),'   Biaya: '+val(r.cost,r.known),'   Sisa kas: '+val(r.sales-r.cost,r.known),'   Sinkronisasi: '+(status[r.status]||'—'));
      });
    }
    lines.push('','Catatan: berdasarkan ringkasan terakhir yang diterima; hari belum tersinkron tidak dianggap terlewat. Bagikan hanya kepada penerima yang berwenang.');
    return lines.join('\n');
  }
  function whatsappUrl(message){
    const u=new URL('https://wa.me/');u.searchParams.set('text',message);
    const href=u.href.replace(/\+/g,'%20');
    // Conservative link size for browsers and app handlers. Longer reports can be copied in full.
    return href.length<=2000?href:null;
  }
  root.PintarMonitor={date,validDate,shift,days,summary,validateRows,validatePacket,summarize,read,write,config,saveConfig,Cloud,csv,download,money,shareReport,whatsappUrl};
})(typeof window==='undefined'?globalThis:window);
