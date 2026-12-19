ALTER TABLE public.subscriptions ADD COLUMN paid_through_at timestamptz, ADD COLUMN access_ended_at timestamptz;
CREATE TABLE public.payment_events (environment text NOT NULL CHECK(environment IN ('sandbox','live')), event_id text NOT NULL, subscription_id text NOT NULL, event_type text NOT NULL, occurred_at timestamptz NOT NULL, paid_end timestamptz, PRIMARY KEY(environment,event_id));
CREATE INDEX payment_events_subscription_idx ON public.payment_events(environment,subscription_id);
GRANT ALL ON public.payment_events TO service_role;
REVOKE ALL ON public.payment_events FROM anon,authenticated;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.payment_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), environment text NOT NULL CHECK(environment IN ('sandbox','live')), transition_key text NOT NULL, subscription_id text NOT NULL, user_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('welcome','cancellation')), plan text NOT NULL, access_end timestamptz, owner_state text NOT NULL DEFAULT 'pending', artist_state text NOT NULL DEFAULT 'awaiting_domain', run_id text, UNIQUE(environment,transition_key));
CREATE INDEX payment_notifications_subscription_idx ON public.payment_notifications(environment,subscription_id);
GRANT ALL ON public.payment_notifications TO service_role;
REVOKE ALL ON public.payment_notifications FROM anon,authenticated;
ALTER TABLE public.payment_notifications ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.payment_checkout_attempts (user_id uuid NOT NULL, environment text NOT NULL CHECK(environment IN ('sandbox','live')), transaction_id text, expires_at timestamptz NOT NULL, PRIMARY KEY(user_id,environment));
GRANT ALL ON public.payment_checkout_attempts TO service_role;
REVOKE ALL ON public.payment_checkout_attempts FROM anon,authenticated;
ALTER TABLE public.payment_checkout_attempts ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.plan_for_user(_auth_user_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT CASE product_id WHEN 'studio_plan' THEN 'studio' WHEN 'pro_plan' THEN 'pro' ELSE 'free' END FROM public.subscriptions WHERE user_id=_auth_user_id AND environment='live' AND status IN ('active','trialing','past_due','canceled') AND paid_through_at>now() AND (access_ended_at IS NULL OR access_ended_at>now()) ORDER BY CASE product_id WHEN 'studio_plan' THEN 2 WHEN 'pro_plan' THEN 1 ELSE 0 END DESC LIMIT 1),'free');
$$;
CREATE OR REPLACE FUNCTION public.apply_payment_event(_event jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text:=_event->>'environment'; sid text:=_event->>'subscriptionId'; eid text:=_event->>'eventId'; typ text:=_event->>'type'; at_time timestamptz:=(_event->>'occurredAt')::timestamptz; s public.subscriptions%ROWTYPE; old_cancel boolean; paid_end timestamptz; cancellation_end timestamptz; notice_key text;
BEGIN
 IF e NOT IN ('sandbox','live') OR sid IS NULL OR eid IS NULL OR at_time IS NULL THEN RAISE EXCEPTION 'invalid payment event'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':'||sid,0));
 INSERT INTO public.payment_events(environment,event_id,subscription_id,event_type,occurred_at,paid_end) VALUES(e,eid,sid,typ,at_time,CASE WHEN typ='transaction.completed' THEN (_event->>'paidEnd')::timestamptz ELSE NULL END) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN coalesce((SELECT jsonb_agg(id) FROM public.payment_notifications WHERE environment=e AND subscription_id=sid AND owner_state IN ('pending','failed')),'[]'::jsonb); END IF;
 SELECT * INTO s FROM public.subscriptions WHERE environment=e AND paddle_subscription_id=sid FOR UPDATE;
 old_cancel:=coalesce(s.cancel_at_period_end,false);
 IF typ IN ('subscription.created','subscription.updated','subscription.canceled') AND (s.id IS NULL OR s.last_event_at IS NULL OR at_time>s.last_event_at) THEN
   IF typ='subscription.canceled' THEN
     IF s.id IS NOT NULL THEN
       UPDATE public.subscriptions SET status='canceled',cancel_at_period_end=false,access_ended_at=coalesce((_event->>'canceledAt')::timestamptz,at_time),current_period_end=coalesce((_event->>'canceledAt')::timestamptz,at_time),last_event_at=at_time,updated_at=now() WHERE id=s.id;
     END IF;
   ELSIF _event->>'productId' IN ('pro_plan','studio_plan') AND _event->>'priceId' IN ('pro_monthly','pro_yearly','studio_monthly','studio_yearly') AND _event->>'userId' IS NOT NULL THEN
     INSERT INTO public.subscriptions(user_id,paddle_subscription_id,paddle_customer_id,product_id,price_id,status,current_period_start,current_period_end,cancel_at_period_end,environment,last_event_at)
     VALUES((_event->>'userId')::uuid,sid,_event->>'customerId',_event->>'productId',_event->>'priceId',_event->>'status',(_event->>'periodStart')::timestamptz,(_event->>'periodEnd')::timestamptz,coalesce((_event->>'cancelScheduled')::boolean,false),e,at_time)
     ON CONFLICT(paddle_subscription_id) DO UPDATE SET product_id=excluded.product_id,price_id=excluded.price_id,status=excluded.status,current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,cancel_at_period_end=excluded.cancel_at_period_end,last_event_at=excluded.last_event_at,updated_at=now() WHERE public.subscriptions.environment=e;
   END IF;
 END IF;
 SELECT max(paid_end) INTO paid_end FROM public.payment_events WHERE environment=e AND subscription_id=sid AND event_type='transaction.completed';
 UPDATE public.subscriptions SET paid_through_at=paid_end WHERE environment=e AND paddle_subscription_id=sid;
 SELECT * INTO s FROM public.subscriptions WHERE environment=e AND paddle_subscription_id=sid;
 IF s.id IS NOT NULL THEN
   IF s.paid_through_at>now() AND s.status IN ('active','trialing','past_due') AND s.access_ended_at IS NULL THEN
     INSERT INTO public.payment_notifications(environment,transition_key,subscription_id,user_id,kind,plan,access_end,artist_state) VALUES(e,'welcome:'||sid,sid,s.user_id,'welcome',s.product_id,s.paid_through_at,CASE WHEN e='sandbox' THEN 'test_skipped' ELSE 'awaiting_domain' END) ON CONFLICT DO NOTHING;
   END IF;
   IF (NOT old_cancel AND s.cancel_at_period_end) OR (typ='subscription.canceled' AND s.last_event_at=at_time AND NOT old_cancel) THEN
     cancellation_end:=coalesce(s.access_ended_at,least(s.current_period_end,s.paid_through_at));
     notice_key:='cancel:'||sid||':'||extract(epoch FROM cancellation_end)::text;
     IF notice_key IS NOT NULL THEN
       INSERT INTO public.payment_notifications(environment,transition_key,subscription_id,user_id,kind,plan,access_end,artist_state) VALUES(e,notice_key,sid,s.user_id,'cancellation',s.product_id,cancellation_end,CASE WHEN e='sandbox' THEN 'test_skipped' ELSE 'awaiting_domain' END) ON CONFLICT DO NOTHING;
     END IF;
   END IF;
   DELETE FROM public.payment_checkout_attempts WHERE user_id=s.user_id AND environment=e;
 END IF;
 RETURN coalesce((SELECT jsonb_agg(id) FROM public.payment_notifications WHERE environment=e AND subscription_id=sid AND owner_state IN ('pending','failed')),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.apply_payment_event(jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_event(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_payment_checkout(_user uuid,_env text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE existing text;
BEGIN
 IF _env NOT IN ('sandbox','live') THEN RAISE EXCEPTION 'invalid environment'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_env,0));
 IF EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=_user AND environment=_env AND status IN ('active','trialing','past_due')) THEN RAISE EXCEPTION 'Manage your existing subscription from billing.'; END IF;
 SELECT transaction_id INTO existing FROM public.payment_checkout_attempts WHERE user_id=_user AND environment=_env AND expires_at>now();
 IF FOUND THEN RETURN coalesce(existing,'pending'); END IF;
 INSERT INTO public.payment_checkout_attempts(user_id,environment,expires_at) VALUES(_user,_env,now()+interval '1 hour') ON CONFLICT(user_id,environment) DO UPDATE SET transaction_id=NULL,expires_at=excluded.expires_at;
 RETURN 'reserved';
END; $$;
REVOKE ALL ON FUNCTION public.reserve_payment_checkout(uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_payment_checkout(uuid,text) TO service_role;