import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SocialHome from "@/components/Social/SocialHome";
import SocialNavigation from "@/components/Social/SocialNavigation";
import { socialRequest } from "@/components/Social/social-api";
import { Visibility } from "@/types/proto/api/memo_service_pb";

const state = vi.hoisted(() => ({
  mutate: vi.fn(),
  createMemo: vi.fn(),
  memoFilter: undefined as string | undefined,
  publicMemos: [
    {
      name: "memos/public-note",
      creator: "users/friend",
      content: "公开笔记也显示在朋友圈",
      visibility: 2,
      state: 1,
      createTime: { seconds: 1700000001n, nanos: 0 },
    },
  ],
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
vi.mock("@/contexts/InstanceContext", () => ({
  useInstance: () => ({ generalSetting: { weekStartDayOffset: 0 }, profile: { version: "26.11.1-dev.test" } }),
}));
vi.mock("@/contexts/AppSidebarContext", () => ({ useAppSidebar: () => ({ setMobileOpen: vi.fn() }) }));
vi.mock("@/components/AppSidebar/CollectionSidebarContent", () => ({ default: () => <p>笔记日期筛选</p> }));
vi.mock("@/components/MemoView", () => ({
  default: ({ memo }: { memo: { content: string } }) => <article data-testid="public-memo">{memo.content}</article>,
}));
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
vi.mock("@/hooks/useMemoQueries", () => ({
  useCreateMemo: () => ({ mutateAsync: state.createMemo, isPending: false }),
  useInfiniteMemos: (request: { filter?: string }) => {
    state.memoFilter = request.filter;
    return {
      data: { pages: [{ memos: state.publicMemos }] },
      isPending: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    };
  },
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
    state.friends = [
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
    ];
    state.requestedDate = undefined;
    state.memoFilter = undefined;
    state.publicMemos = [
      {
        name: "memos/public-note",
        creator: "users/friend",
        content: "公开笔记也显示在朋友圈",
        visibility: Visibility.PROTECTED,
        state: 1,
        createTime: { seconds: 1700000001n, nanos: 0 },
      },
    ];
    state.mutate.mockResolvedValue({ ok: true });
    state.createMemo.mockResolvedValue({ ok: true });
    vi.mocked(socialRequest).mockResolvedValue({ ok: true });
  });

  it("shows the requested profile and moments, while keeping old notes in their own panel", async () => {
    mount();
    expect(screen.getByRole("heading", { name: "我的小天地" })).toBeInTheDocument();
    expect(screen.getByText("今天的日落很好看")).toBeInTheDocument();
    expect(screen.getByText("公开笔记也显示在朋友圈")).toBeInTheDocument();
    expect(state.memoFilter).toContain('visibility in ["PROTECTED"]');
    expect(state.memoFilter).toContain("parent == null");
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
    expect(screen.getByRole("textbox", { name: "分享新内容" })).toBeInTheDocument();
  });

  it("retains the notes panel for existing filtered URLs and allows navigation back to Moments", async () => {
    mount("?filter=displayTime%3A2026-11-29");
    expect(screen.getByText("原有私有笔记")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "朋友圈" }));
    expect(await screen.findByRole("textbox", { name: "分享新内容" })).toBeInTheDocument();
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

  it("publishes a friend-only moment from the unified composer", async () => {
    mount();
    fireEvent.change(screen.getByRole("textbox", { name: "分享新内容" }), { target: { value: "和朋友分享今天" } });
    fireEvent.click(screen.getByRole("combobox", { name: "可见范围" }));
    const friendsOption = await screen.findByRole("option", { name: "朋友" });
    fireEvent.pointerDown(friendsOption, { pointerType: "mouse" });
    fireEvent.click(friendsOption);
    fireEvent.click(screen.getByRole("button", { name: "发布" }));
    await waitFor(() =>
      expect(state.mutate).toHaveBeenCalledWith({ path: "moments", body: { id: expect.any(String), content: "和朋友分享今天" } }),
    );
    await waitFor(() => expect(screen.getByRole("textbox", { name: "分享新内容" })).toHaveValue(""));
  });

  it("saves a private memo by default and creates a protected memo for everyone", async () => {
    mount();
    const textbox = screen.getByRole("textbox", { name: "分享新内容" });
    fireEvent.change(textbox, { target: { value: "只给自己看的记录" } });
    fireEvent.click(screen.getByRole("button", { name: "保存笔记" }));
    await waitFor(() =>
      expect(state.createMemo).toHaveBeenCalledWith({
        memo: expect.objectContaining({ content: "只给自己看的记录", visibility: Visibility.PRIVATE }),
      }),
    );

    fireEvent.change(textbox, { target: { value: "发给本站登录用户的记录" } });
    fireEvent.click(screen.getByRole("combobox", { name: "可见范围" }));
    const everyoneOption = await screen.findByRole("option", { name: "所有人" });
    fireEvent.pointerDown(everyoneOption, { pointerType: "mouse" });
    fireEvent.click(everyoneOption);
    fireEvent.click(screen.getByRole("button", { name: "发布" }));
    await waitFor(() =>
      expect(state.createMemo).toHaveBeenLastCalledWith({
        memo: expect.objectContaining({ content: "发给本站登录用户的记录", visibility: Visibility.PROTECTED }),
      }),
    );
  });

  it("retains a failed private message and reuses its ID when retrying", async () => {
    mount("?social=chats");
    fireEvent.click(screen.getByRole("button", { name: /^朋友小林/ }));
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

  it("opens legacy Friends URLs in the merged page and returns from a conversation to the friend list", async () => {
    mount("?social=friends");
    expect(screen.getByRole("heading", { name: "好友与聊天" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "添加好友" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "我的小天地" })).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "日期筛选" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^朋友小林/ }));
    expect(await screen.findByRole("textbox", { name: "给 朋友小林 发消息" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回好友列表" }));
    expect(screen.queryByRole("textbox", { name: "给 朋友小林 发消息" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^朋友小林/ })).toBeInTheDocument();
  });

  it("adds friends and accepts incoming requests without leaving the merged page", async () => {
    state.friends.push({
      id: 3,
      username: "newfriend",
      displayName: "朋友小雨",
      avatarUrl: "",
      status: "REQUESTED",
      unread: 0,
      lastMessage: "",
      lastMessageAt: 0,
      incoming: true,
    });
    mount("?social=chats");
    fireEvent.change(screen.getByRole("textbox", { name: "添加好友" }), { target: { value: " newfriend " } });
    fireEvent.click(screen.getByRole("button", { name: "添加" }));
    await waitFor(() => expect(state.mutate).toHaveBeenCalledWith({ path: "friends", body: { username: "newfriend" } }));
    expect(await screen.findByText("申请已发送，请等待对方通过。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "通过" }));
    await waitFor(() => expect(state.mutate).toHaveBeenCalledWith({ path: "friends/3/accept", method: undefined }));
    expect(screen.getByRole("heading", { name: "好友与聊天" })).toBeInTheDocument();
  });

  it("keeps one friends-and-chat link and removes duplicate account destinations from the sidebar", () => {
    mount("?social=chats");
    expect(screen.getAllByRole("link", { name: /好友与聊天/ })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "好友" })).not.toBeInTheDocument();
    for (const name of ["收件箱", "归档笔记", "设置"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
  });
});
