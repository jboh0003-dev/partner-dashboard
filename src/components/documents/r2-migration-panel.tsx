"use client";

import { useRef, useState } from "react";

type MigrationResponse = {
  ok: boolean;
  total?: number;
  processed?: number;
  copied?: number;
  skipped?: number;
  copied_bytes?: number;
  failures?: Array<{ path: string; message: string }>;
  next_cursor?: number | null;
  message?: string;
};

type CleanupResponse = {
  ok: boolean;
  total?: number;
  processed?: number;
  deleted?: number;
  skipped?: number;
  deleted_bytes?: number;
  failures?: Array<{ path: string; message: string }>;
  next_cursor?: number | null;
  message?: string;
};

type CleanupProgress = {
  total: number;
  processed: number;
  deleted: number;
  skipped: number;
  failed: number;
  deletedBytes: number;
};

const emptyCleanupProgress: CleanupProgress = {
  total: 0,
  processed: 0,
  deleted: 0,
  skipped: 0,
  failed: 0,
  deletedBytes: 0,
};

type Progress = {
  total: number;
  processed: number;
  copied: number;
  skipped: number;
  failed: number;
  copiedBytes: number;
};

const emptyProgress: Progress = {
  total: 0,
  processed: 0,
  copied: 0,
  skipped: 0,
  failed: 0,
  copiedBytes: 0,
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toFixed(1)} ${unit}`;
}

async function cleanupBatch(limit: number, cursor: number): Promise<CleanupResponse> {
  const response = await fetch("/api/admin/storage/cleanup-supabase-originals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ limit, cursor }),
  });
  const data = (await response.json().catch(() => ({}))) as CleanupResponse;
  if (!response.ok && !data.failures?.length) {
    throw new Error(data.message ?? `원본 삭제 요청 실패 (HTTP ${response.status})`);
  }
  return data;
}

async function migrateBatch(limit: number, cursor: number): Promise<MigrationResponse> {
  const response = await fetch("/api/admin/storage/migrate-r2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ limit, cursor }),
  });
  const data = (await response.json().catch(() => ({}))) as MigrationResponse;
  if (!response.ok && !data.failures?.length) {
    throw new Error(data.message ?? `마이그레이션 요청 실패 (HTTP ${response.status})`);
  }
  return data;
}

/**
 * 관리자 전용 R2 마이그레이션 실행 패널.
 * 복사는 Supabase 원본을 삭제하지 않고 복사·검증만 한다.
 * 원본 삭제는 복사 완료 후 별도 버튼으로 실행하며, 파일마다 R2 사본의
 * 크기·해시가 원본과 일치할 때만 서버가 삭제한다. 실패 시 중단한다.
 * 먼저 5개로 시험하고, 실패가 없을 때만 50개씩 이어서 처리한다.
 */
export function R2MigrationPanel() {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  const [status, setStatus] = useState<string>("아직 실행하지 않았습니다.");
  const [failureMessages, setFailureMessages] = useState<string[]>([]);
  const [cleanupProgress, setCleanupProgress] = useState<CleanupProgress>(emptyCleanupProgress);
  const [cleanupStatus, setCleanupStatus] = useState<string>("아직 실행하지 않았습니다.");
  const [cleanupFailures, setCleanupFailures] = useState<string[]>([]);
  const runningRef = useRef(false);

  async function runMigration() {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setProgress(emptyProgress);
    setFailureMessages([]);
    setStatus("먼저 5개 파일로 시험 복사 중입니다…");

    let totals = { ...emptyProgress };
    let cursor: number | null = 0;
    let firstBatch = true;

    try {
      while (cursor !== null) {
        const limit = firstBatch ? 5 : 50;
        const result = await migrateBatch(limit, cursor);
        firstBatch = false;

        const failures = result.failures ?? [];
        totals = {
          total: result.total ?? totals.total,
          processed: totals.processed + (result.processed ?? 0),
          copied: totals.copied + (result.copied ?? 0),
          skipped: totals.skipped + (result.skipped ?? 0),
          failed: totals.failed + failures.length,
          copiedBytes: totals.copiedBytes + (result.copied_bytes ?? 0),
        };
        setProgress(totals);

        if (failures.length > 0) {
          setFailureMessages(failures.map((f) => `${f.path}: ${f.message}`));
          setStatus("실패가 발생해 중단했습니다. 원본 파일은 삭제되지 않았습니다.");
          return;
        }

        cursor = result.next_cursor ?? null;
        setStatus(
          cursor === null
            ? "복사가 완료됐습니다. 원본 파일은 그대로 남아 있습니다."
            : `복사 중입니다… ${totals.processed.toLocaleString()} / ${totals.total.toLocaleString()}개 처리`,
        );
      }
    } catch (error) {
      setStatus(
        error instanceof Error
          ? `중단됐습니다: ${error.message}`
          : "마이그레이션 중 오류가 발생해 중단했습니다.",
      );
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  const [cleanupArmed, setCleanupArmed] = useState(false);

  async function runCleanup() {
    if (runningRef.current) return;
    if (!cleanupArmed) {
      setCleanupArmed(true);
      setCleanupStatus("R2 사본과 크기·해시가 일치하는 파일만 삭제합니다. 버튼을 한 번 더 누르면 시작합니다.");
      return;
    }
    setCleanupArmed(false);
    runningRef.current = true;
    setRunning(true);
    setCleanupProgress(emptyCleanupProgress);
    setCleanupFailures([]);
    setCleanupStatus("먼저 5개 파일로 시험 삭제 중입니다…");

    let totals = { ...emptyCleanupProgress };
    let cursor: number | null = 0;
    let firstBatch = true;

    try {
      while (cursor !== null) {
        const limit = firstBatch ? 5 : 50;
        const result = await cleanupBatch(limit, cursor);
        firstBatch = false;

        const failures = result.failures ?? [];
        totals = {
          // total은 삭제 전 Supabase 잔여 개수라 배치마다 줄어든다. 첫 값을 기준으로 유지한다.
          total: totals.total || (result.total ?? 0),
          processed: totals.processed + (result.processed ?? 0),
          deleted: totals.deleted + (result.deleted ?? 0),
          skipped: totals.skipped + (result.skipped ?? 0),
          failed: totals.failed + failures.length,
          deletedBytes: totals.deletedBytes + (result.deleted_bytes ?? 0),
        };
        setCleanupProgress(totals);

        if (failures.length > 0) {
          setCleanupFailures(failures.map((f) => `${f.path}: ${f.message}`));
          setCleanupStatus("실패가 발생해 중단했습니다. 실패한 파일의 원본은 삭제되지 않았습니다.");
          return;
        }

        cursor = result.next_cursor ?? null;
        setCleanupStatus(
          cursor === null
            ? "Supabase 원본 삭제가 완료됐습니다."
            : `삭제 중입니다… ${totals.deleted.toLocaleString()}개 삭제`,
        );
      }
    } catch (error) {
      setCleanupStatus(
        error instanceof Error
          ? `중단됐습니다: ${error.message}`
          : "원본 삭제 중 오류가 발생해 중단했습니다.",
      );
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  const percent =
    progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0;
  const cleanupPercent =
    cleanupProgress.total > 0
      ? Math.min(100, Math.round((cleanupProgress.processed / cleanupProgress.total) * 100))
      : 0;

  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Cloudflare R2 파일 이전</h2>
          <p className="mt-1 text-sm text-slate-600">
            Supabase 문서를 R2로 복사하고 크기·해시를 검증합니다. 이미 복사된 파일은
            건너뜁니다. 복사 완료 후 원본 삭제 버튼을 누르면 R2 사본과 일치하는
            파일만 Supabase에서 삭제합니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={runMigration}
            disabled={running}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? "처리 중…" : "R2로 파일 이전 시작"}
          </button>
          <button
            type="button"
            onClick={runCleanup}
            disabled={running}
            className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? "처리 중…" : cleanupArmed ? "정말 삭제 시작" : "Supabase 원본 삭제"}
          </button>
        </div>
      </div>

      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${percent}%` }} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <div>
          <dt className="text-slate-500">처리</dt>
          <dd className="font-semibold text-slate-900">
            {progress.processed.toLocaleString()}
            {progress.total > 0 ? ` / ${progress.total.toLocaleString()}` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">복사</dt>
          <dd className="font-semibold text-slate-900">{progress.copied.toLocaleString()}개</dd>
        </div>
        <div>
          <dt className="text-slate-500">건너뜀</dt>
          <dd className="font-semibold text-slate-900">{progress.skipped.toLocaleString()}개</dd>
        </div>
        <div>
          <dt className="text-slate-500">실패</dt>
          <dd className="font-semibold text-slate-900">{progress.failed.toLocaleString()}개</dd>
        </div>
        <div>
          <dt className="text-slate-500">복사 용량</dt>
          <dd className="font-semibold text-slate-900">{formatBytes(progress.copiedBytes)}</dd>
        </div>
      </dl>

      <p className="mt-3 text-sm text-slate-700" role="status">
        {status}
      </p>

      {failureMessages.length > 0 && (
        <ul className="mt-3 max-h-40 list-disc overflow-auto rounded-lg bg-red-50 p-3 pl-7 text-sm text-red-700">
          {failureMessages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      <div className="mt-6 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Supabase 원본 삭제</h3>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-full bg-red-500 transition-all" style={{ width: `${cleanupPercent}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          <div>
            <dt className="text-slate-500">처리</dt>
            <dd className="font-semibold text-slate-900">
              {cleanupProgress.processed.toLocaleString()}
              {cleanupProgress.total > 0 ? ` / ${cleanupProgress.total.toLocaleString()}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">삭제</dt>
            <dd className="font-semibold text-slate-900">{cleanupProgress.deleted.toLocaleString()}개</dd>
          </div>
          <div>
            <dt className="text-slate-500">건너뜀</dt>
            <dd className="font-semibold text-slate-900">{cleanupProgress.skipped.toLocaleString()}개</dd>
          </div>
          <div>
            <dt className="text-slate-500">실패</dt>
            <dd className="font-semibold text-slate-900">{cleanupProgress.failed.toLocaleString()}개</dd>
          </div>
          <div>
            <dt className="text-slate-500">삭제 용량</dt>
            <dd className="font-semibold text-slate-900">{formatBytes(cleanupProgress.deletedBytes)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-slate-700" role="status">
          {cleanupStatus}
        </p>
        {cleanupFailures.length > 0 && (
          <ul className="mt-3 max-h-40 list-disc overflow-auto rounded-lg bg-red-50 p-3 pl-7 text-sm text-red-700">
            {cleanupFailures.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
