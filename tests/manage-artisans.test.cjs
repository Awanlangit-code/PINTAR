// Node.js 22.13+: mock Supabase server + Edge Function, tanpa kredensial/database nyata.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync(path.join(__dirname,'../supabase/functions/pintar-manage-artisans/index.ts'),'utf8')).replace(/^import .*supabase-js.*;$/m,'');
let handler,caller={role:'team',active:true},createCalls=0,registerCalls=0,deleteCalls=0,updateCalls=0,duplicate=false,registerFails=false,unknownToken=false,updateTarget;
const id='10000000-0000-4000-8000-000000000001',newId='20000000-0000-4000-8000-000000000002';
let members=[{id,code:'P-001',name:'Pengrajin Uji',role:'artisan',active:true,start_date:'2026-12-30'}];
let patchUsed,createOptions;
function builder(){
 let query={filters:{},patch:null};
 const chain={
  select(){return chain;},eq(k,v){query.filters[k]=v;return chain;},order(){return chain;},update(p){query.patch=p;patchUsed=p;return chain;},
  async maybeSingle(){
   if(query.patch){updateCalls++;updateTarget=query.filters;const row=members.find(x=>x.id===query.filters.id&&x.role===query.filters.role);if(row)Object.assign(row,query.patch);return {data:row||null,error:null};}
   if(query.filters.id==='caller')return {data:caller,error:null};
   return {data:members.find(x=>x.id===query.filters.id)||null,error:null};
  },
  async range(a,b){return {data:members.filter(x=>x.role===query.filters.role).slice(a,b+1),error:null};}
 };
 return chain;
}
const admin={
 auth:{getUser:async token=>({data:{user:unknownToken?null:{id:'caller'}},error:unknownToken?{}:null}),admin:{
  createUser:async p=>{createCalls++;createOptions=p;return duplicate?{data:{user:null},error:{code:'email_exists'}}:{data:{user:{id:newId}},error:null};},
  deleteUser:async id=>{assert.equal(id,newId);deleteCalls++;return{error:null};}
 }},
 from:()=>builder(),
 rpc:async(name,p)=>{registerCalls++;assert.equal(name,'pintar_register_artisan');assert.equal(p.p_user_id,newId);if(registerFails)return{data:null,error:{}};const row={id:newId,code:'P-002',name:p.p_name,role:'artisan',start_date:p.p_start,active:true};members.push(row);return{data:row,error:null};}
};
const context={Error,Response,Request,TextEncoder,Deno:{env:{get(k){return {SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEYS:'{"default":"test-server-only"}'}[k];}},serve(fn){handler=fn;}},createClient(url,key){assert.equal(key,'test-server-only');return admin;}};
vm.createContext(context);vm.runInContext(source,context);
const origin='https://awanlangit-code.github.io';
async function req(body,{token='abc.def.ghi',method='POST',from=origin}={}){
 const headers={origin:from,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
 const r=await handler(new Request('https://example.supabase.co/functions/v1/pintar-manage-artisans',{method,headers,body:method==='OPTIONS'?undefined:JSON.stringify(body)}));
 return {status:r.status,data:r.status===204?null:await r.json()};
}
(async()=>{
 assert.equal((await req({}, {method:'OPTIONS',token:''})).status,204);
 assert.equal((await req({action:'list'},{from:'https://evil.example'})).status,403);
 assert.equal((await req({action:'list'},{token:''})).status,401);
 unknownToken=true;assert.equal((await req({action:'list'})).status,401);unknownToken=false;
 caller={role:'artisan',active:true};assert.equal((await req({action:'list'})).status,403);
 assert.equal((await req({action:'create'})).status,403);assert.equal(createCalls,0);
 caller={role:'team',active:false};assert.equal((await req({action:'list'})).status,403);
 caller={role:'team',active:true};assert.equal((await req({action:'list'})).data.members.length,1);
 const data={action:'create',name:'Pengrajin Kedua',email:'user@example.test',password:'MockPassword!1234',start_date:'2026-12-30',consent:true,role:'team'};
 assert.equal((await req({...data,consent:false})).status,400);
 assert.equal((await req({...data,start_date:'2026-02-30'})).status,400);
 assert.equal((await req({...data,password:'short'})).status,400);assert.equal(createCalls,0);
 duplicate=true;assert.equal((await req(data)).status,409);duplicate=false;
 registerFails=true;assert.equal((await req(data)).status,503);assert.equal(deleteCalls,1);registerFails=false;
 const created=await req(data);assert.equal(created.status,201);assert.equal(created.data.member.code,'P-002');assert.equal(created.data.member.role,'artisan');
 assert.equal(createOptions.email_confirm,true);assert.equal('role' in createOptions,false);assert(!JSON.stringify(created).includes(data.password));assert(!JSON.stringify(created).includes('test-server-only'));
 const changed=await req({action:'update',id:newId,name:'Nama Baru',start_date:'2026-12-31',role:'team',code:'T-002',active:false});
 assert.equal(changed.status,200);assert.equal(changed.data.member.name,'Nama Baru');assert.equal(changed.data.member.role,'artisan');assert.equal(changed.data.member.code,'P-002');assert.equal(changed.data.member.active,true);
 assert.equal(updateTarget.role,'artisan');assert.deepEqual(Object.keys(patchUsed).sort(),['name','start_date']);
 assert.equal((await req({action:'set_active',id:newId,active:'false'})).status,400);
 assert.equal((await req({action:'set_active',id:newId,active:false})).data.member.active,false);
 assert.equal((await req({action:'set_active',id:newId,active:true})).data.member.active,true);
 assert.equal((await req({action:'update',id:'30000000-0000-4000-8000-000000000003',name:'Team',start_date:'2026-12-31'})).status,404);
 assert.equal((await req({action:'list'})).data.members.length,2);
 console.log('PASS Edge Function mock: CORS, JWT, team-only/active role, validation, create+code, duplicate, rollback, edit restriction, deactivate/reactivate.');
})().catch(e=>{console.error(e);process.exitCode=1;});
