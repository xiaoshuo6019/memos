package store

import (
	"context"
	"database/sql"
	"strconv"
	"strings"
	"time"

	"github.com/pkg/errors"
)

// ErrSocialAccess refuses content that is not shared with the caller.
var ErrSocialAccess = errors.New("content is not available")

// SocialPerson is the public identity exposed to a friend.
type SocialPerson struct {
	ID          int32  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	AvatarURL   string `json:"avatarUrl"`
}

func (p *SocialPerson) normalizeAvatar() {
	if strings.HasPrefix(p.AvatarURL, "data:") {
		p.AvatarURL = "/file/users/" + p.Username + "/avatar"
	}
}

// SocialFriend is an accepted friendship or a pending request, never an account directory.
type SocialFriend struct {
	SocialPerson
	Status        string `json:"status"`
	Incoming      bool   `json:"incoming"`
	Unread        int64  `json:"unread"`
	LastMessage   string `json:"lastMessage"`
	LastMessageAt int64  `json:"lastMessageAt"`
}

// SocialMessage belongs only to its sender and recipient.
type SocialMessage struct {
	Sequence    int64  `json:"sequence"`
	ID          string `json:"id"`
	SenderID    int32  `json:"senderId"`
	RecipientID int32  `json:"recipientId"`
	Content     string `json:"content"`
	CreatedAt   int64  `json:"createdAt"`
}

// SocialMoment is separate from memos so existing notes never become shared implicitly.
type SocialMoment struct {
	Sequence  int64        `json:"sequence"`
	ID        string       `json:"id"`
	Author    SocialPerson `json:"author"`
	Content   string       `json:"content"`
	CreatedAt int64        `json:"createdAt"`
}

// socialSQL binds the same fixed, parameterized statements on all three database drivers.
func (s *Store) socialSQL(query string) string {
	userTable := "\"user\""
	if s.profile.Driver == "mysql" {
		userTable = "`user`"
	}
	query = strings.ReplaceAll(query, "{user}", userTable)
	if s.profile.Driver != "postgres" {
		return query
	}
	var b strings.Builder
	n := 0
	for _, c := range query {
		if c == '?' {
			n++
			b.WriteString("$" + strconv.Itoa(n))
		} else {
			b.WriteRune(c)
		}
	}
	return b.String()
}

func socialPair(a, b int32) (int32, int32) {
	if a < b {
		return a, b
	}
	return b, a
}

// ListSocialFriends returns only the caller's requests and accepted contacts.
func (s *Store) ListSocialFriends(ctx context.Context, actor int32) ([]*SocialFriend, error) {
	rows, err := s.driver.GetDB().QueryContext(ctx, s.socialSQL(`
SELECT u.id, u.username, u.nickname, u.avatar_url, f.status, f.requester_id,
 (SELECT COUNT(*) FROM social_message m WHERE m.sender_id = u.id AND m.recipient_id = ? AND m.sequence > CASE WHEN f.low_id = ? THEN f.low_read ELSE f.high_read END),
 COALESCE((SELECT m.content FROM social_message m WHERE (m.sender_id = ? AND m.recipient_id = u.id) OR (m.sender_id = u.id AND m.recipient_id = ?) ORDER BY m.sequence DESC LIMIT 1), ''),
 COALESCE((SELECT MAX(m.created_ts) FROM social_message m WHERE (m.sender_id = ? AND m.recipient_id = u.id) OR (m.sender_id = u.id AND m.recipient_id = ?)), f.created_ts)
FROM social_friend f JOIN {user} u ON u.id = CASE WHEN f.low_id = ? THEN f.high_id ELSE f.low_id END
WHERE (f.low_id = ? OR f.high_id = ?) AND u.row_status = 'NORMAL'
ORDER BY 9 DESC, u.id DESC`), actor, actor, actor, actor, actor, actor, actor, actor, actor)
	if err != nil {
		return nil, errors.Wrap(err, "list friends")
	}
	defer rows.Close()
	items := make([]*SocialFriend, 0)
	for rows.Next() {
		item := &SocialFriend{}
		var requester int32
		if err := rows.Scan(&item.ID, &item.Username, &item.DisplayName, &item.AvatarURL, &item.Status, &requester, &item.Unread, &item.LastMessage, &item.LastMessageAt); err != nil {
			return nil, err
		}
		item.Incoming = requester != actor
		if item.Status != "ACCEPTED" {
			item.Unread = 0
			item.LastMessage = ""
		}
		item.SocialPerson.normalizeAvatar()
		items = append(items, item)
	}
	return items, rows.Err()
}

