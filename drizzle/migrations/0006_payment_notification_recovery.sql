ALTER TABLE public.payment_notifications ADD COLUMN recovery_generation integer NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION public.claim_payment_notice(_id uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE generation integer; BEGIN
 UPDATE public.payment_notifications SET recovery_generation=recovery_generation+1,owner_state='pending' WHERE id=_id AND owner_state='failed';
 SELECT recovery_generation INTO generation FROM public.payment_notifications WHERE id=_id;
 RETURN generation;
END; $$;
REVOKE ALL ON FUNCTION public.claim_payment_notice(uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_payment_notice(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_payment_checkout(_user uuid,_env text,_price text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.payment_checkout_attempts%ROWTYPE;
BEGIN
 IF _env NOT IN ('sandbox','live') OR _price NOT IN ('pro_monthly','pro_yearly','studio_monthly','studio_yearly') THEN RAISE EXCEPTION 'invalid checkout'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_env,0));
 IF EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=_user AND environment=_env AND status IN ('active','trialing','past_due')) THEN RAISE EXCEPTION 'Manage your existing subscription from billing.'; END IF;
 SELECT * INTO a FROM public.payment_checkout_attempts WHERE user_id=_user AND environment=_env;
 IF FOUND THEN
   IF a.price_id IS DISTINCT FROM _price THEN RETURN 'different'; END IF;
   RETURN coalesce(a.transaction_id,'pending');
 END IF;
 INSERT INTO public.payment_checkout_attempts(user_id,environment,price_id,expires_at) VALUES(_user,_env,_price,now()+interval '1 hour');
 RETURN 'reserved';
END; $$;
REVOKE ALL ON FUNCTION public.reserve_payment_checkout(uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_payment_checkout(uuid,text,text) TO service_role;
COMMENT ON COLUMN public.payment_checkout_attempts.expires_at IS 'DEPRECATED: reservations now remain until the provider transaction is explicitly cancelled or the subscription is recorded.';