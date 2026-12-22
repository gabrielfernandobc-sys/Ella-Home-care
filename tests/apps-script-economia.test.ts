/** Valor pago × valor cheio, e tabela "Valores padrão" → economia, lucro e previsão. Tudo fictício. */
import { describe, expect, it } from "vitest";
import { montarXmlNfe, NOTAS } from "@/lib/exemplos/ficticios";
import { ambiente, configurar } from "./simulador-apps-script";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- funções do Apps Script sem tipos
type Ctx = Record<string, (...a: any[]) => any>;
type Pend = {
  id: string; arquivoId: string; cor: string; valor: string; duplicata: string | null;
  previsto: { economia: number | null; lucro: number | null } | null;
  valores: Record<string, number | string | null>; problemas: { nivel: string; campo: string; msg: string }[];
};
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const enviar = (ctx: Ctx, xml: string, nome = "nota.xml") => ctx.ceProcessar({ nome, mime: "text/xml", base64: b64(xml) });
const BASE = { ...NOTAS[0], frete: 0, itens: [
  { descricao: "LUVA M", ncm: "40151900", unidade: "CX", quantidade: 3, unitario: 40 },
  { descricao: "GAZE", ncm: "30059090", unidade: "PCT", quantidade: 10, unitario: 2 },
] };
/** Nota de R$ 140,00 com R$ 20,00 de desconto na luva (ou só no total, sem separar por item). */
const comDesconto = (porItem = true) => {
  const xml = montarXmlNfe({ ...BASE, desconto: 20 });
  return porItem ? xml.replace("<vProd>120.00</vProd>", "<vProd>120.00</vProd><vDesc>20.00</vDesc>") : xml;
};
const foto = (ctx: Ctx, nome = "foto.jpg") => ctx.ceProcessar({ nome, mime: "image/jpeg", base64: b64(nome) });