// RequestSocialFriend creates an explicit request without granting any access.
func (s *Store) RequestSocialFriend(ctx context.Context, actor int32, username string) error {
	user, err := s.GetUser(ctx, &FindUser{Username: &username})
	if err != nil {
		return err
	}
	if user == nil || user.ID == actor || user.RowStatus != Normal {
		return ErrSocialAccess
	}
	low, high := socialPair(actor, user.ID)
	query := `INSERT INTO social_friend (low_id, high_id, requester_id, status, created_ts) VALUES (?, ?, ?, 'REQUESTED', ?) ON CONFLICT (low_id, high_id) DO NOTHING`
	if s.profile.Driver == "mysql" {
		query = `INSERT INTO social_friend (low_id, high_id, requester_id, status, created_ts) VALUES (?, ?, ?, 'REQUESTED', ?) ON DUPLICATE KEY UPDATE low_id = low_id`
	}
	_, err = s.driver.GetDB().ExecContext(ctx, s.socialSQL(query), low, high, actor, time.Now().UnixMilli())
	return errors.Wrap(err, "request friend")
}

// AcceptSocialFriend can only be called by the recipient of the pending request.
func (s *Store) AcceptSocialFriend(ctx context.Context, actor, peer int32) error {
	low, high := socialPair(actor, peer)
	result, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(`UPDATE social_friend SET status = 'ACCEPTED' WHERE low_id = ? AND high_id = ? AND requester_id = ? AND requester_id <> ? AND status = 'REQUESTED' AND EXISTS (SELECT 1 FROM {user} WHERE id = ? AND row_status = 'NORMAL')`), low, high, peer, actor, peer)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected != 1 {
		return ErrSocialAccess
	}
	return nil
}

// RemoveSocialFriend revokes access to both the private feed and the conversation.
func (s *Store) RemoveSocialFriend(ctx context.Context, actor, peer int32) error {
	low, high := socialPair(actor, peer)
	_, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(`DELETE FROM social_friend WHERE low_id = ? AND high_id = ?`), low, high)
	return errors.Wrap(err, "remove friend")
}

func (s *Store) socialFriendExists(ctx context.Context, actor, peer int32) (bool, error) {
	if actor == peer {
		return false, nil
	}
	low, high := socialPair(actor, peer)
	var found int
	err := s.driver.GetDB().QueryRowContext(ctx, s.socialSQL(`SELECT 1 FROM social_friend f JOIN {user} u ON u.id = ? WHERE f.low_id = ? AND f.high_id = ? AND f.status = 'ACCEPTED' AND u.row_status = 'NORMAL'`), peer, low, high).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return found == 1, err
}

// ListSocialMessages pages backwards by an indexed, stable sequence. Authorization is rechecked on every read.
func (s *Store) ListSocialMessages(ctx context.Context, actor, peer int32, before int64) ([]*SocialMessage, error) {
	allowed, err := s.socialFriendExists(ctx, actor, peer)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrSocialAccess
	}
	low, high := socialPair(actor, peer)
	query := `SELECT m.sequence, m.id, m.sender_id, m.recipient_id, m.content, m.created_ts FROM social_message m WHERE ((m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?)) AND EXISTS (SELECT 1 FROM social_friend f WHERE f.low_id = ? AND f.high_id = ? AND f.status = 'ACCEPTED')`
	args := []any{actor, peer, peer, actor, low, high}
	if before > 0 {
		query += " AND m.sequence < ?"
		args = append(args, before)
	}
	query += " ORDER BY m.sequence DESC LIMIT 50"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.socialSQL(query), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]*SocialMessage, 0)
	for rows.Next() {
		item := &SocialMessage{}
		if err := rows.Scan(&item.Sequence, &item.ID, &item.SenderID, &item.RecipientID, &item.Content, &item.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// SendSocialMessage inserts only while an accepted friendship still exists. A client ID makes retries idempotent.
func (s *Store) SendSocialMessage(ctx context.Context, actor, peer int32, id, content string) (*SocialMessage, error) {
	low, high := socialPair(actor, peer)
	query := `INSERT INTO social_message (id, sender_id, recipient_id, content, created_ts) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM social_friend f JOIN {user} u ON u.id = ? WHERE f.low_id = ? AND f.high_id = ? AND f.status = 'ACCEPTED' AND u.row_status = 'NORMAL') ON CONFLICT (id) DO NOTHING`
	if s.profile.Driver == "mysql" {
		query = `INSERT INTO social_message (id, sender_id, recipient_id, content, created_ts) SELECT ?, ?, ?, ?, ? FROM DUAL WHERE EXISTS (SELECT 1 FROM social_friend f JOIN {user} u ON u.id = ? WHERE f.low_id = ? AND f.high_id = ? AND f.status = 'ACCEPTED' AND u.row_status = 'NORMAL') ON DUPLICATE KEY UPDATE id = id`
	}
	_, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(query), id, actor, peer, content, time.Now().UnixMilli(), peer, low, high)
	if err != nil {
		return nil, errors.Wrap(err, "send message")
	}
	allowed, err := s.socialFriendExists(ctx, actor, peer)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrSocialAccess
	}
	item := &SocialMessage{}
	err = s.driver.GetDB().QueryRowContext(ctx, s.socialSQL(`SELECT sequence, id, sender_id, recipient_id, content, created_ts FROM social_message WHERE id = ? AND sender_id = ? AND recipient_id = ?`), id, actor, peer).Scan(&item.Sequence, &item.ID, &item.SenderID, &item.RecipientID, &item.Content, &item.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrSocialAccess
	}
	return item, err
}

