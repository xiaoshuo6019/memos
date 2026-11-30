package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/pkg/errors"

	"github.com/usememos/memos/server/auth"
	"github.com/usememos/memos/store"
)

// The fork's social extension has a private JSON transport, isolated from the
// upstream memo API. No social endpoint is registered as a public method.
// Existing access tokens and request budgets are reused without changing auth.
func (s *APIService) socialHandler(authorizer *Authorizer) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/social/friends", s.socialFriends)
	mux.HandleFunc("POST /api/social/friends", s.socialRequestFriend)
	mux.HandleFunc("POST /api/social/friends/{peer}/accept", s.socialAcceptFriend)
	mux.HandleFunc("DELETE /api/social/friends/{peer}", s.socialRemoveFriend)
	mux.HandleFunc("GET /api/social/chats/{peer}", s.socialMessages)
	mux.HandleFunc("POST /api/social/chats/{peer}", s.socialSendMessage)
	mux.HandleFunc("POST /api/social/chats/{peer}/read", s.socialReadMessages)
	mux.HandleFunc("GET /api/social/moments", s.socialMoments)
	mux.HandleFunc("POST /api/social/moments", s.socialCreateMoment)
	mux.HandleFunc("DELETE /api/social/moments/{id}", s.socialDeleteMoment)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		setAPIResponseNoStoreHeaders(w.Header())
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		result := authorizer.Authenticate(r.Context(), r.Header.Get("Authorization"))
		if err := authorizer.CheckAccess(r.Context(), "/memos.social.Private", result); err != nil {
			writeGatewayAuthorizationError(w, err)
			return
		}
		if err := authorizer.Throttle(r.Context(), "/memos.social.Private", result); err != nil {
			writeGatewayStatusError(w, err)
			return
		}
		r = r.WithContext(auth.ApplyToContext(r.Context(), result))
		if auth.GetUserID(r.Context()) <= 0 {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
		mux.ServeHTTP(w, r)
	})
}

func socialJSON(w http.ResponseWriter, value any) {
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Debug("social response interrupted", "error", err)
	}
}

func socialError(w http.ResponseWriter, err error) {
	code, message := http.StatusInternalServerError, "The request could not be completed."
	if errors.Is(err, store.ErrSocialAccess) {
		code, message = http.StatusNotFound, "This person or conversation is not available."
	} else {
		slog.Error("social request failed", "error", err)
	}
	w.WriteHeader(code)
	socialJSON(w, map[string]string{"message": message})
}

func socialDecode(w http.ResponseWriter, r *http.Request, value any) bool {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Invalid request."})
		return false
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Expected one JSON object."})
		return false
	}
	return true
}

func socialPeer(w http.ResponseWriter, r *http.Request) (int32, bool) {
	n, err := strconv.ParseInt(r.PathValue("peer"), 10, 32)
	if err != nil || n <= 0 || int32(n) == auth.GetUserID(r.Context()) {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Invalid contact."})
		return 0, false
	}
	return int32(n), true
}

func socialBefore(w http.ResponseWriter, r *http.Request) (int64, bool) {
	value := r.URL.Query().Get("before")
	if value == "" {
		return 0, true
	}
	n, err := strconv.ParseInt(value, 10, 64)
	if err != nil || n <= 0 {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Invalid page cursor."})
		return 0, false
	}
	return n, true
}

var socialIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

type socialContent struct {
	ID      string `json:"id"`
	Content string `json:"content"`
}

func readSocialContent(w http.ResponseWriter, r *http.Request) (socialContent, bool) {
	var value socialContent
	if !socialDecode(w, r, &value) {
		return value, false
	}
	value.Content = strings.TrimSpace(value.Content)
	if !socialIDPattern.MatchString(value.ID) || value.Content == "" || !utf8.ValidString(value.Content) || utf8.RuneCountInString(value.Content) > 4000 {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Enter 1–4000 characters and a valid message ID."})
		return value, false
	}
	return value, true
}

func (s *APIService) socialFriends(w http.ResponseWriter, r *http.Request) {
	items, err := s.Store.ListSocialFriends(r.Context(), auth.GetUserID(r.Context()))
	if err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, items)
}

