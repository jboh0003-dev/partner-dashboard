import type {Item,ReviewSale} from "./model";
import type {Project} from "./projects";
import {products,salesRef} from "./sales-data";
export type Cell=string|number|null|undefined;
export const rowKey=(p:Pick<Project,"id"|"code">,r:Item)=>JSON.stringify([p.id,p.code,r.type,r.ref,r.order??"",r.date]);
export const reviewKey=(r:ReviewSale,i:number)=>JSON.stringify(["review",i,r.code,r.ref,r.date,r.buyer]);
export const projectRows=(p:Project)=>[...(p.inventory?[p.inventory]:[]),...p.orders,...p.sales];
export const headers=["파트너","프로젝트 코드","사업명","고객사","사업 분류","사업 유형","자료 구분","집계 상태","파트너 매칭 근거","연도","일자","수주 코드","매출 코드 / 회차","원본 코드","매출처","상태","인벤토리 연결","인벤토리 확도","예상 제품금액(원)","수주 연결","VRB 상태","VRB 번호","사업 VRB","비용 VRB","제품명(등록 기준)","전체 금액(원)","제품금액(원)","유지보수(원)","상품·장비(원)","용역·서비스(원)","CONTRABASS(원)","VIOLA(원)","CMP(원)","인벤토리 영업부서","인벤토리 영업대표","수주 영업부서","수주 영업대표","수주 주체","계약명","계약일","시작일","종료일","품의 제목","품의 상태","품의 내용","금액·제외 사유"];
function plain(s?:string){return s?.replace(/<br\s*\/?>|<\/(?:p|div|tr|li)>/gi,"\n").replace(/<[^>]*>/g,"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").trim()??""}
export function exportRow(p:Project,r:Item,name:string):Cell[]{
 const order=r.type==="수주"?r:p.orders.find(o=>!!r.order&&o.order===r.order);
 const inv=p.inventory,d=r.detail,od=order?.detail,id=inv?.detail;
 const vrb=p.vrbLinks??[];
 return [name,p.code,p.name,p.client,p.category,r.businessType,r.type,"파트너 집계",r.basis,r.year,r.date,r.order,r.type==="매출"?salesRef(r):"",r.ref,r.buyer,r.stage,inv?"등록·연결":order?"수주에서 파트너 확인":"인벤토리 매칭 없음",inv?.stage,inv?.amount,order?"연결":p.noOrder?"인벤토리 등록 · 수주 없음":"미연결",p.vrb===undefined?"미조회":p.vrb?"연결":"미연결",p.vrb,vrb.map(x=>x.no+" "+x.biz).join(" / "),vrb.map(x=>x.no+" "+x.cost).join(" / "),products(p),r.amount,r.product,r.maintenance,r.goods,r.service,r.cb,r.viola,r.cmp,id?.team||od?.team||d?.team,id?.owner||od?.owner||d?.owner,od?.organization,od?.salesperson,od?.entity,d?.contract||od?.contract,d?.signed||od?.signed,d?.start||od?.start,d?.end||od?.end,d?.title,d?.state,plain(d?.body),r.amount==null?"금액 미입력":""];
}
export function excludedRow(r:ReviewSale):Cell[]{
 const a:Cell[]=headers.map(()=>null);
 for(const [i,v] of [[1,r.code],[2,r.name],[6,"매출"],[7,"파트너 집계 외"],[9,r.year],[10,r.date],[11,r.order],[12,r.ref],[14,r.buyer],[15,"결재완료"],[16,r.hasInventory?"연결":"미연결"],[19,r.hasOrder?"연결":"미연결"],[20,r.vrb===undefined?"미조회":r.vrb?"연결":"미연결"],[21,r.vrb],[25,r.amount],[26,r.product],[27,r.maintenance],[28,r.goods],[29,r.service],[45,r.reason]] as [number,Cell][])a[i]=v;
 return a;
}
