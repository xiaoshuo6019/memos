import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { MemoEditor } from "@/components/MemoEditor";
import { deriveDefaultCreateTimeFromFilters } from "@/components/MemoEditor/edit/utils/deriveDefaultCreateTime";
import MemoView from "@/components/MemoView";
import PagedMemoList, { EmptyLine, getMemoKey } from "@/components/PagedMemoList";
import SocialHome from "@/components/Social/SocialHome";
import { useWelcomeGuide, WelcomeGuideDialog } from "@/components/WelcomeGuide";
import { useAuth } from "@/contexts/AuthContext";
import { useGlobalMemoEditor } from "@/contexts/GlobalMemoEditorContext";
import { useMemoFilterContext } from "@/contexts/MemoFilterContext";
import { NewMemoProvider } from "@/contexts/NewMemoContext";
import { useSpaceContext } from "@/contexts/SpaceContext";
import { useMemoFilters, useMemoSorting } from "@/hooks";
import useCurrentUser from "@/hooks/useCurrentUser";
import { useMemoSuggestions } from "@/hooks/useMemoSuggestions";
import { ROUTES, resolveCollectionRoute } from "@/router/routes";
import { State } from "@/types/proto/api/common_pb";
import { Memo } from "@/types/proto/api/memo_service_pb";
import { useTranslate } from "@/utils/i18n";

const MemoHome = ({ social = false }: { social?: boolean }) => {
  const user = useCurrentUser();
  const suggestions = useMemoSuggestions();
  const t = useTranslate();
  const { isUserSettingsInitialized } = useAuth();
  const { claimHomeAutoFocus } = useGlobalMemoEditor();
  const { filters } = useMemoFilterContext();
  const { memoFilter: contextFilter, selectedSpaceName, creatorUsername } = useSpaceContext();
  const defaultCreateTime = useMemo(() => deriveDefaultCreateTimeFromFilters(filters), [filters]);

  const memoFilter = useMemoFilters({
    includeMemoViews: true,
    includePinned: true,
  });
  const canComposeInScope = Boolean(user && (!creatorUsername || creatorUsername === user.username));
  // The welcome guide belongs to the account's own timeline, not to Explore, a space or
  // another member's page.
  const onOwnHome = Boolean(user && creatorUsername === user.username);
  const welcomeGuide = useWelcomeGuide(onOwnHome);
  // Pinning is the owner's arrangement of their own memos, so it only shapes a single
  // creator's feed; a mixed-author feed like Explore or a Space stays purely chronological.
  const honorPinned = Boolean(creatorUsername);

  const { listSort, orderBy } = useMemoSorting({
    pinnedFirst: honorPinned,
    state: State.NORMAL,
  });

  return (
    <div className="w-full min-h-full bg-mu-canvas text-mu-text">
      <WelcomeGuideDialog open={welcomeGuide.open} onOpenChange={welcomeGuide.onOpenChange} />
      <NewMemoProvider>
        <PagedMemoList
          responsive={social}
          renderer={(memo: Memo, { compact }) => (
            <MemoView
              key={getMemoKey(memo)}
              memo={memo}
              showCreator={!creatorUsername}
              showVisibility
              showPinned={honorPinned}
              showSpace={!selectedSpaceName}
              compact={compact}
            />
          )}
          listSort={listSort}
          orderBy={orderBy}
          filter={memoFilter}
          contextFilter={contextFilter}
          showPending={canComposeInScope}
          pendingSpace={selectedSpaceName}
          emptyState={
            <EmptyLine
              message={t("memo.no-memos-yet")}
              action={onOwnHome ? t("welcome.reopen") : undefined}
              onAction={onOwnHome ? welcomeGuide.show : undefined}
            />
          }
          renderLeading={({ useGrid }) => {
            if (social || !isUserSettingsInitialized || !canComposeInScope) return null;

            return (
              <MemoEditor
                // Each Space keeps its own timeline draft; the editor restarts when the Space changes.
                draft={{ scope: "home", space: selectedSpaceName, createTime: defaultCreateTime }}
                autoFocus={claimHomeAutoFocus}
                className={useGrid ? undefined : "mb-2"}
                placeholder={t("editor.any-thoughts")}
                suggestions={suggestions}
              />
            );
          }}
        />
      </NewMemoProvider>
    </div>
  );
};

const Home = () => {
  const user = useCurrentUser();
  const { pathname } = useLocation();
  const { selectedSpaceName, creatorUsername } = useSpaceContext();
  // Personal note filters stay in the three-column shell; Space and public feeds keep their existing layout.
  const socialHome =
    user &&
    resolveCollectionRoute(pathname).pathname === ROUTES.HOME &&
    !selectedSpaceName &&
    (!creatorUsername || creatorUsername === user.username);
  return socialHome ? <SocialHome key={user.name} notes={<MemoHome social />} /> : <MemoHome />;
};

export default Home;
