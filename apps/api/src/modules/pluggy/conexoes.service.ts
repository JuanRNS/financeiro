import { BadGatewayException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { MEU_PLUGGY_CONNECTOR_ID } from "@financeiro/shared";
import type { ConexaoPluggy, ConexaoPluggyDados, ConexoesPluggy, TokenPluggy } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { identificarInstituicao, todosItensConfigurados } from "./itens-configurados";
import { clientePluggyConfigurado, PluggyClient, PluggyErro } from "./pluggy.client";
import type { PluggyItem } from "./pluggy.tipos";

function clienteObrigatorio(): PluggyClient {
  const cliente = clientePluggyConfigurado();
  if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
  return cliente;
}

function resumir(item: PluggyItem, instituicao: string | null, ativa = true): ConexaoPluggy {
  return {
    itemId: item.id,
    instituicao: instituicao ?? item.connector?.name ?? "Meu Pluggy",
    status: item.status,
    consentimentoAte: item.consentExpiresAt ?? null,
    ativa,
  };
}

async function nomeDaConexao(cliente: PluggyClient, itemId: string): Promise<string | null> {
  try {
    return identificarInstituicao(await cliente.contas(itemId)) ?? null;
  } catch (erro) {
    // A conexão pode existir antes de as contas ficarem disponíveis.
    if (erro instanceof PluggyErro) return null;
    throw erro;
  }
}

@Injectable()
export class ConexoesService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<ConexoesPluggy> {
    const cliente = clientePluggyConfigurado();
    const userId = await usuarioAtualId(this.prisma);
    const itens = await todosItensConfigurados(this.prisma, userId);
    const conexoes: ConexaoPluggy[] = [];

    for (const [itemId, { instituicao, ativa, createdAt }] of itens) {
      const criadaEm = createdAt?.toISOString() ?? null;
      try {
        if (ativa && cliente) {
          const item = await cliente.item(itemId);
          conexoes.push({ ...resumir(item, instituicao ?? await nomeDaConexao(cliente, itemId)), criadaEm });
          continue;
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
      }
      conexoes.push({ itemId, instituicao: instituicao ?? "Meu Pluggy", ativa, criadaEm, status: "INDISPONIVEL", consentimentoAte: null });
    }

    return { configurada: cliente !== null, conexoes };
  }

  async alterarEstado(id: string, ativa: boolean) {
    const userId = await usuarioAtualId(this.prisma);
    const itemId = id.toLowerCase();
    const conexao = (await todosItensConfigurados(this.prisma, userId)).get(itemId);
    if (!conexao) throw new NotFoundException("conexão Pluggy não encontrada");
    if (conexao.ativa === ativa) return { ativa };

    const cliente = !ativa && !conexao.instituicao ? clientePluggyConfigurado() : null;
    const nome = cliente ? await nomeDaConexao(cliente, itemId) : null;
    await this.prisma.pluggyConnection.upsert({
      where: { userId_itemId: { userId, itemId } },
      create: { userId, itemId, instituicao: conexao.instituicao ?? nome, ativa },
      update: { ativa },
    });
    if (nome) {
      await this.prisma.pluggyConnection.updateMany({ where: { userId, itemId, instituicao: null }, data: { instituicao: nome } });
    }
    return { ativa };
  }

  async token(): Promise<TokenPluggy> {
    const cliente = clienteObrigatorio();
    const userId = await usuarioAtualId(this.prisma);
    const oauthRedirectUri = process.env.PLUGGY_OAUTH_REDIRECT_URI?.trim();
    try {
      const accessToken = await cliente.criarConnectToken({
        clientUserId: userId,
        ...(oauthRedirectUri && { oauthRedirectUri }),
      });
      return { accessToken };
    } catch (erro) {
      if (erro instanceof PluggyErro) throw new BadGatewayException("a Pluggy não emitiu o token de conexão");
      throw erro;
    }
  }

  async salvar(dados: ConexaoPluggyDados): Promise<ConexaoPluggy> {
    const cliente = clienteObrigatorio();
    const userId = await usuarioAtualId(this.prisma);
    const itemId = dados.itemId.toLowerCase();
    let item: PluggyItem;
    try {
      if (dados.connectToken) {
        const itemDoToken = await cliente.itemDoToken(itemId, dados.connectToken);
        if (itemDoToken.id !== itemId) throw new BadRequestException("o item não pertence a esta conexão");
      }
      item = await cliente.item(itemId);
    } catch (erro) {
      if (!(erro instanceof PluggyErro)) throw erro;
      if (erro.status === 401 || erro.status === 403 || erro.status === 404) {
        throw new BadRequestException("Item ID indisponível para esta aplicação ou token expirado");
      }
      throw new BadGatewayException("não foi possível validar o Item ID na Pluggy");
    }

    if (item.id !== itemId || item.connector?.id !== MEU_PLUGGY_CONNECTOR_ID) {
      throw new BadRequestException("selecione uma conexão do Meu Pluggy");
    }

    const identificada = await nomeDaConexao(cliente, itemId);
    if (identificada) {
      const itens = await todosItensConfigurados(this.prisma, userId);
      for (const [idExistente, { instituicao: nome, ativa }] of itens) {
        if (itens.get(itemId)?.ativa === false || !ativa || idExistente === itemId || (nome && nome !== identificada)) continue;
        try {
          const existente = await cliente.item(idExistente);
          if (existente.status === "UPDATED" && (nome ?? await nomeDaConexao(cliente, idExistente)) === identificada) {
            return resumir(existente, identificada);
          }
        } catch (erro) {
          if (!(erro instanceof PluggyErro)) throw erro;
        }
      }
    }

    const instituicao = dados.instituicao ?? identificada;
    const registro = await this.prisma.pluggyConnection.upsert({
      where: { userId_itemId: { userId, itemId } },
      create: { userId, itemId, instituicao },
      update: instituicao === null ? { itemId } : { instituicao },
    });
    return resumir(item, registro.instituicao, registro.ativa);
  }
}
