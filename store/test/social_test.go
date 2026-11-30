package test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/store"
)

func TestSocialConsentAndIsolation(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := NewTestingStore(ctx, t)
	t.Cleanup(func() { require.NoError(t, s.Close()) })
	alice, err := createTestingUserWithRole(ctx, s, "social-alice", store.RoleUser)
	require.NoError(t, err)
	bob, err := createTestingUserWithRole(ctx, s, "social-bob", store.RoleUser)
	require.NoError(t, err)
	outsider, err := createTestingUserWithRole(ctx, s, "social-admin", store.RoleAdmin)
	require.NoError(t, err)
	_, err = s.CreateMemo(ctx, &store.Memo{UID: "old-private-note", CreatorID: alice.ID, Content: "must stay private", Visibility: store.Private})
	require.NoError(t, err)
	require.NoError(t, s.CreateSocialMoment(ctx, alice.ID, "moment-alice-01", "A small moment"))
	feed, err := s.ListSocialMoments(ctx, bob.ID, 0, nil)
	require.NoError(t, err)
	require.Empty(t, feed)
	_, err = s.SendSocialMessage(ctx, alice.ID, bob.ID, "message-first-01", "hello")
	require.ErrorIs(t, err, store.ErrSocialAccess)
	require.NoError(t, s.RequestSocialFriend(ctx, alice.ID, bob.Username))
	require.NoError(t, s.RequestSocialFriend(ctx, alice.ID, bob.Username), "retries are idempotent")
	require.ErrorIs(t, s.AcceptSocialFriend(ctx, alice.ID, bob.ID), store.ErrSocialAccess, "requester cannot accept their own request")
	feed, err = s.ListSocialMoments(ctx, bob.ID, 0, nil)
	require.NoError(t, err)
	require.Empty(t, feed, "pending invitation shares nothing")
	require.NoError(t, s.AcceptSocialFriend(ctx, bob.ID, alice.ID))
	feed, err = s.ListSocialMoments(ctx, bob.ID, 0, nil)
	require.NoError(t, err)
	require.Len(t, feed, 1)
	require.Equal(t, "A small moment", feed[0].Content)
	feed, err = s.ListSocialMoments(ctx, outsider.ID, 0, nil)
	require.NoError(t, err)
	require.Empty(t, feed, "admin role is not a conversation membership")
	message, err := s.SendSocialMessage(ctx, alice.ID, bob.ID, "message-first-01", "hello")
	require.NoError(t, err)
	duplicate, err := s.SendSocialMessage(ctx, alice.ID, bob.ID, "message-first-01", "edited retry")
	require.NoError(t, err)
	require.Equal(t, message, duplicate)
	_, err = s.ListSocialMessages(ctx, outsider.ID, alice.ID, 0)
	require.ErrorIs(t, err, store.ErrSocialAccess)
	friends, err := s.ListSocialFriends(ctx, bob.ID)
	require.NoError(t, err)
	require.Len(t, friends, 1)
	require.EqualValues(t, 1, friends[0].Unread)
	require.NoError(t, s.ReadSocialMessages(ctx, alice.ID, bob.ID, message.Sequence))
	friends, err = s.ListSocialFriends(ctx, bob.ID)
	require.NoError(t, err)
	require.EqualValues(t, 1, friends[0].Unread, "sender cannot acknowledge recipient's messages")
	require.NoError(t, s.ReadSocialMessages(ctx, bob.ID, alice.ID, message.Sequence))
	friends, err = s.ListSocialFriends(ctx, bob.ID)
	require.NoError(t, err)
	require.Zero(t, friends[0].Unread)
	require.NoError(t, s.RemoveSocialFriend(ctx, alice.ID, bob.ID))
	_, err = s.ListSocialMessages(ctx, bob.ID, alice.ID, 0)
	require.ErrorIs(t, err, store.ErrSocialAccess)
	_, err = s.SendSocialMessage(ctx, alice.ID, bob.ID, "message-after-01", "not allowed")
	require.ErrorIs(t, err, store.ErrSocialAccess)
	feed, err = s.ListSocialMoments(ctx, bob.ID, 0, nil)
	require.NoError(t, err)
	require.Empty(t, feed)
	require.NoError(t, s.RequestSocialFriend(ctx, bob.ID, alice.Username))
	friends, err = s.ListSocialFriends(ctx, bob.ID)
	require.NoError(t, err)
	require.Empty(t, friends[0].LastMessage)
	require.Zero(t, friends[0].Unread)
}

