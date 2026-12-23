ALTER TABLE public.time_blocks ADD COLUMN google_conflict_at timestamptz;
COMMENT ON COLUMN public.time_blocks.google_conflict_at IS 'Set while the block overlaps a Google Calendar event; no Google data is stored.';

ALTER TABLE public.app_user_connections ADD COLUMN reconnect_required boolean NOT NULL DEFAULT false;

CREATE TABLE public.google_calendar_channels (
  user_id uuid PRIMARY KEY,
  channel_id uuid NOT NULL UNIQUE,
  resource_id text NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  checking_since timestamptz,
  check_again boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX google_calendar_channels_expires_idx ON public.google_calendar_channels (expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.google_calendar_channels TO service_role;
ALTER TABLE public.google_calendar_channels ENABLE ROW LEVEL SECURITY;

ALTER PUBLICATION supabase_realtime ADD TABLE public.time_blocks;