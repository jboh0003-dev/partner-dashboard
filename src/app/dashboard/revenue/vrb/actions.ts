"use server";
import {randomUUID} from "node:crypto";
import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {revalidatePath} from "next/cache";
import {collect,detail,encrypt,decrypt,valid,request,Issue,type Config} from "./gateway";
import {candidateKey,groupCxmsForVrb,readLinks,vrbCandidates} from "./candidates";
import {currentReport,partnerDirectory,applyDecisions} from "@/lib/cxms/storage";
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
 const names=new Map(directory.map(d=>[d.id,d.name])),today=koreaDay(new Date());
 const groups=groupCxmsForVrb(snapshot?.report.rows||[],names,today);
 const candidate=vrbCandidates(data.records.rows||[],groups,links)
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

export async function loadCandidateDetail(vrbNo:string,cxmsCode:string){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)throw Error("관리자 권한이 필요합니다.");
 if(typeof vrbNo!=="string"||typeof cxmsCode!=="string")throw Error("잘못된 요청");
 const id=auth.userId,db=createAdminClient();
 const [{data:sync,error},{data:cxms,error:cxmsError},directory]=await Promise.all([
  db.from("partner_vrb_sync").select("records,sealed,attempt_id").eq("owner_id",id).maybeSingle(),
  db.from("partner_cxms_current").select("saved_by,report,saved_at").eq("singleton",true).maybeSingle(),partnerDirectory()
 ]);
 if(error||cxmsError||!sync||!cxms)throw Error("원본 조회 실패");
 const report= cxms.report as import("@/lib/cxms/model").Snapshot["report"];
 await applyDecisions(report);
 const names=new Map(directory.map(d=>[d.id,d.name])),today=koreaDay(new Date());
 const groups=groupCxmsForVrb(report.rows,names,today);
 const candidate=vrbCandidates(sync.records.rows||[],groups,readLinks(sync.records)).find(c=>c.vrbNo===vrbNo&&c.cxmsCode===cxmsCode);
 if(!candidate)throw Error("후보가 변경되었습니다.");
 const row=(sync.records.rows as import("./gateway").Row[]).find(r=>r.no===vrbNo&&r.code===candidate.vrbCode)!;
 const group=groups.find(g=>g.code===cxmsCode)!;
 const {isApprovedOrder}=await import("@/lib/cxms/model");
 const {isApprovedSale,saleWithinCutoff}=await import("@/lib/cxms/sales-policy");
 const owner=cxms.saved_by===id;
 const projectRows=report.rows.filter(r=>r.code===cxmsCode);
 const toSafe=(r:import("@/lib/cxms/model").Item)=>({
  ref:r.ref,date:r.date,stage:r.stage,status:r.status||"",type:r.businessType||"",
  amount:r.amount,partner:names.get(r.id)||"",buyer:r.buyer||"",products:r.products||[],
  product:r.product??null,goods:r.goods??null,service:r.service??null,maintenance:r.maintenance??null,
  detail:owner?r.detail??null:null
 });
 const orders=projectRows.filter(isApprovedOrder),sales=projectRows.filter(r=>isApprovedSale(r)&&saleWithinCutoff(r,today)&&r.amount!=null);
 const {data:cache}=await db.from("partner_vrb_checks").select("payload").eq("owner_id",id).gte("slot",0).contains("payload",{results:[{no:vrbNo}]}).limit(50);
 let v:any=null,pics:any[]=[],source="",notice="";
 const hit=cache?.filter(x=>x.payload?.attempt===sync.attempt_id).flatMap(x=>x.payload?.results||[]).find((x:any)=>x.no===vrbNo&&x.v?.vrbNo===vrbNo&&x.v?.prjctCd===row.code);
 if(hit){v=hit.v;pics=hit.pics||[];source="저장된 VRB 상세 검증 기록";}
 else{
  try{
   const c=decrypt(id,sync.sealed);
   const obj=await request(c.detail,c.detailKey,{subPath:"main/data-by-vrb-no",vrbNo},"상세");
   if(obj.vrbNo!==vrbNo||obj.prjctCd!==row.code)throw Error("VRB 상세 식별 불일치");
   v=obj;source="VRB 실시간 상세";
   const ids=[...new Set<string>([v.biz,v.pfls].flat().map(x=>String(x?.bfrVrbIdntfNo||x?.vrbIdntfNo||"")).filter(Boolean))].slice(0,2);
   pics=await Promise.all(ids.map(vrbIdntfNo=>request(c.detail,c.detailKey,{subPath:"pic/list",vrbIdntfNo},"담당자").catch(()=>null)));
  }catch{notice="VRB 상세를 조회하지 못했습니다. 목록 정보만 표시합니다. 상세 확인 후 승인하세요.";}
 }
 const str=(x:unknown)=>typeof x==="string"||typeof x==="number"?String(x).trim().slice(0,1600):"";
 const list=(x:any):any[]=>Array.isArray(x)?x:x&&typeof x==="object"?[x]:[];
 const meeting=(x:any)=>({date:str(x.vrbYmd),status:str(x.mtgPrgrsSttsNm),progress:str(x.prgstsNm),estimates:list(x.relEstmtSeqList).map(y=>str(y.bsnsNm)).filter(Boolean)});
 const people=pics.flatMap(p=>list(p?.result?.content)).map(p=>({name:str(p.mberNm),dept:str(p.deptNm),role:str(p.picRoleNm)})).filter(p=>p.name||p.dept||p.role);
 const uniquePeople=people.filter((p,i)=>people.findIndex(q=>JSON.stringify(q)===JSON.stringify(p))===i);
 return {vrb:{...row,source,notice,meetings:[...list(v?.biz).map(x=>({kind:"사업",...meeting(x)})),...list(v?.pfls).map(x=>({kind:"비용",...meeting(x)})),...list(v?.pflsPoc).map(x=>({kind:"PoC",...meeting(x)}))],people:uniquePeople},
  cxms:{...group,savedAt:cxms.saved_at as string,owner,inventory:projectRows.filter(r=>r.type==="영업기회").map(toSafe),orders:orders.slice(0,50).map(toSafe),orderCount:orders.length,saleRows:sales.slice(0,50).map(toSafe),saleCount:sales.length}};
}