// ReadSocialMessages acknowledges only messages the caller has actually received.
func (s *Store) ReadSocialMessages(ctx context.Context, actor, peer int32, sequence int64) error {
	low, high := socialPair(actor, peer)
	column := "high_read"
	if actor == low {
		column = "low_read"
	}
	_, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(`UPDATE social_friend SET `+column+` = ? WHERE low_id = ? AND high_id = ? AND status = 'ACCEPTED' AND `+column+` < ? AND EXISTS (SELECT 1 FROM social_message WHERE sequence = ? AND sender_id = ? AND recipient_id = ?)`), sequence, low, high, sequence, sequence, peer, actor)
	return errors.Wrap(err, "acknowledge messages")
}

// SocialMomentRange is a half-open publication window in epoch milliseconds.
type SocialMomentRange struct {
	Start int64
	End   int64
}

// ListSocialMoments exposes only the caller and their currently accepted friends.
func (s *Store) ListSocialMoments(ctx context.Context, actor int32, before int64, period *SocialMomentRange) ([]*SocialMoment, error) {
	query := `SELECT m.sequence, m.id, u.id, u.username, u.nickname, u.avatar_url, m.content, m.created_ts FROM social_moment m JOIN {user} u ON u.id = m.author_id WHERE u.row_status = 'NORMAL' AND (m.author_id = ? OR EXISTS (SELECT 1 FROM social_friend f WHERE f.status = 'ACCEPTED' AND ((f.low_id = ? AND f.high_id = m.author_id) OR (f.high_id = ? AND f.low_id = m.author_id))))`
	args := []any{actor, actor, actor}
	if before > 0 {
		query += " AND m.sequence < ?"
		args = append(args, before)
	}
	if period != nil {
		query += " AND m.created_ts >= ? AND m.created_ts < ?"
		args = append(args, period.Start, period.End)
	}
	query += " ORDER BY m.sequence DESC LIMIT 20"
	rows, err := s.driver.GetDB().QueryContext(ctx, s.socialSQL(query), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]*SocialMoment, 0)
	for rows.Next() {
		item := &SocialMoment{}
		if err := rows.Scan(&item.Sequence, &item.ID, &item.Author.ID, &item.Author.Username, &item.Author.DisplayName, &item.Author.AvatarURL, &item.Content, &item.CreatedAt); err != nil {
			return nil, err
		}
		item.Author.normalizeAvatar()
		items = append(items, item)
	}
	return items, rows.Err()
}

// CreateSocialMoment shares new content with accepted friends, without touching existing memos.
func (s *Store) CreateSocialMoment(ctx context.Context, actor int32, id, content string) error {
	query := `INSERT INTO social_moment (id, author_id, content, created_ts) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`
	if s.profile.Driver == "mysql" {
		query = `INSERT INTO social_moment (id, author_id, content, created_ts) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`
	}
	_, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(query), id, actor, content, time.Now().UnixMilli())
	return errors.Wrap(err, "create moment")
}

// DeleteSocialMoment can delete only a post authored by the caller.
func (s *Store) DeleteSocialMoment(ctx context.Context, actor int32, id string) error {
	_, err := s.driver.GetDB().ExecContext(ctx, s.socialSQL(`DELETE FROM social_moment WHERE id = ? AND author_id = ?`), id, actor)
	return errors.Wrap(err, "delete moment")
}
