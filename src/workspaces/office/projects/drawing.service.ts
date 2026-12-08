import { DrawingReadService } from "../../../shared/projects/drawing-read.service.js";
import { StoragePurpose, StorageTargetType } from "@prisma/client";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { ProjectRepository } from "../../../shared/projects/project.repository.js";

import { StoredFileService } from "../../../shared/files/stored-file.service.js";
import { assertDrawingProjectMutable, assertOwnerDrawingAction, formatDrawingItem } from "../../../shared/projects/drawing.helper.js";
import { DrawingRepository } from "../../../shared/projects/drawing.repository.js";
import type { CreateDrawingDTO, DrawingItem } from "../../../shared/projects/drawing.type.js";

export class DrawingService extends DrawingReadService {

  /** Menyimpan Drawing baru oleh OWNER (US-18, AC-18.1, BR-32, BR-33). */
  static async createDrawing(
    actor: AuthenticatedUser,
    projectId: string,
    dto: CreateDrawingDTO,
  ): Promise<DrawingItem> {
    assertOwnerDrawingAction(actor, "Hanya Owner yang dapat mengunggah Drawing.");
    const project = await ProjectRepository.findAccessMeta(projectId);
    if (!project) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    assertDrawingProjectMutable(project);
    await StoredFileService.assertAttachable({
      storedFileId: dto.storedFileId, purpose: StoragePurpose.DRAWING,
      targetType: StorageTargetType.PROJECT, targetId: projectId, uploadedById: actor.id,
    });

    const created = await DrawingRepository.create({
      projectId,
      storedFileId: dto.storedFileId,
    });
    return formatDrawingItem(created);
  }

  /** Mengarsipkan Drawing oleh OWNER (US-18, AC-18.1, BR-32). */
  static async archiveDrawing(
    actor: AuthenticatedUser,
    drawingId: string,
    now = new Date(),
  ): Promise<DrawingItem> {
    assertOwnerDrawingAction(actor, "Hanya Owner yang dapat mengarsipkan Drawing.");
    const existing = await DrawingRepository.findByIdWithProject(drawingId);
    if (!existing || existing.project.deletedAt != null) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Drawing tidak ditemukan.");
    }
    assertDrawingProjectMutable(existing.project);
    if (existing.archivedAt != null) {
      throw new ResponseError("CONFLICT", "Drawing sudah diarsipkan.");
    }

    const updated = await DrawingRepository.markArchived(drawingId, now);
    return formatDrawingItem(updated);
  }
}
