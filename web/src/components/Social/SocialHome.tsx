import { create } from "@bufbuild/protobuf";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Drawer, Input, Select, Textarea } from "@usememos/ui";
import {
  ArrowLeftIcon,
  CalendarDaysIcon,
  CheckIcon,
  ChevronDownIcon,
  LockKeyholeIcon,
  MessageCircleIcon,
  MessageSquareIcon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
  UserPlusIcon,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import CollectionSidebarContent from "@/components/AppSidebar/CollectionSidebarContent";
import ConfirmDialog from "@/components/ConfirmDialog";
import MemoDisplaySettingMenu from "@/components/MemoDisplaySettingMenu";
import MemoView from "@/components/MemoView";
import UserAvatar from "@/components/UserAvatar";
import { useInstance } from "@/contexts/InstanceContext";
import useCurrentUser from "@/hooks/useCurrentUser";
import useMediaQuery from "@/hooks/useMediaQuery";
import { buildMemoFilter } from "@/hooks/useMemoFilters";
import { useCreateMemo, useInfiniteMemos } from "@/hooks/useMemoQueries";
import { buildTimestampRangeFilter, getLocalDayTimestampRange } from "@/lib/calendar-utils";
import { combineCELFilters } from "@/lib/cel-filter";
import { showErrorToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { State } from "@/types/proto/api/common_pb";
import { MemoSchema, Visibility } from "@/types/proto/api/memo_service_pb";
import { getSocialSection, SOCIAL_LABELS, type SocialSection, socialSectionParams } from "./navigation";
import SocialDateFilter from "./SocialDateFilter";
import type { Friend, Moment } from "./social-api";
import { socialRequest } from "./social-api";
import { socialKey, useSocialAction, useSocialFriends, useSocialMessages, useSocialMoments } from "./useSocial";
import "./social.css";

const timeLabel = (value: number) =>
  new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const displayName = (person: { displayName: string; username: string }) => person.displayName || person.username;
const report = (error: unknown) => showErrorToast(error instanceof Error ? error.message : "操作失败，请重试。");

type Audience = "everyone" | "friends" | "personal";
const audienceOptions = { everyone: "所有人", friends: "朋友", personal: "个人" };

function Notice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="social-notice bg-mu-surface text-mu-text-secondary" role="status">
      <p>{message}</p>
      {onRetry && (
        <Button variant="ghost" onClick={onRetry}>
          重试
        </Button>
      )}
    </div>
  );
}

