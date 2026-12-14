import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { MEU_PLUGGY_CONNECTOR_ID } from "@financeiro/shared";
import type { ConexaoPluggy, ConexaoPluggyDados, ConexoesPluggy, TokenPluggy } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { identificarInstituicao, itensConfigurados } from "./itens-configurados";
import { PluggyClient, PluggyErro } from "./pluggy.client";
import type { PluggyItem } from "./pluggy.tipos";

function clienteConfigurado(): PluggyClient | null {
  const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? new PluggyClient({ clientId, clientSecret }) : null;
}

function clienteObrigatorio(): PluggyClient {
  const cliente = clienteConfigurado();
  if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
  return cliente;
}

function resumir(item: PluggyItem, instituicao: string | null): ConexaoPluggy {
  return {
    itemId: item.id,
    instituicao: instituicao ?? item.connector?.name ?? "Meu Pluggy",
    status: item.status,
    consentimentoAte: item.consentExpiresAt ?? null,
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
    const cliente = clienteConfigurado();
    const userId = await usuarioAtualId(this.prisma);
    const itens = await itensConfigurados(this.prisma, userId);
    const conexoes: ConexaoPluggy[] = [];

    for (const [itemId, nome] of itens) {
      try {
        if (cliente) {
          const item = await cliente.item(itemId);
          conexoes.push(resumir(item, nome ?? await nomeDaConexao(cliente, itemId)));
          continue;
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
      }
      conexoes.push({ itemId, instituicao: nome ?? "Meu Pluggy", status: "INDISPONIVEL", consentimentoAte: null });
    }

    return { configurada: cliente !== null, conexoes };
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
      const itens = await itensConfigurados(this.prisma, userId);
      for (const [idExistente, nome] of itens) {
        if (idExistente === itemId || (nome && nome !== identificada)) continue;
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
    return resumir(item, registro.instituicao);
  }
}
