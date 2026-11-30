import {
  ArchiveIcon,
  BellIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  MapIcon,
  MessageCircleIcon,
  PaperclipIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  UsersIcon,
} from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import SidebarRow, { SIDEBAR_ROW_CLASSES, SidebarRowIconSlot, sidebarRowStateClasses } from "@/components/AppSidebar/SidebarRow";
import SidebarSection from "@/components/AppSidebar/SidebarSection";
import { useAppSidebar } from "@/contexts/AppSidebarContext";
import useCurrentUser from "@/hooks/useCurrentUser";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/router/routes";
import { getSocialSection, SOCIAL_LABELS, type SocialSection, socialSectionParams } from "./navigation";
import { useSocialFriends } from "./useSocial";

const sections = [
  { section: "moments", icon: SparklesIcon },
  { section: "chats", icon: MessageCircleIcon },
  { section: "friends", icon: UsersIcon },
  { section: "notes", icon: BookOpenIcon },
] as const;

export default function SocialNavigation() {
  const user = useCurrentUser();
  const friends = useSocialFriends(user?.name ?? "");
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const { setMobileOpen, setQuickFindOpen } = useAppSidebar();
  const current = getSocialSection(params);
  const counts: Partial<Record<SocialSection, number>> = {
    chats: (friends.data ?? []).filter((friend) => friend.status === "ACCEPTED").reduce((sum, friend) => sum + friend.unread, 0),
    friends: (friends.data ?? []).filter((friend) => friend.status === "REQUESTED" && friend.incoming).length,
  };
  return (
    <nav aria-label="主页导航" className="flex flex-col gap-6">
      <SidebarSection ariaLabel="朋友圈和聊天">
        {sections.map(({ section, icon }) => (
          <Link
            key={section}
            to={{ pathname, search: socialSectionParams(params, section).toString() }}
            onClick={() => setMobileOpen(false)}
            aria-current={current === section ? "page" : undefined}
            className={cn(SIDEBAR_ROW_CLASSES, sidebarRowStateClasses(current === section ? "current" : "idle"))}
          >
            <SidebarRowIconSlot icon={icon} />
            <span className="min-w-0 flex-1 truncate">{SOCIAL_LABELS[section]}</span>
            {!!counts[section] && <span className="mu-caption tabular-nums">{Math.min(counts[section] ?? 0, 99)}</span>}
          </Link>
        ))}
      </SidebarSection>
      <SidebarSection ariaLabel="更多功能">
        {[
          { to: ROUTES.CALENDAR, icon: CalendarDaysIcon, label: "笔记日历" },
          { to: ROUTES.MAP, icon: MapIcon, label: "笔记地图" },
          { to: ROUTES.ATTACHMENTS, icon: PaperclipIcon, label: "资源文件" },
          { to: ROUTES.INBOX, icon: BellIcon, label: "收件箱" },
          { to: ROUTES.ARCHIVED, icon: ArchiveIcon, label: "归档笔记" },
          { to: ROUTES.SETTING, icon: SettingsIcon, label: "设置" },
        ].map(({ to, icon, label }) => (
          <Link key={to} to={to} onClick={() => setMobileOpen(false)} className={cn(SIDEBAR_ROW_CLASSES, sidebarRowStateClasses())}>
            <SidebarRowIconSlot icon={icon} />
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </Link>
        ))}
        <SidebarRow
          icon={SearchIcon}
          label="搜索笔记"
          onClick={() => {
            setMobileOpen(false);
            setQuickFindOpen(true);
          }}
        />
      </SidebarSection>
    </nav>
  );
}
