"use server";
import {randomUUID} from "node:crypto";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {revalidatePath} from "next/cache";
import {collect,detail,encrypt,decrypt,valid,Issue,type Config} from "./gateway";
import {candidateKey,readLinks,vrbCandidates,type CxmsGroup} from "./candidates";
import {currentReport,partnerDirectory} from "@/lib/cxms/storage";
import {koreaDay} from "@/components/dashboard/revenue-series";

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
 const {data:prior,error}=await table().select("sealed,records").eq("owner_id",id).maybeSingle();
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
 await update(summary+" · 상세 확인 중",{records:{rows,fields:[],links:readLinks(prior?.records)},synced_at:new Date().toISOString()});
 stage="상세 확인";
 let fields:string[]=[],message=summary;
 try{
 fields=await detail(config,(rows.find(r=>r.code==="OP-26-0583")||rows[0]).no);
 message+=" · 상세 1건 응답 확인";
 }catch(e){message+=" · "+(e instanceof Issue?e.message:"상세 조회 실패")}
 await update(message,fields.length?{records:{rows,fields,links:readLinks(prior?.records)}}:{});
 revalidatePath("/dashboard/revenue/vrb");
 return message;
 }catch(e){
 const reason=e instanceof Issue?e.message:stage+" 실패";
 log(reason);
 if(started)await update(reason).catch(()=>{});
 return (started?"인증키 저장 완료 · ":"")+reason;
 }
}

export async function decideVrb(vrbNo:string,cxmsCode:string,approve:boolean){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)return "관리자 권한이 필요합니다.";
 if(typeof vrbNo!=="string"||typeof cxmsCode!=="string"||typeof approve!=="boolean")return "요청을 확인하세요.";
 const db=createAdminClient();
 const {data,error}=await db.from("partner_vrb_sync").select("records").eq("owner_id",auth.userId).maybeSingle();
 if(error||!data)return "VRB 저장소를 열 수 없습니다.";
 const links=readLinks(data.records);
 const [snapshot,directory]=await Promise.all([currentReport(auth.userId,true),partnerDirectory()]);
 const names=new Map(directory.map(d=>[d.id,d.name])),today=koreaDay(new Date()),groups=new Map<string,CxmsGroup>();
 for(const r of snapshot?.report.rows||[]){
  if(!r.code||r.type==="수주"||r.type==="매출"&&(!r.date||r.date>today||r.stage!=="결재완료"))continue;
  const g=groups.get(r.code)??{code:r.code,name:r.name,client:r.client,names:[],expected:null,sales:null};
  if(!g.name)g.name=r.name;if(!g.client)g.client=r.client;
  const n=names.get(r.id);if(n&&!g.names.includes(n))g.names.push(n);
  groups.set(r.code,g);
 }
 const candidate=vrbCandidates(data.records.rows||[],[...groups.values()],links)
   .find(c=>c.vrbNo===vrbNo&&c.cxmsCode===cxmsCode);
 if(!candidate)return "후보 조건이 바뀌었습니다. 새로고침 후 다시 확인하세요.";
 if(approve)links.approved[vrbNo]=cxmsCode;
 else if(!links.rejected.includes(candidateKey(vrbNo,cxmsCode)))links.rejected.push(candidateKey(vrbNo,cxmsCode));
 const {error:updateError}=await db.from("partner_vrb_sync")
   .update({records:{...data.records,links}}).eq("owner_id",auth.userId);
 if(updateError)return "저장하지 못했습니다.";
 revalidatePath("/dashboard/revenue/vrb");
 return approve?"연결을 승인했습니다.":"후보를 거절했습니다.";
}
