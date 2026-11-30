import { useLocation } from "react-router-dom";
import { useSpaceContext } from "@/contexts/SpaceContext";
import useCurrentUser from "@/hooks/useCurrentUser";
import { ROUTES, resolveCollectionRoute } from "@/router/routes";

export type SocialSection = "moments" | "chats" | "friends" | "notes";
export const SOCIAL_LABELS: Record<SocialSection, string> = { moments: "朋友圈", chats: "聊天", friends: "好友", notes: "我的笔记" };

export function getSocialSection(params: URLSearchParams): SocialSection {
  if (params.get("filter")) return "notes";
  const section = params.get("social");
  return section === "chats" || section === "friends" || section === "notes" ? section : "moments";
}

export function socialSectionParams(params: URLSearchParams, section: SocialSection) {
  const next = new URLSearchParams(params);
  if (section === "moments") next.delete("social");
  else next.set("social", section);
  if (section !== "notes") next.delete("filter");
  return next;
}

export function useIsSocialHome() {
  const user = useCurrentUser();
  const { selectedSpaceName, creatorUsername } = useSpaceContext();
  const { pathname } = useLocation();
  return Boolean(
    user &&
      resolveCollectionRoute(pathname).pathname === ROUTES.HOME &&
      !selectedSpaceName &&
      (!creatorUsername || creatorUsername === user.username),
  );
}