func (s *APIService) socialRequestFriend(w http.ResponseWriter, r *http.Request) {
	var value struct {
		Username string `json:"username"`
	}
	if !socialDecode(w, r, &value) {
		return
	}
	value.Username = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(value.Username), "@"))
	if value.Username == "" || len(value.Username) > 128 {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Enter a username."})
		return
	}
	if err := s.Store.RequestSocialFriend(r.Context(), auth.GetUserID(r.Context()), value.Username); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}

func (s *APIService) socialAcceptFriend(w http.ResponseWriter, r *http.Request) {
	peer, ok := socialPeer(w, r)
	if !ok {
		return
	}
	if err := s.Store.AcceptSocialFriend(r.Context(), auth.GetUserID(r.Context()), peer); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}

func (s *APIService) socialRemoveFriend(w http.ResponseWriter, r *http.Request) {
	peer, ok := socialPeer(w, r)
	if !ok {
		return
	}
	if err := s.Store.RemoveSocialFriend(r.Context(), auth.GetUserID(r.Context()), peer); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}

func (s *APIService) socialMessages(w http.ResponseWriter, r *http.Request) {
	peer, ok := socialPeer(w, r)
	if !ok {
		return
	}
	before, ok := socialBefore(w, r)
	if !ok {
		return
	}
	items, err := s.Store.ListSocialMessages(r.Context(), auth.GetUserID(r.Context()), peer, before)
	if err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, items)
}

func (s *APIService) socialSendMessage(w http.ResponseWriter, r *http.Request) {
	peer, ok := socialPeer(w, r)
	if !ok {
		return
	}
	value, ok := readSocialContent(w, r)
	if !ok {
		return
	}
	item, err := s.Store.SendSocialMessage(r.Context(), auth.GetUserID(r.Context()), peer, value.ID, value.Content)
	if err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, item)
}

func (s *APIService) socialReadMessages(w http.ResponseWriter, r *http.Request) {
	peer, ok := socialPeer(w, r)
	if !ok {
		return
	}
	var value struct {
		Sequence int64 `json:"sequence"`
	}
	if !socialDecode(w, r, &value) {
		return
	}
	if value.Sequence <= 0 {
		w.WriteHeader(http.StatusBadRequest)
		socialJSON(w, map[string]string{"message": "Invalid message."})
		return
	}
	if err := s.Store.ReadSocialMessages(r.Context(), auth.GetUserID(r.Context()), peer, value.Sequence); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}

func (s *APIService) socialMoments(w http.ResponseWriter, r *http.Request) {
	before, ok := socialBefore(w, r)
	if !ok {
		return
	}
	var period *store.SocialMomentRange
	params := r.URL.Query()
	if params.Has("start") || params.Has("end") {
		start, startErr := strconv.ParseInt(params.Get("start"), 10, 64)
		end, endErr := strconv.ParseInt(params.Get("end"), 10, 64)
		if startErr != nil || endErr != nil || start < 0 || end <= start {
			w.WriteHeader(http.StatusBadRequest)
			socialJSON(w, map[string]string{"message": "Invalid date range."})
			return
		}
		period = &store.SocialMomentRange{Start: start, End: end}
	}
	items, err := s.Store.ListSocialMoments(r.Context(), auth.GetUserID(r.Context()), before, period)
	if err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, items)
}

func (s *APIService) socialCreateMoment(w http.ResponseWriter, r *http.Request) {
	value, ok := readSocialContent(w, r)
	if !ok {
		return
	}
	if err := s.Store.CreateSocialMoment(r.Context(), auth.GetUserID(r.Context()), value.ID, value.Content); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}

func (s *APIService) socialDeleteMoment(w http.ResponseWriter, r *http.Request) {
	if err := s.Store.DeleteSocialMoment(r.Context(), auth.GetUserID(r.Context()), r.PathValue("id")); err != nil {
		socialError(w, err)
		return
	}
	socialJSON(w, map[string]bool{"ok": true})
}
