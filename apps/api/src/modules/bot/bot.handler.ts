import { HttpException, Injectable, Logger } from "@nestjs/common";
import type { InterpretacaoBot } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { CommandsService } from "./commands.service";
import { ConfirmacaoService } from "./confirmacao.service";
import { DraftsService } from "./drafts.service";
import { IaIndisponivelError, InterpreterService } from "./interpreter.service";
import { ROTULOS_DOS_BOTOES, TEXTOS } from "./messages";
import { resolver, resumir } from "./rascunho";
import { completarSemIa } from "./resposta-direta";
import type { CategoriaDoBot, ContaDoBot, Resolucao } from "./rascunho";
import { ACOES } from "./tipos";
import { aplicarTravas } from "./travas";
import type { Acao, PortaDoBot, Resposta, Resultado } from "./tipos";

/** Conversa do bot sem dependência do Telegram: texto → rascunho → botões → gravação pelos serviços da API. */
@Injectable()
export class BotHandler implements PortaDoBot {
  private readonly logger = new Logger(BotHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly relogio: Relogio,
    private readonly interpretador: InterpreterService,
    private readonly rascunhos: DraftsService,
    private readonly confirmacao: ConfirmacaoService,
    private readonly comandos: CommandsService,
  ) {}

  async processarTexto(chatId: string, texto: string): Promise<Resposta> {
    if (!this.interpretador.disponivel) return { texto: TEXTOS.interpretacaoIndisponivel };
    const userId = await usuarioAtualId(this.prisma);
    const { contas, categorias } = await this.cadastro(userId);
    const emRefino = await this.rascunhos.emRefino(userId, chatId);
    const hoje = this.relogio.hoje();
    let interpretacao = emRefino?.extras.etapa === "incompleto" ? completarSemIa(texto, emRefino.interpretacao, contas) : null;
    if (!interpretacao) {
      let daIa: InterpretacaoBot | null;
      try {
        daIa = await this.interpretador.interpretar(texto, {
          contas: contas.map((c) => `${c.nome} (${c.tipo})`),
          categorias: categorias.map((c) => `${c.nome} (${c.tipo})`),
          hoje,
          ...(emRefino && { rascunhoAnterior: emRefino.interpretacao }),
        });
      } catch (erro: unknown) {
        if (erro instanceof IaIndisponivelError) return { texto: TEXTOS.iaForaDoAr };
        throw erro;
      }
      if (!daIa) return { texto: TEXTOS.naoEntendi };
      interpretacao = aplicarTravas(texto, daIa, contas, emRefino ? { interpretacao: emRefino.interpretacao, texto: emRefino.mensagem } : undefined);
    }
    const resolucao = resolver(interpretacao, contas, categorias, hoje);
    // O refino acumula as mensagens: as travas do próximo refino checam o que veio igual contra todas elas.
    const id = await this.rascunhos.novo(userId, chatId, emRefino ? `${emRefino.mensagem} ${texto}` : texto, interpretacao, resolucao.completo ? "completo" : "incompleto");
    return this.apresentar(id, resolucao);
  }

