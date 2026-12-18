"use server";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {request,decrypt,Issue,type Row} from "../gateway";
function trim(o:any,k="",depth=0):any{
 if(depth>9||/token|password|credit|tel|phone|mobile|email|addr|secret|file|login|photo|sign|auth|html|password/i.test(k))return;
 if(Array.isArray(o))return o.slice(0,50).map(x=>trim(x,k,depth+1));
 if(o&&typeof o==="object")return Object.fromEntries(Object.entries(o).map(([key,v])=>[key,trim(v,key,depth+1)]));
 if(typeof o==="string"&&o.length<=160&&!/@|010[- ]?\d{4}|https?:|[A-Za-z0-9]{30}/.test(o)&&/nm|name|role|type|stts|idntf|vrbNo|prjct|amt|price|ymd|dept|org|emp|pic|sales|cd$|title|status|message/i.test(k))return o;
 if(typeof o==="number"&&/amt|idntf|price|cost|rate/.test(k.toLowerCase()))return o;
}
export async function batch(pos:number):Promise<{next:number;msg:string}>{
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId||!Number.isInteger(pos)||pos< -1)throw Error();
 const owner_id=auth.userId,db=createAdminClient(),table=()=>db.from("partner_vrb_checks");
 const {data}=await db.from("partner_vrb_sync").select("sealed,records,attempt_id").eq("owner_id",owner_id).single();
 if(!data)throw Error();
 const c=decrypt(owner_id,data.sealed);
 const fail=(e:unknown)=>e instanceof Issue?e.message:"조회 실패";
 async function save(payload:unknown){
 if((await table().upsert({owner_id,slot:pos,payload})).error)throw Error();
 }
 if(pos===-1){
 const map=new Map<string,Row>(data.records.rows.map((r:Row)=>[r.no,r]));
 const coverage:any[]=[];
 const queries:Record<string,string>[]=[{usePagination:"false"},{page:"0",pageSize:"100",usePagination:"true"},{keyWord:"농협",usePagination:"false"},{keyWord:"스토리지",usePagination:"false"}];
 for(const q of queries){
 try{
 const a=(await request(c.list,c.listKey,q,"목록")).content;
 const before=map.size;
 for(const r of a)if(r.vrbNo&&!map.has(r.vrbNo))map.set(r.vrbNo,{no:r.vrbNo,code:r.prjctCd||"",name:r.prjctNm||"",client:r.clientNm||"",biz:r.bizMtgPrgrsSttsNm||"",cost:r.pflsMtgPrgrsSttsNm||"",type:r.vrbBizTypeNm||""});
 coverage.push([q,a.length,map.size-before]);
 }catch(e){coverage.push([q,fail(e)])}
 }
 const rows=[...map.values()];
 if(rows.length>data.records.rows.length){
 const saved=await db.from("partner_vrb_sync").update({records:{...data.records,rows},diagnostic:"목록 교차 확인 "+rows.length+"건"}).eq("owner_id",owner_id).eq("attempt_id",data.attempt_id).select("attempt_id").single();
 if(saved.error)throw Error();
 }
 const priority=(r:Row)=>Number(/농협|스토리지|튠시스템|OP-26-0583/.test(JSON.stringify(r)));
 await save({coverage,attempt:data.attempt_id,nos:rows.sort((a,b)=>priority(b)-priority(a)).map(r=>r.no)});
 return {next:0,msg:rows.length+"건 대조 시작"};
 }
 const {data:start}=await table().select("payload").eq("owner_id",owner_id).eq("slot",-1).single();
 if(!start)throw Error();
 const {nos,attempt}=start.payload;
 if(attempt!==data.attempt_id||pos>=nos.length)throw Error();
 const todo:string[]=nos.slice(pos,pos+12),results:any[]=[];
 await Promise.all(Array.from({length:3},async()=>{
 while(todo.length){
 const no=todo.shift()!;
 try{
 const v=await request(c.detail,c.detailKey,{subPath:"main/data-by-vrb-no",vrbNo:no},"상세");
 if(v.vrbNo!==no)throw Error();
 const pics:any[]=[];
 const ids=new Set<string>();
 for(const group of [v.biz,v.pfls].flat()){
 const id=group?.bfrVrbIdntfNo??group?.vrbIdntfNo;
 if(id)ids.add(String(id));
 }
 for(const id of [...ids].slice(0,2)){
 try{pics.push(trim(await request(c.detail,c.detailKey,{subPath:"pic/list",vrbIdntfNo:id},"담당자")))}
 catch(e){pics.push(fail(e))}
 }
 results.push({no,v:trim(v),pics,keys:pos===0?[Object.keys(v.biz||{}),Object.keys(v.pfls||{})]:undefined});
 }catch(e){results.push({no,error:fail(e)})}
 }
 }));
 await save({attempt,results});
 const end=pos+results.length;
 return {next:end>=nos.length?-1:end,msg:end+" / "+nos.length+"건 처리"};
}
