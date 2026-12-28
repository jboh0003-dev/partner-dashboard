import {getCachedViewerAuthContext} from "@/lib/auth/require-admin";
import {canViewRevenue,currentReport,partnerDirectory} from "@/lib/cxms/storage";
import {vrbLookup} from "@/lib/cxms/vrb-index";
import {buildProjects} from "@/lib/cxms/projects";
import {headers,rowKey,reviewKey,projectRows,exportRow,excludedRow,type Cell} from "@/lib/cxms/export-data";
import ExcelJS from "exceljs";

export const dynamic="force-dynamic";
export const maxDuration=60;
const safe=(v:Cell)=>typeof v==="string"&&v.length>32700?v.slice(0,32670)+"… [길이 제한]":v??null;
function csv(rows:Cell[][]){
 return "\ufeff"+rows.map(row=>row.map(v=>{const s=String(v??"");return '"'+(typeof v==="string"&&/^[\s\uFEFF]*[=+@-]/.test(s)?"'":"")+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
}
export async function POST(req:Request){
 const auth=await getCachedViewerAuthContext();
 if(!canViewRevenue(auth))return new Response("권한이 없습니다.",{status:403});
 try{
 const {version,scope,year,keys,format,mode}=await req.json();
 if(!["current","year","all"].includes(scope)||!["csv","xlsx"].includes(format)||!Array.isArray(keys)||keys.length>20000||keys.some(k=>typeof k!=="string"||k.length>2000)||scope==="year"&&!/^20\d\d$/.test(year))return new Response("다운로드 조건 오류",{status:400});
 const owner=auth.role==="admin"?auth.user?.id:undefined;
 // Same detail permission as the project-detail viewer. Reconcile using the original snapshot.
 const snapshot=await currentReport(owner,true,true);
 if(!snapshot||snapshot.version!==version)return new Response("데이터가 갱신되었습니다. 화면 새로고침 후 다시 다운로드하세요.",{status:409});

 if(owner){
  const lookup=await vrbLookup(owner);
  for(const r of snapshot.report.rows){r.vrb=lookup.numbers(r.code);r.vrbLinks=lookup.detail(r.code)}
  for(const r of snapshot.report.review??[])r.vrb=lookup.numbers(r.code);
 }
 const names=new Map((await partnerDirectory()).map(p=>[p.id,p.name])),wanted=new Set(keys);
 const selectedMode=scope==="current"&&(mode==="솔루션"||mode==="유지보수")?mode:"전체 매출";
 const selectedValue=(r:import("@/lib/cxms/model").Item)=>r.type!=="매출"?null:selectedMode==="솔루션"?r.product:selectedMode==="유지보수"?r.maintenance:r.amount;
 const allHeaders=[...headers,"선택 매출 기준","선택 매출금액(원)"];
 const data:Cell[][]=[],summary:Cell[][]=[],review:Cell[][]=[];
 const sum=(a:(number|null|undefined)[])=>a.some(v=>v!=null)?a.reduce<number>((n,v)=>n+(v??0),0):null;
 for(const p of buildProjects(snapshot.report.rows)){
  const rows=projectRows(p).filter(r=>scope==="all"||scope==="year"&&r.year===year||scope==="current"&&wanted.has(rowKey(p,r)));
  if(!rows.length)continue;
  for(const r of rows)data.push([...exportRow(p,r,names.get(p.id)??"기존 파트너"),r.type==="매출"?selectedMode:"",selectedValue(r)]);
  const orders=rows.filter(r=>r.type==="수주"),sales=rows.filter(r=>r.type==="매출");
  summary.push([names.get(p.id),p.code,p.name,p.client,p.category,p.inventory?.stage,p.inventory?.amount,p.orders.length,p.noOrder?"수주 없음":"",orders.length,sum(orders.map(r=>r.amount)),sales.length,sum(sales.map(r=>r.amount)),sum(sales.map(r=>r.product)),sum(sales.map(r=>r.maintenance)),p.vrb===undefined?"미조회":p.vrb?"연결":"미연결",p.vrb,sum(sales.map(selectedValue))]);
 }
 for(const [i,r] of (snapshot.report.review??[]).entries())if(scope==="all"||scope==="year"&&r.year===year||scope==="current"&&wanted.has(reviewKey(r,i)))review.push(excludedRow(r));
 if(scope==="current"&&data.length+review.length!==wanted.size)return new Response("화면과 최신 자료의 선택 행이 다릅니다. 새로고침 후 다시 다운로드하세요.",{status:409});
 const filename="Partner_Connect_"+(scope==="all"?"all":scope==="year"?year:"filtered")+"."+format;
 const responseHeaders={"Content-Disposition":'attachment; filename="'+filename+'"',"Cache-Control":"private, no-store"};
 if(format==="csv")return new Response(csv([allHeaders,...data,...review.map(r=>[...r,null,null])]),{headers:{...responseHeaders,"Content-Type":"text/csv; charset=utf-8"}});
 const w=new ExcelJS.Workbook();
 function sheet(name:string,h:string[],rows:Cell[][]){
  const s=w.addWorksheet(name,{views:[{state:"frozen",ySplit:1}]});
  s.addRow(h);for(const row of rows)s.addRow(row.map(safe));
  s.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,rows.length+1),column:h.length}};
  h.forEach((x,i)=>{const col=s.getColumn(i+1);col.width=x.includes("내용")?60:/사업명|제목|계약명/.test(x)?45:Math.min(24,Math.max(15,x.length*2));if(x.includes("(원)"))col.numFmt='#,##0;[Red]-#,##0;0';});
  const header=s.getRow(1);header.eachCell(c=>{c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF17233B"}};c.font={color:{argb:"FFFFFFFF"},bold:true}});
  header.height=26;
 }
 sheet("사업별 요약",["파트너","프로젝트 코드","사업명","고객사","분류","확도","예상 제품금액(원)","전체 기간 수주 건수","수주 상태","선택 수주 건수","선택 수주액(원)","선택 매출 건수","선택 매출액(원)","선택 제품금액(원)","선택 유지보수(원)","VRB 상태","VRB 번호","선택 기준 매출액(원)"],summary);
 for(const [kind,name] of [["매출","매출 상세"],["수주","수주 상세"],["영업기회","인벤토리"]])sheet(name,allHeaders,data.filter(r=>r[6]===kind));
 sheet("파트너 집계 외",headers,review);
 sheet("안내",["항목","기준"],[["수집 시점",snapshot.report.time],["다운로드 범위",scope==="all"?"전체 기간 · 전체 파트너":scope==="year"?year+"년 · 전체 파트너":"화면 선택 행"],["집계","매출은 결재완료·파트너 확정 기준. 집계 외 매출 별도 시트."],["금액","빈 셀은 원본 미입력. 실제 0원과 구분. 제품별 금액 및 VRB는 저장된 자료 기준."],["사업별 요약","예상 제품액 및 전체 기간 수주 건수는 사업 참고 정보. 선택 수주·매출액은 다운로드 대상 행만 합산."],["품의 상세","현재 계정에 열람 권한이 있는 저장된 상세만 포함. 파일 첨부 미포함. 긴 내용은 엑셀 셀 제한으로 일부 생략."],["필터","각 시트 첫 행의 필터로 파트너·사업·상태·연도 등을 선택할 수 있습니다."]]);
 const buf=await w.xlsx.writeBuffer();
 return new Response(new Uint8Array(buf),{headers:{...responseHeaders,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}});
 }catch{return new Response("다운로드 생성 실패. 다시 시도해 주세요.",{status:500});}
}
