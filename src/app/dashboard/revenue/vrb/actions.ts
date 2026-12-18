"use server";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {revalidatePath} from "next/cache";
import {collect,encrypt,decrypt,Issue,type Config} from "./gateway";
export async function sync(input?:Config|"clear"){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)return "관리자 권한이 필요합니다.";
 const id=auth.userId;
 const table=()=>createAdminClient().from("partner_vrb_sync");
 try{
 if(input==="clear"){
 const {error}=await table().delete().eq("owner_id",id);
 if(error)throw error;
 revalidatePath("/dashboard/revenue/vrb");return "연결과 저장 목록을 삭제했습니다.";
 }
 let config:Config;
 if(input){
 const {list,detail,listKey,detailKey}=input;
 if(![list,detail,listKey,detailKey].every(x=>typeof x==="string"&&x.trim()))return "주소와 키 네 칸을 채워주세요.";
 config={list:list.trim(),detail:detail.trim(),listKey:listKey.trim(),detailKey:detailKey.trim()};
 }else{
 const {data,error}=await table().select("sealed").eq("owner_id",id).single();
 if(error||!data)return "먼저 연결 정보를 등록하세요.";
 config=decrypt(id,data.sealed);
 }
 const records=await collect(config);
 const {error}=await table().upsert({owner_id:id,sealed:encrypt(id,config),records,synced_at:new Date().toISOString()});
 if(error)throw error;
 revalidatePath("/dashboard/revenue/vrb");
 return "목록 "+records.rows.length+"건 저장 · 상세 1건 응답 확인";
 }catch(e){return e instanceof Issue?e.message:"저장 또는 연결 정보 확인에 실패했습니다. 기존 자료를 확인하세요."}
}
