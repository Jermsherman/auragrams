-- Repeatable privileged verification. Every temporary record rolls back.
BEGIN;
DO $$
DECLARE uid uuid; base jsonb; e jsonb; result jsonb; before_auras bigint; before_links bigint; end_at timestamptz:=now()+interval '30 days';
BEGIN
 SELECT auth_user_id INTO uid FROM public.profiles WHERE auth_user_id IS NOT NULL LIMIT 1;
 IF uid IS NULL THEN RAISE EXCEPTION 'Needs an existing artist account'; END IF;
 SELECT count(*) INTO before_auras FROM public.auras;
 SELECT count(*) INTO before_links FROM public.auralinks;
 base:=jsonb_build_object('environment','sandbox','subscriptionId','sub_paymentverify','eventId','evt_pv1','type','subscription.created','occurredAt',now(),'userId',uid,'customerId','ctm_paymentverify','productId','studio_plan','priceId','studio_monthly','status','active','periodStart',now(),'periodEnd',end_at,'cancelScheduled',false);
 PERFORM public.apply_payment_event(base);
 IF public.plan_for_user(uid)<>'free' THEN RAISE EXCEPTION 'Test subscription unlocked live access'; END IF;
 e:=jsonb_build_object('environment','sandbox','subscriptionId','sub_paymentverify','eventId','evt_pv2','type','transaction.completed','occurredAt',now(),'paidEnd',end_at);
 PERFORM public.apply_payment_event(e);
 PERFORM public.apply_payment_event(e);
 IF public.plan_for_user(uid)<>'free' THEN RAISE EXCEPTION 'Paid test subscription unlocked live access'; END IF;
 IF (SELECT count(*) FROM public.payment_notifications WHERE subscription_id='sub_paymentverify' AND kind='welcome')<>1 THEN RAISE EXCEPTION 'Duplicate welcome'; END IF;
 base:=base||jsonb_build_object('environment','live','subscriptionId','sub_paymentverifylive','eventId','evt_pv3');
 PERFORM public.apply_payment_event(base);
 PERFORM public.apply_payment_event(e||jsonb_build_object('environment','live','subscriptionId','sub_paymentverifylive','eventId','evt_pv4'));
 IF public.plan_for_user(uid)<>'studio' THEN RAISE EXCEPTION 'Confirmed live purchase did not unlock Studio'; END IF;
 base:=base||jsonb_build_object('eventId','evt_pv5','type','subscription.updated','occurredAt',now()+interval '2 seconds','productId','pro_plan','priceId','pro_monthly');
 PERFORM public.apply_payment_event(base);
 IF public.plan_for_user(uid)<>'pro' THEN RAISE EXCEPTION 'Immediate downgrade failed'; END IF;
 PERFORM public.apply_payment_event(base||jsonb_build_object('eventId','evt_pv6','occurredAt',now()-interval '10 seconds','productId','studio_plan','priceId','studio_monthly'));
 IF public.plan_for_user(uid)<>'pro' THEN RAISE EXCEPTION 'Older event overwrote downgrade'; END IF;
 base:=base||jsonb_build_object('eventId','evt_pv7','occurredAt',now()+interval '3 seconds','cancelScheduled',true);
 PERFORM public.apply_payment_event(base);
 IF public.plan_for_user(uid)<>'pro' THEN RAISE EXCEPTION 'Scheduled cancellation revoked paid access'; END IF;
 PERFORM public.apply_payment_event(jsonb_build_object('environment','live','subscriptionId','sub_paymentverifylive','eventId','evt_pv8','type','subscription.canceled','occurredAt',now()+interval '4 seconds','canceledAt',now()));
 IF public.plan_for_user(uid)<>'free' THEN RAISE EXCEPTION 'Effective cancellation retained access'; END IF;
 IF (SELECT count(*) FROM public.payment_notifications WHERE subscription_id='sub_paymentverifylive' AND kind='cancellation')<>1 THEN RAISE EXCEPTION 'Duplicate scheduled/effective cancellation notice'; END IF;
 -- Cancellation delivered before subscription creation must not resurrect access.
 PERFORM public.apply_payment_event(jsonb_build_object('environment','live','subscriptionId','sub_paymentverifyearly','eventId','evt_pv9','type','subscription.canceled','occurredAt',now(),'canceledAt',now()));
 PERFORM public.apply_payment_event(base||jsonb_build_object('subscriptionId','sub_paymentverifyearly','eventId','evt_pv10','occurredAt',now()-interval '1 minute','cancelScheduled',false));
 PERFORM public.apply_payment_event(e||jsonb_build_object('environment','live','subscriptionId','sub_paymentverifyearly','eventId','evt_pv11'));
 IF public.plan_for_user(uid)<>'free' THEN RAISE EXCEPTION 'Out-of-order cancellation resurrected access'; END IF;
 -- An unpaid advanced billing period cannot create a grace period.
 base:=base||jsonb_build_object('subscriptionId','sub_paymentverifyfailed','eventId','evt_pv12','status','past_due','cancelScheduled',false);
 PERFORM public.apply_payment_event(base);
 PERFORM public.apply_payment_event(e||jsonb_build_object('environment','live','subscriptionId','sub_paymentverifyfailed','eventId','evt_pv13','paidEnd',now()));
 IF public.plan_for_user(uid)<>'free' THEN RAISE EXCEPTION 'Expired payment received grace'; END IF;
 PERFORM public.apply_payment_event(e||jsonb_build_object('environment','live','subscriptionId','sub_paymentverifyfailed','eventId','evt_pv14','paidEnd',end_at));
 IF public.plan_for_user(uid)<>'pro' THEN RAISE EXCEPTION 'Successful retry did not restore plan'; END IF;
 IF before_auras<>(SELECT count(*) FROM public.auras) OR before_links<>(SELECT count(*) FROM public.auralinks) THEN RAISE EXCEPTION 'Existing artist work changed'; END IF;
 IF has_function_privilege('authenticated','public.apply_payment_event(jsonb)','EXECUTE') OR has_table_privilege('anon','public.payment_events','SELECT') THEN RAISE EXCEPTION 'Private payment processing is exposed'; END IF;
 -- Close the temporary test subscription before testing a fresh checkout reservation.
 PERFORM public.apply_payment_event(jsonb_build_object('environment','sandbox','subscriptionId','sub_paymentverify','eventId','evt_pv15','type','subscription.canceled','occurredAt',now()+interval '5 seconds','canceledAt',now()));
 IF public.reserve_payment_checkout(uid,'sandbox','pro_monthly')<>'reserved' THEN RAISE EXCEPTION 'Checkout reservation failed'; END IF;
 UPDATE public.payment_checkout_attempts SET transaction_id='txn_verify',expires_at=now()-interval '1 day' WHERE user_id=uid AND environment='sandbox';
 IF public.reserve_payment_checkout(uid,'sandbox','pro_monthly')<>'txn_verify' OR public.reserve_payment_checkout(uid,'sandbox','studio_monthly')<>'different' THEN RAISE EXCEPTION 'Abandoned checkout was replaced'; END IF;
 RAISE NOTICE 'Payment access, environment separation, downgrade, retry, cancellation, ordering, deduplication and preservation checks passed';
END $$;
ROLLBACK;
