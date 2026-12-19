ALTER TABLE public.payment_events ADD COLUMN snapshot jsonb;
ALTER TABLE public.payment_checkout_attempts ADD COLUMN price_id text;
CREATE OR REPLACE FUNCTION public.apply_payment_event(_event jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e text:=_event->>'environment'; sid text:=_event->>'subscriptionId'; eid text:=_event->>'eventId'; typ text:=_event->>'type'; at_time timestamptz:=(_event->>'occurredAt')::timestamptz; s public.subscriptions%ROWTYPE; latest jsonb; latest_at timestamptz; cancel_at timestamptz; old_cancel boolean; paid_end timestamptz; notice_end timestamptz;
BEGIN
 IF e NOT IN ('sandbox','live') OR sid IS NULL OR eid IS NULL OR at_time IS NULL THEN RAISE EXCEPTION 'invalid payment event'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e||':'||sid,0));
 INSERT INTO public.payment_events(environment,event_id,subscription_id,event_type,occurred_at,paid_end,snapshot) VALUES(e,eid,sid,typ,at_time,CASE WHEN typ='transaction.completed' THEN (_event->>'paidEnd')::timestamptz ELSE NULL END,_event) ON CONFLICT DO NOTHING;
 IF FOUND THEN
   SELECT * INTO s FROM public.subscriptions WHERE environment=e AND paddle_subscription_id=sid FOR UPDATE;
   old_cancel:=coalesce(s.cancel_at_period_end,false);
   SELECT snapshot,occurred_at INTO latest,latest_at FROM public.payment_events WHERE environment=e AND subscription_id=sid AND event_type IN ('subscription.created','subscription.updated') ORDER BY occurred_at DESC,event_id DESC LIMIT 1;
   SELECT min(coalesce((snapshot->>'canceledAt')::timestamptz,occurred_at)) INTO cancel_at FROM public.payment_events WHERE environment=e AND subscription_id=sid AND event_type='subscription.canceled';
   SELECT max(paid_end) INTO paid_end FROM public.payment_events WHERE environment=e AND subscription_id=sid AND event_type='transaction.completed';
   IF latest IS NOT NULL AND latest->>'productId' IN ('pro_plan','studio_plan') AND latest->>'priceId' IN ('pro_monthly','pro_yearly','studio_monthly','studio_yearly') AND coalesce(s.user_id,(latest->>'userId')::uuid) IS NOT NULL THEN
     INSERT INTO public.subscriptions(user_id,paddle_subscription_id,paddle_customer_id,product_id,price_id,status,current_period_start,current_period_end,cancel_at_period_end,environment,last_event_at,paid_through_at,access_ended_at)
     VALUES(coalesce(s.user_id,(latest->>'userId')::uuid),sid,latest->>'customerId',latest->>'productId',latest->>'priceId',CASE WHEN cancel_at IS NOT NULL THEN 'canceled' ELSE latest->>'status' END,(latest->>'periodStart')::timestamptz,coalesce(cancel_at,(latest->>'periodEnd')::timestamptz),cancel_at IS NULL AND coalesce((latest->>'cancelScheduled')::boolean,false),e,latest_at,paid_end,cancel_at)
     ON CONFLICT(paddle_subscription_id) DO UPDATE SET product_id=excluded.product_id,price_id=excluded.price_id,status=excluded.status,current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,cancel_at_period_end=excluded.cancel_at_period_end,last_event_at=excluded.last_event_at,paid_through_at=excluded.paid_through_at,access_ended_at=excluded.access_ended_at,updated_at=now() WHERE public.subscriptions.environment=e;
   ELSIF s.id IS NOT NULL THEN
     UPDATE public.subscriptions SET paid_through_at=paid_end,access_ended_at=coalesce(cancel_at,access_ended_at),status=CASE WHEN cancel_at IS NOT NULL THEN 'canceled' ELSE status END,cancel_at_period_end=CASE WHEN cancel_at IS NOT NULL THEN false ELSE cancel_at_period_end END WHERE id=s.id;
   END IF;
   SELECT * INTO s FROM public.subscriptions WHERE environment=e AND paddle_subscription_id=sid;
   IF s.id IS NOT NULL THEN
     IF s.paid_through_at>now() AND s.status IN ('active','trialing','past_due') AND s.access_ended_at IS NULL THEN
       INSERT INTO public.payment_notifications(environment,transition_key,subscription_id,user_id,kind,plan,access_end,artist_state) VALUES(e,'welcome:'||sid,sid,s.user_id,'welcome',s.product_id,s.paid_through_at,CASE WHEN e='sandbox' THEN 'test_skipped' ELSE 'awaiting_domain' END) ON CONFLICT DO NOTHING;
     END IF;
     IF (NOT old_cancel AND s.cancel_at_period_end) OR (cancel_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.payment_notifications WHERE environment=e AND subscription_id=sid AND kind='cancellation')) THEN
       notice_end:=coalesce(cancel_at,least(s.current_period_end,s.paid_through_at));
       IF notice_end IS NOT NULL THEN
         INSERT INTO public.payment_notifications(environment,transition_key,subscription_id,user_id,kind,plan,access_end,artist_state) VALUES(e,'cancel:'||sid||':'||extract(epoch FROM notice_end)::text,sid,s.user_id,'cancellation',s.product_id,notice_end,CASE WHEN e='sandbox' THEN 'test_skipped' ELSE 'awaiting_domain' END) ON CONFLICT DO NOTHING;
       END IF;
     END IF;
     DELETE FROM public.payment_checkout_attempts WHERE user_id=s.user_id AND environment=e;
   END IF;
 END IF;
 RETURN coalesce((SELECT jsonb_agg(id) FROM public.payment_notifications WHERE environment=e AND subscription_id=sid AND owner_state IN ('pending','failed')),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.apply_payment_event(jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_event(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_payment_checkout(_user uuid,_env text,_price text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.payment_checkout_attempts%ROWTYPE;
BEGIN
 IF _env NOT IN ('sandbox','live') OR _price NOT IN ('pro_monthly','pro_yearly','studio_monthly','studio_yearly') THEN RAISE EXCEPTION 'invalid checkout'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_env,0));
 IF EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=_user AND environment=_env AND status IN ('active','trialing','past_due')) THEN RAISE EXCEPTION 'Manage your existing subscription from billing.'; END IF;
 SELECT * INTO a FROM public.payment_checkout_attempts WHERE user_id=_user AND environment=_env AND expires_at>now();
 IF FOUND THEN
   IF a.price_id IS DISTINCT FROM _price THEN RETURN 'different'; END IF;
   RETURN coalesce(a.transaction_id,'pending');
 END IF;
 INSERT INTO public.payment_checkout_attempts(user_id,environment,price_id,expires_at) VALUES(_user,_env,_price,now()+interval '1 hour') ON CONFLICT(user_id,environment) DO UPDATE SET transaction_id=NULL,price_id=excluded.price_id,expires_at=excluded.expires_at;
 RETURN 'reserved';
END; $$;
REVOKE ALL ON FUNCTION public.reserve_payment_checkout(uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_payment_checkout(uuid,text,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.reserve_payment_checkout(uuid,text) FROM service_role;