import {
  AgentPaymentEntryStatus,
  CommsDirection,
  ExpenseCategory,
  PayeeType,
  PaymentStatus,
  Prisma,
  ReportStatus,
  ReportType,
  RevisionRequestStatus,
  SiteManagerReportType,
  StoragePurpose,
  StorageTargetType,
  StoredFileStatus,
  WeatherType,
} from "@prisma/client";

type Db = Prisma.TransactionClient;

export interface SeedContext {
  users: Map<string, string>;
  projects: { activeId: string; lateId: string; prepId: string; archiveId: string };
  areas: { activeA: string; activeB: string; lateA: string; prepA: string };
  reportDate: Date;
  oldDate: Date;
}

const dateOffset = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const idOf = (users: Map<string, string>, username: string): string => {
  const id = users.get(username);
  if (!id) throw new Error(`Akun demo ${username} tidak ditemukan.`);
  return id;
};

async function createSeedFile(
  db: Db,
  input: {
    purpose: StoragePurpose;
    targetType: StorageTargetType;
    targetId: string;
    fileName: string;
    uploadedById: string;
    uploadedAt: Date;
  },
) {
  return db.storedFile.create({
    data: {
      driveFileId: null,
      driveFolderId: "seed-fixture",
      purpose: input.purpose,
      targetType: input.targetType,
      targetId: input.targetId,
      fileName: input.fileName,
      mimeType: "image/jpeg",
      sizeBytes: 120_000,
      status: StoredFileStatus.READY,
      uploadedById: input.uploadedById,
      uploadedAt: input.uploadedAt,
    },
  });
}

export async function seedRichDailyReports(db: Db, ctx: SeedContext): Promise<number> {
  const ownerId = idOf(ctx.users, "client_owner");
  const managerId = idOf(ctx.users, "client_manager");
  const sup1 = idOf(ctx.users, "client_supervisor");
  const sup2 = idOf(ctx.users, "client_supervisor2");
  const sup3 = idOf(ctx.users, "client_supervisor3");

  const specs = [
    { areaId: ctx.areas.activeA, code: "CLIENT26", areaCode: "A", supId: sup1, supName: "Demo Klien - Supervisor A", daysBack: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11] },
    { areaId: ctx.areas.activeB, code: "CLIENT26", areaCode: "B", supId: sup2, supName: "Demo Klien - Supervisor B", daysBack: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11] },
    { areaId: ctx.areas.lateA, code: "CLIENT26-LATE", areaCode: "A", supId: sup3, supName: "Demo Klien - Supervisor C", daysBack: [5, 6, 8, 9, 10, 11] },
  ];

  let count = 0;
  for (const spec of specs) {
    for (const back of spec.daysBack) {
      const rDate = dateOffset(ctx.reportDate, -back);
      const compact = isoDate(rDate).replaceAll("-", "");
      const isNoWork = back === 6 && spec.areaCode === "B";
      const isLate = back % 3 === 0;
      const isRevised = back === 2 && spec.areaCode === "A";
      const needsRevision = back === 1 && spec.areaCode === "B";
      const submittedAt = new Date(rDate.getTime() + (isLate ? 11.5 : 8.5) * 3_600_000);

      const report = await db.dailyReport.create({
        data: {
          reportNumber: `LH/${spec.code}/${spec.areaCode}/${compact}`,
          areaId: spec.areaId,
          supervisorId: spec.supId,
          reportDate: rDate,
          reportType: isNoWork ? ReportType.NO_WORK : ReportType.WORK,
          status: ReportStatus.SUBMITTED,
          progressText: isNoWork ? null : `Pekerjaan harian ${spec.code} Area ${spec.areaCode} hari ke-${12 - back}: pengecoran, pemasangan rangka, dan pengecekan kualitas lapangan.`,
          obstaclesText: isNoWork ? null : (isLate ? "Hujan deras sore hari sempat menunda penyelesaian finishing." : "Tidak ada kendala berarti di lapangan."),
          tomorrowPlanText: isNoWork ? null : "Melanjutkan pemasangan partisi dan pembersihan area kerja.",
          weather: isNoWork ? null : (back % 4 === 0 ? WeatherType.HUJAN : back % 2 === 0 ? WeatherType.BERAWAN : WeatherType.CERAH),
          workerCount: isNoWork ? null : 6 + (back % 5),
          noWorkReason: isNoWork ? "Cuaca hujan lebat sepanjang hari sehingga pekerjaan eksterior dihentikan." : null,
          locationText: `Zona ${spec.areaCode} Lantai ${(back % 3) + 1}`,
          submittedAt,
          isLate,
          signedByName: spec.supName,
          signedByTitle: "Supervisor",
          isRevised,
          revisionNo: isRevised ? 1 : 0,
          revisedAt: isRevised ? dateOffset(rDate, 1) : null,
          revisedById: isRevised ? ownerId : null,
          archivedAt: back >= 5 ? dateOffset(rDate, 1) : null,
        },
      });
      count += 1;

      if (isRevised) {
        await db.reportRevision.create({
          data: {
            reportId: report.id,
            revisionNo: 1,
            revisedById: ownerId,
            changeSummary: "Koreksi jumlah pekerja dan catatan progres lantai 2.",
            previousSnapshotJson: {
              reportType: "WORK",
              progressText: "Pekerjaan pemasangan rangka lantai 2 selesai 60%.",
              obstaclesText: "Menunggu pengiriman sekrup.",
              tomorrowPlanText: "Lanjut rangka plafon.",
              weather: "CERAH",
              workerCount: 5,
            },
          },
        });
      }

      if (needsRevision) {
        await db.dailyReportRevisionRequest.create({
          data: {
            reportId: report.id,
            requestedById: managerId,
            reason: "Mohon lengkapi detail volume pemasangan keramik pada kolom progres.",
            status: RevisionRequestStatus.OPEN,
          },
        });
      }
    }
  }
  return count;
}

