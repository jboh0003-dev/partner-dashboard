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
async function request(url:string,token:string,q:Record<string,string>,step:string){
 if(!/^https:\/\/meta-api\.okestro\.com\/openapi\/api\/v1\/[a-zA-Z0-9_-]{1,100}\/invoke$/.test(url)||!/^\S{1,512}$/.test(token))throw new Issue(step+" 호출 주소와 인증키를 확인하세요.");
 let res:Response;
 try{
 res=await fetch(url+"?"+new URLSearchParams(q).toString().replaceAll("%2F","/"),{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000),
 headers:{"Content-Type":"application/json","X-Api-Token":token},body:'{"pathParams":{}}'});
 }catch{throw new Issue(step+" API에 서버가 연결되지 않았습니다. 사내망 전용 여부와 서버 접근 허용 범위를 확인하세요.")}
 if(!res.ok)throw new Issue(step+" HTTP "+res.status+([401,403].includes(res.status)?" · 인증키와 접근 권한을 확인하세요.":" · 호출 주소와 요청 조건을 확인하세요."));
 const json=await res.json().catch(()=>null);
 if(!json||!("content" in Object(json)))throw new Issue(step+" 응답에 content가 없습니다.");
 return json.content;
}
const str=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v).trim().slice(0,300):"";
export async function detail(c:Config,no:string){
 const obj=await request(c.detail,c.detailKey,{subPath:"main/data-by-vrb-no",vrbNo:no},"기본 정보");
 if(!obj||typeof obj!=="object"||Array.isArray(obj)||!Object.keys(obj).length||obj.vrbNo&&str(obj.vrbNo)!==no)throw new Issue("기본 정보를 확인할 수 없습니다. 정보조회(전체) 주소와 키를 확인하세요.");
 return Object.keys(obj).filter(k=>/^[a-zA-Z][a-zA-Z0-9_]{0,75}$/.test(k)).sort();
}
export async function collect(c:Config){
 if(c.list===c.detail)throw new Issue("목록조회와 정보조회 주소를 각각 입력하세요.");
 const seen=new Set<string>(),rows:Row[]=[];
 let fields:string[]=[];
 for(let page=1;page<=200;page++){
 const a=await request(c.list,c.listKey,{page:String(page),pageSize:"100",usePagination:"true"},"목록");
 if(!Array.isArray(a))throw new Issue("목록 응답 형식을 확인하세요.");
 if(!a.length&&rows.length)return {rows,fields};
 if(!a.length)throw new Issue("목록이 비어 있어 저장하지 않았습니다.");
 for(const r of a){
 const no=str(r?.vrbNo);
 if(!no||seen.has(no))throw new Issue("번호 누락 또는 페이지 중복이 있어 기존 자료를 유지했습니다.");
 seen.add(no);
 rows.push({no,code:str(r.prjctCd),name:str(r.prjctNm),client:str(r.clientNm),biz:str(r.bizMtgPrgrsSttsNm),cost:str(r.pflsMtgPrgrsSttsNm??r.pflsMtgPrgrsSttsCd),type:str(r.vrbBizTypeNm)});
 }
 if(page===1)fields=await detail(c,rows[0].no);
 }
 throw new Issue("페이지 한도를 초과해 갱신을 중단했습니다.");
}
