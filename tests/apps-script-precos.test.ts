/** Preço de venda pelo ganho, comparação de fornecedores e limite de gasto por mês. Tudo fictício. */
import { describe, expect, it } from "vitest";
import { FORNECEDORES, montarXmlNfe, NOTAS } from "@/lib/exemplos/ficticios";
import { ambiente, configurar } from "./simulador-apps-script";

type Compra = [data: string, fornecedor: string, cnpj: string, descricao: string, qtd: number, unitario: number];
/** Hoje, no simulador, é 25/11/2026. */
function comCompras(linhas: Compra[]) {
  const amb = ambiente();
  amb.compras.insertRowsAfter(2, linhas.length);
  linhas.forEach(([d, f, c, n, q, u], i) => {
    const [a, m, dia] = d.split("-").map(Number);
    amb.compras.getRange(3 + i, 1, 1, 8).setValues([[new Date(a, m - 1, dia), f, c && "'" + c, "'" + i, n, q, u, q * u]]);
  });
  configurar(amb.ctx);
  return amb;
}
const tabela = (amb: ReturnType<typeof ambiente>) => amb.abas.find((a) => a.nome === "Valores padrão")!;
const nota = (desconto: number, itens = [{ descricao: "LUVA M", ncm: "40151900", unidade: "CX", quantidade: 2, unitario: 50 }]) =>
  Buffer.from(montarXmlNfe({ ...NOTAS[0], data: "2026-11-20", frete: 0, desconto, itens }).replace("<vProd>100.00</vProd>", `<vProd>100.00</vProd><vDesc>${desconto.toFixed(2)}</vDesc>`)).toString("base64");
/** Lança uma luva de R$ 100,00 com desconto, pelo valor cheio. */
function lancarCheio(ctx: ReturnType<typeof ambiente>["ctx"], desconto = 20) {
  ctx.ceProcessar({ nome: "n.xml", mime: "text/xml", base64: nota(desconto) });
  const p = ctx.cePendentes()[0];
  ctx.ceEscolherValor(p.arquivoId, "cheio");
  ctx.ceAprovar(p.id, true, true);
  return ctx.ceLancar();
}

describe("Preço de venda pelo ganho", () => {
  it("é porcentagem em cima do custo, com o centavo para cima", () => {
    const { ctx } = ambiente();
    expect(ctx.cePrecoDeVenda(100, 30)).toBe(130);
    expect(ctx.cePrecoDeVenda(1.1, 10)).toBe(1.21);
    expect(ctx.cePrecoDeVenda(33.333333, 50)).toBe(50);
    expect(ctx.cePrecoDeVenda(0.99, 1)).toBe(1);
    expect(ctx.cePrecoDeVenda(null, 30)).toBeNull();
    expect(ctx.cePrecoDeVenda(10, 0)).toBeNull();
  });

  it("salva a porcentagem e recusa o que não serve, mantendo a anterior", () => {
    const { ctx } = comCompras([]);
    expect(() => ctx.ceCompletarVenda()).toThrow(/quanto quer ganhar/);
    expect(ctx.ceSalvarGanho("30%")).toBe(30);
    ["abc", "-5", "0", "1001"].forEach((x) => expect(() => ctx.ceSalvarGanho(x)).toThrow(/não serve/));
    expect(ctx.ceValoresPadrao().ganho).toBe(30);
    expect(ctx.ceSalvarGanho("")).toBeNull();
  });

  it("em lote só preenche célula vazia: preço, texto e fórmula ficam como estão", () => {
    const amb = comCompras(["LUVA M", "GAZE", "SERINGA", "ALGODAO", "MASCARA"].map((n, i) => ["2026-11-0" + (i + 1), "Alfa", "", n, 1, 10]));
    const { ctx } = amb;
    ctx.ceSalvarPadrao({ produto: "LUVA M", padrao: "12", venda: "" });
    ctx.ceSalvarPadrao({ produto: "GAZE", padrao: "9", venda: "11" });
    ctx.ceSalvarPadrao({ produto: "SERINGA", padrao: "9", venda: "" });
    ctx.ceSalvarPadrao({ produto: "ALGODAO", padrao: "9", venda: "" });
    tabela(amb).getRange(4, 4).setValue("a combinar");
    tabela(amb).getRange(5, 4).setFormula("=C5*2");
    ctx.ceSalvarGanho("30");
    ctx.ceCompletarVenda();
    const t = tabela(amb);
    expect(t.dados[1]).toEqual(["LUVA M", "", 12, 13]);
    expect(t.dados[2]).toEqual(["GAZE", "", 9, 11]);
    expect(t.dados[3][3]).toBe("a combinar");
    expect(t.formulas[4][3]).toBe("=C5*2");
    expect(t.dados.find((l) => l[0] === "MASCARA")).toEqual(["MASCARA", "", "", 13]);
    const antes = JSON.stringify(t.dados);
    expect(ctx.ceCompletarVenda()).toBe(0); // de novo não muda nada
    expect(JSON.stringify(t.dados)).toBe(antes);
  });

  it("produto que usa o valor de um nome ligado não perde o valor padrão", () => {
    const amb = comCompras([["2026-11-01", "Alfa", "", "LUVA M", 1, 10], ["2026-11-02", "Alfa", "", "LUVA TAM M", 1, 20]]);
    amb.ctx.ceSalvarPadrao({ produto: "LUVA TAM M", padrao: "15", venda: "" });
    amb.ctx.ceJuntarProdutos({ produto: "LUVA TAM M" }, { produto: "LUVA M" });
    amb.ctx.ceSalvarGanho("50");
    amb.ctx.ceCompletarVenda();
    expect(amb.ctx.ceValoresPadrao().itens.find((x: { produto: string }) => x.produto === "LUVA M")).toMatchObject({ padrao: 15, venda: 30 });
  });

  it("nota lançada pelo valor cheio: o último preço é o que foi pago", () => {
    const amb = comCompras([]);
    lancarCheio(amb.ctx);
    expect(amb.compras.dados.some((l) => l[4] === "LUVA M" && l[6] === 50)).toBe(true);
    expect(amb.ctx.ceValoresPadrao().itens.find((x: { produto: string }) => x.produto === "LUVA M").ultimo).toBe(40);
    expect(amb.ctx.ceProdutos("luva").busca.itens[0].ultima.unitario).toBe(40);
  });
});

