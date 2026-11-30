import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getLocalDayTimestampRange } from "@/lib/calendar-utils";
import type { Friend, Message, Moment } from "./social-api";
import { SocialError, socialRequest } from "./social-api";

export const socialKey = (account: string) => ["social", account] as const;
const retry = (count: number, error: Error) => !(error instanceof SocialError && error.status < 500) && count < 1;

export function useSocialFriends(account: string) {
  return useQuery({
    queryKey: [...socialKey(account), "friends"],
    queryFn: ({ signal }) => socialRequest<Friend[]>("friends", { signal }),
    refetchInterval: 8000,
    retry,
  });
}

export function useSocialMoments(account: string, enabled: boolean, date?: string) {
  const range = date ? getLocalDayTimestampRange(date) : undefined;
  return useInfiniteQuery({
    queryKey: [...socialKey(account), "moments", date ?? ""],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("before", String(pageParam));
      if (range) {
        params.set("start", String(range.startTimestamp * 1000));
        params.set("end", String(range.endTimestamp * 1000));
      }
      return socialRequest<Moment[]>(`moments?${params}`, { signal });
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === 20 ? last.at(-1)?.sequence : undefined),
    enabled,
    refetchInterval: 15000,
    retry,
  });
}

export function useSocialMessages(account: string, peer?: number) {
  return useInfiniteQuery({
    queryKey: [...socialKey(account), "messages", peer],
    queryFn: ({ pageParam, signal }) => socialRequest<Message[]>(`chats/${peer}${pageParam ? `?before=${pageParam}` : ""}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === 50 ? last.at(-1)?.sequence : undefined),
    enabled: peer !== undefined,
    refetchInterval: 4000,
    retry,
  });
}

export function useSocialAction(account: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (value: { path: string; method?: string; body?: unknown }) =>
      socialRequest(value.path, { method: value.method ?? "POST", body: value.body }),
    onSuccess: async (_data, value) => {
      // Removing a friend also discards already loaded conversation/feed pages.
      // Do not show a cached transcript after the server has revoked access.
      if (value.method === "DELETE" && value.path.startsWith("friends/")) {
        const peer = Number(value.path.split("/")[1]);
        cache.setQueryData<Friend[]>([...socialKey(account), "friends"], (friends) => friends?.filter((friend) => friend.id !== peer));
        cache.removeQueries({ queryKey: [...socialKey(account), "messages", peer] });
        cache.setQueriesData({ queryKey: [...socialKey(account), "moments"] }, { pages: [[]], pageParams: [0] });
      }
      await cache.invalidateQueries({ queryKey: socialKey(account) });
    },
  });
}
