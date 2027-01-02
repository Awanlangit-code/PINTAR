const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
require('../monitor-core.js');
const M=global.PintarMonitor,today=M.date(),start=M.shift(today,-2),y=M.shift(today,-1);
const p={start,asOf:y,exportedAt:new Date().toISOString(),rows:[{date:start,status:'tx',sales:1500000,cost:50000,kg:2}]};
const a=M.summarize({id:'a',code:'P-001',name:'Pengrajin A',start,password:'SECRET',email:'private@example.com'},p,start,today);
const b=M.summarize({id:'b',code:'P-002',name:'Pengrajin B',start},null,start,today);
const report=M.shareReport([a,b],start,today,{online:true});
assert.match(report,/Jumlah pengrajin: 2/);assert.match(report,/Kepatuhan terpantau: 50%/);
assert.match(report,/Hari tercatat: 1 dari 2 hari terpantau/);assert.match(report,/Hari belum ada data: 4/);
assert.match(report,/Penjualan: Rp 1\.500\.000/);assert.match(report,/Biaya: Rp 50\.000/);assert.match(report,/Sisa kas: Rp 1\.450\.000/);
assert(!report.includes(a.name)&&!report.includes(a.code));assert(!report.includes('SECRET')&&!report.includes('private@example.com'));
const detailed=M.shareReport([a,b],start,today,{detail:true});
assert.match(detailed,/Pengrajin A \(P-001\)/);assert.match(detailed,/Pengrajin B \(P-002\)/);assert.match(detailed,/Sumber: Impor rekap manual/);assert.match(detailed,/Penjualan: Belum ada data/);
const noData=M.shareReport([b],start,today);assert.match(noData,/Kepatuhan terpantau: Belum ada data/);assert.match(noData,/Sisa kas: Belum ada data/);
assert.throws(()=>M.shareReport([],start,today));assert.throws(()=>M.shareReport([a],today,start));
const text='a + b & c # d ? 😀\n*PINTAR*',link=M.whatsappUrl(text);
assert.equal(new URL(link).origin,'https://wa.me');assert.equal(new URL(link).searchParams.get('text'),text);
assert.equal(M.whatsappUrl('x'.repeat(3000)),null);
assert(!M.shareReport([{...a,name:'Alice\n*Penjualan*'}],start,today,{detail:true}).includes('Alice\n'));
class Element{
 constructor(){this.value='';this.children=[];this.style={};this.attrs={};this.hidden=false;this.checked=false;this.disabled=false;}
 addEventListener(ev,f){this['on'+ev]=f;}
 setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];delete this[k];}
 replaceChildren(...x){this.children=x;}append(...x){this.children.push(...x);}
 focus(){}scrollIntoView(){}select(){}setSelectionRange(){}
}
const html=fs.readFileSync(path.join(__dirname,'../monitor.html'),'utf8'),ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],new Element()]));
function $(id){assert(ids.has(id),'Missing HTML element '+id);return ids.get(id);}
$('period').value='30';let clipboard='';
const ctx={window:{PintarMonitor:M,PintarManage:{setSession(){}}},document:{querySelector:s=>$(s.slice(1)),createElement:()=>new Element()},navigator:{clipboard:{writeText:async t=>{clipboard=t;}}},confirm:()=>true,Date};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../monitor-dashboard.js'),'utf8'),ctx);
(async()=>{
 assert($('shareWA').disabled);assert($('sharePanel').hidden);
 const pkt=(id,name,rows)=>({format:'PINTAR-REKAP-1',id,name,start,asOf:today,exportedAt:new Date().toISOString(),rows});
 const f=obj=>({size:100,text:async()=>JSON.stringify(obj)});
 await $('files').onchange({target:{value:'',files:[f(pkt('test-id-a','Ayu',p.rows)),f(pkt('test-id-b','Budi',[]))]}});
 $('from').value=start;$('from').onchange();assert(!$('shareWA').disabled);$('shareWA').onclick();
 assert(!$('sharePanel').hidden);assert.match($('sharePreview').value,/Jumlah pengrajin: 2/);assert(!$('shareLink').hidden);
 assert.equal(new URL($('shareLink').href).searchParams.get('text'),$('sharePreview').value);
 $('shareDetailOption').checked=true;$('shareDetailOption').onchange();assert.match($('sharePreview').value,/Ayu/);assert.match($('sharePreview').value,/Budi/);
 await $('shareCopy').onclick();assert.equal(clipboard,$('sharePreview').value);
 $('search').value='Ayu';$('search').oninput();assert($('sharePanel').hidden);assert.equal($('sharePreview').value,'');assert(!$('shareLink').href);
 $('shareWA').onclick();assert.match($('sharePreview').value,/Jumlah pengrajin: 1/);assert(!$('shareDetailOption').checked);
 $('search').value='zzz';$('search').oninput();assert($('shareWA').disabled);assert($('sharePanel').hidden);
 $('search').value='';$('search').oninput();$('shareWA').onclick();$('from').value=M.shift(today,1);$('from').onchange();assert($('shareWA').disabled);assert($('sharePanel').hidden);assert(!$('shareLink').href);
 $('from').value=start;$('from').onchange();$('shareWA').onclick();$('shareClose').onclick();assert($('sharePanel').hidden);
 await $('files').onchange({target:{value:'',files:Array.from({length:15},(_,i)=>f(pkt('test-id-long-'+i,'Nama Pengrajin '+i,p.rows)))}});
 $('shareWA').onclick();$('shareDetailOption').checked=true;$('shareDetailOption').onchange();
 assert($('shareLink').hidden);assert.match($('shareHint').textContent,/terlalu panjang/);await $('shareCopy').onclick();assert.equal(clipboard,$('sharePreview').value);
 $('clear').onclick();assert($('sharePanel').hidden);assert(!$('sharePreview').value);assert($('shareWA').disabled);
 console.log('PASS: WhatsApp report totals, unknown days, privacy, URL encoding, detailed option, importing and filtering, invalid/empty periods, preview reset, copying, long report fallback.');
})().catch(e=>{console.error(e);process.exitCode=1;});
