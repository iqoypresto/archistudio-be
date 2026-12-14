import { ProjectStatus, Role } from "@prisma/client";
import { seedDate, seedId } from "./seed-config.js";

export const seedAccounts = [
  { username: "owner", name: "Arif Pratama", phone: "081199900001", role: Role.OWNER, jobTitle: "Owner" },
  { username: "admin", name: "Nadia Putri", phone: "081199900002", role: Role.ADMIN, jobTitle: "Admin Proyek" },
  { username: "site_manager", name: "Dayat", phone: "081199900003", role: Role.SITE_MANAGER, jobTitle: "Site Manager" },
  { username: "supervisor", name: "Budi Santoso", phone: "081199900004", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "supervisor2", name: "Rizky Saputra", phone: "081199900005", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "supervisor3", name: "Dimas Prakoso", phone: "081199900006", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "supervisor4", name: "Fajar Hidayat", phone: "081199900007", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
] as const;

export function seedProjects(date: string) {
  return [
    { id: seedId("project:office"), code: "RK", name: "Project Renovasi Kantor", location: "Jakarta Selatan",
      clientName: "PT Ruang Karya Nusantara", startDate: seedDate(date, -14), status: ProjectStatus.BERJALAN },
    { id: seedId("project:interior"), code: "INT26", name: "Penataan Interior Kantor", location: "Jakarta Barat",
      clientName: "PT Cipta Interior Mandiri", startDate: seedDate(date, -14), status: ProjectStatus.BERJALAN },
    { id: seedId("project:villa"), code: "VLA26", name: "Villa Tropis Ubud", location: "Gianyar, Bali",
      clientName: "Ibu Nadia", startDate: seedDate(date, 5), status: ProjectStatus.PERSIAPAN },
    { id: seedId("project:completed"), code: "RUK26", name: "Renovasi Ruang Usaha", location: "Jakarta Pusat",
      clientName: "PT Ruang Karya Nusantara", startDate: seedDate(date, -61), endDate: seedDate(date, -15),
      completedAt: new Date(`${seedDate(date, -15).toISOString().slice(0, 10)}T16:00:00+07:00`), status: ProjectStatus.SELESAI },
  ];
}
export const seedAreas = [
  { key: "bathroom", project: "office", code: "A", name: "Kamar Mandi Dalam", supervisor: "supervisor" },
  { key: "finishing", project: "office", code: "B", name: "Area Finishing", supervisor: "supervisor2" },
  { key: "interior", project: "interior", code: "A", name: "Area Interior", supervisor: "supervisor3" },
  { key: "foundation", project: "villa", code: "A", name: "Area Pondasi", supervisor: "supervisor4" },
  { key: "completed", project: "completed", code: "A", name: "Ruang Pelayanan", supervisor: "supervisor" },
] as const;
