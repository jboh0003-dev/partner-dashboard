import "server-only";
import {createAdminClient} from "@/lib/supabase/admin";

// undefined = no usable snapshot, empty string = checked but unmatched
export async function vrbIndex(owner:string){
 const map=new Map<string,Set<string>>();
 try {
 const {data,error}=await createAdminClient().from("partner_vrb_sync").select("records,synced_at").eq("owner_id",owner).maybeSingle();
 if(!error&&data?.synced_at&&Array.isArray(data.records?.rows)){
 for(const r of data.records.rows){
 const code=String(r?.code??"").trim().toUpperCase(), no=String(r?.no??"").trim();
 if(!code||!no)continue;
 if(!map.has(code))map.set(code,new Set());
 map.get(code)!.add(no);
 }
 }
 }catch{map.clear()}
 return (code:string)=>map.size?[...(map.get(code.trim().toUpperCase())??[])].join(", "):undefined;
}
