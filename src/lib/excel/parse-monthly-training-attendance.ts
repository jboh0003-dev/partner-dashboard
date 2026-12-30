export type MonthlyAttendee = {
  sourceRow: number; company: string; name: string; position: string; department: string; phone: string; email: string;
};
export type MonthlySession = {
  id: string; sheet: string; year: number; month: number; date: string; product: string; course: string;
  absent: number; unmarked: number; other: number; duplicates: number; attendees: MonthlyAttendee[];
};
export type MonthlyParse = { sessions: MonthlySession[]; warnings: string[] };
type Grid = unknown[][];
const str = (v: unknown) => v == null ? "" : String(v).trim();
const key = (v: unknown) => str(v).toLowerCase().replace(/\s+/g,"");
const products = [
  ["CONTRABASS","콘트라베이스","콘베"], ["VIOLA","비올라"], ["TROMBONE","트롬본"], ["CMP"]
];
export function detectMonthlyProduct(v: unknown): string {
  const s = str(v).toUpperCase();
  if (/콘비|콘베\s*\+\s*비올라/.test(s)) return "CONTRABASS+VIOLA";
  return products.filter(p => p.some(x => s.includes(x))).map(p => p[0]).join("+");
}
function dateIn(value: unknown, year: number, month: number): string {
  const s = str(value);
  const m = s.match(/(20\d{2})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/) || s.match(/(?:^|\s)(\d{1,2})[./-](\d{1,2})(?:\D|$)/);
  if (!m) return "";
  const [y,mo,d] = m.length === 4 ? [Number(m[1]),Number(m[2]),Number(m[3])] : [year,Number(m[1]),Number(m[2])];
  const dt = new Date(Date.UTC(y,mo-1,d));
  return y===year && mo===month && dt.getUTCMonth()===mo-1 && dt.getUTCDate()===d ? dt.toISOString().slice(0,10) : "";
}
export function parseMonthlyTrainingGrids(sheets: Record<string,Grid>): MonthlyParse {
  const sessions: MonthlySession[] = [], warnings: string[] = [];
  const formHeaders = Object.entries(sheets).find(([n]) => /교육\s*신청\s*DB/.test(n))?.[1]?.[0] ?? [];
  for (const [sheet, grid] of Object.entries(sheets)) {
    const m = sheet.trim().match(/^(20\d{2}|\d{2})\s*년\s*(\d{1,2})\s*월$/);
    if (!m) continue;
    const year = Number(m[1]) + (m[1].length===2 ? 2000 : 0), month = Number(m[2]);
    if (month<1 || month>12) continue;
    const hdr = grid.slice(0,12).findIndex(row => row.some(v=>/^(회사명|파트너사|업체명)$/.test(str(v))) && row.some(v=>/^(성명|이름|참석자명)$/.test(str(v))));
    if (hdr<0) { warnings.push(sheet+": 참석 여부가 있는 명단 헤더 없음 (자동 등록 제외)"); continue; }
    const h = grid[hdr].map(str);
    const col = (re: RegExp) => h.findIndex(x=>re.test(x));
    const company=col(/^(회사명|파트너사|업체명)$/), name=col(/^(성명|이름|참석자명)$/);
    const position=col(/^(직급|직책|직위)$/), department=col(/^(직무|부서|담당업무)$/), phone=col(/^(휴대폰|연락처|전화번호)$/), email=col(/^(이메일|메일)$/);
    const rows=grid.slice(hdr+1).map((r,i)=>({r,sourceRow:hdr+i+2})).filter(({r})=>str(r[company])&&str(r[name]));
    const seen = new Set<string>();
    for (let c=0;c<h.length;c++) {
      const label=h[c], explicit=/^(참석여부|참석상태|출석|참석)$/.test(key(label));
      let product=detectMonthlyProduct(label), date=dateIn(label,year,month);
      if (!explicit && !product && !date) continue;
      if (!explicit && !rows.some(({r})=>/^(참석|불참|미참석|미참여|취소)$/.test(key(r[c])))) continue; // summary columns and other metadata
      let course = /영업교육|세일즈/.test(label) ? "영업교육" : "정기교육";
      if (explicit) {
        // A single dated Forms header may identify the session, but never contributes attendance.
        const matches=formHeaders.map(v=>({label:str(v),date:dateIn(v,year,month),product:detectMonthlyProduct(v)})).filter(x=>x.date&&x.product);
        if (matches.length===1) {
          date=matches[0].date; product=matches[0].product;
          if (/영업교육|세일즈/.test(matches[0].label)) course="영업교육";
        } else { date=""; product=""; }
      }
      const session: MonthlySession={id:sheet+":"+c,sheet:sheet.trim(),year,month,date,product,course,absent:0,unmarked:0,other:0,duplicates:0,attendees:[]};
      for (const {r,sourceRow} of rows) {
        const status=key(r[c]);
        if (status==="참석") {
          const identity=[c,key(r[company]),key(r[name])].join("|");
          if(seen.has(identity)){session.duplicates++;continue;} seen.add(identity);
          session.attendees.push({sourceRow,company:str(r[company]),name:str(r[name]),position:str(r[position]),department:str(r[department]),phone:str(r[phone]),email:str(r[email])});
        } else if (!status) session.unmarked++;
        else if (/^(불참|미참석|미참여|취소)$/.test(status)) session.absent++;
        else session.other++;
      }
      sessions.push(session);
    }
    if (!sessions.some(s=>s.sheet===sheet.trim())) warnings.push(sheet+": 명시적 참석 표시 열 없음 (자동 등록 제외)");
  }
  return {sessions:sessions.sort((a,b)=>b.year-a.year||b.month-a.month||a.date.localeCompare(b.date)),warnings};
}
