"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <h1 className="text-xl font-semibold text-slate-900">화면을 불러오지 못했습니다</h1>
      <p className="mt-2 text-sm text-slate-600">
        일시적인 오류일 수 있습니다. 다시 시도해도 계속되면 관리자에게 알려주세요.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
      >
        다시 시도
      </button>
    </main>
  );
}
