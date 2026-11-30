# Friends, Moments and direct chat

Status: Unreleased (personal fork)

## Scope

The signed-in user's personal Home uses three columns: navigation and Settings
on the left, a profile header and content in the middle, and date filters on the
right. Navigation switches between Moments, Chat, Friends and original Notes.
Personal note filters stay inside the Notes panel; Space timelines and other
users' memo feeds keep their existing layout. On narrow screens the left
navigation and right date filters open in separate drawers. Light and dark
appearances use the application's theme.

The first version supports text posts, text messages, explicit friend requests,
acceptance, rejection, removal, unread counts, and backwards pagination. Both
users need an account on the same instance. This is a mobile web interface; the
separate Android client does not gain these features automatically.

## Privacy and storage

- Three new tables hold friendships, messages and Moments. No existing memo is
  copied, made public, or shared with friends on upgrade. Original notes remain
  available in the Notes panel.
- A request grants no access until the recipient accepts it. A caller cannot
  accept their own request. Removing a friend revokes feed and transcript reads
  and sends; re-adding and accepting restores access to retained history.
- A message can be read only by its two participants while they remain friends.
  An instance-admin role does not grant this access through the application API.
- Moments can be read by the author and their currently accepted friends. New
  friends can see existing Moments; there is no per-post audience picker yet.
- The private JSON extension at `/api/social/` reuses the upstream Bearer-token
  authorizer and request budgets. No anonymous, cookie-only, or public share
  endpoint exposes this data. Responses use `no-store`. Server-side access
  checks apply on each read and write, independently of browser controls.
- This is server-enforced access isolation, not end-to-end encryption. Operators
  with database access can read stored content. Use HTTPS when deploying.
- Existing local attachment storage is unchanged. This first version sends
  text only; media messages, uploads, reactions and comments are not implemented.

## Read/write behavior

Chat loads 50 messages per page; Moments loads 20 posts per page. Stable numeric
cursors avoid offsets. Message IDs make a retried send idempotent. A failed send
keeps its draft. Active chats poll every 4 seconds; contacts every 8 seconds;
an open Moments feed every 15 seconds. Background tabs do not continuously poll.
There are no push notifications or message delivery guarantees beyond the server
acknowledgement in this version. Social content is not stored in the offline memo
cache. Indexed conversation participants and unread positions bound history reads.

Moments dates are independent of memo filters. The selected local calendar day
is carried in `momentDate`; its local midnight boundaries are sent as epoch
milliseconds in `start` and `end`. The server applies this half-open window
before pagination and rechecks friendship access as for the unfiltered feed.
Changing the date starts a separate query without the previous page cursor.
The date calendar does not claim per-day counts. Notes reuse the existing
memo calendar, views and tags on the right.

## Database and deployment

Schema `26.11.2` adds equivalent incremental migrations and fresh-install tables
for SQLite, MySQL and PostgreSQL. The existing database and Docker data volume
remain in use; no new database service is required. Back up the database and
local attachment directory before upgrading. Do not point an older upstream
binary at the upgraded database. Future upstream migrations need review for
schema-number collisions when merging the personal fork.

No production database or running user server is modified during development.
SQLite correctness tests cover consent, outsider/admin isolation, removal,
idempotent sends, unread counts, pagination, migration and preservation of old
private notes. MySQL and PostgreSQL migrations require their driver test runs
before using those databases in production. Load capacity has not been benchmarked.
