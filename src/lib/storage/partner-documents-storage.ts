import { createHash, createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PARTNER_DOCUMENTS_BUCKET } from "@/lib/documents/constants";

/**
 * partner-documents 파일 저장소 추상화.
 * R2 환경변수 4종이 모두 있으면 Cloudflare R2를, 없으면 기존 Supabase Storage를 쓴다.
 * DB의 storage_path(논리 경로)는 바꾸지 않고, R2 물리 키만 접두사로 분리한다.
 * - 사업자등록증: business-registration/<논리 경로>
 * - 그 외:        partner-documents/<논리 경로>
 * R2에 아직 없는 파일은 Supabase에서 읽어 이전 기간에도 다운로드가 깨지지 않는다.
 */

type R2Config = { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };

function r2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function isR2Configured(): boolean { return r2Config() !== null; }

export function r2KeyForPath(path: string): string {
  const clean = path.replace(/^\/+/, "");
  if (clean.startsWith("business-registration/") || clean.startsWith("partner-documents/")) return clean;
  return clean.includes("/business_registration/")
    ? `business-registration/${clean}`
    : `partner-documents/${clean}`;
}

export function logicalPathForR2Key(key: string): string {
  return key.replace(/^(business-registration|partner-documents)\//, "");
}

function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}
function encodeSegment(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function signedUrl(cfg: R2Config, method: string, key: string, expiresSeconds: number, extraQuery: Record<string, string> = {}, signedHeaders: Record<string, string> = {}): string {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const canonicalUri = `/${encodeSegment(cfg.bucket)}/${key.split("/").map(encodeSegment).join("/")}`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cfg.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSeconds),
    "X-Amz-SignedHeaders": ["host", ...Object.keys(signedHeaders)].sort().join(";"),
    ...extraQuery
  };
  const canonicalQuery = Object.keys(query).sort()
    .map((k) => `${encodeSegment(k)}=${encodeSegment(query[k])}`).join("&");
  const headerLines = { host, ...signedHeaders };
  const signedHeaderNames = Object.keys(headerLines).sort();
  const canonicalHeaders = signedHeaderNames.map((k) => `${k}:${headerLines[k as keyof typeof headerLines].trim()}\n`).join("");
  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaderNames.join(";"), "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, dateStamp), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function r2Fetch(cfg: R2Config, method: string, key: string, init: RequestInit = {}, query: Record<string, string> = {}): Promise<Response> {
  // 서버 간 호출도 presigned URL로 통일한다. x-amz-meta-*는 서명에 포함해야 저장된다.
  const headers = (init.headers ?? {}) as Record<string, string>;
  const meta: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase().startsWith("x-amz-meta-")) meta[k.toLowerCase()] = v;
  const url = signedUrl(cfg, method, key, 300, query, meta);
  return fetch(url, { ...init, method, cache: "no-store" });
}

export type PartnerObjectInfo = { path: string; size_bytes: number; etag: string | null; created_at: string | null; sha256: string | null };

