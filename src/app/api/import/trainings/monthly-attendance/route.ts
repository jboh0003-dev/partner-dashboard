import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeCompanyName } from "@/lib/partner-match";
import { resolveTrainingCompanyAliasKey } from "@/lib/imports/training-company-aliases";
import { resolveMonthlySession, type MonthlyTraining } from "@/lib/imports/monthly-attendance-match";

const Person=z.object({sourceRow:z.number().int().positive(),company:z.string().trim().min(1),name:z.string().trim().min(1),position:z.string(),department:z.string(),phone:z.string(),email:z.string()});
const Session=z.object({id:z.string(),sheet:z.string(),year:z.number().int().min(2020).max(2099),month:z.number().int().min(1).max(12),date:z.string().regex(/^(|20\d{2}-\d{2}-\d{2})$/),product:z.string().max(100),course:z.enum(["영업교육","정기교육"]),attendees:z.array(Person).max(1000)});
const Payload=z.object({file_name:z.string().min(1).max(500),save:z.boolean().default(false),sessions:z.array(Session).min(1).max(50)});
type Partner={id:string;company_name:string};
type Attendance={id:string;training_id:string;partner_id:string|null;company_name_raw:string|null;attendee_name:string|null;attended:boolean|null};
const nameKey=(s:string|null)=>String(s??"").toLowerCase().replace(/\s+/g,"");
const companyKey=(s:string|null)=>resolveTrainingCompanyAliasKey(s)??normalizeCompanyName(s)??"";
function validDate(s:z.infer<typeof Session>){
 if(!s.date)return true;
 const d=new Date(s.date+"T00:00:00Z");return !isNaN(d.valueOf())&&d.toISOString().slice(0,10)===s.date&&d.getUTCFullYear()===s.year&&d.getUTCMonth()+1===s.month;
}
export async function POST(request:Request){
 const auth=await requireAdmin();
 if(!auth.ok)return NextResponse.json({ok:false,message:auth.message},{status:auth.status});
 try{
  const payload=Payload.parse(await request.json());
  if(payload.sessions.some(s=>!validDate(s)))throw new Error("교육일이 시트의 연월과 일치하지 않습니다.");
  const db=createAdminClient();
  const [p,t]=await Promise.all([db.from("partners").select("id,company_name").limit(5000),db.from("trainings").select("id,training_name,product,product_name,training_type,start_date,training_year,training_month").limit(5000)]);
  if(p.error||t.error)throw new Error(p.error?.message??t.error?.message);
  const partners=(p.data??[]) as Partner[];
  const trainings=(t.data??[]) as MonthlyTraining[];
  const history:Attendance[]=[];
  for(let start=0;;start+=500){
   const response=await db.from("training_attendance").select("id,training_id,partner_id,company_name_raw,attendee_name,attended").order("id").range(start,start+499);
   if(response.error)throw new Error(response.error.message);
   const list=(response.data??[]) as Attendance[];history.push(...list);if(list.length<500)break;
  }
  const items:Array<{sessionId:string;row:number;company:string;name:string;status:"new"|"existing"|"review"|"saved";reason:string}>=[];
  const planned=new Set<string>();
  const sessionPlans=new Map<string,string>();
  // Resolve against the original training list before inserting anything.
  const analyses=payload.sessions.map(s=>({s,resolved:resolveMonthlySession(s,trainings)}));
  for(const {s,resolved} of analyses){
   let trainingId=resolved.training?.id??"";
   const courseName=s.product+(s.course==="영업교육"?" 영업교육":"");
   const tempKey=trainingId||[s.date,s.product,s.course].join("|");
   if(sessionPlans.has(tempKey)&&sessionPlans.get(tempKey)!==s.id){
    for(const a of s.attendees)items.push({sessionId:s.id,row:a.sourceRow,company:a.company,name:a.name,status:"review",reason:"다른 선택 회차와 동일한 교육으로 연결됩니다."});
    continue;
   }
   sessionPlans.set(tempKey,s.id);
   for(const a of s.attendees){
    const base={sessionId:s.id,row:a.sourceRow,company:a.company,name:a.name};
    if(resolved.review){items.push({...base,status:"review",reason:resolved.review});continue;}
    const exact=partners.filter(x=>normalizeCompanyName(x.company_name)===normalizeCompanyName(a.company));
    const matches=exact.length?exact:partners.filter(x=>companyKey(x.company_name)===companyKey(a.company));
    if(matches.length>1){items.push({...base,status:"review",reason:"동일 이름의 파트너가 여러 곳입니다."});continue;}
    const partner=matches[0]??null;
    const identity=[tempKey,partner?.id||companyKey(a.company),nameKey(a.name)].join("|");
    if(planned.has(identity)){items.push({...base,status:"existing",reason:"파일 내 중복"});continue;}planned.add(identity);
    const found=trainingId?history.filter(x=>x.training_id===trainingId&&nameKey(x.attendee_name)===nameKey(a.name)&&((partner&&x.partner_id===partner.id)||companyKey(x.company_name_raw)===companyKey(a.company))):[];
    if(found.length){
     if(found.some(x=>x.attended===true))items.push({...base,status:"existing",reason:"기존 참석 이력 유지"});
     else items.push({...base,status:"review",reason:"기존 이력이 불참/미확인으로 기록되어 있어 확인 필요"});
     continue;
    }
    const reason=partner?"신규 참석 이력":"신규 참석 이력 · 비파트너";
    if(!payload.save){items.push({...base,status:"new",reason});continue;}
    if(!trainingId){
     const added=await db.from("trainings").insert({training_name:courseName,session_name:courseName,training_type:s.course==="영업교육"?"제품교육":"정기교육",training_year:s.year,training_month:s.month,start_date:s.date,end_date:s.date,product:s.product,product_name:s.product,source_file:payload.file_name}).select("id").single();
     if(added.error||!added.data)throw new Error(added.error?.message??"교육 생성 실패");
     trainingId=added.data.id;
    }
    const added=await db.from("training_attendance").insert({training_id:trainingId,partner_id:partner?.id??null,company_name_raw:a.company,attendee_name:a.name,attended:true,attendance_status:"참석",raw_value:"참석",source_file:payload.file_name,match_status:partner?"matched":"non_partner",...(a.position?{attendee_position:a.position}:{}),...(a.department?{attendee_department:a.department}:{}),...(a.phone?{attendee_phone:a.phone}:{}),...(a.email?{attendee_email:a.email}:{})}).select("id").single();
    if(added.error||!added.data)throw new Error(added.error?.message??"참석자 저장 실패");
    history.push({id:added.data.id,training_id:trainingId,partner_id:partner?.id??null,company_name_raw:a.company,attendee_name:a.name,attended:true});
    items.push({...base,status:"saved",reason});
   }
  }
  if(payload.save){revalidatePath("/dashboard/trainings");revalidatePath("/dashboard/partners");revalidatePath("/dashboard");}
  return NextResponse.json({ok:true,items,summary:{new:items.filter(i=>i.status==="new").length,existing:items.filter(i=>i.status==="existing").length,review:items.filter(i=>i.status==="review").length,saved:items.filter(i=>i.status==="saved").length}});
 }catch(e){return NextResponse.json({ok:false,message:e instanceof Error?e.message:"교육 참석자 처리 실패"},{status:400});}
}
