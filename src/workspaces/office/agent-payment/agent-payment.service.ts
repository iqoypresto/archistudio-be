import { PayeeType } from "@prisma/client";
import { PaginationHelper } from "../../../core/http/pagination.helper.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { AgentOwnerNoteRepository } from "./agent-owner-note.repository.js";
import { assertOwnerOnlyAccess, formatAgentOwnerNote, getPayeeNotFoundMessage } from "./agent-payment.helper.js";
import { AgentPaymentRepository } from "./agent-payment.repository.js";
import type {
  AgentGlobalSummary,
  AgentListItem,
  AgentOwnerNoteItem,
  CreateContractPayeeDTO,
  ListAgentNotesQuery,
  ListAgentsQuery,
  UpdateContractPayeeDTO,
  UpsertAgentNoteDTO,
} from "./agent-payment.type.js";

export class AgentPaymentService {
  /** Mengambil daftar penerima kontrak berpaginasi beserta ringkasan global SQL aggregate (OWNER only). */
  static async listAgents(
    actor: AuthenticatedUser,
    query: ListAgentsQuery,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<{ items: AgentListItem[]; meta: ReturnType<typeof PaginationHelper.buildMeta>; summary: AgentGlobalSummary }> {
    assertOwnerOnlyAccess(actor, payeeType);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const { items, totalItems, summary } = await AgentPaymentRepository.findAgentsPaginated({
      search: query.search,
      status: query.status,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      skip,
      take,
      payeeType,
    });
    return {
      items,
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
      summary,
    };
  }

  static async getAgentById(
    actor: AuthenticatedUser,
    agentId: string,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor, payeeType);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
    return agent;
  }

  static async createAgent(
    actor: AuthenticatedUser,
    dto: CreateContractPayeeDTO,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor, payeeType);
    return AgentPaymentRepository.createAgentWithContract({
      name: dto.name,
      phone: dto.phone,
      contractAmount: dto.contractAmount,
      createdById: actor.id,
      payeeType,
    });
  }

  static async updateAgent(
    actor: AuthenticatedUser,
    agentId: string,
    dto: UpdateContractPayeeDTO,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentListItem> {
    assertOwnerOnlyAccess(actor, payeeType);
    return AgentPaymentRepository.updateAgentWithLock(
      agentId,
      {
        name: dto.name,
        phone: dto.phone,
        contractAmount: dto.contractAmount,
      },
      payeeType,
    );
  }

  /** Mengambil catatan pribadi khusus milik Owner yang sedang login (anti-IDOR per ownerId). */
  static async listOwnerNotes(
    actor: AuthenticatedUser,
    agentId: string,
    query: ListAgentNotesQuery,
    payeeType: PayeeType = PayeeType.AGENT,
  ) {
    assertOwnerOnlyAccess(actor, payeeType);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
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
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentOwnerNoteItem> {
    assertOwnerOnlyAccess(actor, payeeType);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
    const created = await AgentOwnerNoteRepository.create(actor.id, agentId, dto.content);
    return formatAgentOwnerNote(created);
  }

  static async updateOwnerNote(
    actor: AuthenticatedUser,
    agentId: string,
    noteId: string,
    dto: UpsertAgentNoteDTO,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentOwnerNoteItem> {
    assertOwnerOnlyAccess(actor, payeeType);
    if (payeeType !== PayeeType.AGENT) {
      const payee = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
      if (!payee) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
    }
    const updated = await AgentOwnerNoteRepository.updateOwned(actor.id, agentId, noteId, dto.content);
    if (!updated) throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan pribadi tidak ditemukan.");
    return formatAgentOwnerNote(updated);
  }

  static async deleteOwnerNote(
    actor: AuthenticatedUser,
    agentId: string,
    noteId: string,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<void> {
    assertOwnerOnlyAccess(actor, payeeType);
    if (payeeType !== PayeeType.AGENT) {
      const payee = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
      if (!payee) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
    }
    const deleted = await AgentOwnerNoteRepository.deleteOwned(actor.id, agentId, noteId);
    if (!deleted) throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan pribadi tidak ditemukan.");
  }
}
