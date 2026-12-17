import type {Item,Partner} from "@/app/dashboard/revenue/model";

export const categories=["전체 매출","솔루션","유지보수"] as const;
export type Category=typeof categories[number];
export type Bucket={month:number;id:string;amount:number;count:number;future:boolean};
export type Series={rows:Bucket[];absent:number;available:boolean};
export type Overview={
  day:string; collected:string; names:Partner[];
  series:Record<Category,Series>;
};
export function koreaDay(now:Date){
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}

// Only monthly aggregates cross the server/client boundary. December of the
// preceding year provides January's comparison, never a contribution to YTD.
export function prepareOverview(rows:Item[],directory:Partner[],time:string,now=new Date()):Overview{
  const day=koreaDay(now), year=Number(day.slice(0,4));
  const collected=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(time));
  const ids=new Set<string>();
  const sales=rows.filter(s=>s.type==="매출"&&s.stage==="결재완료"&&
    (s.date.startsWith(year+"-")||s.date.startsWith((year-1)+"-12-")));
  function group(category:Category):Series{
    const buckets=new Map<string,Bucket>();
    let absent=0;
    const available=category!=="유지보수"||sales.some(s=>s.year===String(year)&&Object.hasOwn(s,"maintenance"));
    for(const s of sales){
      const month=s.date.startsWith(year+"-")?Number(s.date.slice(5,7)):0;
      const amt=category==="전체 매출"?s.amount:category==="솔루션"?s.product:s.maintenance;
      if(amt==null){
        if(month&&(category==="전체 매출"||category==="유지보수"&&!Object.hasOwn(s,"maintenance")))absent++;
        continue;
      }
      if(category!=="전체 매출"&&amt===0)continue;
      const future=s.date.slice(0,10)>day;
      const key=JSON.stringify([month,s.id,future]);
      const b=buckets.get(key)??{month,id:s.id,amount:0,count:0,future};
      b.amount+=amt;b.count++;
      if(month)ids.add(s.id);
      buckets.set(key,b);
    }
    return {rows:[...buckets.values()],absent,available};
  }
  const series={"전체 매출":group("전체 매출"),"솔루션":group("솔루션"),"유지보수":group("유지보수")};
  return {day,collected,series,names:directory.filter(p=>ids.has(p.id))};
}

export type Point={month:number;amount:number;count:number;total:number;change:number|null};
export function calculate(series:Series,day:string,includeFuture:boolean,partner=""){
  const current=Number(day.slice(5,7));
  const end=includeFuture?12:current;
  const months=Array.from({length:13},()=>({amount:0,count:0}));
  const ranking=new Map<string,{id:string;amount:number;count:number}>();
  let future=0,futureCount=0;
  for(const b of series.rows){
    if(b.future){future+=b.amount;futureCount+=b.count;if(!includeFuture)continue}
    if(b.month){
      const r=ranking.get(b.id)??{id:b.id,amount:0,count:0};
      r.amount+=b.amount;r.count+=b.count;
      ranking.set(b.id,r);
    }
    if(partner&&partner!==b.id)continue;
    months[b.month].amount+=b.amount;months[b.month].count+=b.count;
  }
  let total=0,count=0;
  const points:Point[]=[];
  const prior=series.rows.some(b=>b.month===0);
  for(let i=1;i<=end;i++){
    const m=months[i];
    total+=m.amount;count+=m.count;
    points.push({month:i,...m,total,change:i===1&&!prior?null:m.amount-months[i-1].amount});
  }
  const ranks=[...ranking.values()].sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id));
  return {points,total,count,ranks,future,futureCount,current};
}
