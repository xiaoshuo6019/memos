-- Social data is isolated: upgrading never changes the audience of an existing memo.
CREATE TABLE IF NOT EXISTS social_friend (
  low_id INTEGER NOT NULL,
  high_id INTEGER NOT NULL,
  requester_id INTEGER NOT NULL,
  status VARCHAR(16) NOT NULL,
  created_ts BIGINT NOT NULL,
  low_read BIGINT NOT NULL DEFAULT 0,
  high_read BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (low_id, high_id),
  CHECK (low_id < high_id),
  CHECK (requester_id = low_id OR requester_id = high_id),
  CHECK (status IN ('REQUESTED', 'ACCEPTED'))
);
CREATE INDEX IF NOT EXISTS idx_social_friend_high ON social_friend(high_id, status, low_id);
CREATE TABLE IF NOT EXISTS social_message (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id VARCHAR(64) NOT NULL UNIQUE,
  sender_id INTEGER NOT NULL,
  recipient_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_ts BIGINT NOT NULL,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS idx_social_message_pair ON social_message(sender_id, recipient_id, sequence);
CREATE TABLE IF NOT EXISTS social_moment (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id VARCHAR(64) NOT NULL UNIQUE,
  author_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_ts BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_social_moment_author ON social_moment(author_id, sequence);