export async function seedRichPayments(db: Db, ownerId: string, reportDate: Date, oldDate: Date) {
  const freelances = [
    { name: "Demo Klien - Teknisi Freelance", phone: "081200000101", records: [{ status: PaymentStatus.UNPAID, amount: "1250000.00", back: 11, dueBack: 4 }, { status: PaymentStatus.PAID, amount: "2000000.00", back: 20, dueBack: null }] },
    { name: "Raka Drafter CAD", phone: "081200000102", records: [{ status: PaymentStatus.UNPAID, amount: "1750000.00", back: 5, dueBack: -3 }] },
    { name: "Sinta 3D Visualizer", phone: "081200000103", records: [{ status: PaymentStatus.PAID, amount: "3500000.00", back: 7, dueBack: null }] },
    { name: "Dedi Surveyor Lapangan", phone: "081200000104", records: [{ status: PaymentStatus.UNPAID, amount: "900000.00", back: 9, dueBack: 2 }] },
  ];
  for (const item of freelances) {
    const payee = await db.externalPayee.create({ data: { type: PayeeType.FREELANCE, name: item.name, phone: item.phone } });
    for (const rec of item.records) {
      await db.paymentRecord.create({
        data: {
          payeeId: payee.id,
          status: rec.status,
          amount: new Prisma.Decimal(rec.amount),
          recordDate: dateOffset(reportDate, -rec.back),
          dueDate: rec.dueBack === null ? null : dateOffset(reportDate, -rec.dueBack),
          createdById: ownerId,
        },
      });
    }
  }

  const agents = [
    { name: "Demo Klien - Agen Belum Dibayar", phone: "081200001001", contract: 15_000_000n, payments: [], notes: ["Menunggu termin 1 setelah material tiba di lokasi."] },
    {
      name: "Demo Klien - Agen Cicilan", phone: "081200001002", contract: 20_000_000n,
      payments: [
        { amount: 8_000_000n, back: 3, note: "Termin 1 (40%)", voided: false },
        { amount: 2_500_000n, back: 2, note: "Salah nominal input", voided: true, voidReason: "Salah ketik nominal, diganti di termin berikutnya." },
      ],
      notes: ["Pelunasan sisa dijadwalkan setelah serah terima tahap 2.", "Koordinasi langsung via WhatsApp dengan Pak Hendra."],
    },
    {
      name: "Demo Klien - Agen Lunas", phone: "081200001003", contract: 10_000_000n,
      payments: [{ amount: 4_000_000n, back: 6, note: "DP awal", voided: false }, { amount: 6_000_000n, back: 1, note: "Pelunasan penuh", voided: false }],
      notes: ["Semua invoice & kuitansi sudah lengkap."],
    },
    { name: "CV Mitra Baja Konstruksi", phone: "081200001004", contract: 35_000_000n, payments: [{ amount: 15_000_000n, back: 4, note: "Termin 1 pengiriman baja WF", voided: false }], notes: ["Garansi pengiriman tahap 2 minggu depan."] },
    { name: "UD Keramik Nusantara", phone: "081200001005", contract: 12_500_000n, payments: [], notes: [] },
    { name: "PT Cahaya Elektrikal Mandiri", phone: "081200001006", contract: 18_000_000n, payments: [{ amount: 18_000_000n, back: 8, note: "Pembayaran sekaligus lunas", voided: false }], notes: [] },
  ];

  for (const ag of agents) {
    const payee = await db.externalPayee.create({ data: { type: PayeeType.AGENT, name: ag.name, phone: ag.phone } });
    const contract = await db.agentContract.create({ data: { payeeId: payee.id, contractAmount: ag.contract, createdById: ownerId } });
    for (let i = 0; i < ag.payments.length; i += 1) {
      const p = ag.payments[i]!;
      const pDate = dateOffset(reportDate, -p.back);
      const proof = await createSeedFile(db, {
        purpose: StoragePurpose.PAYMENT_PROOF,
        targetType: StorageTargetType.PAYEE,
        targetId: payee.id,
        fileName: `bukti-agent-${payee.id.slice(0, 6)}-${i + 1}.jpg`,
        uploadedById: ownerId,
        uploadedAt: pDate,
      });
      await db.agentPayment.create({
        data: {
          contractId: contract.id,
          amount: p.amount,
          paidAt: pDate,
          note: p.note,
          proofStoredFileId: proof.id,
          status: p.voided ? AgentPaymentEntryStatus.VOIDED : AgentPaymentEntryStatus.ACTIVE,
          voidReason: p.voided ? p.voidReason : null,
          voidedAt: p.voided ? dateOffset(pDate, 0) : null,
          voidedById: p.voided ? ownerId : null,
          createdById: ownerId,
        },
      });
    }
    for (const content of ag.notes) {
      await db.agentOwnerNote.create({ data: { payeeId: payee.id, ownerId, content } });
    }
  }
  void oldDate;
}

