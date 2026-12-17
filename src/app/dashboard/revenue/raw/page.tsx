import {readRaw} from "./actions";
import {Raw} from "./raw";
export const dynamic="force-dynamic";
export default async function Page(){
 const data=await readRaw();
 if(!data)return <p>매출 자료와 관리자 권한을 확인해 주세요.</p>;
 return <Raw data={data}/>;
}
