import {requireAdmin} from "@/lib/auth/require-admin";
import {redirect} from "next/navigation";
import Button from "./button";
export const maxDuration=60;
export default async function Page(){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)redirect("/dashboard");
 return <Button/>;
}
