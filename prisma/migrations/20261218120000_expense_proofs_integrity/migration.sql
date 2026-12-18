-- Melengkapi trigger integritas upload untuk tabel expense_proofs (foto bukti ke-1 s/d ke-10).
BEGIN;

CREATE OR REPLACE FUNCTION app_file_is_linked(file_id text) RETURNS boolean LANGUAGE sql VOLATILE AS $$
  SELECT EXISTS(SELECT 1 FROM report_photos WHERE stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM site_manager_report_photos WHERE stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM drawings WHERE stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM project_documents WHERE stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM comms_entries WHERE attachment_stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM expenses WHERE proof_stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM expense_proofs WHERE stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM payment_records WHERE proof_stored_file_id = file_id)
    OR EXISTS(SELECT 1 FROM agent_payments WHERE proof_stored_file_id = file_id);
$$;

-- Bukti pertama (sort_order = 0) sudah tercatat pada expenses.proof_stored_file_id untuk expense_id yang sama
-- tepat sebelum Prisma menyisipkan baris ke expense_proofs dalam transaksi commitExpense.
CREATE OR REPLACE FUNCTION app_guard_expense_proof_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  file_status text;
  linked_elsewhere boolean;
BEGIN
  IF NEW.stored_file_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.stored_file_id IS NOT DISTINCT FROM NEW.stored_file_id
     AND OLD.expense_id IS NOT DISTINCT FROM NEW.expense_id
     AND OLD.sort_order IS NOT DISTINCT FROM NEW.sort_order THEN
    RETURN NEW;
  END IF;

  SELECT status::text INTO file_status FROM stored_files WHERE id = NEW.stored_file_id FOR UPDATE;
  SELECT EXISTS(SELECT 1 FROM report_photos WHERE stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM site_manager_report_photos WHERE stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM drawings WHERE stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM project_documents WHERE stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM comms_entries WHERE attachment_stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM payment_records WHERE proof_stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM agent_payments WHERE proof_stored_file_id = NEW.stored_file_id)
      OR EXISTS(SELECT 1 FROM expense_proofs WHERE stored_file_id = NEW.stored_file_id AND id <> NEW.id)
      OR EXISTS(
        SELECT 1 FROM expenses
        WHERE proof_stored_file_id = NEW.stored_file_id
          AND NOT (NEW.sort_order = 0 AND id = NEW.expense_id)
      )
    INTO linked_elsewhere;

  IF file_status IS DISTINCT FROM 'READY' OR linked_elsewhere THEN
    RAISE EXCEPTION 'File is unavailable or already attached' USING ERRCODE = '23514';
  END IF;

  UPDATE stored_files SET updated_at = clock_timestamp() WHERE id = NEW.stored_file_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_file_attachment ON expense_proofs;
CREATE TRIGGER guard_file_attachment
  BEFORE INSERT OR UPDATE OF stored_file_id, expense_id, sort_order ON expense_proofs
  FOR EACH ROW EXECUTE FUNCTION app_guard_expense_proof_attachment();

COMMIT;
