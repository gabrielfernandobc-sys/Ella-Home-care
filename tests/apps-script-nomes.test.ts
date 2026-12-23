/** Dividir o desconto da nota entre os itens e juntar nomes diferentes do mesmo produto. Tudo fictício. */
import { describe, expect, it } from "vitest";
import { montarXmlNfe, NOTAS } from "@/lib/exemplos/ficticios";
import { ambiente, configurar } from "./simulador-apps-script";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- funções do Apps Script sem tipos
type Ctx = Record<string, (...a: any[]) => any>;
type Pend = { id: string; arquivoId: string; cor: string; aprovada: boolean; previsto: { economia: number | null } | null; valores: Record<string, number | null>; problemas: { campo: string; msg: string }[] };
type Aba = { dados: unknown[][]; getRange: (...a: number[]) => { setValues: (v: unknown[][]) => void }; insertRowsAfter: (a: number, b: number) => void };

const item = (descricao: string, quantidade: number, unitario: number) => ({ descricao, ncm: "40151900", unidade: "CX", quantidade, unitario });
const ITENS = [item("LUVA M", 1, 10), item("GAZE", 1, 10), item("SERINGA", 1, 10)];
/** Três itens de R$ 10,00 com desconto só no total da nota. */
function comNota(desconto: number, itens = ITENS) {
  const amb = ambiente();
  configurar(amb.ctx);
  amb.ctx.ceProcessar({ nome: "nota.xml", mime: "text/xml", base64: Buffer.from(montarXmlNfe({ ...NOTAS[0], frete: 0, desconto, itens })).toString("base64") });
  const pend = (): Pend[] => amb.ctx.cePendentes();
  return { ...amb, pend, id: pend()[0].arquivoId };
}
const descontos = (p: Pend[]) => p.map((x) => x.valores.desconto);
const soma = (l: (number | null)[]) => Math.round(l.reduce((a: number, b) => a + (b ?? 0), 0) * 100) / 100;

