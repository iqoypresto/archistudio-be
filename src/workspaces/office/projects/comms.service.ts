import { CommsReadService } from "../../../shared/projects/comms-read.service.js";
import { parseDateOnlyUtc } from "../../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { ProjectReadService as ProjectService } from "../../../shared/projects/project-read.service.js";
import { logger } from "../../../core/config/logger.config.js";
import { StoredFileService } from "../../../shared/files/stored-file.service.js";
import { DriveStorageCleanupService } from "../../../shared/uploads/drive-storage-cleanup.service.js";
import { Role, StoragePurpose, StorageTargetType } from "@prisma/client";
import { assertCommsMutationAccess, assertCommsProjectMutable, formatCommsEntry } from "../../../shared/projects/comms.helper.js";
import { CommsRepository } from "../../../shared/projects/comms.repository.js";
import type { CommsEntryItem, CreateCommsDTO, UpdateCommsDTO } from "../../../shared/projects/comms.type.js";

const USER_CLEANUP_TIMEOUT_MS = 5_000;

export class CommsService extends CommsReadService {

  /** Membuat catatan Comms baru oleh OWNER atau ADMIN pada project yang dapat diakses. */
  static async createEntry(
    actor: AuthenticatedUser,
    projectId: string,
    dto: CreateCommsDTO,
  ): Promise<CommsEntryItem> {
    assertCommsMutationAccess(actor);
    const project = await ProjectService.assertCanAccessProject(
      actor,
      projectId,
      "Anda hanya dapat menambahkan Comms pada project yang ditugaskan kepada Anda.",
    );
    assertCommsProjectMutable(project);
    if (dto.attachment) await CommsService.assertAttachment(projectId, dto.attachment.storedFileId, actor.id);

    const created = await CommsRepository.create({
      projectId,
      direction: dto.direction,
      entryDate: parseDateOnlyUtc(dto.entryDate),
      subject: dto.subject,
      note: dto.note ?? null,
      attachmentStoredFileId: dto.attachment?.storedFileId ?? null,
      createdById: actor.id,
    });
    return formatCommsEntry(created);
  }

  /** Memperbarui catatan Comms oleh pembuat catatan (OWNER/ADMIN) atau OWNER (BR-35). */
  static async updateEntry(
    actor: AuthenticatedUser,
    commsId: string,
    dto: UpdateCommsDTO,
  ): Promise<CommsEntryItem> {
    assertCommsMutationAccess(actor);
    const existing = await CommsRepository.findByIdWithProject(commsId);
    if (!existing || existing.project.deletedAt != null) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan Comms tidak ditemukan.");
    }
    if (actor.role !== Role.OWNER && existing.createdById !== actor.id) {
      throw new ResponseError(
        "FORBIDDEN",
        "Hanya pembuat catatan atau Owner yang dapat mengubah catatan komunikasi ini.",
      );
    }
    await ProjectService.assertCanAccessProject(
      actor,
      existing.projectId,
      "Anda hanya dapat mengubah Comms pada project yang ditugaskan kepada Anda.",
    );
    assertCommsProjectMutable(existing.project);
    if (dto.attachment?.storedFileId && dto.attachment.storedFileId !== existing.attachmentStoredFileId) {
      await CommsService.assertAttachment(existing.projectId, dto.attachment.storedFileId, actor.id);
    }

    const staleAttachmentId = dto.attachment !== undefined && existing.attachmentStoredFileId &&
      existing.attachmentStoredFileId !== (dto.attachment?.storedFileId ?? null)
      ? existing.attachmentStoredFileId
      : undefined;

    const updated = await CommsRepository.update(commsId, {
      ...(dto.entryDate && { entryDate: parseDateOnlyUtc(dto.entryDate) }),
      ...(dto.direction && { direction: dto.direction }),
      ...(dto.subject && { subject: dto.subject }),
      ...(dto.note !== undefined && { note: dto.note }),
      ...(dto.attachment !== undefined && {
        attachmentStoredFileId: dto.attachment?.storedFileId ?? null,
      }),
      updatedBy: { connect: { id: actor.id } },
    }, ...(staleAttachmentId ? [staleAttachmentId] : []));
    if (staleAttachmentId) {
      try {
        await DriveStorageCleanupService.cleanupStoredFile(staleAttachmentId, {
          timeoutMs: USER_CLEANUP_TIMEOUT_MS,
        });
      } catch (error) {
        logger.warn("Comms attachment Drive cleanup is pending", { storedFileId: staleAttachmentId, error });
      }
    }
    return formatCommsEntry(updated);
  }

  private static async assertAttachment(projectId: string, storedFileId: string, uploadedById: string): Promise<void> {
    await StoredFileService.assertAttachable({
      storedFileId,
      purpose: StoragePurpose.COMMS_ATTACHMENT,
      targetType: StorageTargetType.PROJECT,
      targetId: projectId,
      targetQualifier: null,
      uploadedById,
    });
  }
}
