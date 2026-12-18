"use server";
import {randomUUID} from "node:crypto";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {revalidatePath} from "next/cache";
import {collect,detail,encrypt,decrypt,valid,Issue,type Config} from "./gateway";

export async function sync(input?:Config|"clear"){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)return "관리자 권한이 필요합니다.";
 const id=auth.userId,attempt=randomUUID();
 const db=createAdminClient(),table=()=>db.from("partner_vrb_sync");
 const log=(stage:string)=>console.info("VRB",attempt,stage);
 let started=false,stage="연결 확인";
 async function update(diagnostic:string,extra:Record<string,unknown>={}){
   log(diagnostic);
   const {error,data}=await table().update({...extra,diagnostic}).eq("owner_id",id).eq("attempt_id",attempt).select("attempt_id").maybeSingle();
   if(error||!data)throw new Issue("저장 실패 또는 다른 갱신 요청이 시작됐습니다.");
 }
 try{
 log(stage);
 if(input==="clear"){
 const {error}=await table().delete().eq("owner_id",id);
 if(error)throw error;
 revalidatePath("/dashboard/revenue/vrb");return "연결과 저장 목록을 삭제했습니다.";
 }
 const {data:prior,error}=await table().select("sealed").eq("owner_id",id).maybeSingle();
 if(error)throw error;
 let config:Config;
 if(input){
 const {list,detail,listKey,detailKey}=input;
 if(![list,detail,listKey,detailKey].every(x=>typeof x==="string"&&x.trim()))throw new Issue("주소와 키 네 칸을 채워주세요.");
 config={list:list.trim(),detail:detail.trim(),listKey:listKey.trim(),detailKey:detailKey.trim()};
 }else{
 if(!prior)return "먼저 연결 정보를 등록하세요.";
 config=decrypt(id,prior.sealed);
 }
 if(!valid(config))throw new Issue("목록·정보 조회 주소가 서로 다른지, 인증키만 복사했는지 확인하세요.");
 stage="연결 정보 저장";
 const state={attempt_id:attempt,attempt_at:new Date().toISOString(),diagnostic:"인증키 저장 완료 · 목록 요청 준비",sealed:encrypt(id,config)};
 const saved=prior?await table().update(state).eq("owner_id",id).select("attempt_id").single():await table().insert({...state,owner_id:id,records:{rows:[],fields:[]}}).select("attempt_id").single();
 if(saved.error)throw new Issue(stage+" 실패 · "+(saved.error.code?.match(/^[A-Z0-9]{4,12}$/)?.[0]||"DB"));
 started=true;
 stage="목록 조회";
 const {rows,duplicates}=await collect(config,(page,n)=>update("목록 "+page+"쪽 조회 중 · "+n+"건 처리"));
 stage="목록 저장";
 const summary="목록 "+rows.length+"건 저장"+(duplicates?" · 중복 "+duplicates+"건 제외":"");
 await update(summary+" · 상세 확인 중",{records:{rows,fields:[]},synced_at:new Date().toISOString()});
 stage="상세 확인";
 let fields:string[]=[],message=summary;
 try{
 fields=await detail(config,(rows.find(r=>r.code==="OP-26-0583")||rows[0]).no);
 message+=" · 상세 1건 응답 확인";
 }catch(e){message+=" · "+(e instanceof Issue?e.message:"상세 조회 실패")}
 await update(message,fields.length?{records:{rows,fields}}:{});
 revalidatePath("/dashboard/revenue/vrb");
 return message;
 }catch(e){
 const reason=e instanceof Issue?e.message:stage+" 실패";
 log(reason);
 if(started)await update(reason).catch(()=>{});
 return (started?"인증키 저장 완료 · ":"")+reason;
 }
}