function Content({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] mu-body">
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={`${index}-${part}`}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-mu-accent underline-offset-4 hover:underline"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export default function SocialHome({ notes }: { notes: ReactNode }) {
  const user = useCurrentUser();
  const { profile } = useInstance();
  const [params, setParams] = useSearchParams();
  const section = getSocialSection(params);
  const rawDate = params.get("momentDate") ?? "";
  const selectedDate = getLocalDayTimestampRange(rawDate) ? rawDate : undefined;
  const wide = useMediaQuery("lg");
  const [dateOpen, setDateOpen] = useState(false);
  const [peer, setPeer] = useState<number>();
  const notesHeadingRef = useRef<HTMLHeadingElement>(null);
  const friends = useSocialFriends(user?.name ?? "");
  if (!user) return null;
  const account = user.name;
  const contacts = (friends.data ?? []).filter((friend) => friend.status === "ACCEPTED");
  const requests = (friends.data ?? []).filter((friend) => friend.status === "REQUESTED");
  const selectSection = (value: SocialSection) => setParams(socialSectionParams(params, value));
  const openChat = (id: number) => {
    setPeer(id);
    selectSection("chats");
  };
  const selectDate = (date?: string) => {
    const next = socialSectionParams(params, "moments");
    if (date) next.set("momentDate", date);
    else next.delete("momentDate");
    setParams(next);
    setDateOpen(false);
  };
  const dateFilter =
    section === "notes" ? (
      <CollectionSidebarContent context="home" onDateSelect={() => setDateOpen(false)} />
    ) : (
      <SocialDateFilter key={selectedDate?.slice(0, 7) ?? "all"} selectedDate={selectedDate} onSelect={selectDate} />
    );

  return (
    <div className="social-layout mx-auto w-full text-mu-text">
      <div className="social-home min-w-0">
        <header className="social-profile">
          <div className="social-cover">
            <div className="social-cover-copy">
              <span className="mu-heading">碎碎念</span>
              <span className="mu-caption">把日常，留给想分享的人。</span>
            </div>
            <span className="social-cover-label mu-caption">
              <LockKeyholeIcon className="mu-icon-xs" /> 所有人 · 朋友 · 个人
            </span>
          </div>
          <div className="social-profile-identity">
            <h1 className="mu-heading font-semibold">{user.displayName || user.username}</h1>
            <UserAvatar name={user.displayName || user.username} avatarUrl={user.avatarUrl} className="social-profile-avatar" />
          </div>
          <p className="social-description mu-body text-mu-text-secondary">{user.description || "生活里的小事，都值得和朋友分享。"}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mu-caption text-mu-text-secondary">
            <span>@{user.username}</span>
            <span>{contacts.length} 位好友</span>
            {profile.version && <span aria-label="当前版本">版本 {profile.version}</span>}
            <span className="inline-flex items-center gap-1">
              <LockKeyholeIcon className="mu-icon-xs" />
              按每条内容选择所有人、朋友或个人
            </span>
          </div>
        </header>
        <div className="social-section-heading">
          <div className="flex items-center gap-1">
            <h2 ref={section === "notes" ? notesHeadingRef : undefined} className="mu-label font-semibold">
              {SOCIAL_LABELS[section]}
            </h2>
            {section === "notes" && <MemoDisplaySettingMenu anchor={notesHeadingRef} />}
          </div>
          {!wide && (
            <Button variant="ghost" size="sm" icon={<CalendarDaysIcon />} onClick={() => setDateOpen(true)}>
              日期筛选
            </Button>
          )}
        </div>
        <UnifiedComposer account={account} visible={section === "moments" || section === "notes"} />
        {section === "moments" && (
          <>
            {selectedDate && (
              <div className="mb-4 flex items-center justify-between gap-2 mu-caption text-mu-text-secondary">
                <span>动态日期：{selectedDate}</span>
                <Button variant="ghost" size="sm" onClick={() => selectDate()}>
                  全部日期
                </Button>
              </div>
            )}
            <Moments
              account={account}
              username={user.username}
              onChat={openChat}
              onAddFriend={() => selectSection("friends")}
              friends={contacts}
              selectedDate={selectedDate}
            />
          </>
        )}
        {section === "chats" && (
          <>
            {friends.isError ? (
              <Notice message="暂时无法读取聊天列表。" onRetry={() => void friends.refetch()} />
            ) : (
              <Chats
                account={account}
                contacts={contacts}
                loading={friends.isPending}
                peer={peer}
                onPeer={setPeer}
                onAddFriend={() => selectSection("friends")}
              />
            )}
          </>
        )}
        {section === "friends" && (
          <Friends
            account={account}
            friends={contacts}
            requests={requests}
            loading={friends.isPending}
            error={friends.isError}
            onRetry={() => void friends.refetch()}
            onChat={openChat}
          />
        )}
        {section === "notes" && notes}
      </div>
      {wide ? (
        <aside aria-label="日期筛选" className="social-date-sidebar mu-compact">
          <h2 className="mb-5 mu-label font-semibold">日期筛选</h2>
          {dateFilter}
        </aside>
      ) : (
        <Drawer.Root side="end" open={dateOpen} onOpenChange={setDateOpen}>
          <Drawer.Popup closeLabel="关闭日期筛选" className="w-72 max-w-[calc(100%-2rem)] mu-compact">
            <Drawer.Title>日期筛选</Drawer.Title>
            {dateOpen && <div className="mt-5">{dateFilter}</div>}
          </Drawer.Popup>
        </Drawer.Root>
      )}
    </div>
  );
}

