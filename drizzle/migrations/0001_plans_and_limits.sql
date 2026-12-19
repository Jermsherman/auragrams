CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  paddle_subscription_id text NOT NULL UNIQUE,
  paddle_customer_id text NOT NULL,
  product_id text NOT NULL,
  price_id text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'sandbox',
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_id_idx ON public.subscriptions (user_id, created_at DESC);
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "subscriptions owner read" ON public.subscriptions
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.assistant_usage (
  user_id uuid NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
GRANT SELECT ON public.assistant_usage TO authenticated;
GRANT ALL ON public.assistant_usage TO service_role;
ALTER TABLE public.assistant_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "assistant_usage owner read" ON public.assistant_usage
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

ALTER TABLE public.auralinks ADD COLUMN hide_badge boolean NOT NULL DEFAULT false;

-- The plan an account is on right now. Keep in step with src/lib/plans.ts.
CREATE OR REPLACE FUNCTION public.plan_for_user(_auth_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT CASE product_id WHEN 'studio_plan' THEN 'studio' WHEN 'pro_plan' THEN 'pro' ELSE 'free' END
    FROM public.subscriptions
    WHERE user_id = _auth_user_id
      AND (
        (status IN ('active', 'trialing') AND (current_period_end IS NULL OR current_period_end > now()))
        OR (status = 'past_due' AND (current_period_end IS NULL OR current_period_end > now() - interval '14 days'))
        OR (status = 'canceled' AND current_period_end > now())
      )
    ORDER BY CASE product_id WHEN 'studio_plan' THEN 2 WHEN 'pro_plan' THEN 1 ELSE 0 END DESC
    LIMIT 1
  ), 'free');
$$;

-- Plan limits; NULL means unlimited. Keep in step with src/lib/plans.ts.
CREATE OR REPLACE FUNCTION public.plan_limit(_plan text, _key text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _key
    WHEN 'auras' THEN CASE _plan WHEN 'free' THEN 3 ELSE NULL END
    WHEN 'auralinks' THEN CASE _plan WHEN 'free' THEN 1 WHEN 'pro' THEN 3 ELSE NULL END
    WHEN 'artist_profiles' THEN CASE _plan WHEN 'free' THEN 1 WHEN 'pro' THEN 3 ELSE NULL END
    WHEN 'assistant_daily' THEN CASE _plan WHEN 'free' THEN 10 WHEN 'pro' THEN 100 ELSE 500 END
    WHEN 'insights_days' THEN CASE _plan WHEN 'free' THEN 7 WHEN 'pro' THEN 90 ELSE NULL END
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_plan_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _auth uuid;
  _limit integer;
  _count integer;
  _exists boolean;
BEGIN
  -- Saving an existing item again (upsert) is never a new item.
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE id = $1)', TG_TABLE_NAME) INTO _exists USING NEW.id;
  IF _exists THEN RETURN NEW; END IF;

  SELECT auth_user_id INTO _auth FROM public.profiles WHERE id = NEW.user_id;
  IF _auth IS NULL THEN RETURN NEW; END IF;

  _limit := public.plan_limit(public.plan_for_user(_auth), TG_TABLE_NAME);
  IF _limit IS NULL THEN RETURN NEW; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text || ':' || TG_TABLE_NAME, 0));
  EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', TG_TABLE_NAME) INTO _count USING NEW.user_id;
  IF _count >= _limit THEN
    RAISE EXCEPTION 'PLAN_LIMIT:%', TG_TABLE_NAME USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER auras_plan_limit BEFORE INSERT ON public.auras
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();
CREATE TRIGGER auralinks_plan_limit BEFORE INSERT ON public.auralinks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();
CREATE TRIGGER artist_profiles_plan_limit BEFORE INSERT ON public.artist_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limit();

-- Hiding the badge is a paid feature: on Free the setting is switched back off.
CREATE OR REPLACE FUNCTION public.enforce_badge_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _auth uuid;
BEGIN
  IF NEW.hide_badge THEN
    SELECT auth_user_id INTO _auth FROM public.profiles WHERE id = NEW.user_id;
    IF _auth IS NULL OR public.plan_for_user(_auth) = 'free' THEN
      NEW.hide_badge := false;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER auralinks_badge_plan BEFORE INSERT OR UPDATE ON public.auralinks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_badge_plan();

-- Public pages ask only this: is the badge hidden right now?
CREATE OR REPLACE FUNCTION public.auralink_badge_hidden(_page_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT a.hide_badge AND public.plan_for_user(p.auth_user_id) <> 'free'
    FROM public.auralinks a JOIN public.profiles p ON p.id = a.user_id
    WHERE a.id = _page_id
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.insights_cutoff()
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _days integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 'infinity'::timestamptz; END IF;
  _days := public.plan_limit(public.plan_for_user(auth.uid()), 'insights_days');
  IF _days IS NULL THEN RETURN '-infinity'::timestamptz; END IF;
  RETURN now() - make_interval(days => _days);
END;
$$;

DROP POLICY "owners read their page events" ON public.page_events;
CREATE POLICY "owners read their page events" ON public.page_events
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.auralinks al
      WHERE al.id = page_events.page_id AND al.user_id = (select public.current_profile_id())
    )
    AND created_at >= (select public.insights_cutoff())
  );
CREATE INDEX IF NOT EXISTS page_events_page_created_idx ON public.page_events (page_id, created_at DESC);

-- Counts one assistant message for today if the plan still allows it.
CREATE OR REPLACE FUNCTION public.consume_assistant_message()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _plan text;
  _limit integer;
  _count integer;
  _day date := (now() AT TIME ZONE 'utc')::date;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  _plan := public.plan_for_user(_uid);
  _limit := public.plan_limit(_plan, 'assistant_daily');

  INSERT INTO public.assistant_usage AS u (user_id, day, count) VALUES (_uid, _day, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET count = u.count + 1 WHERE u.count < _limit
  RETURNING u.count INTO _count;

  IF _count IS NULL THEN
    SELECT count INTO _count FROM public.assistant_usage WHERE user_id = _uid AND day = _day;
    RETURN jsonb_build_object('allowed', false, 'used', coalesce(_count, _limit), 'limit', _limit, 'plan', _plan);
  END IF;
  RETURN jsonb_build_object('allowed', true, 'used', _count, 'limit', _limit, 'plan', _plan);
END;
$$;

-- The signed-in account's plan and how much of it is used.
CREATE OR REPLACE FUNCTION public.get_plan_usage()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _profile uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  SELECT id INTO _profile FROM public.profiles WHERE auth_user_id = _uid;
  RETURN jsonb_build_object(
    'plan', public.plan_for_user(_uid),
    'auras', (SELECT count(*) FROM public.auras WHERE user_id = _profile),
    'auralinks', (SELECT count(*) FROM public.auralinks WHERE user_id = _profile),
    'artist_profiles', (SELECT count(*) FROM public.artist_profiles WHERE user_id = _profile),
    'assistant_used', coalesce((SELECT count FROM public.assistant_usage
      WHERE user_id = _uid AND day = (now() AT TIME ZONE 'utc')::date), 0)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.plan_for_user(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.plan_limit(text, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_plan_limit() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_badge_plan() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.insights_cutoff() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.consume_assistant_message() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.get_plan_usage() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.auralink_badge_hidden(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.plan_for_user(uuid), public.plan_limit(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.insights_cutoff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_assistant_message() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_plan_usage() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auralink_badge_hidden(uuid) TO anon, authenticated, service_role;