describe("Dividir o desconto entre os itens", () => {
  it("não divide sozinho; a pedido, divide com soma exata, marca de amarelo e desfaz por inteiro", () => {
    const { ctx, pend, id } = comNota(1);
    const antes = pend();
    expect(descontos(antes)).toEqual([0, 0, 0]);
    expect(antes[0].problemas.some((x) => x.campo === "desconto_nota")).toBe(true);

    const p: Pend[] = ctx.ceDividirDesconto(id, true);
    expect(descontos(p)).toEqual([0.34, 0.33, 0.33]);
    expect(p.map((x) => x.valores.total_item)).toEqual([9.66, 9.67, 9.67]);
    expect(p.every((x) => x.cor === "amarelo" && x.problemas.some((y) => y.campo === "desconto" && /calculado/.test(y.msg)))).toBe(true);
    expect(p[0].problemas.some((x) => x.campo === "desconto_nota" || x.campo === "total_nota")).toBe(false);
    ctx.ceAprovarVerdes();
    expect(pend().some((x) => x.aprovada)).toBe(false);
    expect(descontos(ctx.ceDividirDesconto(id, true))).toEqual([0.34, 0.33, 0.33]); // tocar de novo não soma

    expect((ctx.ceDividirDesconto(id, false) as Pend[]).map((x) => x.valores)).toEqual(antes.map((x) => x.valores));
  });

  it("divide conforme o valor de cada item, e o total lançado é o total pago", () => {
    const { ctx, compras, id } = comNota(20, [item("LUVA M", 3, 40), item("GAZE", 10, 8)]);
    const p: Pend[] = ctx.ceDividirDesconto(id, true);
    expect(descontos(p)).toEqual([12, 8]);
    p.forEach((x) => ctx.ceAprovar(x.id, true));
    expect(ctx.ceLancar().lancadas).toBe(2);
    expect(compras.dados[2].slice(4, 8)).toEqual(["LUVA M", 3, 36, 108]);
    expect(compras.dados[3].slice(4, 8)).toEqual(["GAZE", 10, 7.2, 72]);
  });

  it("não mexe no desconto digitado (nem no zero): divide só o que falta", () => {
    const { ctx, pend, id } = comNota(3);
    ctx.ceDividirDesconto(id, true);
    ctx.ceEditar(pend()[0].id, "desconto", "2");
    expect(descontos(pend())).toEqual([2, 0, 0]); // a divisão antiga sai
    ctx.ceEditar(pend()[1].id, "desconto", "0");
    expect(descontos(ctx.ceDividirDesconto(id, true))).toEqual([2, 0, 1]);
    expect(descontos(ctx.ceDividirDesconto(id, false))).toEqual([2, 0, 0]);
  });

  it("trocar para o valor cheio e voltar mantém a divisão", () => {
    const { ctx, id } = comNota(3);
    const p: Pend[] = ctx.ceDividirDesconto(id, true);
    const cheio: Pend[] = ctx.ceEscolherValor(id, "cheio");
    expect(cheio.map((x) => x.valores.total_item)).toEqual([10, 10, 10]);
    expect((ctx.ceEscolherValor(id, "pago") as Pend[]).map((x) => x.valores)).toEqual(p.map((x) => x.valores));
  });

  it("recusa quando a conta da nota não fecha, falta valor, não há desconto ou parte já foi lançada", () => {
    const a = comNota(3);
    a.ctx.ceRemoverItem(a.pend()[2].id);
    expect(() => a.ctx.ceDividirDesconto(a.id, true)).toThrow(/Confira os itens/);
    const b = comNota(3);
    b.ctx.ceEditar(b.pend()[1].id, "total_item", "");
    expect(() => b.ctx.ceDividirDesconto(b.id, true)).toThrow(/sem valor/);
    expect(descontos(b.pend())).toEqual([0, 0, 0]);
    const c = comNota(0);
    expect(() => c.ctx.ceDividirDesconto(c.id, true)).toThrow(/Não há desconto/);
    const d = comNota(3);
    d.ctx.ceAprovar(d.pend()[0].id, true);
    expect(d.ctx.ceLancar().lancadas).toBe(1);
    expect(() => d.ctx.ceDividirDesconto(d.id, true)).toThrow(/já foi lançada/);
  });

  it("a soma fecha nos centavos em muitas combinações, sem item negativo", () => {
    const { ctx } = ambiente();
    for (let n = 1; n <= 200; n++) {
      const totais = Array.from({ length: 1 + (n % 7) }, (_, i) => ((n * 37 + i * 101) % 999) / 100 + 0.01);
      const bruto = soma(totais), desconto = Math.round(bruto * ((n % 100) + 1)) / 100;
      if (desconto < 0.01) continue;
      const r = ctx.ceRatearDesconto(totais.map((t) => ({ quantidade: 1, unitario: t, total_item: t, desconto: null, total_nota: Math.round((bruto - desconto) * 100) / 100 })), { desconto });
      expect(soma(r.map((x: { desconto: number | null }) => x.desconto))).toBe(desconto);
      expect(r.every((x: { total_item: number }) => x.total_item >= 0)).toBe(true);
    }
  });
});

/** Compras fictícias: [mês, dia, descrição, unidade, quantidade, unitário]. A unidade fica na coluna extra. */
function comCompras(linhas: [number, number, string, string, number, number][]) {
  const amb = ambiente();
  const compras = amb.compras as unknown as Aba;
  compras.getRange(1, 9, 1, 1).setValues([["Unidade"]]);
  compras.insertRowsAfter(2, linhas.length);
  linhas.forEach(([m, d, n, un, q, u], i) => compras.getRange(3 + i, 1, 1, 9).setValues([[new Date(2026, m - 1, d), "Fornecedor " + i, "", "'" + i, n, q, u, q * u, un]]));
  const c = amb.ctx.ceLerCabecalho("Compras", "item");
  amb.ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento: c.proposta, colunasFormula: c.colunasFormula });
  return { ...amb, ctx: amb.ctx as Ctx };
}
const LUVA_A = { produto: "LUVA PROCEDIMENTO M", unidade: "CX" };
const LUVA_B = { produto: "LUVA DE PROCEDIMENTO M", unidade: "CAIXA" };
const base = () => comCompras([
  [7, 1, LUVA_A.produto, "CX", 3, 40], [10, 5, LUVA_A.produto, "CX", 3, 40], [11, 3, LUVA_B.produto, "CAIXA", 3, 50],
  [11, 4, "LUVA PROCEDIMENTO G", "CX", 1, 41], [11, 5, LUVA_A.produto, "UN", 5, 1],
]);

