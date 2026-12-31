-- Google Calendar → Claudete: what is needed to tell the dentist's changes from our own.

ALTER TABLE google_conexoes ADD COLUMN sync_token text;  -- where the last read of the calendar stopped

-- The event as last seen in Google (clinic local time "YYYY-MM-DDTHH:mm").
-- The next sync fills the table again and reuses the same events.
DELETE FROM google_eventos;
ALTER TABLE google_eventos ADD COLUMN inicio text NOT NULL;
ALTER TABLE google_eventos ADD COLUMN duracao integer NOT NULL;
ALTER TABLE google_eventos ADD COLUMN titulo text;       -- typed in Google; shown there until a patient is chosen
CREATE UNIQUE INDEX google_eventos_evento_uq ON google_eventos (usuario_id, evento_id);
