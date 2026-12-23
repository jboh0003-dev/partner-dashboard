import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 업로드 부분 반영 방지용 보상 롤백.
 * DB 트랜잭션을 쓸 수 없는 경로에서, 이번 요청이 만든 행은 삭제하고
 * 수정한 행은 수정 전 값으로 되돌린다. 기존 운영 데이터는 건드리지 않는다.
 */
export class UploadRollback {
  private created: Array<{ table: string; id: string }> = [];
  private updated: Array<{ table: string; id: string; before: Record<string, unknown> }> = [];

  trackCreated(table: string, id: string) {
    this.created.push({ table, id });
  }

  trackUpdated(table: string, id: string, before: Record<string, unknown>) {
    if (!this.updated.some((entry) => entry.table === table && entry.id === id)) {
      this.updated.push({ table, id, before });
    }
  }

  get touched() {
    return this.created.length + this.updated.length;
  }

  async rollback(supabase: SupabaseClient): Promise<void> {
    for (const entry of [...this.updated].reverse()) {
      await supabase.from(entry.table).update(entry.before).eq("id", entry.id);
    }
    for (const entry of [...this.created].reverse()) {
      await supabase.from(entry.table).delete().eq("id", entry.id);
    }
    this.created = [];
    this.updated = [];
  }
}
