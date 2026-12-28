// Operator-run DB-only reset. No application bootstrap, seed runner, or Drive imports.
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createInterface } = require('node:readline/promises');
const { Client } = require('pg');
const { RESET_TABLES, GLOBAL_SCOPES } = require('./reset-manual-test-tables.cjs');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

class Refusal extends Error {}
const quoted = (name) => `public."${name}"`;
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16);

async function inspect(client) {
  const { rows } = await client.query(`SELECT c.relname AS name, c.relkind,
    c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p','f') ORDER BY c.relname`);
  const expected = new Set(['users', '_prisma_migrations', ...RESET_TABLES]);
  if (rows.some(row => !expected.has(row.name)) || [...expected].some(name => !rows.some(row => row.name === name))) {
    throw new Refusal('Inventaris public berbeda dari allowlist. Tinjau skema sebelum reset; tidak ada tabel tambahan yang dihapus.');
  }
  if (rows.some(row => row.relkind !== 'r' || row.rls)) {
    throw new Refusal('Partition/foreign table/RLS ditemukan: perlu review khusus; policy tidak akan diubah.');
  }
  const triggers = await client.query(`SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND NOT t.tgisinternal
    AND (t.tgtype::int & 32)<>0`, [RESET_TABLES]);
  if (triggers.rowCount) throw new Refusal('Trigger TRUNCATE ditemukan; reset dibatalkan tanpa mengubah trigger.');
  const insertTriggers = await client.query(`SELECT 1 FROM pg_trigger t
    WHERE t.tgrelid='public.drive_folders'::regclass AND NOT t.tgisinternal AND (t.tgtype::int & 4)<>0`);
  if (insertTriggers.rowCount) throw new Refusal('Trigger INSERT drive_folders di luar baseline ditemukan; restorasi ditolak.');
  const foreignKeys = await client.query(`SELECT 1 FROM pg_constraint k
    WHERE k.contype='f' AND k.confrelid=ANY(ARRAY(SELECT c.oid FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])))
    AND NOT k.conrelid=ANY(ARRAY(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1::text[])))`, [RESET_TABLES]);
  if (foreignKeys.rowCount) throw new Refusal('Ada FK dari tabel di luar allowlist ke tabel reset; tinjau skema tanpa CASCADE.');
  const migrations = await client.query('SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL');
  if (migrations.rowCount) throw new Refusal('Ada migrasi belum selesai; reset ditolak.');
  const counts = [];
  for (const name of ['users', ...RESET_TABLES]) {
    const result = await client.query(`SELECT count(*)::text AS count FROM ${quoted(name)}`);
    counts.push({ table: name, rows: result.rows[0].count });
  }
  return counts;
}

async function globalConfig(client, root) {
  const { rows } = await client.query(`SELECT row_to_json(f)::text AS original FROM public.drive_folders f
    WHERE root_drive_folder_id=$1 AND scope_key=ANY($2::text[]) ORDER BY scope_key`, [root, GLOBAL_SCOPES]);
  const folders = rows.map(row => JSON.parse(row.original));
  const hr = folders.find(row => row.scope_key === 'ROOT_HR');
  if (folders.length !== 5 || folders.some(row => row.project_id !== null || row.purpose !== null ||
      row.status !== 'READY' || row.last_error_code !== null || !row.drive_folder_id ||
      row.parent_drive_folder_id !== (['HR_AGENT', 'HR_FREELANCE'].includes(row.scope_key) ? hr?.drive_folder_id : root))) {
    throw new Refusal('Lima folder global READY yang konsisten wajib tersedia untuk root env. Jangan buat ID dummy; periksa registry/Drive manual dahulu.');
  }
  return { json: `[${rows.map(row => row.original).join(',')}]`, folders };
}

async function usersSnapshot(client) {
  const result = await client.query('SELECT row_to_json(u)::text AS original FROM public.users u ORDER BY id');
  return JSON.stringify(result.rows); // Includes credentials only in memory; never printed or written.
}