func TestSocialPaginationAndOwnership(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := NewTestingStore(ctx, t)
	t.Cleanup(func() { require.NoError(t, s.Close()) })
	a, err := createTestingUserWithRole(ctx, s, "page-alice", store.RoleUser)
	require.NoError(t, err)
	b, err := createTestingUserWithRole(ctx, s, "page-bob", store.RoleUser)
	require.NoError(t, err)
	require.NoError(t, s.RequestSocialFriend(ctx, a.ID, b.Username))
	require.NoError(t, s.AcceptSocialFriend(ctx, b.ID, a.ID))
	for i := range 55 {
		_, err := s.SendSocialMessage(ctx, a.ID, b.ID, fmt.Sprintf("page-message-%03d", i), fmt.Sprint(i))
		require.NoError(t, err)
	}
	first, err := s.ListSocialMessages(ctx, a.ID, b.ID, 0)
	require.NoError(t, err)
	require.Len(t, first, 50)
	second, err := s.ListSocialMessages(ctx, b.ID, a.ID, first[49].Sequence)
	require.NoError(t, err)
	require.Len(t, second, 5)
	require.Greater(t, first[49].Sequence, second[0].Sequence)
	for i := range 23 {
		require.NoError(t, s.CreateSocialMoment(ctx, a.ID, fmt.Sprintf("page-moment-%03d", i), fmt.Sprint(i)))
	}
	posts, err := s.ListSocialMoments(ctx, b.ID, 0, nil)
	require.NoError(t, err)
	require.Len(t, posts, 20)
	require.NoError(t, s.DeleteSocialMoment(ctx, b.ID, posts[0].ID))
	unchanged, err := s.ListSocialMoments(ctx, b.ID, 0, nil)
	require.NoError(t, err)
	require.Equal(t, posts[0].ID, unchanged[0].ID)
	rest, err := s.ListSocialMoments(ctx, b.ID, posts[19].Sequence, nil)
	require.NoError(t, err)
	require.Len(t, rest, 3)
	require.NoError(t, s.DeleteSocialMoment(ctx, a.ID, posts[0].ID))
	deleted, err := s.ListSocialMoments(ctx, a.ID, 0, nil)
	require.NoError(t, err)
	require.NotEqual(t, posts[0].ID, deleted[0].ID)
}

func TestSocialMomentDatePagination(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := NewTestingStore(ctx, t)
	t.Cleanup(func() { require.NoError(t, s.Close()) })
	a, err := createTestingUserWithRole(ctx, s, "date-author", store.RoleUser)
	require.NoError(t, err)
	b, err := createTestingUserWithRole(ctx, s, "date-friend", store.RoleUser)
	require.NoError(t, err)
	outsider, err := createTestingUserWithRole(ctx, s, "date-outsider", store.RoleAdmin)
	require.NoError(t, err)
	require.NoError(t, s.RequestSocialFriend(ctx, a.ID, b.Username))
	require.NoError(t, s.AcceptSocialFriend(ctx, b.ID, a.ID))
	start := time.Date(2026, 11, 30, 0, 0, 0, 0, time.FixedZone("UTC+8", 8*3600)).UnixMilli()
	period := &store.SocialMomentRange{Start: start, End: start + 24*60*60*1000}
	insert := func(author int32, id string, timestamp int64) {
		require.NoError(t, s.CreateSocialMoment(ctx, author, id, id))
		query := "UPDATE social_moment SET created_ts = ? WHERE id = ?"
		if getDriverFromEnv() == "postgres" {
			query = "UPDATE social_moment SET created_ts = $1 WHERE id = $2"
		}
		_, err := s.GetDriver().GetDB().ExecContext(ctx, query, timestamp, id)
		require.NoError(t, err)
	}
	insert(a.ID, "before-midnight", start-1)
	for index := range 23 {
		insert(a.ID, fmt.Sprintf("during-day-%02d", index), start+int64(index))
	}
	insert(a.ID, "last-millisecond", period.End-1)
	insert(a.ID, "next-midnight", period.End)
	insert(outsider.ID, "unreadable-on-day", start+1)
	first, err := s.ListSocialMoments(ctx, b.ID, 0, period)
	require.NoError(t, err)
	require.Len(t, first, 20)
	require.Equal(t, "last-millisecond", first[0].ID)
	second, err := s.ListSocialMoments(ctx, b.ID, first[19].Sequence, period)
	require.NoError(t, err)
	require.Len(t, second, 4)
	require.Equal(t, "during-day-00", second[3].ID)
	for _, item := range append(first, second...) {
		require.GreaterOrEqual(t, item.CreatedAt, period.Start)
		require.Less(t, item.CreatedAt, period.End)
		require.Equal(t, a.ID, item.Author.ID)
	}
	require.NoError(t, s.RemoveSocialFriend(ctx, a.ID, b.ID))
	revoked, err := s.ListSocialMoments(ctx, b.ID, 0, period)
	require.NoError(t, err)
	require.Empty(t, revoked)
}

func TestSocialMigrationPreservesNotes(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	s := NewTestingStore(ctx, t)
	t.Cleanup(func() { require.NoError(t, s.Close()) })
	u, err := createTestingUserWithRole(ctx, s, "migration-user", store.RoleUser)
	require.NoError(t, err)
	note, err := s.CreateMemo(ctx, &store.Memo{UID: "migration-note", CreatorID: u.ID, Content: "Original private note", Visibility: store.Private})
	require.NoError(t, err)
	for _, table := range []string{"social_moment", "social_message", "social_friend"} {
		_, err := s.GetDriver().GetDB().ExecContext(ctx, "DROP TABLE "+table)
		require.NoError(t, err)
	}
	setSchemaVersion(ctx, t, s, "26.11.1")
	require.NoError(t, s.Migrate(ctx))
	require.NoError(t, s.Migrate(ctx), "restart must not rerun the migration")
	stored, err := s.GetMemo(ctx, &store.FindMemo{ID: &note.ID})
	require.NoError(t, err)
	require.Equal(t, store.Private, stored.Visibility)
	require.Equal(t, note.Content, stored.Content)
	require.NoError(t, s.CreateSocialMoment(ctx, u.ID, "after-migration", "New post"))
}
