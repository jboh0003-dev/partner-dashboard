import "server-only";
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from "node:crypto";
export type Config={list:string;detail:string;listKey:string;detailKey:string};
export type Row={no:string;code:string;name:string;client:string;biz:string;cost:string;type:string};
export class Issue extends Error{}
function key(id:string){
 return Buffer.from(hkdfSync("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY!,id,"partner-vrb-v1",32));
}
export function encrypt(id:string,c:Config){
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(id),iv);
 const body=Buffer.concat([cipher.update(JSON.stringify(c)),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64");
}
export function decrypt(id:string,sealed:string):Config{
 const b=Buffer.from(sealed,"base64"),cipher=createDecipheriv("aes-256-gcm",key(id),b.subarray(0,12));
 cipher.setAuthTag(b.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString());
}
export function valid(c:Config){
 return [c.list,c.detail].every(url=>/^https:\/\/meta-api\.okestro\.com\/openapi\/api\/v1\/[a-zA-Z0-9_-]{1,100}\/invoke$/.test(url))&&c.list!==c.detail&&[c.listKey,c.detailKey].every(t=>/^[!-~]{1,512}$/.test(t));
}
async function request(url:string,token:string,q:Record<string,string>,step:string){
 if(!/^https:\/\/meta-api\.okestro\.com\/openapi\/api\/v1\/[a-zA-Z0-9_-]{1,100}\/invoke$/.test(url)||!/^\S{1,512}$/.test(token))throw new Issue(step+" 호출 주소와 인증키를 확인하세요.");
 let res:Response;
 try{
 res=await fetch(url+"?"+new URLSearchParams(q).toString().replaceAll("%2F","/"),{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000),
 headers:{"Content-Type":"application/json","X-Api-Token":token},body:'{"pathParams":{}}'});
 }catch(e){
 const err=e as {name?:string;cause?:{code?:string}};
 const code=err?.cause?.code||"";
 const why=err?.name==="TimeoutError"||code.includes("TIMEOUT")?"응답 시간 초과":
 ["ENOTFOUND","EAI_AGAIN"].includes(code)?"DNS 조회 실패":
 /CERT|TLS|SSL/.test(code)?"TLS 인증서 오류":
 code==="ECONNREFUSED"?"연결 거부":"연결 실패";
 throw new Issue(step+" · "+why);
 }
 if(!res.ok)throw new Issue(step+" HTTP "+res.status+([401,403].includes(res.status)?" · 인증키와 접근 권한을 확인하세요.":" · 호출 주소와 요청 조건을 확인하세요."));
 if(res.redirected)throw new Issue(step+" · 리디렉션");
 const json=await res.json().catch(()=>{throw new Issue(step+" · JSON 형식 오류")});
 if(!json||!("content" in Object(json)))throw new Issue(step+" 응답에 content가 없습니다.");
 return json.content;
}
const str=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v).trim().slice(0,300):"";
export async function detail(c:Config,no:string){
 const obj=await request(c.detail,c.detailKey,{subPath:"main/data-by-vrb-no",vrbNo:no},"기본 정보");
 if(!obj||typeof obj!=="object"||Array.isArray(obj)||!Object.keys(obj).length||obj.vrbNo&&str(obj.vrbNo)!==no)throw new Issue("기본 정보를 확인할 수 없습니다. 정보조회(전체) 주소와 키를 확인하세요.");
 return Object.keys(obj).filter(k=>/^[a-zA-Z][a-zA-Z0-9_]{0,75}$/.test(k)).sort();
}
export async function collect(c:Config,progress:(page:number,count:number)=>Promise<void>){
 const seen=new Set<string>(),pages=new Set<string>(),rows:Row[]=[];
 let duplicates=0;
 for(let page=1;page<=200;page++){
 if(page===1||page%5===0)await progress(page,rows.length);
 const response=await request(c.list,c.listKey,{page:String(page),pageSize:"100",usePagination:"true"},"목록 "+page+"쪽");
 const a=Array.isArray(response)?response:response?.content;
 if(!Array.isArray(a))throw new Issue("목록 "+page+"쪽 · "+(response==null?"content 비어 있음":"목록 형식 불일치"));
 if(!a.length&&rows.length)return {rows,duplicates};
 if(!a.length)throw new Issue("목록 0건 · 기존 자료 유지");
 const signature=JSON.stringify(a.map(r=>r?.vrbNo));
 if(pages.has(signature))throw new Issue("목록 "+page+"쪽 · 이전 페이지 반복, 기존 자료 유지");
 pages.add(signature);
 for(const r of a){
 const no=str(r?.vrbNo);
 if(!no)throw new Issue("목록 "+page+"쪽 · VRB번호 누락");
 const row={no,code:str(r.prjctCd),name:str(r.prjctNm),client:str(r.clientNm),biz:str(r.bizMtgPrgrsSttsNm),cost:str(r.pflsMtgPrgrsSttsNm??r.pflsMtgPrgrsSttsCd),type:str(r.vrbBizTypeNm)};
 const fingerprint=JSON.stringify(row);
 if(seen.has(fingerprint)){duplicates++;continue}
 seen.add(fingerprint);rows.push(row);
 }
 if(response.last===true||response.last===undefined&&Array.isArray(response.content)&&response.totalPages===page)return {rows,duplicates};
 }
 throw new Issue("페이지 한도 초과 · 기존 자료 유지");
}