describe("Valor pago ou valor cheio", () => {
  it("começa pelo valor pago; trocar para o cheio e voltar não perde nada", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    enviar(ctx, comDesconto());
    const p: Pend[] = ctx.cePendentes();
    expect(p.map((x) => x.cor)).toEqual(["verde", "verde"]);
    expect(p[0].valores).toMatchObject({ total_item: 100, unitario: 33.333333, desconto: 20, total_nota: 120, desconto_nota: 20 });
    expect(p[1].valores).toMatchObject({ total_item: 20, unitario: 2, total_nota: 120 });

    const cheio: Pend[] = ctx.ceEscolherValor(p[0].arquivoId, "cheio");
    expect(cheio.map((x) => [x.valor, x.cor])).toEqual([["cheio", "verde"], ["cheio", "verde"]]);
    expect(cheio[0].valores).toMatchObject({ total_item: 120, unitario: 40, total_nota: 140 });
    expect(ctx.ceEscolherValor(p[0].arquivoId, "cheio")[0].valores.total_nota).toBe(140); // repetir não soma de novo

    const volta: Pend[] = ctx.ceEscolherValor(p[0].arquivoId, "pago");
    expect(volta.map((x) => x.valores)).toEqual(p.map((x) => x.valores));
    expect(() => ctx.ceEscolherValor(p[0].arquivoId, "outro")).toThrow();
  });

  it("lança o valor cheio na planilha e reconhece a mesma nota sem o desconto como repetida", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    enviar(ctx, comDesconto());
    ctx.ceEscolherValor(ctx.cePendentes()[0].arquivoId, "cheio");
    ctx.ceAprovarVerdes();
    expect(ctx.ceLancar().lancadas).toBe(2);
    expect(compras.dados[2].slice(5, 8)).toEqual([3, 40, 120]);
    enviar(ctx, comDesconto() + "\n", "copia.xml");
    expect(ctx.cePendentes()[0].cor).toBe("vermelho");
    expect(ctx.ceDesfazer().removidas).toBe(2);
  });

  it("sem chave nem número, a nota lançada pelo cheio ainda é reconhecida pelo total pago", () => {
    const { ctx } = ambiente();
    const c = ctx.ceLerCabecalho("Compras", "item");
    ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento: c.proposta, colunasFormula: c.colunasFormula });
    const base = { data: "2026-11-10", fornecedor: "Loja Exemplo", total_nota: 140 };
    const chaves = ctx.ceChavesDaNota(base, 20, "cheio");
    expect(chaves.some((k: string) => ctx.ceChavesDocumento({ ...base, total_nota: 120 }).includes(k))).toBe(true);
  });

  it("nos Ajustes dá para começar sempre pelo valor cheio", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    expect(ctx.ceSalvarAutomacao({ valorCheio: true }).valorCheio).toBe(true);
    enviar(ctx, comDesconto());
    expect(ctx.cePendentes()[0]).toMatchObject({ valor: "cheio", cor: "verde", valores: { total_item: 120, unitario: 40, total_nota: 140 } });
  });

  it("desconto só no total: avisa e não divide sozinho; no valor cheio o aviso some", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    enviar(ctx, comDesconto(false));
    let p: Pend[] = ctx.cePendentes();
    expect(p[0].cor).toBe("amarelo");
    expect(p[0].problemas.map((x) => x.msg).join()).toMatch(/não veio separado por item/);
    expect(p[0].valores.total_item).toBe(120);
    expect(ctx.ceEscolherValor(p[0].arquivoId, "cheio").map((x: Pend) => x.cor)).toEqual(["verde", "verde"]);
    ctx.ceEscolherValor(p[0].arquivoId, "pago");
    p = ctx.ceEditar(p[0].id, "desconto", "20");
    expect(p.map((x) => x.cor)).toEqual(["verde", "verde"]);
    expect(p[0].valores).toMatchObject({ total_item: 100, total_nota: 120 });
  });

  it("desconto maior que o item ou mal digitado é recusado e nada muda", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    enviar(ctx, comDesconto());
    const antes = ctx.cePendentes();
    expect(() => ctx.ceEditar(antes[0].id, "desconto", "500")).toThrow(/maior que o valor/);
    expect(() => ctx.ceEditar(antes[0].id, "desconto_nota", "dez")).toThrow(/não é um valor/);
    expect(() => ctx.ceEditar(antes[0].id, "total_cheio", "1")).toThrow(/não pode ser mudado/);
    expect(ctx.cePendentes()).toEqual(antes);
  });

  it("foto: o desconto só é usado quando a conta fecha", () => {
    const certo = ambiente("Loja Exemplo Ltda\nEmissão 10/11/2026\nLuva M 2 CX 50,00 100,00\nDesconto R$ 10,00\nTotal R$ 90,00");
    configurar(certo.ctx);
    foto(certo.ctx);
    expect(certo.ctx.cePendentes()[0].valores).toMatchObject({ desconto_nota: 10, desconto: 10, total_item: 90, unitario: 45, total_nota: 90 });
    expect(certo.ctx.ceEscolherValor(certo.ctx.cePendentes()[0].arquivoId, "cheio")[0].valores).toMatchObject({ total_item: 100, unitario: 50, total_nota: 100 });

    const errado = ambiente("Loja Exemplo Ltda\nEmissão 10/11/2026\nLuva M 2 CX 50,00 100,00\nDesconto R$ 15,00\nTotal R$ 90,00");
    configurar(errado.ctx);
    foto(errado.ctx);
    let p: Pend[] = errado.ctx.cePendentes();
    expect(p[0].valores).toMatchObject({ desconto_nota: null, desconto: null, total_item: 100, total_nota: 90 });
    expect(p[0].problemas.some((x) => x.campo === "desconto_nota" && /não fechou/.test(x.msg))).toBe(true);
    p = errado.ctx.ceEditar(p[0].id, "desconto_nota", "10");
    expect(p[0].valores).toMatchObject({ desconto_nota: 10, desconto: 10, total_item: 90, total_nota: 90 });
    expect(p[0].problemas.some((x) => x.campo === "desconto_nota")).toBe(false);
  });

  it("DANFE: o desconto na linha de baixo do título também vale; porcentagem não é valor", () => {
    const { ctx } = ambiente();
    const t = "Luva M 2 CX 50,00 100,00\nGaze 10 PCT 2,00 20,00\nVALOR DO FRETE DESCONTO OUTRAS\n0,00 12,00 0,00\nVALOR TOTAL DA NOTA\n108,00";
    expect(ctx.ceLerTexto(t).desconto).toBe(12);
    expect(ctx.ceLerTexto("Luva M 2 CX 50,00 100,00\nDesconto 10,00%\nTotal R$ 90,00")).toMatchObject({ desconto: 0, avisos: [] });
  });

  it("planilha com uma linha por nota: cheio e pago mudam o total", () => {
    const { ctx } = ambiente();
    const c = ctx.ceLerCabecalho("Compras", "nota");
    ctx.ceSalvarConfig({ aba: "Compras", granularidade: "nota", linhaCabecalho: c.linhaCabecalho, mapeamento: c.proposta, colunasFormula: c.colunasFormula });
    enviar(ctx, comDesconto());
    const p: Pend = ctx.cePendentes()[0];
    expect(p.valores).toMatchObject({ total_item: 120, total_nota: 120 });
    expect(ctx.ceEscolherValor(p.arquivoId, "cheio")[0].valores).toMatchObject({ total_item: 140, total_nota: 140 });
    expect(ctx.ceEditar(p.id, "desconto_nota", "30")[0].valores).toMatchObject({ total_item: 150, total_nota: 150 });
    expect(ctx.ceEscolherValor(p.arquivoId, "pago")[0].valores).toMatchObject({ total_item: 120, total_nota: 120 });
  });

  it("colunas Desconto e Valor cheio: sugeridas pelo nome e preenchidas sem adivinhar", () => {
    const { ctx, compras } = ambiente();
    expect(ctx.ceProporMapeamento(["Data", "Produto", "Valor sem desconto", "Desconto", "Valor com desconto"], "item", [])).toEqual(["data", "descricao", "total_cheio", "desconto", "total_item"]);
    compras.getRange(1, 10, 1, 2).setValues([["Desconto", "Valor cheio"]]);
    configurar(ctx);
    enviar(ctx, comDesconto());
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    expect(compras.dados[2].slice(7, 11)).toEqual([100, expect.any(String), 20, 120]);
    expect(ctx.ceTotalCheio({ total_item: 100, desconto: null }, "pago")).toBeNull();
  });
});

