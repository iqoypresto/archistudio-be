-- No data is deleted by this migration. Runtime state is private and accessed via repositories.
CREATE TABLE runtime_leases (key text PRIMARY KEY, token text NOT NULL, expires_at timestamptz(3) NOT NULL);
CREATE INDEX runtime_leases_expiry_idx ON runtime_leases(expires_at);
CREATE TABLE upload_image_results (
 stored_file_id text PRIMARY KEY REFERENCES stored_files(id) ON DELETE CASCADE,
 size_bytes integer NOT NULL CHECK(size_bytes > 0), mime_type text NOT NULL, file_name text NOT NULL, content_md5 text NOT NULL
);
CREATE TABLE pdf_artifacts (
 key text PRIMARY KEY, drive_file_id text, session_uri_ciphertext text, size_bytes integer NOT NULL CHECK(size_bytes > 0),
 expires_at timestamptz(3) NOT NULL
);
CREATE INDEX pdf_artifacts_expiry_idx ON pdf_artifacts(expires_at);
CREATE FUNCTION app_file_is_linked(file_id text) RETURNS boolean LANGUAGE sql VOLATILE AS $$
 SELECT EXISTS(SELECT 1 FROM report_photos WHERE stored_file_id = file_id) OR EXISTS(SELECT 1 FROM site_manager_report_photos WHERE stored_file_id = file_id) OR EXISTS(SELECT 1 FROM drawings WHERE stored_file_id = file_id) OR EXISTS(SELECT 1 FROM project_documents WHERE stored_file_id = file_id) OR EXISTS(SELECT 1 FROM comms_entries WHERE attachment_stored_file_id = file_id) OR EXISTS(SELECT 1 FROM expenses WHERE proof_stored_file_id = file_id) OR EXISTS(SELECT 1 FROM payment_records WHERE proof_stored_file_id = file_id) OR EXISTS(SELECT 1 FROM agent_payments WHERE proof_stored_file_id = file_id);
$$;
CREATE FUNCTION app_guard_file_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE file_id text; file_status text;
BEGIN
 file_id := to_jsonb(NEW)->>TG_ARGV[0];
 IF file_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND (to_jsonb(OLD)->>TG_ARGV[0]) IS NOT DISTINCT FROM file_id THEN RETURN NEW; END IF;
 SELECT status::text INTO file_status FROM stored_files WHERE id = file_id FOR UPDATE;
 IF file_status IS DISTINCT FROM 'READY' OR app_file_is_linked(file_id) THEN
   RAISE EXCEPTION 'File is unavailable or already attached' USING ERRCODE = '23514';
 END IF;
 UPDATE stored_files SET updated_at = clock_timestamp() WHERE id = file_id;
 RETURN NEW;
END;
$$;
CREATE FUNCTION app_guard_linked_file_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status::text <> 'READY' AND app_file_is_linked(NEW.id) THEN
   RAISE EXCEPTION 'Attached files cannot be cancelled or deleted' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER protect_linked_file_status BEFORE UPDATE OF status ON stored_files
 FOR EACH ROW EXECUTE FUNCTION app_guard_linked_file_status();
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF stored_file_id ON report_photos
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF stored_file_id ON site_manager_report_photos
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF stored_file_id ON drawings
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF stored_file_id ON project_documents
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF attachment_stored_file_id ON comms_entries
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('attachment_stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF proof_stored_file_id ON expenses
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('proof_stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF proof_stored_file_id ON payment_records
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('proof_stored_file_id');
CREATE TRIGGER guard_file_attachment BEFORE INSERT OR UPDATE OF proof_stored_file_id ON agent_payments
 FOR EACH ROW EXECUTE FUNCTION app_guard_file_attachment('proof_stored_file_id');

-- Every assignment writer participates, including callers outside the current repository helpers.
CREATE FUNCTION app_lock_assignment_area() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
   PERFORM id FROM areas WHERE id = NEW.area_id FOR UPDATE;
   RETURN NEW;
 ELSIF TG_OP = 'DELETE' THEN
   PERFORM id FROM areas WHERE id = OLD.area_id FOR UPDATE;
   RETURN OLD;
 ELSE
   PERFORM id FROM areas WHERE id IN (OLD.area_id, NEW.area_id) ORDER BY id FOR UPDATE;
   RETURN NEW;
 END IF;
END;
$$;
CREATE TRIGGER serialize_assignment_change BEFORE INSERT OR UPDATE OR DELETE ON area_assignments
 FOR EACH ROW EXECUTE FUNCTION app_lock_assignment_area();
