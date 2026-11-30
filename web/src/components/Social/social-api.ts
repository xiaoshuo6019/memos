import { getRequestToken, refreshAccessToken } from "@/connect";

export interface Person {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string;
}

export interface Friend extends Person {
  status: "REQUESTED" | "ACCEPTED";
  incoming: boolean;
  unread: number;
  lastMessage: string;
  lastMessageAt: number;
}

export interface Message {
  sequence: number;
  id: string;
  senderId: number;
  recipientId: number;
  content: string;
  createdAt: number;
}

export interface Moment {
  sequence: number;
  id: string;
  author: Person;
  content: string;
  createdAt: number;
}

export class SocialError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Social data deliberately stays out of persistent/offline memo caches.
export async function socialRequest<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const request = async () => {
    const token = await getRequestToken();
    if (!token) throw new SocialError(401, "请重新登录后再试。");
    return fetch(`/api/social/${path}`, {
      method: options.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal: options.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  };
  let response = await request();
  if (response.status === 401) {
    await refreshAccessToken();
    response = await request();
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      400: "请检查输入内容，最多 4000 字。",
      401: "请重新登录。",
      404: "账号不存在、尚未成为好友，或对方已取消好友关系。",
      429: "操作太频繁，请稍后再试。",
    };
    throw new SocialError(response.status, messages[response.status] ?? "暂时无法连接，请稍后重试。");
  }
  return response.json();
}