describe("Comparar fornecedores", () => {
  const { alfa, beta } = FORNECEDORES;
  it("mostra o último preço de cada um, do menor para o maior, e junta o mesmo CNPJ", () => {
    const { ctx } = comCompras([
      ["2026-05-01", "Alfa", alfa.cnpj, "LUVA M", 1, 35], ["2026-08-01", "ALFA LTDA", alfa.cnpj, "LUVA M", 1, 40],
      ["2026-09-01", "Alfa", "", "LUVA M", 1, 42], ["2026-11-01", "Beta", beta.cnpj, "LUVA M", 3, 50],
      ["2025-01-01", "Gama", "", "LUVA M", 1, 5], ["2026-11-02", "", "", "LUVA M", 1, 1],
    ]);
    const f = ctx.ceProdutos("luva").busca.itens[0].fornecedores;
    expect(f.map((x: { nome: string; unitario: number; vezes: number }) => [x.nome, x.unitario, x.vezes])).toEqual([["Alfa", 42, 3], ["Beta", 50, 1]]);
    const m = ctx.ceProdutos("").maisBarato;
    expect(m.total).toBe(1);
    expect(m.itens[0]).toMatchObject({ nome: "LUVA M", pct: 16, naUltima: 24, melhor: { nome: "Alfa", data: "2026-09-01" }, atual: { nome: "Beta" } });
  });

  it("não aponta diferença quando a última compra já foi a mais barata, com um só fornecedor ou por centavos", () => {
    const { ctx } = comCompras([
      ["2026-10-01", "Alfa", "", "LUVA M", 1, 50], ["2026-11-01", "Beta", "", "LUVA M", 1, 40],
      ["2026-10-01", "Alfa", "", "GAZE", 1, 2], ["2026-11-01", "Alfa", "", "GAZE", 1, 3],
      ["2026-10-01", "Alfa", "", "SORO", 1, 10], ["2026-11-01", "Beta", "", "SORO", 1, 10.05],
    ]);
    expect(ctx.ceProdutos("").maisBarato).toEqual({ total: 0, itens: [] });
  });
});

describe("Limite de gasto por mês", () => {
  it("salva, valida e mostra quanto resta e quantos dias faltam", () => {
    const { ctx } = comCompras([["2026-11-01", "Alfa", "", "LUVA M", 2, 100], ["2026-10-01", "Alfa", "", "LUVA M", 9, 100]]);
    expect(ctx.ceResumo("2026-11").limite).toMatchObject({ limite: null, gasto: 200 });
    expect(ctx.ceSalvarLimite("1.000,00")).toBe(1000);
    expect(() => ctx.ceSalvarLimite("mil")).toThrow(/anterior foi mantido/);
    expect(ctx.ceResumo("2026-11").limite).toEqual({ mes: "2026-11", limite: 1000, gasto: 200, pct: 20, resta: 800, dias: 5 });
    expect(ctx.ceResumo("2026-10").limite).toMatchObject({ gasto: 905, dias: null });
    configurar(ctx); // mudar colunas não apaga o limite
    expect(ctx.ceResumo("2026-11").limite.limite).toBe(1000);
    expect(ctx.ceSalvarLimite("")).toBeNull();
  });

  it("conta o que foi pago mesmo na nota lançada pelo valor cheio, e avisa ao lançar sem impedir", () => {
    const amb = comCompras([]);
    amb.ctx.ceSalvarLimite("100");
    const r = lancarCheio(amb.ctx);
    expect(r.lancadas).toBe(1);
    expect(r.limite).toMatch(/11\/2026 já está em 80% do limite/);
    const resumo = amb.ctx.ceResumo("2026-11");
    expect([resumo.total, resumo.limite.gasto]).toEqual([100, 80]);
    const outro = comCompras([]);
    outro.ctx.ceSalvarLimite("50");
    expect(lancarCheio(outro.ctx)).toMatchObject({ lancadas: 1, limite: expect.stringMatching(/passou do limite em R\$\s?30,00/) });
    const sem = comCompras([]);
    expect(lancarCheio(sem.ctx).limite).toBe("");
  });

  it("um erro na conta do limite não derruba o lançamento já gravado", () => {
    const amb = comCompras([]);
    amb.ctx.ceSalvarLimite("50");
    amb.ctx.ceGastoDoMes = () => { throw new Error("falha simulada"); };
    expect(lancarCheio(amb.ctx)).toMatchObject({ lancadas: 1, limite: expect.stringMatching(/Não deu para conferir/) });
    expect(amb.ctx.cePendentes()).toEqual([]);
  });

  it("planilha com uma linha por nota: usa o total da nota e desconta pelas colunas", () => {
    const { ctx } = ambiente();
    const regs = [{ data: "2026-11-01", total_nota: 100, total_cheio: 120, desconto: 20 }, { data: "2026-11-02", total_nota: 120, total_cheio: 120, desconto: 20 }, { data: "2026-11-03", total_nota: 10 }, { data: "2026-10-03", total_nota: 999 }];
    expect(ctx.ceGastoDoMes(regs, "2026-11", "nota", {})).toBe(210);
  });
});
