import { PaginationHelper } from "../../../core/http/pagination.helper.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { AgentOwnerNoteRepository } from "./agent-owner-note.repository.js";
import { assertOwnerOnlyAccess, formatAgentOwnerNote } from "./agent-payment.helper.js";
import { AgentPaymentRepository } from "./agent-payment.repository.js";
import type { AgentGlobalSummary, AgentListItem, AgentOwnerNoteItem, CreateAgentDTO, ListAgentNotesQuery, ListAgentsQuery, UpdateAgentDTO, UpsertAgentNoteDTO } from "./agent-payment.type.js";

export class AgentPaymentService {
  /** Mengambil daftar Agent berpaginasi beserta ringkasan global SQL aggregate (OWNER only). */
  static async listAgents(
    actor: AuthenticatedUser,
    query: ListAgentsQuery,
  ): Promise<{ items: AgentListItem[]; meta: ReturnType<typeof PaginationHelper.buildMeta>; summary: AgentGlobalSummary }> {
    assertOwnerOnlyAccess(actor);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const { items, totalItems, summary } = await AgentPaymentRepository.findAgentsPaginated({
      search: query.search,
      status: query.status,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      skip,
      take,
    });
    return {
      items,
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
      summary,
    };
  }

  static async getAgentById(actor: AuthenticatedUser, agentId: string): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", "Data Agent tidak ditemukan.");
    return agent;
  }

  static async createAgent(actor: AuthenticatedUser, dto: CreateAgentDTO): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor);
    return AgentPaymentRepository.createAgentWithContract({
      name: dto.name,
      phone: dto.phone,
      contractAmount: dto.contractAmount,
      createdById: actor.id,
    });
  }

  static async updateAgent(
    actor: AuthenticatedUser,
    agentId: string,
    dto: UpdateAgentDTO,
  ): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor);
    return AgentPaymentRepository.updateAgentWithLock(agentId, {
      name: dto.name,
      phone: dto.phone,
      contractAmount: dto.contractAmount,
    });
  }

  /** Mengambil catatan pribadi khusus milik Owner yang sedang login (anti-IDOR per ownerId). */
  static async listOwnerNotes(actor: AuthenticatedUser, agentId: string, query: ListAgentNotesQuery) {
    assertOwnerOnlyAccess(actor);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", "Data Agent tidak ditemukan.");
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const [rows, totalItems] = await AgentOwnerNoteRepository.findPaginated(actor.id, agentId, skip, take);
    return {
      items: rows.map(formatAgentOwnerNote),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
    };
  }

  static async createOwnerNote(
    actor: AuthenticatedUser,
    agentId: string,
    dto: UpsertAgentNoteDTO,
  ): Promise<AgentOwnerNoteItem> {
    assertOwnerOnlyAccess(actor);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", "Data Agent tidak ditemukan.");
    const created = await AgentOwnerNoteRepository.create(actor.id, agentId, dto.content);
    return formatAgentOwnerNote(created);
  }

  static async updateOwnerNote(
    actor: AuthenticatedUser,
    agentId: string,
    noteId: string,
    dto: UpsertAgentNoteDTO,
  ): Promise<AgentOwnerNoteItem> {
    assertOwnerOnlyAccess(actor);
    const updated = await AgentOwnerNoteRepository.updateOwned(actor.id, agentId, noteId, dto.content);
    if (!updated) throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan pribadi tidak ditemukan.");
    return formatAgentOwnerNote(updated);
  }

  static async deleteOwnerNote(actor: AuthenticatedUser, agentId: string, noteId: string): Promise<void> {
    assertOwnerOnlyAccess(actor);
    const deleted = await AgentOwnerNoteRepository.deleteOwned(actor.id, agentId, noteId);
    if (!deleted) throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan pribadi tidak ditemukan.");
  }
}
