CREATE POLICY internal_only ON public.admin_permissions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.admin_profiles
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.admin_role_permissions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.admin_roles
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.admin_user_roles
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.knowledge_ingestion_jobs
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_only ON public.senfin_dashboard_controls
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