  async processarBotao(chatId: string, acao: Acao, botMessageId: string): Promise<Resposta> {
    const userId = await usuarioAtualId(this.prisma);
    const rascunho = await this.rascunhos.buscar(userId, chatId, botMessageId);
    if (!rascunho) return { texto: TEXTOS.rascunhoNaoEncontrado };
    if (rascunho.status !== "aguardando") return { texto: TEXTOS.jaTratado };
    if (acao === ACOES.editar) return { texto: (await this.rascunhos.marcarEditando(rascunho)) ? TEXTOS.meDigaOQueCorrigir : TEXTOS.jaTratado };
    if (acao === ACOES.cancelar) {
      const descartado = await this.rascunhos.transitar(rascunho.id, "aguardando", "descartada");
      return { texto: descartado ? TEXTOS.cancelado : TEXTOS.jaTratado };
    }
    // O cadastro pode ter mudado desde o resumo: resolve de novo antes de gravar.
    const { contas, categorias } = await this.cadastro(userId);
    const resolucao = resolver(rascunho.interpretacao, contas, categorias, this.relogio.hoje());
    if (!resolucao.completo) return { texto: resolucao.pergunta };
    // Reservar antes de gravar impede que dois cliques em Confirmar criem dois lançamentos.
    if (!(await this.rascunhos.transitar(rascunho.id, "aguardando", "confirmada"))) return { texto: TEXTOS.jaTratado };
    let resultado: Resultado;
    try {
      resultado = await this.confirmacao.criar(resolucao.rascunho);
    } catch (erro: unknown) {
      await this.devolverAoAguardando(rascunho.id);
      if (erro instanceof HttpException) return { texto: `Não foi possível registrar: ${erro.message}` };
      this.logger.error(`rascunho ${rascunho.id}: falha inesperada ao registrar`, erro instanceof Error ? erro.stack : String(erro));
      return { texto: TEXTOS.naoConsegui };
    }
    // Os serviços não aceitam a transação de fora: se esta gravação falhar, o log permite ligar o rascunho ao que foi criado.
    try {
      await this.rascunhos.registrarResultado(rascunho, resultado);
    } catch (erro: unknown) {
      this.logger.error(
        `rascunho ${rascunho.id} confirmado sem resultado gravado: ${resultado.tipo} ${resultado.id} foi criado`,
        erro instanceof Error ? erro.stack : String(erro),
      );
    }
    return { texto: `Lançamento registrado.\n${resumir(resolucao.rascunho)}` };
  }

  async processarComando(chatId: string, comando: string): Promise<Resposta> {
    switch (comando) {
      case "resumo":
        return { texto: await this.comandos.resumo() };
      case "fatura":
        return { texto: await this.comandos.faturas() };
      case "recorrentes":
        return { texto: await this.comandos.recorrentes() };
      case "desfazer":
        return this.desfazer(chatId);
      case "start":
      case "ajuda":
        return { texto: TEXTOS.ajuda };
      default:
        return { texto: `Comando desconhecido.\n\n${TEXTOS.ajuda}` };
    }
  }

  /** Falha ao devolver o rascunho não pode esconder o erro original: só vai ao log. */
  private async devolverAoAguardando(id: string): Promise<void> {
    try {
      await this.rascunhos.transitar(id, "confirmada", "aguardando");
    } catch (erro: unknown) {
      this.logger.error(`rascunho ${id}: não voltou a aguardando`, erro instanceof Error ? erro.stack : String(erro));
    }
  }

  private async desfazer(chatId: string): Promise<Resposta> {
    const userId = await usuarioAtualId(this.prisma);
    const rascunho = await this.rascunhos.ultimoDesfazivel(userId, chatId);
    if (!rascunho) return { texto: TEXTOS.nadaParaDesfazer };
    try {
      await this.confirmacao.desfazer(rascunho.resultado);
    } catch (erro: unknown) {
      if (!(erro instanceof HttpException)) throw erro;
      await this.rascunhos.marcarDesfazerFalhou(rascunho);
      return { texto: `Não foi possível desfazer "${rascunho.interpretacao.descricao}": ${erro.message}` };
    }
    await this.rascunhos.marcarDesfeito(rascunho);
    return { texto: `Desfeito: ${rascunho.interpretacao.descricao}.` };
  }

  private apresentar(id: string, resolucao: Resolucao): Resposta {
    if (!resolucao.completo) return { texto: resolucao.pergunta };
    return {
      texto: resumir(resolucao.rascunho),
      botoes: [
        { rotulo: ROTULOS_DOS_BOTOES.confirmar, dados: `${ACOES.confirmar}:${id}` },
        { rotulo: ROTULOS_DOS_BOTOES.editar, dados: `${ACOES.editar}:${id}` },
        { rotulo: ROTULOS_DOS_BOTOES.cancelar, dados: `${ACOES.cancelar}:${id}` },
      ],
    };
  }

  /** Só contas ativas; o bot nunca cadastra conta nem categoria. */
  private async cadastro(userId: string): Promise<{ contas: ContaDoBot[]; categorias: CategoriaDoBot[] }> {
    const [contas, categorias] = await Promise.all([
      this.prisma.account.findMany({ where: { userId, ativo: true }, select: { id: true, nome: true, tipo: true }, orderBy: { nome: "asc" } }),
      this.prisma.category.findMany({ where: { userId }, select: { id: true, nome: true, tipo: true }, orderBy: { nome: "asc" } }),
    ]);
    return { contas, categorias };
  }
}
