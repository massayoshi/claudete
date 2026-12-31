-- Google Calendar: each user may connect their own account; the appointments of the
-- provider linked to that user are copied to a "Claudete" calendar in it.

CREATE TABLE google_conexoes (
  usuario_id     text PRIMARY KEY REFERENCES usuarios (id) ON DELETE CASCADE,
  google_sub     text NOT NULL,             -- Google's permanent account id
  email          text NOT NULL,
  refresh_token  text,                      -- AES-256-GCM; null when disconnected or access was revoked
  ativo          boolean NOT NULL DEFAULT true,  -- false after the user disconnects
  calendario_id  text,                      -- kept after disconnecting, so reconnecting reuses it
  sincronizado_em timestamptz,
  erro           text
);

-- What was last sent to Google, to send only what changed.
CREATE TABLE google_eventos (
  usuario_id     text NOT NULL REFERENCES google_conexoes (usuario_id) ON DELETE CASCADE,
  agendamento_id text NOT NULL,             -- no foreign key: the row outlives the appointment until Google confirms
  evento_id      text NOT NULL,
  hash           text NOT NULL,
  PRIMARY KEY (usuario_id, agendamento_id)
);

-- Sign-ins in progress (single use, short lived).
CREATE TABLE google_estados (
  state_hash  text PRIMARY KEY,
  usuario_id  text NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  verifier    text NOT NULL,                -- PKCE
  expira_em   timestamptz NOT NULL
);
