import "server-only";
import {createHash} from "node:crypto";

export const hex64=/^[a-f0-9]{64}$/;
function sha256(text:string|Buffer) {
  return createHash("sha256").update(text).digest("hex");
}

// The browser sees only a public request identifier. The random 256-bit secret
// stays in the collector until POST and is bound to exactly one compressed body.
export function grantProof(id:string,pin:string) {
  return sha256(id+":"+pin);
}
export function bodyProof(secret:string,body:Buffer) {
  const binding=sha256(secret+":"+sha256(body));
  const pin=String(parseInt(binding.slice(0,8),16)%1_000_000).padStart(6,"0");
  return grantProof(sha256(binding),pin);
}