export async function seedRichSiteManagerAndExpenses(db: Db, ctx: SeedContext) {
  const managerId = idOf(ctx.users, "client_manager");
  const ownerId = idOf(ctx.users, "client_owner");
  const adminId = idOf(ctx.users, "client_admin");
  const sup1 = idOf(ctx.users, "client_supervisor");
  const sup2 = idOf(ctx.users, "client_supervisor2");

  const smReports = [
    { areaId: ctx.areas.activeA, type: SiteManagerReportType.WEEKLY, back: 1, blocks: [{ type: "paragraph", text: "Ringkasan mingguan Area Struktur berjalan sesuai jadwal utama." }, { type: "bullet", text: "Pengecoran kolom lantai 2 mencapai 100%." }, { type: "bullet", text: "Stok besi beton cukup untuk 10 hari kerja ke depan." }] },
    { areaId: ctx.areas.activeB, type: SiteManagerReportType.URGENT, back: 2, blocks: [{ type: "paragraph", text: "Laporan mendesak: ditemukan rembesan pipa sementara di sisi timur lantai 2." }, { type: "bullet", text: "Valve utama sudah ditutup dan tim MEP sedang mengganti sambungan." }] },
    { areaId: ctx.areas.lateA, type: SiteManagerReportType.WEEKLY, back: 4, blocks: [{ type: "paragraph", text: "Koordinasi jadwal tukang interior proyek Berjalan B telah disusun ulang." }] },
    { areaId: ctx.areas.activeA, type: SiteManagerReportType.WEEKLY, back: 8, blocks: [{ type: "paragraph", text: "Evaluasi mingguan sebelumnya: mobilisasi scaffolding selesai tepat waktu." }] },
  ];
  for (const item of smReports) {
    const subAt = dateOffset(ctx.reportDate, -item.back);
    await db.siteManagerReport.create({
      data: {
        areaId: item.areaId,
        authorId: managerId,
        type: item.type,
        routineWeekStart: item.type === SiteManagerReportType.WEEKLY ? subAt : null,
        bodyBlocks: item.blocks,
        submittedAt: subAt,
      },
    });
  }

  const expenses = [
    { areaId: ctx.areas.activeA, supId: sup1, cat: ExpenseCategory.MEAL, back: 0, amount: 350_000n, desc: "Konsumsi makan siang 10 tukang struktur." },
    { areaId: ctx.areas.activeA, supId: sup1, cat: ExpenseCategory.TRANSPORT_FUEL, back: 1, amount: 220_000n, desc: "BBM operasional pick-up angkut material." },
    { areaId: ctx.areas.activeB, supId: sup2, cat: ExpenseCategory.MATERIAL_SUPPLIES, back: 1, amount: 1_450_000n, desc: "Pembelian sekrup gypsum, lem, dan kompon tambahan." },
    { areaId: ctx.areas.activeB, supId: sup2, cat: ExpenseCategory.LODGING, back: 2, amount: 600_000n, desc: "Sewa mess sementara tukang finishing lembur." },
    { areaId: ctx.areas.activeA, supId: sup1, cat: ExpenseCategory.OTHER, back: 2, amount: 180_000n, desc: "Biaya fotokopi gambar kerja A3 dan ATK lapangan." },
    { areaId: ctx.areas.activeB, supId: sup2, cat: ExpenseCategory.MATERIAL_SUPPLIES, back: 8, amount: 950_000n, desc: "Pengadaan cat dasar dan kuas roll." },
  ];
  for (let i = 0; i < expenses.length; i += 1) {
    const ex = expenses[i]!;
    const exDate = dateOffset(ctx.reportDate, -ex.back);
    const proof = await createSeedFile(db, {
      purpose: StoragePurpose.EXPENSE_PROOF,
      targetType: StorageTargetType.EXPENSE,
      targetId: ex.areaId,
      fileName: `nota-expense-${i + 1}.jpg`,
      uploadedById: ex.supId,
      uploadedAt: exDate,
    });
    await db.expense.create({
      data: {
        projectId: ctx.projects.activeId,
        areaId: ex.areaId,
        supervisorId: ex.supId,
        category: ex.cat,
        expenseDate: exDate,
        amount: ex.amount,
        description: ex.desc,
        proofStoredFileId: proof.id,
      },
    });
  }

  const comms = [
    { projectId: ctx.projects.activeId, dir: CommsDirection.INBOUND, back: 0, subject: "Permintaan jadwal pekerjaan minggu ini", note: "Klien meminta update jadwal pemasangan plafon.", by: ownerId },
    { projectId: ctx.projects.activeId, dir: CommsDirection.OUTBOUND, back: 1, subject: "Konfirmasi jadwal pekerjaan tahap 2", note: "Dokumen jadwal revisi telah dikirim ke tim klien.", by: adminId },
    { projectId: ctx.projects.activeId, dir: CommsDirection.INBOUND, back: 3, subject: "Persetujuan sampel warna cat dinding", note: "Warna warm grey disetujui untuk area lobby.", by: ownerId },
    { projectId: ctx.projects.lateId, dir: CommsDirection.OUTBOUND, back: 2, subject: "Notulen rapat koordinasi interior", note: "Menunggu konfirmasi vendor partisi kaca.", by: adminId },
  ];
  for (const c of comms) {
    await db.commsEntry.create({
      data: {
        projectId: c.projectId,
        entryDate: dateOffset(ctx.reportDate, -c.back),
        direction: c.dir,
        subject: c.subject,
        note: c.note,
        createdById: c.by,
      },
    });
  }
}