function UnifiedComposer({ account, visible }: { account: string; visible: boolean }) {
  const [content, setContent] = useState("");
  const [audience, setAudience] = useState<Audience>("personal");
  const socialAction = useSocialAction(account);
  const createMemo = useCreateMemo();
  const attempted = useRef<{ content: string; id: string } | undefined>(undefined);
  const pending = socialAction.isPending || createMemo.isPending;
  if (!visible) return null;

  const audienceDescription = {
    everyone: "保存为公开笔记并显示在朋友圈；本站所有登录用户可见。",
    friends: "发布到朋友圈；仅已通过的好友可见。",
    personal: "保存为个人私有笔记；仅自己可见。",
  }[audience];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = content.trim();
    if (!value || pending) return;
    try {
      if (audience === "friends") {
        const draft = attempted.current?.content === value ? attempted.current : { id: crypto.randomUUID(), content: value };
        attempted.current = draft;
        await socialAction.mutateAsync({ path: "moments", body: draft });
      } else {
        await createMemo.mutateAsync({
          memo: create(MemoSchema, {
            content: value,
            state: State.NORMAL,
            visibility: audience === "everyone" ? Visibility.PROTECTED : Visibility.PRIVATE,
          }),
        });
      }
      setContent("");
      attempted.current = undefined;
    } catch (error) {
      report(error);
    }
  };

  return (
    <form className="social-composer social-unified-composer bg-mu-surface" onSubmit={submit}>
      <Textarea
        aria-label="分享新内容"
        placeholder="写下想记录或分享的内容…"
        value={content}
        onChange={(event) => setContent(event.target.value)}
        maxLength={audience === "friends" ? 4000 : undefined}
        rows={3}
        disabled={pending}
        className="w-full resize-y"
      />
      <div className="social-composer-footer">
        <div className="social-composer-audience">
          <Select.Root
            items={audienceOptions}
            value={audience}
            disabled={pending}
            onValueChange={(value) => value && setAudience(value as Audience)}
          >
            <Select.Trigger aria-label="可见范围" className="min-w-32">
              <Select.Value />
            </Select.Trigger>
            <Select.Popup>
              <Select.Item value="everyone">所有人</Select.Item>
              <Select.Item value="friends">朋友</Select.Item>
              <Select.Item value="personal">个人</Select.Item>
            </Select.Popup>
          </Select.Root>
          <span className="mu-caption text-mu-text-secondary">{audienceDescription}</span>
        </div>
        <div className="flex items-center gap-3">
          {audience === "friends" && <span className="mu-caption text-mu-text-secondary">{content.length}/4000</span>}
          <Button type="submit" variant="primary" icon={<SendIcon />} disabled={!content.trim()} loading={pending}>
            {audience === "personal" ? "保存笔记" : "发布"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Moments({
  account,
  username,
  onChat,
  onAddFriend,
  friends,
  selectedDate,
}: {
  account: string;
  username: string;
  onChat: (id: number) => void;
  onAddFriend: () => void;
  friends: Friend[];
  selectedDate?: string;
}) {
  const query = useSocialMoments(account, true, selectedDate);
  const action = useSocialAction(account);
  const [deleting, setDeleting] = useState<Moment>();
  const range = selectedDate ? getLocalDayTimestampRange(selectedDate) : undefined;
  const memoFilter = combineCELFilters(
    buildMemoFilter({ filters: [], includePinned: false, visibilities: [Visibility.PROTECTED], topLevelOnly: true }),
    range ? buildTimestampRangeFilter("created_ts", range) : undefined,
  );
  const publicMemos = useInfiniteMemos({ filter: memoFilter, orderBy: "create_time desc", pageSize: 20 }, { enabled: true });
  const moments = query.isError ? [] : (query.data?.pages.flat() ?? []);
  const memos = publicMemos.isError ? [] : (publicMemos.data?.pages.flatMap((page) => page.memos) ?? []);
  const posts = useMemo(
    () =>
      [
        ...moments.map((moment) => ({ kind: "moment" as const, createdAt: moment.createdAt, moment })),
        ...memos.map((memo) => ({
          kind: "memo" as const,
          createdAt: memo.createTime ? timestampDate(memo.createTime).getTime() : 0,
          memo,
        })),
      ].sort((a, b) => b.createdAt - a.createdAt),
    [moments, memos],
  );
  return (
    <div className="social-moments">
      <div className="social-feed-heading mu-caption text-mu-text-secondary">
        <span>朋友圈动态 · 公开笔记对本站登录用户可见</span>
        <Button variant="ghost" size="sm" icon={<UserPlusIcon />} onClick={onAddFriend}>
          添加好友
        </Button>
      </div>
      {(query.isPending || publicMemos.isPending) && posts.length === 0 ? <Notice message="正在读取动态…" /> : null}
      {query.isError && <Notice message="暂时无法读取好友动态。" onRetry={() => void query.refetch()} />}
      {publicMemos.isError && <Notice message="暂时无法读取公开笔记。" onRetry={() => void publicMemos.refetch()} />}
      {!query.isPending && !publicMemos.isPending && !query.isError && !publicMemos.isError && posts.length === 0 ? (
        <Notice message={selectedDate ? "这一天还没有动态，可以选择其他日期。" : "这里还很安静。写下第一条动态，或邀请朋友加入。"} />
      ) : null}
      <div className="social-feed">
        {posts.map((post) =>
          post.kind === "memo" ? (
            <MemoView key={post.memo.name} memo={post.memo} showCreator showVisibility showSpace={false} />
          ) : (
            <article key={post.moment.id} className="social-post bg-mu-surface">
              <UserAvatar name={displayName(post.moment.author)} avatarUrl={post.moment.author.avatarUrl} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate mu-label font-semibold">{displayName(post.moment.author)}</span>
                  <span className="truncate mu-caption text-mu-text-secondary">@{post.moment.author.username}</span>
                </div>
                <div className="social-post-body">
                  <Content text={post.moment.content} />
                </div>
                <div className="social-post-footer mu-caption text-mu-text-secondary">
                  <time dateTime={new Date(post.moment.createdAt).toISOString()}>{timeLabel(post.moment.createdAt)}</time>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <LockKeyholeIcon className="mu-icon-xs" />
                    朋友可见
                  </span>
                  <div className="ms-auto">
                    {post.moment.author.username === username ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Trash2Icon />}
                        aria-label="删除动态"
                        onClick={() => setDeleting(post.moment)}
                      />
                    ) : (
                      friends.some((friend) => friend.id === post.moment.author.id) && (
                        <Button variant="ghost" size="sm" icon={<MessageSquareIcon />} onClick={() => onChat(post.moment.author.id)}>
                          私聊
                        </Button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </article>
          ),
        )}
      </div>
      {(query.hasNextPage || publicMemos.hasNextPage) && (
        <div className="flex justify-center py-5">
          <Button
            variant="ghost"
            icon={<ChevronDownIcon />}
            loading={query.isFetchingNextPage || publicMemos.isFetchingNextPage}
            onClick={() => {
              if (query.hasNextPage) void query.fetchNextPage();
              if (publicMemos.hasNextPage) void publicMemos.fetchNextPage();
            }}
          >
            更早的动态
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(undefined)}
        title="删除这条动态？"
        description="删除后，好友将无法再看到这条动态。"
        confirmLabel="删除"
        cancelLabel="取消"
        confirmVariant="danger"
        onConfirm={async () => {
          try {
            if (deleting) await action.mutateAsync({ path: `moments/${deleting.id}`, method: "DELETE" });
          } catch (error) {
            report(error);
            throw error;
          }
        }}
      />
    </div>
  );
}

function Friends({
  account,
  friends,
  requests,
  loading,
  error,
  onRetry,
  onChat,
}: {
  account: string;
  friends: Friend[];
  requests: Friend[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onChat: (id: number) => void;
}) {
  const action = useSocialAction(account);
  const [username, setUsername] = useState("");
  const [sent, setSent] = useState(false);
  const [removing, setRemoving] = useState<Friend>();
  const act = async (path: string, method?: string) => {
    try {
      await action.mutateAsync({ path, method });
    } catch (failure) {
      report(failure);
    }
  };
  const request = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || action.isPending) return;
    try {
      await action.mutateAsync({ path: "friends", body: { username: username.trim() } });
      setSent(true);
      setUsername("");
    } catch (failure) {
      report(failure);
    }
  };
  return (
    <div className="space-y-5">
      <form onSubmit={request} className="social-composer bg-mu-surface">
        <label htmlFor="social-friend-name" className="mu-label font-medium">
          添加好友
        </label>
        <p className="my-2 mu-caption text-mu-text-secondary">输入同一服务器上的用户名，对方通过后即可聊天、互看动态。</p>
        <div className="flex gap-2">
          <Input
            id="social-friend-name"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setSent(false);
            }}
            placeholder="朋友的用户名"
            maxLength={128}
            autoComplete="off"
            className="min-w-0 flex-1"
          />
          <Button variant="primary" type="submit" icon={<PlusIcon />} loading={action.isPending} disabled={!username.trim()}>
            添加
          </Button>
        </div>
        {sent && (
          <p role="status" className="mt-2 mu-caption text-mu-text-secondary">
            申请已发送，请等待对方通过。
          </p>
        )}
      </form>
      {loading ? <Notice message="正在读取好友…" /> : error ? <Notice message="暂时无法读取好友。" onRetry={onRetry} /> : null}
      {requests.length > 0 && (
        <section>
          <h2 className="mb-2 mu-label font-semibold">好友申请</h2>
          <div className="social-contact-list">
            {requests.map((friend) => (
              <div key={friend.id} className="social-contact-row bg-mu-surface">
                <UserAvatar name={displayName(friend)} avatarUrl={friend.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate mu-label">{displayName(friend)}</p>
                  <p className="mu-caption text-mu-text-secondary">{friend.incoming ? "想添加你为好友" : "等待对方通过"}</p>
                </div>
                {friend.incoming && (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<CheckIcon />}
                    disabled={action.isPending}
                    onClick={() => void act(`friends/${friend.id}/accept`)}
                  >
                    通过
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={action.isPending} onClick={() => void act(`friends/${friend.id}`, "DELETE")}>
                  {friend.incoming ? "拒绝" : "撤回"}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2 className="mb-2 mu-label font-semibold">我的好友 · {friends.length}</h2>
        {!loading && !error && friends.length === 0 && <Notice message="还没有好友。先添加一个认识的人吧。" />}
        <div className="social-contact-list">
          {friends.map((friend) => (
            <div key={friend.id} className="social-contact-row bg-mu-surface">
              <UserAvatar name={displayName(friend)} avatarUrl={friend.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate mu-label">{displayName(friend)}</p>
                <p className="truncate mu-caption text-mu-text-secondary">@{friend.username}</p>
              </div>
              <Button variant="ghost" size="sm" icon={<MessageCircleIcon />} onClick={() => onChat(friend.id)}>
                聊天
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`移除好友 ${displayName(friend)}`}
                icon={<Trash2Icon />}
                onClick={() => setRemoving(friend)}
              />
            </div>
          ))}
        </div>
      </section>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title="移除这位好友？"
        description="双方将无法继续聊天、查看彼此的朋友圈。历史记录仍留在服务器，重新加为好友后可以查看。"
        confirmLabel="移除"
        cancelLabel="取消"
        confirmVariant="danger"
        onConfirm={async () => {
          try {
            if (removing) await action.mutateAsync({ path: `friends/${removing.id}`, method: "DELETE" });
          } catch (failure) {
            report(failure);
            throw failure;
          }
        }}
      />
    </div>
  );
}

function Chats({
  account,
  contacts,
  loading,
  peer,
  onPeer,
  onAddFriend,
}: {
  account: string;
  contacts: Friend[];
  loading: boolean;
  peer?: number;
  onPeer: (peer?: number) => void;
  onAddFriend: () => void;
}) {
  const selected = contacts.find((friend) => friend.id === peer);
  return (
    <div className={cn("social-chat-shell bg-mu-surface", selected && "social-chat-selected")}>
      <aside className="social-chat-contacts" aria-label="聊天列表">
        <div className="social-chat-list-title">
          <h2 className="mu-label font-semibold">聊天</h2>
          <Button size="sm" variant="ghost" icon={<UserPlusIcon />} aria-label="添加好友" onClick={onAddFriend} />
        </div>
        {loading && <Notice message="正在读取…" />}
        {!loading && contacts.length === 0 && <Notice message="添加好友后，就能开始聊天。" />}
        {contacts.map((friend) => (
          <button
            key={friend.id}
            type="button"
            className={cn("social-chat-contact mu-focus", peer === friend.id && "bg-mu-well")}
            onClick={() => onPeer(friend.id)}
            aria-pressed={peer === friend.id}
          >
            <UserAvatar name={displayName(friend)} avatarUrl={friend.avatarUrl} />
            <span className="min-w-0 flex-1 text-start">
              <span className="block truncate mu-label">{displayName(friend)}</span>
              <span className="block truncate mu-caption text-mu-text-secondary">{friend.lastMessage || "打个招呼吧"}</span>
            </span>
            {friend.unread > 0 && <span className="social-counter">{friend.unread > 99 ? "99+" : friend.unread}</span>}
          </button>
        ))}
      </aside>
      <div className="social-chat-conversation">
        {selected ? (
          <Conversation key={`${account}-${selected.id}`} account={account} friend={selected} onBack={() => onPeer(undefined)} />
        ) : (
          <div className="social-chat-empty text-mu-text-secondary">
            <MessageCircleIcon className="size-9" />
            <p className="mu-body">选一位朋友，聊聊今天。</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Conversation({ account, friend, onBack }: { account: string; friend: Friend; onBack: () => void }) {
  const query = useSocialMessages(account, friend.id);
  const action = useSocialAction(account);
  const cache = useQueryClient();
  const [content, setContent] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const attempted = useRef<{ id: string; content: string } | undefined>(undefined);
  const seen = useRef(0);
  const autoScroll = useRef(true);
  const messages = [
    ...new Map((query.isError ? [] : (query.data?.pages.flat() ?? [])).map((message) => [message.id, message])).values(),
  ].sort((a, b) => a.sequence - b.sequence);
  const latestSequence = messages.at(-1)?.sequence ?? 0;
  const lastIncoming = Math.max(0, ...messages.filter((message) => message.senderId === friend.id).map((message) => message.sequence));
  useEffect(() => {
    if (autoScroll.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [latestSequence]);
  useEffect(() => {
    const acknowledge = () => {
      if (!document.hasFocus() || document.visibilityState !== "visible" || !autoScroll.current || lastIncoming <= seen.current) return;
      const previous = seen.current;
      seen.current = lastIncoming;
      void socialRequest(`chats/${friend.id}/read`, { method: "POST", body: { sequence: lastIncoming } })
        .then(() => cache.invalidateQueries({ queryKey: [...socialKey(account), "friends"] }))
        .catch(() => {
          seen.current = previous;
        });
    };
    acknowledge();
    window.addEventListener("focus", acknowledge);
    document.addEventListener("visibilitychange", acknowledge);
    const element = scroll.current;
    element?.addEventListener("scroll", acknowledge);
    return () => {
      window.removeEventListener("focus", acknowledge);
      document.removeEventListener("visibilitychange", acknowledge);
      element?.removeEventListener("scroll", acknowledge);
    };
  }, [account, friend.id, lastIncoming, cache]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const value = content.trim();
    if (!value || action.isPending) return;
    const draft = attempted.current?.content === value ? attempted.current : { id: crypto.randomUUID(), content: value };
    attempted.current = draft;
    try {
      await action.mutateAsync({ path: `chats/${friend.id}`, body: draft });
      setContent("");
      attempted.current = undefined;
      autoScroll.current = true;
    } catch (error) {
      report(error);
    }
  };
  return (
    <>
      <header className="social-conversation-header">
        <Button size="sm" variant="ghost" icon={<ArrowLeftIcon />} onClick={onBack} aria-label="返回聊天列表" className="md:hidden" />
        <UserAvatar name={displayName(friend)} avatarUrl={friend.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate mu-label font-semibold">{displayName(friend)}</p>
          <p className="mu-caption text-mu-text-secondary">一对一聊天</p>
        </div>
        <LockKeyholeIcon className="mu-icon text-mu-text-secondary" />
      </header>
      <div
        ref={scroll}
        className="social-message-list"
        onScroll={() => {
          const element = scroll.current;
          if (element) autoScroll.current = element.scrollHeight - element.scrollTop - element.clientHeight < 60;
        }}
      >
        {query.hasNextPage && (
          <div className="flex justify-center pb-3">
            <Button
              variant="ghost"
              size="sm"
              loading={query.isFetchingNextPage}
              onClick={() => {
                autoScroll.current = false;
                const element = scroll.current;
                const before = element?.scrollHeight ?? 0;
                void query.fetchNextPage().then(() =>
                  requestAnimationFrame(() => {
                    if (element) element.scrollTop += element.scrollHeight - before;
                  }),
                );
              }}
            >
              更早的消息
            </Button>
          </div>
        )}
        {query.isPending ? (
          <Notice message="正在读取聊天记录…" />
        ) : query.isError ? (
          <Notice message="无法读取聊天记录，请重试或确认好友关系。" onRetry={() => void query.refetch()} />
        ) : messages.length === 0 ? (
          <Notice message="你们已成为好友，打个招呼吧。" />
        ) : null}
        {messages.map((message) => {
          const own = message.senderId !== friend.id;
          return (
            <div key={message.id} className={cn("social-message", own && "social-message-own")}>
              <div className="social-message-bubble">
                <Content text={message.content} />
              </div>
              <time dateTime={new Date(message.createdAt).toISOString()} className="mu-caption text-mu-text-secondary">
                {timeLabel(message.createdAt)}
              </time>
            </div>
          );
        })}
      </div>
      <form className="social-message-compose" onSubmit={send}>
        <Textarea
          aria-label={`给 ${displayName(friend)} 发消息`}
          placeholder="说点什么…"
          rows={2}
          maxLength={4000}
          value={content}
          disabled={action.isPending || query.isError}
          onChange={(event) => setContent(event.target.value)}
          className="min-w-0 flex-1 resize-none"
        />
        <Button variant="primary" type="submit" icon={<SendIcon />} disabled={!content.trim() || query.isError} loading={action.isPending}>
          发送
        </Button>
      </form>
    </>
  );
}
