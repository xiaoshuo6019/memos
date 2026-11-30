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
  INDEX idx_social_friend_high (high_id, status, low_id),
  CHECK (low_id < high_id),
  CHECK (requester_id = low_id OR requester_id = high_id),
  CHECK (status IN ('REQUESTED', 'ACCEPTED'))
);
CREATE TABLE IF NOT EXISTS social_message (
  sequence BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id VARCHAR(64) NOT NULL UNIQUE,
  sender_id INTEGER NOT NULL,
  recipient_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_ts BIGINT NOT NULL,
  INDEX idx_social_message_pair (sender_id, recipient_id, sequence),
  CHECK (sender_id <> recipient_id)
);
CREATE TABLE IF NOT EXISTS social_moment (
  sequence BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id VARCHAR(64) NOT NULL UNIQUE,
  author_id INTEGER NOT NULL,
  INDEX idx_social_moment_author (author_id, sequence),
  content TEXT NOT NULL,
  created_ts BIGINT NOT NULL
);
