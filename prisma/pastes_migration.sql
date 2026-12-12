-- /paste: art shared by link. Create this table BEFORE deploying the code;
-- /paste and /paste/<slug> query it on every request. Run on the server:
--   mysql -u <user> -p asciiarena < pastes_migration.sql
-- (prisma/*.sql is not rsynced by deploy.sh, so it has to be piped over.)
--
-- IF NOT EXISTS-guarded, so re-running is safe. Timestamps are unix seconds.

CREATE TABLE IF NOT EXISTS pastes (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- Random hex: the link is unlisted, so it must not be guessable.
  slug          CHAR(16)     NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  title         VARCHAR(120) NOT NULL,
  -- 'ascii': content is plain text. 'ansi': content is base64 of the raw bytes.
  kind          VARCHAR(8)   NOT NULL,
  content       MEDIUMTEXT   NOT NULL,
  -- A value from FONTS in lib/ansilove.ts. NULL: the file's own font, or PC.
  font          VARCHAR(32)  NULL,
  created_at    INT          NOT NULL,
  deleted_at    INT          NULL,
  deleted_by_id INT UNSIGNED NULL,
  UNIQUE KEY uq_paste_slug (slug),
  KEY ix_user_pastes (user_id, id)
) DEFAULT CHARSET=utf8mb4;
