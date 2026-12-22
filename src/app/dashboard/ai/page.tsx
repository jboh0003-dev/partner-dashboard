import { redirect } from "next/navigation";

/**
 * 범용 AI 대화는 Partner Agent(/dashboard/chat)가 자동 판별로 함께 처리한다.
 * 옛 주소로 들어와도 대표 Agent 화면으로 보낸다.
 */
export default function AiChatPage() {
  redirect("/dashboard/chat");
}
