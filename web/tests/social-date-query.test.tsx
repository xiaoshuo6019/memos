import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { socialRequest } from "@/components/Social/social-api";
import { socialKey, useSocialAction, useSocialMoments } from "@/components/Social/useSocial";
import { getLocalDayTimestampRange } from "@/lib/calendar-utils";

vi.mock("@/components/Social/social-api", () => ({
  socialRequest: vi.fn(),
  SocialError: class extends Error {},
}));

function setup() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  return { cache, wrapper };
}

describe("social date queries", () => {
  it("sends the full local-day window on every page and resets the cursor when the day changes", async () => {
    const { wrapper } = setup();
    vi.mocked(socialRequest).mockImplementation(async (path) => {
      const params = new URLSearchParams(path.split("?")[1]);
      return (params.has("before") ? [] : Array.from({ length: 20 }, (_, index) => ({ sequence: 40 - index }))) as never;
    });
    const { result, rerender } = renderHook(({ date }) => useSocialMoments("users/me", true, date), {
      wrapper,
      initialProps: { date: "2026-11-29" },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    const range = getLocalDayTimestampRange("2026-11-29")!;
    const params = new URLSearchParams(vi.mocked(socialRequest).mock.lastCall![0].split("?")[1]);
    expect(params.get("start")).toBe(String(range.startTimestamp * 1000));
    expect(params.get("end")).toBe(String(range.endTimestamp * 1000));
    expect(params.get("before")).toBe("21");
    rerender({ date: "2026-11-28" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(socialRequest).mock.lastCall![0]).not.toContain("before=");
    expect(result.current.data?.pages).toHaveLength(1);
  });

  it("discards every cached date variant when a friend is removed", async () => {
    const { wrapper, cache } = setup();
    const key = [...socialKey("users/me"), "moments"];
    cache.setQueryData([...key, ""], { pages: [[{ content: "old friend" }]], pageParams: [0] });
    cache.setQueryData([...key, "2026-11-29"], { pages: [[{ content: "old friend by date" }]], pageParams: [0] });
    vi.mocked(socialRequest).mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useSocialAction("users/me"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ path: "friends/2", method: "DELETE" });
    });
    expect(cache.getQueryData([...key, ""])).toEqual({ pages: [[]], pageParams: [0] });
    expect(cache.getQueryData([...key, "2026-11-29"])).toEqual({ pages: [[]], pageParams: [0] });
  });
});
