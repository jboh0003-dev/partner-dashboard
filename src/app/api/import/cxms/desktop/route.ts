import { requireAdmin } from "@/lib/auth/require-admin";
export const dynamic="force-dynamic";

// The downloaded client contains no server secrets or embedded user credentials.
const collector=String.raw`# -*- coding: utf-8 -*-
"""Partner Connect. Run on the authorized company PC while connected to VPN.
Reads the existing connection settings without executing the configuration file.
Does not read or write CXMS_Local.json. Credentials never enter the upload.
"""
import ast
from datetime import datetime
import getpass
import gzip
import hashlib
import json
from pathlib import Path
import secrets
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request
import webbrowser

SITE = "https://partner-dashboard-lemon.vercel.app"
SYNC = SITE + "/api/public/cxms-sync"
INCLUDE_DETAILS = "--details" in sys.argv
FIELDS = {
    "invt": "prjct_cd prjct_nm client_nm ex_order_year ex_order_qu rcvord_rpblty rcvord_sttus ctrct_cmpny_nm p_cbiaas p_viola p_cmp p_clarinet p_symphony p_legato p_legatodr p_trombone p_concerto p_reverse p_ppp p_etc g_items g_svc g_mnt product_ctrct_ty",
    "btndr": "prjct_cd btndr_cd btndr_dt client_nm amt_prd amt_total inventory_type amt_gds amt_svc amt_mnt",
    "sales": "prjct_cd btndr_cd sls_cd btndr_sls_rnd sls_dt client_nm issue_stts amt_prd amt_total amt_gds amt_svc amt_mnt",
}


if INCLUDE_DETAILS:
    FIELDS["invt"] += " mber_nm dept_nm"
    FIELDS["btndr"] += " btndr_ctrct_nm ctrct_dt ctrct_sdt ctrct_edt cnsl_ttl_nm cnsl_cn cnsl_stts ord_perf_slmn orgnz_nm btndr_mnbd_nm"
    FIELDS["sales"] += " mber_id sls_bln_mm txiv_pblcn_type_cd sls_clm_se_vl"


class Stop(Exception):
    pass


def connection_options():
    path = Path.home() / "cxms_check.py"
    try:
        tree = ast.parse(path.read_text(encoding="utf-8-sig"))
        for call in ast.walk(tree):
            if not (isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute)
                    and call.func.attr == "connect"):
                continue
            cfg = {p.arg: ast.literal_eval(p.value) for p in call.keywords
                   if p.arg in ("host", "port", "user", "database")}
            if cfg.get("database") == "crm" and cfg.get("port") == 3306 and cfg.get("host") and cfg.get("user"):
                return cfg
    except (OSError, UnicodeError, ValueError, SyntaxError):
        pass
    raise Stop("기존 연결 설정을 확인할 수 없습니다. " + str(path))


def collect():
    try:
        import pymysql
    except ImportError:
        raise Stop("이전에 CXMS를 조회한 Python 환경에서 실행해 주세요.")
    options = connection_options()
    password = getpass.getpass("DB Password > ", **({"echo_char":"*"} if sys.version_info >= (3, 14) else {}))
    if not password:
        raise Stop("DB 비밀번호를 입력하지 않아 취소했습니다.")
    result = {}
    try:
        with pymysql.connect(**options, password=password, charset="utf8mb4",
                             connect_timeout=10, read_timeout=120, cursorclass=pymysql.cursors.DictCursor) as db:
            with db.cursor() as cur:
                cur.execute("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY")
                result["time"] = datetime.now().astimezone().isoformat(timespec="seconds")
                for table, fields in FIELDS.items():
                    cur.execute("SELECT " + ", ".join(fields.split()) + " FROM crm.v_" + table + "_shr_all")
                    result[table] = list(cur.fetchall())
            db.rollback()
    except pymysql.MySQLError as exc:
        code = exc.args[0] if exc.args else 0
        if code == 1045:
            raise Stop("DB 로그인이 거절됐습니다. CXMS DB 계정과 비밀번호를 확인하세요.")
        raise Stop("CXMS 조회 실패 (" + str(code) + "). 목동 VPN과 DB 접속 상태를 확인하세요.")
    if not all(result.get(k) for k in FIELDS):
        raise Stop("빈 조회 결과가 있어 전송하지 않았습니다. 기존 실적은 유지됩니다.")
    return result


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(token, data=None):
    headers = {"Authorization": "Bearer " + token, "Cache-Control": "no-store",
               "Accept": "application/json", "User-Agent": "PartnerConnect-CXMS/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/gzip"
    req = Request(SYNC, data=data, headers=headers)
    try:
        with build_opener(NoRedirect).open(req, timeout=45) as response:
            return response.status, json.loads(response.read(8192))
    except HTTPError as err:
        try:
            info = json.loads(err.read(8192))
        except (ValueError, OSError):
            info = {}
        return err.code, info if isinstance(info, dict) else {}
    except (URLError, OSError, ValueError):
        if data is None:
            raise Stop("파트너커넥트에 연결할 수 없습니다. 회사 PC의 네트워크 연결을 확인하세요.")
        raise Stop("저장 결과를 받지 못했습니다. 매출분석에서 마지막 수집 시각을 확인하세요.")


def digest(data):
    return hashlib.sha256(data if isinstance(data, bytes) else data.encode("ascii")).hexdigest()


def transfer(rows):
    raw = json.dumps(rows, ensure_ascii=False, default=str, separators=(",", ":")).encode("utf-8")
    body = gzip.compress(raw, compresslevel=6)
    if len(body) > 4300000 or len(raw) > 32 * 1024 * 1024:
        raise Stop("전송 크기를 초과했습니다. 자료는 저장되지 않았습니다.")
    secret = secrets.token_hex(32)
    binding = digest(secret + ":" + digest(body))
    pin = str(int(binding[:8], 16) % 1000000).zfill(6)
    public_id = digest(binding)
    proof = digest(public_id + ":" + pin)
    link = SITE + "/dashboard/revenue?cxmsPc=" + public_id
    print("\n인벤토리 {0}건  /  수주 {1}건  /  매출 {2}건".format(*(len(rows[k]) for k in FIELDS)))
    print("열린 파트너커넥트에서 아래 번호를 입력하고 저장을 승인하세요.")
    print("\n    전송 확인번호   " + pin + "\n")
    print("브라우저가 열리지 않으면 이 주소로 접속하세요.\n" + link)
    print("승인 대기 중입니다. 이 창을 닫지 마세요. 취소하려면 Ctrl+C")
    webbrowser.open(link)
    end = time.monotonic() + 300
    while time.monotonic() < end:
        time.sleep(4)
        status, info = request(proof)
        if status == 202:
            continue
        if status != 200 or info.get("ok") is not True:
            raise Stop("승인을 확인하지 못했습니다. HTTP " + str(status) + ". 전송하지 않았습니다.")
        print("승인 확인 완료. 수집한 실적을 전송하고 저장 결과를 대조합니다.")
        status, info = request(secret, body)
        if status == 200 and info.get("ok") is True and info.get("version"):
            print("\nDB 저장 및 재조회 완료. 파트너커넥트 매출분석에서 확인하세요.")
            return
        raise Stop("저장 확인 실패 (" + str(status) + "). " +
                   str(info.get("message", "파트너커넥트에서 마지막 수집 시각을 확인하세요."))[:180])
    raise Stop("5분 동안 승인이 없어 종료합니다. DB 자료를 전송하지 않았습니다.")


def main():
    print("파트너커넥트 | CXMS 영업기회·수주·매출 갱신")
    print("목동 VPN에 접속한 뒤 DB 비밀번호를 입력하세요. 비밀번호는 PC에 저장하지 않습니다.")
    print("관리자 승인 후 파트너커넥트로 실적을 전송합니다. 기존 자료는 새 조회 결과로 교체됩니다.")
    if INCLUDE_DETAILS:
        print("영업 담당·부서, 계약 정보, 수주 기록 원문·상태, 매출 사용자 ID·청구 정보가 포함됩니다. 승인한 관리자만 해당 상세를 볼 수 있습니다.")
    transfer(collect())


if __name__ == "__main__":
    try:
        main()
    except Stop as exc:
        print("\n" + str(exc))
        sys.exit(1)
    except (KeyboardInterrupt, EOFError):
        print("\n작업을 중단했습니다.")
        sys.exit(1)
    except Exception as exc:
        print("작업을 완료하지 못했습니다. 오류 종류", type(exc).__name__)
        sys.exit(1)
`;

export async function GET(req:Request){
  const auth=await requireAdmin();
  if(!auth.ok || auth.role!=="admin")return new Response(null,{status:403});
  const detailed=new URL(req.url).searchParams.get("details")==="1";
  const name=detailed?"CXMS_Sync_Details_v4.py":"CXMS_Sync_v3.py";
  const client=detailed?collector.replace('INCLUDE_DETAILS = "--details" in sys.argv','INCLUDE_DETAILS = True'):collector;
  return new Response(client,{headers:{
    "Content-Type":"application/octet-stream",
    "Content-Disposition":'attachment; filename="'+name+'"',
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
  }});
}
