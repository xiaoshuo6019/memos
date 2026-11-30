import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SocialHome from "@/components/Social/SocialHome";
import SocialNavigation from "@/components/Social/SocialNavigation";
import { socialRequest } from "@/components/Social/social-api";

const state = vi.hoisted(() => ({
  mutate: vi.fn(),
  wide: true,
  requestedDate: undefined as string | undefined,
  friends: [
    {
      id: 2,
      username: "friend",
      displayName: "朋友小林",
      avatarUrl: "",
      status: "ACCEPTED",
      unread: 2,
      lastMessage: "周末见",
      lastMessageAt: 1,
      incoming: false,
    },
  ],
}));
vi.mock("@/hooks/useMediaQuery", () => ({ default: () => state.wide }));
vi.mock("@/contexts/InstanceContext", () => ({ useInstance: () => ({ generalSetting: { weekStartDayOffset: 0 } }) }));
vi.mock("@/contexts/AppSidebarContext", () => ({ useAppSidebar: () => ({ setMobileOpen: vi.fn() }) }));
vi.mock("@/components/AppSidebar/CollectionSidebarContent", () => ({ default: () => <p>笔记日期筛选</p> }));
vi.mock("@/hooks/useCurrentUser", () => ({
  default: () => ({ name: "users/me", username: "me", displayName: "我的小天地", avatarUrl: "", description: "生活里的小事" }),
}));
vi.mock("@/components/Social/useSocial", () => ({
  socialKey: (account: string) => ["social", account],
  useSocialFriends: () => ({ data: state.friends, isPending: false, isError: false }),
  useSocialMoments: (_account: string, _enabled: boolean, date?: string) => {
    state.requestedDate = date;
    return {
      data: {
        pages: [
          [
            {
              id: "moment-one",
              sequence: 1,
              author: { username: "friend", displayName: "朋友小林", id: 2, avatarUrl: "" },
              content: "今天的日落很好看",
              createdAt: 1700000000000,
            },
          ],
        ],
      },
      isPending: false,
      isError: false,
    };
  },
  useSocialMessages: () => ({
    data: { pages: [[{ id: "message-one", sequence: 1, senderId: 2, recipientId: 1, content: "周末见", createdAt: 1700000000000 }]] },
    isPending: false,
    isError: false,
  }),
  useSocialAction: () => ({ mutateAsync: state.mutate, isPending: false }),
}));
vi.mock("@/components/Social/social-api", () => ({ socialRequest: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/lib/toast", () => ({ showErrorToast: vi.fn() }));

function mount(section = "") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/${section}`]}>
        <SocialNavigation />
        <SocialHome notes={<p>原有私有笔记</p>} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("private social home", () => {
  beforeEach(() => {
    state.wide = true;
    state.requestedDate = undefined;
    state.mutate.mockResolvedValue({ ok: true });
    vi.mocked(socialRequest).mockResolvedValue({ ok: true });
  });

  it("shows the requested profile and moments, while keeping old notes in their own panel", async () => {
    mount();
    expect(screen.getByRole("heading", { name: "我的小天地" })).toBeInTheDocument();
    expect(screen.getByText("今天的日落很好看")).toBeInTheDocument();
    expect(screen.queryByText("原有私有笔记")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "我的笔记" }));
    expect(await screen.findByText("原有私有笔记")).toBeInTheDocument();
    expect(screen.getByText("笔记日期筛选")).toBeInTheDocument();
  });

  it("keeps moment dates separate from memo filters and clears them without leaving Moments", async () => {
    mount("?momentDate=2026-11-29");
    expect(state.requestedDate).toBe("2026-11-29");
    const sidebar = screen.getByRole("complementary", { name: "日期筛选" });
    expect(sidebar).toHaveTextContent("按动态发布日期筛选");
    fireEvent.click(screen.getAllByRole("button", { name: "全部日期" })[0]);
    await waitFor(() => expect(state.requestedDate).toBeUndefined());
    expect(screen.getByRole("textbox", { name: "分享新动态" })).toBeInTheDocument();
  });

  it("retains the notes panel for existing filtered URLs and allows navigation back to Moments", async () => {
    mount("?filter=displayTime%3A2026-11-29");
    expect(screen.getByText("原有私有笔记")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "朋友圈" }));
    expect(await screen.findByRole("textbox", { name: "分享新动态" })).toBeInTheDocument();
  });

  it("opens a date drawer on a narrow screen and closes it after selecting today", async () => {
    state.wide = false;
    mount();
    expect(screen.queryByRole("complementary", { name: "日期筛选" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "日期筛选" }));
    expect(await screen.findByRole("dialog", { name: "日期筛选" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "今天" }));
    await waitFor(() => expect(state.requestedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "日期筛选" })).not.toBeInTheDocument());
  });

  it("publishes a new moment using a client ID, and clears the draft only after success", async () => {
    mount();
    fireEvent.change(screen.getByRole("textbox", { name: "分享新动态" }), { target: { value: "和朋友分享今天" } });
    fireEvent.click(screen.getByRole("button", { name: "发布" }));
    await waitFor(() =>
      expect(state.mutate).toHaveBeenCalledWith({ path: "moments", body: { id: expect.any(String), content: "和朋友分享今天" } }),
    );
    await waitFor(() => expect(screen.getByRole("textbox", { name: "分享新动态" })).toHaveValue(""));
  });

  it("retains a failed private message and reuses its ID when retrying", async () => {
    mount("?social=chats");
    fireEvent.click(screen.getByRole("button", { name: /朋友小林/ }));
    const input = await screen.findByRole("textbox", { name: "给 朋友小林 发消息" });
    fireEvent.change(input, { target: { value: "明天一起散步" } });
    state.mutate.mockRejectedValueOnce(new Error("Network unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await waitFor(() => expect(state.mutate).toHaveBeenCalledTimes(1));
    expect(input).toHaveValue("明天一起散步");
    const first = state.mutate.mock.calls[0][0];
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await waitFor(() => expect(state.mutate).toHaveBeenCalledTimes(2));
    expect(state.mutate.mock.calls[1][0]).toEqual(first);
    await waitFor(() => expect(input).toHaveValue(""));
  });
});
