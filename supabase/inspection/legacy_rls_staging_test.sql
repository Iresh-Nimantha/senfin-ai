DO $test$
DECLARE
  target text;
  role_name text;
  total int := 0;
  visible int;
BEGIN
  FOR target IN SELECT relname FROM pg_class WHERE relnamespace='senfin_legacy_rls_test'::regnamespace AND relkind='r' LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_policy p ON p.polrelid=c.oid WHERE c.oid=to_regclass(format('senfin_legacy_rls_test.%I',target)) AND c.relrowsecurity AND p.polname='legacy_backend_only' AND p.polcmd='*' AND pg_get_expr(p.polqual,p.polrelid)='false' AND pg_get_expr(p.polwithcheck,p.polrelid)='false') THEN
      RAISE EXCEPTION 'Policy missing for %',target;
    END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      EXECUTE format('SET LOCAL ROLE %I',role_name);
      IF role_name='service_role' THEN
        EXECUTE format('SELECT count(*) FROM senfin_legacy_rls_test.%I',target) INTO visible;
        IF visible <> 0 THEN RAISE EXCEPTION 'Only run on empty fixtures'; END IF;
        EXECUTE format('INSERT INTO senfin_legacy_rls_test.%I DEFAULT VALUES',target);
        EXECUTE format('SELECT count(*) FROM senfin_legacy_rls_test.%I',target) INTO visible;
        IF visible <> 1 THEN RAISE EXCEPTION 'Service read failed'; END IF;
        EXECUTE format('DELETE FROM senfin_legacy_rls_test.%I',target);
      ELSE
        IF has_table_privilege(current_user,format('senfin_legacy_rls_test.%I',target),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected grant % %',role_name,target; END IF;
        BEGIN
          EXECUTE format('SELECT count(*) FROM senfin_legacy_rls_test.%I',target);
          RAISE EXCEPTION 'Read allowed';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        BEGIN
          EXECUTE format('INSERT INTO senfin_legacy_rls_test.%I DEFAULT VALUES',target);
          RAISE EXCEPTION 'Insert allowed';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
      END IF;
      RESET ROLE;
    END LOOP;
    total := total + 1;
  END LOOP;
  IF total <> 24 THEN RAISE EXCEPTION 'Unexpected inventory %',total; END IF;
END
$test$;
SELECT count(*) AS verified FROM pg_class WHERE relnamespace='senfin_legacy_rls_test'::regnamespace AND relkind='r' AND relrowsecurity;
