import type { Prisma } from "@prisma/client";
import { createSeedFile, type SeedAssets } from "./seed-asset.js";
import { seedDate, seedId } from "./seed-config.js";

async function createExpenses(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  const specs = [
    { area: "bathroom", supervisor: "supervisor", category: "MEAL" as const, amount: 350_000n, description: "Konsumsi makan siang tim lapangan." },
    { area: "finishing", supervisor: "supervisor2", category: "MATERIAL_SUPPLIES" as const, amount: 1_450_000n, description: "Pengadaan sekrup, lem, dan kompon." },
    { area: "bathroom", supervisor: "supervisor", category: "TRANSPORT_FUEL" as const, amount: 220_000n, description: "BBM kendaraan pengangkut material." },
    { area: "interior", supervisor: "supervisor3", category: "LODGING" as const, amount: 600_000n, description: "Akomodasi tim pemasangan interior." },
  ];
  for (const [index, spec] of specs.entries()) {
    const id = seedId(`expense:${index}`);
    const asset = assets.expense[index]!;
    const areaId = seedId(`area:${spec.area}`);
    const supervisorId = seedId(`user:${spec.supervisor}`);
    await createSeedFile(tx, asset, { purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetId: id,
      targetQualifier: areaId, uploadedById: supervisorId, uploadedAt: new Date(`${date}T12:00:00+07:00`) });
    await tx.expense.create({ data: { id, projectId: seedId(`project:${spec.area === "interior" ? "interior" : "office"}`),
      areaId, supervisorId, category: spec.category, amount: spec.amount, description: spec.description,
      expenseDate: seedDate(date, -index), proofStoredFileId: asset.id,
      proofs: { create: { id: seedId(`expense-proof:${index}`), storedFileId: asset.id, sortOrder: 0 } } } });
  }
}
async function createAgentPayments(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  const agents = [{ name: "Hendra Wijaya", contract: 25_000_000n, paid: 5_000_000n },
    { name: "Sari Wulandari", contract: 18_000_000n, paid: 18_000_000n },
    { name: "Agus Setiawan", contract: 12_000_000n, paid: 0n }];
  for (const [index, agent] of agents.entries()) {
    const payeeId = seedId(`agent:${index}`), contractId = seedId(`contract:${index}`);
    await tx.externalPayee.create({ data: { id: payeeId, type: "AGENT", name: agent.name } });
    await tx.agentContract.create({ data: { id: contractId, payeeId, contractAmount: agent.contract, createdById: seedId("user:owner") } });
    if (!agent.paid) continue;
    const asset = assets.payment[index]!;
    await createSeedFile(tx, asset, { purpose: "PAYMENT_PROOF", targetType: "PAYEE", targetId: payeeId,
      uploadedById: seedId("user:owner"), uploadedAt: new Date(`${date}T11:00:00+07:00`) });
    await tx.agentPayment.create({ data: { id: seedId(`agent-payment:${index}`), contractId, amount: agent.paid,
      paidAt: seedDate(date), proofStoredFileId: asset.id, createdById: seedId("user:owner"), note: "Pembayaran sesuai tahapan pekerjaan." } });
    await tx.agentOwnerNote.create({ data: { id: seedId(`agent-note:${index}`), payeeId, ownerId: seedId("user:owner"), content: "Koordinasikan jadwal pekerjaan berikutnya sebelum pembayaran lanjutan." } });
  }
}
export async function createSeedFinance(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  await createExpenses(tx, date, assets);
  await createAgentPayments(tx, date, assets);
  for (const [index, name] of ["Wahyu Kurniawan", "Rina Anggraini"].entries()) {
    const id = seedId(`freelance:${index}`);
    await tx.externalPayee.create({ data: { id, type: "FREELANCE", name } });
    await tx.paymentRecord.create({ data: { id: seedId(`freelance-payment:${index}`), payeeId: id,
      amount: 1_500_000, recordDate: seedDate(date), dueDate: seedDate(date, 7), status: "UNPAID", createdById: seedId("user:owner") } });
  }
}
