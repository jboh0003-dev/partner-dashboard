export function thisYear(){
 return new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Seoul",year:"numeric"}).format(new Date());
}
export function Period({years,value,change}:{years:string[];value:string;change:(v:string)=>void}){
 const now=thisYear(),prev=String(Number(now)-1);
 const other=years.filter(y=>y&&y!==now&&y!==prev&&y!=="전체").sort((a,b)=>{
   const group=(x:string)=>x==="미정"?2:x>now?1:0;
   return group(a)-group(b)||(group(a)===1?a.localeCompare(b):b.localeCompare(a));
 });
 return <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-sm font-bold">
  {[now,prev,"전체"].map((y,i)=><button key={y} onClick={()=>change(y)} aria-pressed={value===y}
   className={"rounded-lg px-3 py-2 "+(value===y?"bg-slate-950 text-white":"text-slate-600 hover:bg-slate-100")}>
    {i===0?"올해 · "+y:i===1?prev:"전체 기간"}
  </button>)}
  {!!other.length&&<select aria-label="다른 연도" className={"max-w-28 rounded-lg px-2 py-2 "+(other.includes(value)?"bg-slate-950 text-white":"bg-white text-slate-600")}
    value={other.includes(value)?value:""} onChange={e=>change(e.target.value)}>
   <option disabled value="">다른 연도</option>{other.map(y=><option key={y} value={y}>{y}</option>)}
  </select>}
 </div>;
}
