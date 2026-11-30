import StatisticsView from "@/components/StatisticsView";
import { useAppSidebar } from "@/contexts/AppSidebarContext";
import { useAuth } from "@/contexts/AuthContext";
import { useInstance } from "@/contexts/InstanceContext";
import { useSpaceContext } from "@/contexts/SpaceContext";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useFilteredMemoStats } from "@/hooks/useFilteredMemoStats";
import useMediaQuery from "@/hooks/useMediaQuery";
import { useCommentScopeFilter } from "@/hooks/useMemoFilters";
import { combineCELFilters } from "@/lib/cel-filter";
import { useTranslate } from "@/utils/i18n";
import SidebarSection, { SIDEBAR_SECTION_STACK_CLASSES } from "./SidebarSection";
import TagsSection from "./TagsSection";
import ViewsSection from "./ViewsSection";

export default function CollectionSidebarContent({
  context,
  showStatistics = true,
  scopeFilter,
  onDateSelect,
}: {
  context: "home" | "explore" | "archived";
  showStatistics?: boolean;
  scopeFilter?: string;
  onDateSelect?: () => void;
}) {
  const t = useTranslate();
  const currentUser = useCurrentUser();
  const { memoFilter, selectedSpaceName, creatorUsername } = useSpaceContext();
  const md = useMediaQuery("md");
  const { mobileOpen, setMobileOpen } = useAppSidebar();
  const { isInitialized: authInitialized } = useAuth();
  const { isInitialized: instanceInitialized } = useInstance();
  const isUserLevelCollection = context === "archived";
  const collectionFilter = isUserLevelCollection ? undefined : memoFilter;
  const commentScopeFilter = useCommentScopeFilter();
  const { statistics, tags } = useFilteredMemoStats({
    context: context === "archived" ? "archived" : "collection",
    filter: combineCELFilters(collectionFilter, scopeFilter, commentScopeFilter),
    // A right-hand drawer mounts its content only while open.
    enabled: authInitialized && instanceInitialized && (md || mobileOpen || Boolean(onDateSelect)),
  });
  const close = () => {
    setMobileOpen(false);
    onDateSelect?.();
  };
  const tagStateScope = isUserLevelCollection ? context : `${creatorUsername ?? "all"}${selectedSpaceName ? `:${selectedSpaceName}` : ""}`;
  return (
    <div className={SIDEBAR_SECTION_STACK_CLASSES}>
      {showStatistics && (
        <SidebarSection ariaLabel={t("common.statistics")}>
          <StatisticsView statisticsData={statistics} onDateSelect={close} />
        </SidebarSection>
      )}
      {currentUser && <ViewsSection />}
      <TagsSection tagCount={tags} scope={tagStateScope} onSelect={close} />
    </div>
  );
}