export async function headPartnerDocumentR2(path: string): Promise<PartnerObjectInfo | null> {
  const cfg = r2Config(); if (!cfg) return null;
  const res = await r2Fetch(cfg, "HEAD", r2KeyForPath(path));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 조회 실패 (${res.status})`);
  return {
    path,
    size_bytes: Number(res.headers.get("content-length") ?? 0),
    etag: res.headers.get("etag"),
    created_at: res.headers.get("last-modified"),
    sha256: res.headers.get("x-amz-meta-sha256")
  };
}

export async function uploadPartnerDocument(
  supabase: SupabaseClient, path: string, body: Buffer | Blob | ArrayBuffer,
  contentType: string, options: { upsert?: boolean; sha256?: string } = {}
): Promise<{ error: string | null }> {
  const cfg = r2Config();
  if (!cfg) {
    const { error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET)
      .upload(path, body as never, { upsert: options.upsert ?? true, contentType });
    return { error: error?.message ?? null };
  }
  try {
    if (options.upsert === false && await headPartnerDocumentR2(path)) {
      return { error: "이미 같은 경로의 파일이 있습니다." };
    }
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body instanceof Blob ? await body.arrayBuffer() : body);
    const headers: Record<string, string> = { "Content-Type": contentType || "application/octet-stream" };
    const digest = options.sha256 ?? sha256Hex(buffer);
    headers["x-amz-meta-sha256"] = digest;
    const res = await r2Fetch(cfg, "PUT", r2KeyForPath(path), { body: new Uint8Array(buffer), headers });
    if (!res.ok) return { error: `R2 업로드 실패 (${res.status})` };
    return { error: null };
  } catch (e) { return { error: e instanceof Error ? e.message : "R2 업로드 실패" }; }
}

export async function downloadPartnerDocument(
  supabase: SupabaseClient, path: string
): Promise<{ data: Blob | null; error: string | null }> {
  const cfg = r2Config();
  if (cfg) {
    try {
      const res = await r2Fetch(cfg, "GET", r2KeyForPath(path));
      if (res.ok) return { data: await res.blob(), error: null };
      if (res.status !== 404) return { data: null, error: `R2 다운로드 실패 (${res.status})` };
      // 이전 전 파일은 Supabase에서 읽는다.
    } catch (e) { return { data: null, error: e instanceof Error ? e.message : "R2 다운로드 실패" }; }
  }
  const { data, error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET).download(path);
  return { data: data ?? null, error: error?.message ?? null };
}

export async function removePartnerDocuments(supabase: SupabaseClient, paths: string[]): Promise<{ error: string | null }> {
  const cfg = r2Config();
  let firstError: string | null = null;
  if (cfg) {
    for (const path of paths) {
      try {
        const res = await r2Fetch(cfg, "DELETE", r2KeyForPath(path));
        if (!res.ok && res.status !== 404) firstError ??= `R2 삭제 실패 (${res.status})`;
      } catch (e) { firstError ??= e instanceof Error ? e.message : "R2 삭제 실패"; }
    }
  }
  // Supabase 원본이 남아 있으면 폴백 읽기로 되살아나므로 함께 지운다.
  const { error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET).remove(paths);
  if (error && cfg) { /* R2가 주 저장소면 Supabase 정리 실패는 치명적이지 않다 */ }
  else if (error) firstError ??= error.message;
  return { error: firstError };
}

export type PreparedUpload = { path: string; storage: "r2" | "supabase"; token?: string; upload_url?: string };

export async function createPartnerDocumentSignedUpload(
  supabase: SupabaseClient, path: string
): Promise<{ data: PreparedUpload | null; error: string | null }> {
  const cfg = r2Config();
  if (cfg) {
    return { data: { path, storage: "r2", upload_url: signedUrl(cfg, "PUT", r2KeyForPath(path), 60 * 30) }, error: null };
  }
  const { data, error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET)
    .createSignedUploadUrl(path, { upsert: true });
  if (error || !data?.token) return { data: null, error: error?.message ?? "업로드 URL 생성 실패" };
  return { data: { path, storage: "supabase", token: data.token }, error: null };
}

export async function createPartnerDocumentSignedDownloadUrl(
  supabase: SupabaseClient, path: string, expiresSeconds: number,
  options: { download?: string } = {}
): Promise<{ url: string | null; error: string | null }> {
  const cfg = r2Config();
  if (cfg) {
    try {
      if (await headPartnerDocumentR2(path)) {
        const extra: Record<string, string> = {};
        if (options.download) extra["response-content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(options.download)}`;
        return { url: signedUrl(cfg, "GET", r2KeyForPath(path), expiresSeconds, extra), error: null };
      }
    } catch { /* 아래 Supabase 폴백으로 진행 */ }
  }
  const { data, error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET)
    .createSignedUrl(path, expiresSeconds, options.download ? { download: options.download } : undefined);
  return { url: data?.signedUrl ?? null, error: error?.message ?? null };
}

export async function listPartnerDocumentObjectsR2(): Promise<PartnerObjectInfo[]> {
  const cfg = r2Config(); if (!cfg) return [];
  const results: PartnerObjectInfo[] = [];
  for (const prefix of ["partner-documents/", "business-registration/"]) {
    let token: string | undefined;
    for (;;) {
      const query: Record<string, string> = { "list-type": "2", prefix, "max-keys": "1000" };
      if (token) query["continuation-token"] = token;
      const res = await r2Fetch(cfg, "GET", "", {}, query);
      if (!res.ok) throw new Error(`R2 목록 조회 실패 (${res.status})`);
      const xml = await res.text();
      for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
        const pick = (tag: string) => block.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? null;
        const key = pick("Key"); if (!key) continue;
        results.push({
          path: logicalPathForR2Key(key.replace(/&amp;/g, "&")),
          size_bytes: Number(pick("Size") ?? 0),
          etag: pick("ETag"),
          created_at: pick("LastModified"),
          sha256: null
        });
      }
      token = xml.match(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/)?.[1];
      if (!token || !xml.includes("<IsTruncated>true</IsTruncated>")) break;
    }
  }
  return results;
}

export async function partnerDocumentExists(supabase: SupabaseClient, path: string): Promise<boolean> {
  if (isR2Configured()) {
    try { if (await headPartnerDocumentR2(path)) return true; } catch { /* 폴백 확인 */ }
  }
  const parts = path.split("/"); const filename = parts.pop(); const folder = parts.join("/");
  if (!filename || !folder) return false;
  const { data, error } = await supabase.storage.from(PARTNER_DOCUMENTS_BUCKET)
    .list(folder, { limit: 100, search: filename });
  return !error && (data ?? []).some((item) => item.name === filename);
}