describe("Valores padrão, economia e lucro", () => {
  const comprar = (compras: ReturnType<typeof ambiente>["compras"], linhas: [number, number, string, number, number][]) => {
    compras.insertRowsAfter(2, linhas.length);
    linhas.forEach(([m, d, nome, q, u], i) => compras.getRange(3 + i, 1, 1, 8).setValues([[new Date(2026, m - 1, d), "Loja A", "", "'" + (i + 10), nome, q, u, q * u]]));
  };

  it("a aba só nasce ao salvar; muda só o produto escolhido e nunca a aba de compras", () => {
    const { ctx, compras, abas } = ambiente();
    comprar(compras, [[11, 3, "Luva M", 2, 40]]);
    configurar(ctx);
    const antes = JSON.stringify(compras.dados);
    expect(ctx.ceValoresPadrao().itens.map((p: { produto: string }) => p.produto)).toEqual(["Luva M", "Item antigo"]);
    expect(ctx.ceEconomiaDoMes("2026-11")).toMatchObject({ vazia: true });
    expect(abas.some((a) => a.nome === "Valores padrão")).toBe(false);

    ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "45,50", venda: "" });
    ctx.ceSalvarPadrao({ produto: "=1+1", unidade: "", padrao: "3", venda: "" });
    ctx.ceSalvarPadrao({ produto: "LUVA  m", unidade: "", padrao: "46", venda: "60" });
    const tab = abas.find((a) => a.nome === "Valores padrão")!;
    expect(tab.oculta).toBe(false);
    expect(tab.dados).toEqual([["Produto", "Unidade", "Valor padrão", "Preço de venda"], ["Luva M", "", 46, 60], ["'=1+1", "", 3, ""]]);
    expect(ctx.ceEstado().abas).toEqual(["Compras"]);
    expect(() => ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "abc", venda: "" })).toThrow(/não é um valor/);
    tab.formulas[1][2] = "=A1";
    expect(() => ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "50", venda: "60" })).toThrow(/fórmula/);
    expect(JSON.stringify(compras.dados)).toBe(antes);
  });

  it("completar usa o último preço pago só para quem não está na tabela", () => {
    const { ctx, compras } = ambiente();
    comprar(compras, [[10, 3, "Luva M", 2, 40], [11, 3, "Luva M", 2, 44], [11, 4, "Gaze", 5, 2]]);
    configurar(ctx);
    ctx.ceSalvarPadrao({ produto: "Gaze", unidade: "", padrao: "3", venda: "" });
    expect(ctx.ceCompletarPadroes()).toBe(2);
    expect(ctx.ceCompletarPadroes()).toBe(0);
    const v = Object.fromEntries(ctx.ceValoresPadrao().itens.map((p: { produto: string; padrao: number }) => [p.produto, p.padrao]));
    expect(v).toEqual({ "Luva M": 44, Gaze: 3, "Item antigo": 5 });
  });

  it("soma economia e lucro do mês, diz o que ficou fora e prevê os próximos 30 dias", () => {
    const { ctx, compras } = ambiente();
    // Hoje, no simulador: 25/11/2026.
    comprar(compras, [[7, 1, "Luva M", 6, 40], [10, 5, "Luva M", 6, 40], [11, 3, "Luva M", 3, 50], [11, 4, "Gaze", 10, 2], [11, 5, "Sem tabela", 1, 7]]);
    configurar(ctx);
    ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "45", venda: "80" });
    ctx.ceSalvarPadrao({ produto: "Gaze", unidade: "", padrao: "3", venda: "" });
    const r = ctx.ceEconomiaDoMes("2026-11");
    expect(r).toMatchObject({ itens: 3, semTabela: 1, total: 177, coberto: 170, economia: -5, lucro: 90 }); // luva −15, gaze +10
    // Luva: 9 em 90 dias = 3/mês; último preço 50 → economia −15, lucro 90. Gaze ainda não tem 90 dias.
    expect(r.previsao).toEqual({ produtos: 1, semHistorico: 1, economia: -15, lucro: 90 });
    expect(ctx.ceEconomiaDoMes("2026-10")).toMatchObject({ economia: 30, lucro: 240 });
  });

  it("lançada pelo valor cheio, a economia continua sendo pelo que foi pago — e desfazer tira da conta", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "CX", padrao: "38", venda: "" });
    enviar(ctx, comDesconto());
    const p: Pend[] = ctx.ceEscolherValor(ctx.cePendentes()[0].arquivoId, "cheio");
    expect(p[0].previsto).toEqual({ economia: 14, lucro: null }); // 3 × 38 − 100
    expect(p[1].previsto).toBeNull();
    const mes = String(p[0].valores.data).slice(0, 7);
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    expect(ctx.ceEconomiaDoMes(mes)).toMatchObject({ economia: 14, coberto: 100 });
    ctx.ceDesfazer();
    expect(ctx.ceEconomiaDoMes(mes).economia).toBeNull();
  });

  it("não mistura unidades e não escolhe entre valores repetidos", () => {
    const { ctx } = ambiente();
    const lista = [{ produto: "Luva M", unidade: "CX", padrao: 40, venda: null }, { produto: "Gaze", unidade: "", padrao: 2, venda: null }, { produto: "GAZE", unidade: "", padrao: 3, venda: null }];
    const t = ctx.ceIndicePadroes(lista, false);
    expect(Object.keys(t.idx)).toEqual(["luva m|cx"]);
    expect(t.repetidos).toEqual(["GAZE"]);
    const r = ctx.ceEconomia([{ data: "2026-11-01", descricao: "Luva M", unidade: "UN", quantidade: 1, total_item: 1 }], t.idx, { mes: "2026-11", hoje: "2026-11-25" });
    expect(r).toMatchObject({ semTabela: 1, economia: null });
  });

  it("aba com colunas trocadas funciona; sem as colunas, explica e não trava a revisão", () => {
    const { ctx, abas, compras } = ambiente();
    comprar(compras, [[11, 3, "Luva M", 2, 40]]);
    configurar(ctx);
    ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "45", venda: "" });
    const tab = abas.find((a) => a.nome === "Valores padrão")!;
    tab.dados = [["Preço de venda", "Valor padrão", "Obs", "Produto", "Unidade"], [60, 45, "minha nota", "Luva M", ""]];
    tab.formulas = tab.dados.map((l) => l.map(() => ""));
    ctx.ceSalvarPadrao({ produto: "Luva M", unidade: "", padrao: "50", venda: "60" });
    expect(tab.dados[1]).toEqual([60, 50, "minha nota", "Luva M", ""]);
    tab.dados[0][1] = "Outra";
    enviar(ctx, comDesconto());
    expect(ctx.cePendentes()).toHaveLength(2);
    expect(() => ctx.ceEconomiaDoMes("2026-11")).toThrow(/precisa ter na primeira linha/);
  });
});
