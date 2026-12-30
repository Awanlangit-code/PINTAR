const assert=require('node:assert/strict');
require('../monitor-core.js');
const M=global.PintarMonitor;
const today=M.date(),y=M.shift(today,-1),old=M.shift(today,-2);
const state={tx:[
  {date:today,type:'income',category:'tahu',amount:100000,note:'PRIVATE'},
  {date:today,type:'expense',category:'kedelai',amount:25000.5,kg:3,note:'PRIVATE'},
  {date:old,type:'expense',category:'lain',amount:3000}
],nodays:{[today]:true,[y]:true}};
const rows=M.summary(state,old,today);
assert.deepEqual(rows,[
  {date:old,status:'tx',sales:0,cost:3000,kg:0},
  {date:y,status:'none',sales:0,cost:0,kg:0},
  {date:today,status:'tx',sales:100000,cost:25000.5,kg:3}
]);assert(!JSON.stringify(rows).includes('PRIVATE'));
const p=M.validatePacket({format:'PINTAR-REKAP-1',id:'local-test',name:'Test',start:old,asOf:today,exportedAt:new Date().toISOString(),rows});
assert.deepEqual(p.rows,rows);
assert.throws(()=>M.validateRows([...rows,rows[0]],old,today),/valid/);
assert.throws(()=>M.validateRows([{date:y,status:'none',sales:1,cost:0,kg:0}],old,today));
assert.throws(()=>M.validateRows([{date:'2025-02-31',status:'none',sales:0,cost:0,kg:0}],old,today));
const member={id:'a',name:'Test',start:old};
let s=M.summarize(member,p,old,today);
assert.equal(s.recorded,3);assert.equal(s.known,3);assert.equal(s.unknown,0);assert.equal(s.sales,100000);assert.equal(s.cost,28000.5);
s=M.summarize(member,null,old,today);assert.equal(s.unknown,3);assert.equal(s.known,0);assert.equal(s.status,'never');
s=M.summarize(member,{...p,asOf:y,rows:rows.slice(0,-1)},old,today);assert.equal(s.unknown,1);assert.equal(s.known,2);assert.equal(s.status,'pending');
state.tx=state.tx.filter(t=>t.type==='expense');assert.equal(M.summary(state,old,today).at(-1).sales,0);state.tx=[];state.nodays={};assert.deepEqual(M.summary(state,old,today),[]);
assert(M.csv([['=cmd','line, comma',-100]]).includes("'=cmd"));
assert.throws(()=>new M.Cloud({url:'https://evil.example',key:'sb_publishable_abc'}));
assert.throws(()=>new M.Cloud({url:'https://test.supabase.co',key:'sb_secret_abc'}));
assert.throws(()=>new M.Cloud({url:'https://test.supabase.co',key:'a.'+Buffer.from('{"role":"service_role"}').toString('base64url')+'.c'}));
const artisan={id:'a',role:'artisan',start_date:old};let pushed=null,failed=false;
global.fetch=async(url,opt)=>{
 const path=new URL(url).pathname,body=opt.body?JSON.parse(opt.body):null;
 let data,code=200;
 assert.equal(opt.headers.apikey,'sb_publishable_abc');
 if(path.endsWith('/token'))data={access_token:'token',refresh_token:'refresh',expires_in:3600,user:{id:'a'}};
 else if(path.endsWith('/pintar_members')){assert.equal(opt.headers.Authorization,'Bearer token');data=[artisan];}
 else if(path.endsWith('/pintar_sync')){assert.equal(opt.headers.Authorization,'Bearer token');pushed=body;if(failed)code=500;data=new Date().toISOString();}
 else throw Error('Unexpected path');
 return new Response(JSON.stringify(data),{status:code});
};
(async()=>{
 const api=new M.Cloud({url:'https://test.supabase.co',key:'sb_publishable_abc'});
 assert.equal((await api.login('a@example.com','password')).role,'artisan');
 await api.push(today,rows);assert.deepEqual(pushed,{p_as_of:today,p_rows:rows});failed=true;await assert.rejects(()=>api.push(today,rows),/500/);failed=false;await api.push(today,[]);
 assert.deepEqual(pushed.p_rows,[]);await api.logout();await assert.rejects(()=>api.push(today,rows),/Masuk/);
 console.log('PASS: aggregation (decimal amounts), privacy, leave day, duplicate/invalid data rejection, status unknown, edits/deletions, CSV injection guard, config key validation, mock API login/sync/retry/logout');
})().catch(e=>{console.error(e);process.exitCode=1});