async function reset(client, root) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='10s'");
    await client.query("SET LOCAL statement_timeout='60s'");
    await client.query(`LOCK TABLE ${['users', '_prisma_migrations', ...RESET_TABLES].map(quoted).join(', ')} IN ACCESS EXCLUSIVE MODE`);
    await inspect(client); // Recheck under locks after the interactive confirmation.
    const before = await usersSnapshot(client);
    const globals = await globalConfig(client, root);
    await client.query(`TRUNCATE TABLE ${RESET_TABLES.map(quoted).join(', ')} RESTART IDENTITY RESTRICT`);
    await client.query('INSERT INTO public.drive_folders SELECT * FROM json_populate_recordset(NULL::public.drive_folders, $1::json)', [globals.json]);
    if (before !== await usersSnapshot(client)) throw new Refusal('Isi users berubah; transaksi dibatalkan.');
    const after = await inspect(client);
    if (after.some(row => row.table !== 'users' && row.rows !== (row.table === 'drive_folders' ? '5' : '0'))) {
      throw new Refusal('Postcondition kosong tidak terpenuhi; transaksi dibatalkan.');
    }
    if (globals.json !== (await globalConfig(client, root)).json) throw new Refusal('Konfigurasi folder berubah; transaksi dibatalkan.');
    await client.query('COMMIT');
    console.log('COMMIT berhasil: users utuh, lima konfigurasi folder utuh, semua tabel reset lainnya kosong.');
    console.table(after);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Dari folder be: node scripts/reset-manual-test.cjs [--apply]\nDefault hanya inspeksi read-only. --apply tetap wajib konfirmasi interaktif.');
    return;
  }
  if (args.some(arg => arg !== '--apply')) throw new Refusal('Argumen tidak dikenal. Gunakan --help.');
  const source = process.env.DIRECT_URL ? 'DIRECT_URL' : 'DATABASE_URL';
  const connection = process.env[source];
  if (!connection) throw new Refusal('DIRECT_URL atau DATABASE_URL wajib diisi; tidak ada target default.');
  const url = new URL(connection);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || (url.searchParams.get('schema') ?? 'public') !== 'public') {
    throw new Refusal('Wajib koneksi PostgreSQL schema public.');
  }
  const root = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!root || root === 'root' || !/^[A-Za-z0-9_-]+$/.test(root)) throw new Refusal('GOOGLE_DRIVE_FOLDER_ID wajib root aplikasi yang nyata.');
  const identity = `${url.hostname}:${url.port || '5432'}${url.pathname}|${decodeURIComponent(url.username)}`;
  const fingerprint = hash(identity);
  console.log({ source, host: url.hostname, port: url.port || '5432', database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username), targetFingerprint: fingerprint, driveRootToKeep: root });
  const client = new Client({ connectionString: connection, connectionTimeoutMillis: 10000, application_name: 'manual-test-reset' });
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    try {
      console.table((await client.query('SELECT current_database() AS database, current_user AS db_user, inet_server_addr()::text AS server_address')).rows);
      console.table(await inspect(client));
      const globals = await globalConfig(client, root);
      console.table(globals.folders.map(row => ({ scope: row.scope_key, folderId: row.drive_folder_id, name: row.folder_name })));
      console.table((await client.query('SELECT username, role, is_active, deleted_at FROM public.users ORDER BY role, username')).rows);
    } finally { await client.query('ROLLBACK'); }
    if (!args.includes('--apply')) { console.log('READ-ONLY selesai. Tidak ada data diubah.'); return; }
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Refusal('Apply hanya melalui terminal interaktif; piping/konfirmasi otomatis ditolak.');
    console.log('Hentikan FE/BE/worker/cron pada semua instance. Pastikan database dummy yang benar dan root + 5 folder global tetap hidup/writable.');
    console.log('Semua data aplikasi selain users + 5 konfigurasi folder akan hilang; sesi login dicabut. auth.* dan migrasi dipertahankan.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    let answer;
    try { answer = await prompt.question(`Konfirmasi seluruh prasyarat dengan mengetik RESET ${fingerprint}: `); }
    finally { prompt.close(); }
    if (answer !== `RESET ${fingerprint}`) throw new Refusal('Konfirmasi tidak cocok; tidak ada reset dilakukan.');
    await reset(client, root);
  } finally { await client.end(); }
}

main().catch(error => {
  console.error(error instanceof Refusal ? error.message : `Reset/inspeksi gagal; detail koneksi disembunyikan. Kode: ${/^[A-Z0-9]{5}$/.test(error.code ?? '') ? error.code : 'LOCAL_ERROR'}`);
  process.exitCode = 1;
});
