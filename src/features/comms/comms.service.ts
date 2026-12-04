import { parseDateOnlyUtc } from "../../helpers/date.helper.js";
import { PaginationHelper } from "../../helpers/pagination.helper.js";
import type { AuthenticatedUser } from "../../types/express.d.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { ProjectService } from "../project/project.service.js";
import { StoredFileService } from "../upload/stored-file.service.js";
import { StoredFileRepository } from "../upload/stored-file.repository.js";
import { StoragePurpose, StorageTargetType } from "@prisma/client";
import {
  assertCommsMutationAccess,
  assertCommsProjectMutable,
  assertCommsRoleAccess,
  formatCommsEntry,
} from "./comms.helper.js";
import { CommsRepository } from "./comms.repository.js";
import type {
  CommsEntryItem,
  CommsFindFilter,
  CreateCommsDTO,
  ListCommsQuery,
  PaginatedCommsResult,
  UpdateCommsDTO,
} from "./comms.type.js";

const COMMS_DEFAULT_PAGE = 1;
const COMMS_DEFAULT_PAGE_SIZE = 20;

export class CommsService {
  /** Mengambil daftar catatan Comms utuh tanpa pagination (kompatibel /field/*). */
  static async listEntries(
    actor: AuthenticatedUser,
    projectId: string,
    query: ListCommsQuery,
  ): Promise<CommsEntryItem[]> {
    await CommsService.assertListAccess(actor, projectId);
    const records = await CommsRepository.findManyByProject(CommsService.buildFindFilter(projectId, query));
    return records.map(formatCommsEntry);
  }

  /** Mengambil daftar catatan Comms berpaginasi saat page/pageSize dikirim (CR-01 Office). */
  static async listEntriesPaginated(
    actor: AuthenticatedUser,
    projectId: string,
    query: ListCommsQuery,
  ): Promise<PaginatedCommsResult> {
    await CommsService.assertListAccess(actor, projectId);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(
      query.page ?? COMMS_DEFAULT_PAGE,
      query.pageSize ?? COMMS_DEFAULT_PAGE_SIZE,
    );
    const [records, totalItems] = await CommsRepository.findPaginatedByProject({
      ...CommsService.buildFindFilter(projectId, query),
      skip,
      take,
    });
    return {
      items: records.map(formatCommsEntry),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
    };
  }

  private static async assertListAccess(actor: AuthenticatedUser, projectId: string): Promise<void> {
    assertCommsRoleAccess(actor);
    await ProjectService.assertCanAccessProject(
      actor,
      projectId,
      "Anda hanya dapat mengakses Comms pada project yang ditugaskan kepada Anda.",
    );
  }

  private static buildFindFilter(projectId: string, query: ListCommsQuery): CommsFindFilter {
    return {
      projectId,
      dateFrom: query.dateFrom ? parseDateOnlyUtc(query.dateFrom) : undefined,
      dateTo: query.dateTo ? parseDateOnlyUtc(query.dateTo) : undefined,
      direction: query.direction,
      search: query.search,
      hasAttachment: query.hasAttachment,
      sortOrder: query.sortOrder,
    };
  }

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

  /** Memperbarui catatan Comms hanya oleh OWNER atau ADMIN. */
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
    await ProjectService.assertCanAccessProject(
      actor,
      existing.projectId,
      "Anda hanya dapat mengubah Comms pada project yang ditugaskan kepada Anda.",
    );
    assertCommsProjectMutable(existing.project);
    if (dto.attachment?.storedFileId && dto.attachment.storedFileId !== existing.attachmentStoredFileId) {
      await CommsService.assertAttachment(existing.projectId, dto.attachment.storedFileId, actor.id);
    }

    const updated = await CommsRepository.update(commsId, {
      ...(dto.entryDate && { entryDate: parseDateOnlyUtc(dto.entryDate) }),
      ...(dto.direction && { direction: dto.direction }),
      ...(dto.subject && { subject: dto.subject }),
      ...(dto.note !== undefined && { note: dto.note }),
      ...(dto.attachment !== undefined && {
        attachmentStoredFileId: dto.attachment?.storedFileId ?? null,
      }),
      updatedBy: { connect: { id: actor.id } },
    });
    if (dto.attachment !== undefined && existing.attachmentStoredFileId &&
      existing.attachmentStoredFileId !== (dto.attachment?.storedFileId ?? null)) {
      await StoredFileRepository.markDeletePending(existing.attachmentStoredFileId);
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
