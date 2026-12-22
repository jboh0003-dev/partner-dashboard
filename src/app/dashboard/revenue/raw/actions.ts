"use server";
import {vrbIndex} from "@/lib/cxms/vrb-index";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {applyDecisions,partnerDirectory} from "@/lib/cxms/storage";
import {kinds} from "@/lib/cxms/decisions";
import {revalidatePath} from "next/cache";

export async function readRaw(){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)return null;
 const {data,error}=await createAdminClient().from("partner_cxms_current").select("version_id,report,saved_by").eq("singleton",true).maybeSingle();
 if(error||!data)return null;
 const owner=data.saved_by===auth.userId;
 const partial=!data.report.review;
 const targets=owner?data.report.rows.filter((r:{type:string})=>r.type==="수주"||r.type==="영업기회").map((r:{id:string;code:string;order?:string;name:string})=>({partner:r.id,key:JSON.stringify([r.id,r.code,r.order||""]),label:[r.code,r.order||"인벤토리",r.name].filter(Boolean).join(" · ")})) as {partner:string;key:string;label:string}[]:[];
 const entries=await applyDecisions(data.report);
 const lookup=await vrbIndex(auth.userId);
 for(const e of entries)e.vrb=lookup(e.code);
 return {owner,targets,version:String(data.version_id),entries:owner?entries:entries.filter(e=>!!e.original).map(e=>({...e,note:""})),partial,partners:await partnerDirectory()};
}
export async function saveRaw(version:string,key:string,revision:number,partner:string,kind:string,note:string,reset:boolean,link:string){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)return false;
 const current=await readRaw();
 if(!current?.owner||current.version!==version||!kinds.some(k=>k===kind)||typeof note!=="string"||note.length>500||typeof reset!=="boolean")return false;
 const entry=current.entries.find(e=>e.key===key);
 if(!entry||entry.locked||entry.revision!==revision||(!reset&&partner!==""&&!current.partners.some(p=>p.id===partner)))return false;
 if(typeof link!=="string"||(!reset&&link&&!current.targets.some(t=>t.partner===partner&&t.key===link)))return false;
 const {error}=await createAdminClient().from("partner_cxms_decisions").insert({editor:auth.userId,sale_key:key,revision:revision+1,decision:{link:reset?"":link,partner:reset?entry.original:partner,kind:reset?kinds[0]:kind,note:reset?"":note.trim(),reset,amount:entry.amount}});
 if(error)return false;
 revalidatePath("/dashboard");revalidatePath("/dashboard/revenue");revalidatePath("/dashboard/revenue/raw");
 return true;
}