describe("Nomes diferentes do mesmo produto", () => {
  it("só acha parecido quando números, tamanhos, negações e letras são os mesmos", () => {
    const { ctx } = ambiente();
    const p = (a: string, b: string) => ctx.ceParecidos(a, b) >= 0.72;
    expect(p("LUVA PROCEDIMENTO M", "LUVA DE PROCEDIMENTO M")).toBe(true);
    expect(p("LUVA M", "LUVA TAM. M")).toBe(true);
    expect(p("DIPIRONA 500MG 10 COMP", "Dipirona 500 mg 10 comprimidos")).toBe(true);
    expect(p("DIPIRONA 500MG", "DIPIRONA 1G")).toBe(false);
    expect(p("LUVA PROCEDIMENTO M", "LUVA PROCEDIMENTO G")).toBe(false);
    expect(p("LUVA LATEX COM TALCO", "LUVA LATEX SEM TALCO")).toBe(false);
    expect(p("VITAMINA C", "VITAMINA D")).toBe(false);
    expect(p("LUVA PROCEDIMENTO M", "LUVA PROCED. NITRILICA M")).toBe(false);
    expect(p("SERINGA AZUL 5ML", "SERINGA VERDE 5ML")).toBe(false);
  });

  it("sugere, junta nas contas sem mudar a aba de compras, e separa de novo", () => {
    const { ctx, compras, abas } = base();
    const copia = JSON.stringify(compras.dados);
    const s = ctx.ceNomesIguais();
    expect(abas.some((a) => a.nome === "CE_Nomes")).toBe(false); // olhar não cria nada
    expect(s.sugestoes.itens.map((x: { a: object; b: object }) => [x.a, x.b])).toEqual([[expect.objectContaining(LUVA_A), expect.objectContaining(LUVA_B)]]);

    const r = ctx.ceJuntarProdutos(LUVA_B, LUVA_A);
    expect(r.sugestoes.total).toBe(0);
    expect(r.juntos).toEqual([{ ...LUVA_B, principal: LUVA_A.produto, unidadePrincipal: "CX" }]);
    expect(abas.find((a) => a.nome === "CE_Nomes")!.oculta).toBe(true);
    // A busca acha pelos dois nomes, com as 3 compras juntas; a unidade avulsa continua à parte.
    const f = ctx.ceProdutos("luva de").busca;
    expect(f.itens).toHaveLength(1);
    expect(f.itens[0]).toMatchObject({ nome: LUVA_A.produto, outros: [LUVA_B.produto], vezes: 3, ultima: { unitario: 50 } });
    expect(ctx.ceProdutos("procedimento m").busca.total).toBe(3); // a M, a M avulsa e a G

    expect(ctx.ceSepararProduto(LUVA_B).juntos).toEqual([]);
    expect(ctx.ceProdutos("luva de").busca.itens[0].vezes).toBe(1);
    expect(JSON.stringify(compras.dados)).toBe(copia);
  });

  it("valor padrão, economia e previsão usam os dois nomes; o valor do nome principal vence", () => {
    const { ctx } = base();
    ctx.ceSalvarPadrao({ ...LUVA_B, padrao: "60", venda: "" });
    expect(ctx.ceEconomiaDoMes("2026-11").economia).toBe(30); // só a B: 3 × (60 − 50)
    ctx.ceJuntarProdutos(LUVA_B, LUVA_A);
    // O principal ainda não tem valor: vale o do nome ligado.
    expect(ctx.ceEconomiaDoMes("2026-10").economia).toBe(60); // A: 3 × (60 − 40)
    // Salvar pelo nome ligado grava no principal.
    expect(ctx.ceSalvarPadrao({ ...LUVA_B, padrao: "45", venda: "" })).toMatchObject(LUVA_A);
    const e = ctx.ceEconomiaDoMes("2026-11");
    expect(e.economia).toBe(-15);
    expect(e.repetidos).toEqual([]);
    expect(e.previsao.produtos).toBe(1);
    const lista = ctx.ceValoresPadrao().itens.filter((x: { padrao: number | null }) => x.padrao);
    expect(lista).toEqual([expect.objectContaining({ ...LUVA_A, outros: [LUVA_B.produto], padrao: 45, ultimo: 50 })]);
    // Apagar o valor do principal não ressuscita o do nome ligado.
    ctx.ceSalvarPadrao({ ...LUVA_A, padrao: "", venda: "" });
    expect(ctx.ceEconomiaDoMes("2026-11").economia).toBeNull();
  });

  it("o desconto de uma linha lançada pelo valor cheio continua valendo depois de juntar", () => {
    const { ctx } = base();
    ctx.ceProcessar({ nome: "n.xml", mime: "text/xml", base64: Buffer.from(montarXmlNfe({ ...NOTAS[0], frete: 0, desconto: 20, itens: [item(LUVA_B.produto, 2, 50)] }).replace("<vProd>100.00</vProd>", "<vProd>100.00</vProd><vDesc>20.00</vDesc>")).toString("base64") });
    const p: Pend[] = ctx.cePendentes();
    const mes = String(p[0].valores.data).slice(0, 7);
    ctx.ceEscolherValor(p[0].arquivoId, "cheio");
    ctx.ceAprovar(p[0].id, true, true);
    expect(ctx.ceLancar().lancadas).toBe(1);
    const pago = () => ctx.ceEconomiaDoMes(mes).coberto;
    ctx.ceSalvarPadrao({ produto: LUVA_B.produto, unidade: "CX", padrao: "60", venda: "" });
    const antes = pago();
    ctx.ceJuntarProdutos({ produto: LUVA_B.produto, unidade: "CX" }, { produto: "LUVA PROCEDIMENTO M", unidade: "CX" });
    expect(antes).toBe(80);
    const doNome = ctx.ceEconomiaDoMes(mes).produtos.find((x: { nome: string }) => x.nome === LUVA_A.produto);
    expect(doNome.pago).toBe(80); // e não 100: o desconto da nota continua fora do valor pago
  });

  it("não junta unidades diferentes nem nome inexistente, e confirma quando um tamanho muda", () => {
    const { ctx, abas } = base();
    expect(() => ctx.ceJuntarProdutos({ ...LUVA_A, unidade: "UN" }, LUVA_A)).toThrow(/unidades são diferentes/);
    expect(() => ctx.ceJuntarProdutos({ produto: "NAO EXISTE", unidade: "CX" }, LUVA_A)).toThrow(/Não achei/);
    const g = { produto: "LUVA PROCEDIMENTO G", unidade: "CX" };
    expect(ctx.ceJuntarProdutos(g, LUVA_A).confirmar).toMatch(/tamanho/);
    expect(abas.some((a) => a.nome === "CE_Nomes")).toBe(false);
    expect(ctx.ceJuntarProdutos(g, LUVA_A, true).juntos).toHaveLength(1);
    // Já juntos: não cria volta (A → B → A).
    expect(() => ctx.ceJuntarProdutos(LUVA_A, g, true)).toThrow(/já são o mesmo/);
  });

  it("três nomes em cadeia contam como um só; “são diferentes” não volta a ser sugerido", () => {
    const { ctx } = base();
    ctx.ceJuntarProdutos(LUVA_A, LUVA_B);
    ctx.ceJuntarProdutos(LUVA_B, { produto: "LUVA PROCEDIMENTO G", unidade: "CX" }, true);
    expect(ctx.ceProdutos("luva de").busca.itens[0]).toMatchObject({ nome: "LUVA PROCEDIMENTO G", vezes: 4 });
    const outro = base();
    expect(outro.ctx.ceProdutosDiferentes(LUVA_A, LUVA_B).sugestoes.total).toBe(0);
    expect(outro.ctx.ceProdutos("luva de").busca.itens[0].vezes).toBe(1);
  });

  it("o aviso de preço acima do normal compara com o histórico dos dois nomes", () => {
    const { ctx } = comCompras([[9, 1, LUVA_A.produto, "CX", 1, 40], [9, 2, LUVA_A.produto, "CX", 1, 40], [9, 3, LUVA_A.produto, "CX", 1, 40], [9, 4, "LUVA PROCED M", "CX", 1, 40]]);
    const enviar = (n: string) => {
      ctx.ceProcessar({ nome: n, mime: "text/xml", base64: Buffer.from(montarXmlNfe({ ...NOTAS[0], frete: 0, itens: [item("LUVA PROCED M", 1, 80)] }) + "\n".repeat(n.length)).toString("base64") });
      const p: Pend[] = ctx.cePendentes();
      const tem = p[0].problemas.some((x) => /acima do normal/.test(x.msg));
      ctx.ceDescartarArquivo(p[0].arquivoId);
      return tem;
    };
    expect(enviar("a.xml")).toBe(false);
    ctx.ceJuntarProdutos({ produto: "LUVA PROCED M", unidade: "CX" }, LUVA_A);
    expect(enviar("bb.xml")).toBe(true);
  });
});
