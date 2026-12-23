import "server-only";
import {createAdminClient} from "@/lib/supabase/admin";
import type {VrbLink} from "./model";

// undefined = no usable snapshot, empty string = checked but unmatched
async function loadVrb(owner:string){
 const byCode=new Map<string,VrbLink[]>();
 let usable=false;
 try {
 const {data,error}=await createAdminClient().from("partner_vrb_sync").select("records,synced_at").eq("owner_id",owner).maybeSingle();
 if(!error&&data?.synced_at&&Array.isArray(data.records?.rows)&&data.records.rows.length){
 usable=true;
 const approved=(data.records.links?.approved&&typeof data.records.links.approved==="object")
   ?data.records.links.approved as Record<string,string>:{};
 for(const r of data.records.rows){
 const no=String(r?.no??"").trim();
 const rawCode=String(r?.code??"").trim();
 // 승인 연결된 VRB는 승인된 CXMS 프로젝트 코드 기준으로 붙인다.
 const code=(approved[no]||rawCode).trim().toUpperCase();
 if(!code||!no)continue;
 const link:VrbLink={no,code:rawCode,name:String(r?.name??""),client:String(r?.client??""),
   biz:String(r?.biz??""),cost:String(r?.cost??""),type:String(r?.type??""),approved:!!approved[no]};
 const list=byCode.get(code)??[];
 if(!list.some(v=>v.no===no))list.push(link);
 byCode.set(code,list);
 }
 }
 }catch{byCode.clear();usable=false}
 return {usable,byCode};
}

export async function vrbLookup(owner:string){
 const {usable,byCode}=await loadVrb(owner);
 const detail=(code:string):VrbLink[]|undefined=>usable?(byCode.get(code.trim().toUpperCase())??[]):undefined;
 const numbers=(code:string)=>{const list=detail(code);return list?list.map(v=>v.no).join(", "):undefined};
 return {numbers,detail};
}

export async function vrbIndex(owner:string){
 return (await vrbLookup(owner)).numbers;
}
