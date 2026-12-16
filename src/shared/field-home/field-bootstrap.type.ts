import type { Role } from "@prisma/client";

interface FieldBootstrapArea {
  assignmentId: string;
  startsOn: string;
  endsOn: string | null;
  area: {
    id: string;
    code: string;
    name: string;
    project: { id: string; code: string; name: string; status: string; timezone: string };
  };
  supervisor?: { id: string; name: string } | null;
}

export interface FieldBootstrapResult {
  role: Extract<Role, "SUPERVISOR" | "SITE_MANAGER">;
  generatedAt: string;
  businessDate?: string;
  areas: FieldBootstrapArea[];
  expenseAreas?: FieldBootstrapArea[];
  expenseProjects?: FieldBootstrapArea["area"]["project"][];
}
