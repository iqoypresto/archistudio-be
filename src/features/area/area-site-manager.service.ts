import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import { UserRepository } from "../user/user.repository.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { AreaRepository } from "./area.repository.js";
import { assertCanManageArea, assertProjectMutable } from "./area.helper.js";
import { AreaSiteManagerRepository } from "./area-site-manager.repository.js";
import type { AssignSiteManagerDTO } from "./area.type.js";
import type { AuthenticatedUser } from "../../types/express.d.js";

export class AreaSiteManagerService {
  static async assign(actor: AuthenticatedUser, areaId: string, dto: AssignSiteManagerDTO) {
    assertCanManageArea(actor, "Hanya Owner atau Admin yang dapat menugaskan Site Manager.");
    const area = await AreaRepository.findById(areaId);
    if (!area) throw new ResponseError("RESOURCE_NOT_FOUND", "Area tidak ditemukan.");
    assertProjectMutable(area.project);
    const manager = await UserRepository.findById(dto.siteManagerId);
    if (!manager?.isActive || manager.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN", "Akun Site Manager tidak aktif atau role tidak sesuai.");
    const asOf = parseDateOnlyUtc(toBusinessDateString(new Date(), "Asia/Jakarta"));
    const current = await AreaSiteManagerRepository.findActiveForArea(areaId, asOf);
    const priorStart = current?.startDate.toISOString().slice(0, 10);
    if (current && dto.effectiveStartDate <= (priorStart ?? "")) throw new ResponseError("INVALID_ASSIGNMENT_DATE");
    if (current?.siteManagerId === dto.siteManagerId) throw new ResponseError("CONFLICT", "Site Manager tersebut sudah aktif pada area ini.");
    const endDate = current ? parseDateOnlyUtc(addDaysToDateString(dto.effectiveStartDate, -1)) : undefined;
    return AreaSiteManagerRepository.replaceAssignment({
      areaId, currentId: current?.id, endDate, siteManagerId: dto.siteManagerId,
      startDate: parseDateOnlyUtc(dto.effectiveStartDate), assignedById: actor.id,
    });
  }
}
