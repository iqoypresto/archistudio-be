// Explicit allowlist from prisma/schema.prisma. Never include Supabase-owned schemas.
const RESET_TABLES = Object.freeze([
  'refresh_tokens', 'rate_limit_buckets', 'projects', 'areas', 'area_assignments',
  'site_manager_assignments', 'daily_reports', 'report_photos', 'report_upload_sessions',
  'report_upload_session_photos', 'site_manager_reports', 'site_manager_report_photos',
  'site_manager_report_submissions', 'expenses', 'expense_proofs', 'stored_files',
  'drive_upload_sessions', 'upload_image_results', 'external_payees', 'payment_records',
  'payment_idempotency_records', 'agent_contracts', 'agent_payments',
  'agent_payment_idempotency_records', 'agent_owner_notes', 'drawings',
  'project_documents', 'comms_entries', 'runtime_leases', 'pdf_artifacts',
  'drive_folders', 'drive_storage_jobs',
]);
const GLOBAL_SCOPES = Object.freeze([
  'ROOT_PROJECTS', 'ROOT_HR', 'HR_AGENT', 'HR_FREELANCE', 'PDF_CACHE',
]);
module.exports = { RESET_TABLES, GLOBAL_SCOPES };
