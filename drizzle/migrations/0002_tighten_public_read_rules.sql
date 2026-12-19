-- Helpers ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_view_aura(_aura_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.auras a
    WHERE a.id = _aura_id
      AND (a.status IN ('public','unlisted') OR a.user_id = public.current_profile_id())
  );
$$;

CREATE OR REPLACE FUNCTION public.get_public_profiles(_ids uuid[])
RETURNS TABLE (id uuid, username text, display_name text, avatar_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.created_at
  FROM public.profiles p
  WHERE p.id = ANY (_ids[1:200]);
$$;

CREATE OR REPLACE FUNCTION public.get_public_profile_by_username(_username text)
RETURNS TABLE (id uuid, username text, display_name text, avatar_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url, p.created_at
  FROM public.profiles p
  WHERE p.username IS NOT NULL
    AND lower(p.username) = lower(trim(_username))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_follow_counts(_profile_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'followers', (SELECT count(*) FROM public.follows WHERE following_id = _profile_id),
    'following', (SELECT count(*) FROM public.follows WHERE follower_id = _profile_id)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.can_view_aura(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_public_profiles(uuid[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_public_profile_by_username(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_follow_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_aura(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_profiles(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_profile_by_username(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_follow_counts(uuid) TO anon, authenticated, service_role;

-- Profiles: owner-only rows; public cards come from the functions above ----
DROP POLICY IF EXISTS "profiles public card read" ON public.profiles;
COMMENT ON VIEW public.public_profiles IS 'DEPRECATED: replaced by get_public_profiles / get_public_profile_by_username';

-- Follows ------------------------------------------------------------------
DROP POLICY IF EXISTS "follows public read" ON public.follows;
CREATE POLICY "follows participant read" ON public.follows
  FOR SELECT TO authenticated
  USING (
    follower_id = (SELECT public.current_profile_id())
    OR following_id = (SELECT public.current_profile_id())
  );

-- Comments and reactions: only on Auras the caller may view -----------------
DROP POLICY IF EXISTS "comments public read" ON public.aura_comments;
CREATE POLICY "comments read on viewable auras" ON public.aura_comments
  FOR SELECT TO anon, authenticated
  USING (public.can_view_aura(aura_id));

DROP POLICY IF EXISTS "reactions public read" ON public.aura_reactions;
CREATE POLICY "reactions read on viewable auras" ON public.aura_reactions
  FOR SELECT TO anon, authenticated
  USING (public.can_view_aura(aura_id));

-- Artist identities and Auracles: owner only --------------------------------
DROP POLICY IF EXISTS "artist_profiles public read" ON public.artist_profiles;
CREATE POLICY "artist_profiles owner read" ON public.artist_profiles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT public.current_profile_id()));

DROP POLICY IF EXISTS "auracles public read" ON public.auracles;
CREATE POLICY "auracles owner read" ON public.auracles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT public.current_profile_id()));

-- AuraLinks: published pages, or the owner ----------------------------------
DROP POLICY IF EXISTS "auralinks public read" ON public.auralinks;
CREATE POLICY "auralinks published read" ON public.auralinks
  FOR SELECT TO anon
  USING (visibility IN ('public','unlisted'));
CREATE POLICY "auralinks published or owner read" ON public.auralinks
  FOR SELECT TO authenticated
  USING (visibility IN ('public','unlisted') OR user_id = (SELECT public.current_profile_id()));

-- Page events: known event types for a readable AuraLink --------------------
DROP POLICY IF EXISTS "anyone can log page events" ON public.page_events;
CREATE POLICY "log known page events" ON public.page_events
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    event_type IN ('view','link_click','aura_play','share')
    AND EXISTS (SELECT 1 FROM public.auralinks al WHERE al.id = page_id)
  );

-- Audio storage: bind every rule to the caller's own folder -----------------
DROP POLICY IF EXISTS "auragram-audio owner select" ON storage.objects;
DROP POLICY IF EXISTS "auragram-audio owner insert" ON storage.objects;
DROP POLICY IF EXISTS "auragram-audio owner update" ON storage.objects;
DROP POLICY IF EXISTS "auragram-audio owner delete" ON storage.objects;

CREATE POLICY "auragram-audio owner select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'auragram-audio' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "auragram-audio owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'auragram-audio' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "auragram-audio owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'auragram-audio' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
  WITH CHECK (bucket_id = 'auragram-audio' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "auragram-audio owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'auragram-audio' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);