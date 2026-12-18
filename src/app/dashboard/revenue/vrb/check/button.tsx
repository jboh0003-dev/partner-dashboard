"use client";
import {useState} from "react";
import {batch} from "./query";
export default function Button(){
 const [msg,set]=useState(""),[busy,lock]=useState(false);
 async function run(){
 lock(true);set("목록 확인 중");
 try{
 let pos=-1;
 do{
 const result=await batch(pos);
 set(result.msg);pos=result.next;
 }while(pos>=0);
 }catch{set("조회 중단")}
 finally{lock(false)}
 }
 return <div className="p-8"><button disabled={busy} onClick={run}>VRB 상세 대조 실행</button><p>{msg}</p></div>
}
