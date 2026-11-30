package test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/usememos/memos/server/auth"
	"github.com/usememos/memos/store"
)

func TestSocialHTTPPrivacy(t *testing.T) {
	ctx := context.Background()
	ts := NewTestService(t)
	defer ts.Cleanup()
	a, err := ts.CreateRegularUser(ctx, "alice")
	require.NoError(t, err)
	b, err := ts.CreateRegularUser(ctx, "bob")
	require.NoError(t, err)
	admin, err := ts.CreateHostUser(ctx, "outsider")
	require.NoError(t, err)
	handler, err := ts.Service.NewHandler(ctx)
	require.NoError(t, err)
	request := func(actor *store.User, method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/api/social/"+path, bytes.NewBufferString(body))
		r.Header.Set("Content-Type", "application/json")
		if actor != nil {
			token, _, err := auth.GenerateAccessTokenV2(actor.ID, actor.Username, string(actor.Role), string(actor.RowStatus), actor.PasswordHash, []byte(ts.Secret))
			require.NoError(t, err)
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	for _, path := range []string{"friends", "moments", fmt.Sprintf("chats/%d", a.ID)} {
		w := request(nil, http.MethodGet, path, "")
		require.Equal(t, http.StatusUnauthorized, w.Code)
		require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
	}
	require.Equal(t, 200, request(a, "POST", "moments", `{"id":"http-moment-01","content":"Friends only"}`).Code)
	w := request(b, "GET", "moments", "")
	require.Equal(t, "[]\n", w.Body.String())
	require.Equal(t, 200, request(a, "POST", "friends", `{"username":"bob"}`).Code)
	require.Equal(t, 404, request(a, "POST", fmt.Sprintf("friends/%d/accept", b.ID), "").Code)
	require.Equal(t, 404, request(a, "POST", fmt.Sprintf("chats/%d", b.ID), `{"id":"http-message-01","content":"not yet"}`).Code)
	require.Equal(t, 200, request(b, "POST", fmt.Sprintf("friends/%d/accept", a.ID), "").Code)
	for _, path := range []string{"moments?start=1", "moments?end=2", "moments?start=&end=2", "moments?start=-1&end=2", "moments?start=3&end=2", "moments?start=2&end=2", "moments?start=abc&end=2", "moments?start=1&end=999999999999999999999"} {
		require.Equal(t, 400, request(b, "GET", path, "").Code, path)
	}
	w = request(b, "GET", "moments?start=1&end=2", "")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "[]\n", w.Body.String())
	w = request(b, "GET", "moments?start=0&end=9999999999999", "")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), "Friends only")
	w = request(a, "POST", fmt.Sprintf("chats/%d", b.ID), `{"id":"http-message-01","content":"private hello"}`)
	require.Equal(t, 200, w.Code)
	var message store.SocialMessage
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &message))
	require.Equal(t, a.ID, message.SenderID)
	w = request(b, "GET", fmt.Sprintf("chats/%d", a.ID), "")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), "private hello")
	w = request(admin, "GET", fmt.Sprintf("chats/%d", a.ID), "")
	require.Equal(t, 404, w.Code)
	require.NotContains(t, w.Body.String(), "private hello")
	w = request(admin, "GET", "moments", "")
	require.Equal(t, "[]\n", w.Body.String())
	require.Equal(t, 400, request(a, "POST", "moments", `{"id":"empty-message","content":"   "}`).Code)
	require.Equal(t, 400, request(a, "POST", fmt.Sprintf("chats/%d", b.ID), `{"id":"spoof-message","content":"test","senderId":99}`).Code)
	require.Equal(t, 200, request(b, "DELETE", fmt.Sprintf("friends/%d", a.ID), "").Code)
	require.Equal(t, 404, request(b, "GET", fmt.Sprintf("chats/%d", a.ID), "").Code)
	w = request(b, "GET", "moments", "")
	require.Equal(t, "[]\n", w.Body.String())
}
