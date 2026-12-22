/** Versão gratuita para celular (Apps Script): a lógica pura roda igual aqui no Node. */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { montarXmlNfe, NOTAS, totalNota } from "@/lib/exemplos/ficticios";

const L = createRequire(import.meta.url)(path.join(process.cwd(), "apps-script/src/Logica.js"));
const ops = { hoje: "2026-11-25", granularidade: "item" };

describe("XML da NF-e sem IA", () => {
  it("lê emitente, nota, itens e total; nunca lê destinatário nem dados de paciente", () => {
    const d = L.ceLerXml(montarXmlNfe(NOTAS[0]));
    expect(d.fornecedor).toBe(NOTAS[0].fornecedor);
    expect(L.ceCnpjValido(d.cnpj)).toBe(true);
    expect(d.numero).toBe("1201");
    expect(d.data).toBe("2026-11-03");
    expect(d.total).toBe(totalNota(NOTAS[0]));
    expect(d.itens).toHaveLength(3);
    expect(d.itens[0].categoria).toBe("material de consumo");
    expect(JSON.stringify(d)).not.toMatch(/DESTINATARIO|Paciente/i);
    const linhas = L.ceLinhasDoDocumento(d, { granularidade: "item", arquivo: "a.xml", lote: "L1" });
    const probs = L.ceValidar(linhas, d, ops);
    expect(probs.every((p: unknown[]) => p.length === 0)).toBe(true);
  });

  it("nota com total errado fica amarela", () => {
    const xml = montarXmlNfe(NOTAS[2]).replace(/<vNF>[\d.]+<\/vNF>/, "<vNF>999.99</vNF>");
    const d = L.ceLerXml(xml);
    const p = L.ceValidar(L.ceLinhasDoDocumento(d, { granularidade: "item" }), d, ops);
    expect(L.ceCor(p[0], false)).toBe("amarelo");
  });

  it("recusa XML de evento e XML com DOCTYPE", () => {
    expect(() => L.ceLerXml("<procEventoNFe><evento/></procEventoNFe>")).toThrow(/evento/);
    expect(() => L.ceLerXml('<!DOCTYPE x><infNFe/>')).toThrow();
  });
});

describe("texto reconhecido de DANFE (OCR gratuito)", async () => {
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync("exemplos/pdf/danfe-ficticia-farmacia.pdf")));
  const { text } = await extractText(pdf, { mergePages: true });
  const d = L.ceLerTexto(text);

  it("a chave de acesso dá CNPJ e número com certeza", () => {
    expect(L.ceChaveValida(d.chave)).toBe(true);
    expect(d.cnpj).toBe("22.333.444/0001-81");
    expect(d.numero).toBe("88342");
    expect(d.incertos).not.toContain("numero");
  });

  it("acha data, total e só aceita itens que conferem (qtd x unitário = total)", () => {
    expect(d.data).toBe("2026-11-05");
    expect(d.total).toBe(totalNota(NOTAS[1]));
    expect(d.itens.map((i: { total: number }) => i.total)).toEqual([90, 93, 122.4]);
    expect(d.itens[0].descricao).toMatch(/DIPIRONA 500MG/);
  });

  it("apaga CPF e nome de paciente do texto", () => {
    expect(JSON.stringify(d)).not.toMatch(/000\.000\.000-00|NOME FICT/);
  });
});

describe("texto reconhecido de um print", () => {
  // Como o OCR do Google devolve o print fictício "Sistema de Compras — NF 2290".
  const ocr = [
    "Sistema de Compras — Papelaria Gama Demonstração ME",
    "NF 2290 · EXEMPLO FICTÍCIO (dados inventados)",
    "Item Qtd Vl. Unit. Vl. Total",
    "Caneta esferográfica azul cx/50 2 R$ 42,00 R$ 84,00",
    "Papel A4 75g resma 500fl 10 R$ 27,90 R$ 279,00",
    "Emissão 21/11/2026 · Total R$ 363,00 · CNPJ 33.444.555/0001-81",
  ].join("\n");
  const d = L.ceLerTexto(ocr);

  it("lê o que dá para conferir e marca o resto para conferência", () => {
    expect(d.cnpj).toBe("33.444.555/0001-81");
    expect(d.data).toBe("2026-11-21");
    expect(d.total).toBe(363);
    expect(d.itens).toHaveLength(2);
    expect(d.itens[1]).toMatchObject({ quantidade: 10, unitario: 27.9, total: 279 });
    expect(d.fornecedor).toMatch(/Papelaria Gama/);
    expect(d.incertos).toContain("fornecedor"); // fornecedor lido de imagem sempre pede conferência
    const linhas = L.ceLinhasDoDocumento(d, { granularidade: "item" });
    const p = L.ceValidar(linhas, d, ops);
    expect(L.ceCor(p[0], false)).toBe("amarelo");
  });

  it("nunca inventa: sem total legível, fica vazio", () => {
    const sem = L.ceLerTexto("Loja Exemplo Ltda\nCaneta 2 3,00 6,00");
    expect(sem.total).toBeNull();
    expect(sem.itens).toHaveLength(1);
  });
});

describe("planilha", () => {
  it("propõe colunas e nunca usa coluna com fórmula", () => {
    const mapa = L.ceProporMapeamento(["Data", "Fornecedor", "CNPJ", "Nº NF", "Descrição", "Qtd", "Un", "Valor Unitário", "Valor Total"], "item", [8]);
    expect(mapa).toEqual(["data", "fornecedor", "cnpj", "numero", "descricao", "quantidade", "unidade", "unitario", null]);
  });

  it("acha a última linha com dados e a linha de totais; estende a soma", () => {
    const formulas = [["Data", "Item", "Total"], ["01/11", "A", "=B2"], ["02/11", "B", "=B3"], ["TOTAL", "", "=SOMA(C2:C3)"]];
    const valores = [["Data", "Item", "Total"], ["01/11", "A", "1"], ["02/11", "B", "2"], ["TOTAL", "", "3"]];
    expect(L.ceAnalisarAba(formulas, valores, 1)).toEqual({ ultimaLinha: 3, linhaTotais: 4, colunasFormula: [2] });
    expect(L.ceEstenderIntervalos("=SOMA(C2:C3)", 3, 5)).toBe("=SOMA(C2:C5)");
  });

  it("texto que viraria fórmula ou número fica como texto", () => {
    expect(L.ceValorCelula("descricao", "=HIPERLINK(1)")).toBe("'=HIPERLINK(1)");
    expect(L.ceValorCelula("numero", "000123")).toBe("'000123");
    expect(L.ceValorCelula("total_item", "1.234,50")).toBe(1234.5);
    expect(L.ceValorCelula("data", "2026-11-05")).toEqual(new Date(2026, 10, 5));
  });

  it("chaves de duplicata batem entre XML e DANFE da mesma nota", () => {
    const x = L.ceLinhasDoDocumento(L.ceLerXml(montarXmlNfe(NOTAS[1])), { granularidade: "item" })[0];
    const k = L.ceChavesDocumento(x);
    expect(k.some((c: string) => c.startsWith("nfe:"))).toBe(true);
  });
});

describe("código de barras, QR Code, preço e resumo", () => {
  const xml = montarXmlNfe(NOTAS[1]);
  const chave = (xml.match(/Id="NFe(\d{44})"/) || [])[1]!;

  it("lê a chave do código de barras e do QR Code; rejeita código inválido", () => {
    expect(L.ceDadosDoCodigo(chave)).toEqual({ chave, total: null, dia: null });
    expect(L.ceDadosDoCodigo("http://x/qr?p=" + chave + "|2|1|1|hash")).toMatchObject({ chave, total: null });
    expect(L.ceDadosDoCodigo("http://x/qr?p=" + chave + "|2|1|05|183.00|dig|1|hash")).toEqual({ chave, total: 183, dia: 5 });
    expect(L.ceDadosDoCodigo("http://x/qr?chNFe=" + chave + "&vNF=12.50")).toMatchObject({ chave, total: 12.5 });
    expect(L.ceDadosDoCodigo(chave.slice(0, 43) + ((+chave[43] + 1) % 10))).toBeNull();
    expect(L.ceDadosDoCodigo("qualquer coisa")).toBeNull();
  });

  it("o código vence o texto, mas a diferença vira aviso", () => {
    const doc = L.ceAplicarCodigo({ cnpj: null, numero: "9", data: "2026-11-04", total: 10, itens: [], incertos: ["numero", "data"] }, L.ceDadosDoCodigo("http://x/qr?p=" + chave + "|2|1|05|183.00|d|1|h"));
    expect(doc.numero).toBe("88342");
    expect(doc.data).toBe("2026-11-05");
    expect(doc.total).toBe(183);
    expect(doc.incertos).toEqual([]);
    expect(doc.avisos.map((a: { campo: string }) => a.campo)).toEqual(["total_nota", "data"]);
  });

  it("data fora do mês da chave fica amarela", () => {
    const d = L.ceLerXml(xml);
    d.data = "2026-09-05";
    const p = L.ceValidar(L.ceLinhasDoDocumento(d, { granularidade: "item" }), d, ops);
    expect(p[0].some((x: { msg: string }) => /mês que está na chave/.test(x.msg))).toBe(true);
  });

  it("alerta de preço precisa de histórico e só avisa acima de 30%", () => {
    const precos = { "luva procedimento": [40, 42, 38] };
    expect(L.ceAlertaPreco(precos, "Luva Procedimento", 50)).toBeNull();
    expect(L.ceAlertaPreco(precos, "Luva Procedimento", 60)).toMatch(/50% acima/);
    expect(L.ceAlertaPreco({ x: [1, 1] }, "x", 9)).toBeNull();
  });

  it("resumo do mês soma por categoria e fornecedor e ignora a linha de totais", () => {
    const regs = L.ceRegistrosDaGrade(
      [["03/11/2026", "Loja A", "Luva", "material de consumo", "R$ 10,00"], ["04/11/2026", "Loja B", "Dipirona", "medicamento", "5,50"], ["01/10/2026", "Loja A", "Luva", "", "8,00"], ["TOTAL", "", "", "", "23,50"]],
      ["data", "fornecedor", "descricao", "categoria", "total_item"],
    );
    const r = L.ceResumir(regs, "2026-11", "item");
    expect(r.total).toBe(15.5);
    expect(r.anterior).toBe(8);
    expect(r.porCategoria[0]).toEqual({ nome: "material de consumo", valor: 10 });
    expect(r.meses.map((m: { mes: string }) => m.mes)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
  });
});

describe("melhorias: histórico da planilha, Sefaz, itens e relatório de erro", () => {
  it("itens: tamanho (M, L) continua no nome e a unidade entre quantidade e preço é lida", () => {
    const t = L.ceLerTexto("LUVA PROCEDIMENTO M 1 CX 39,90 39,90\nDIPIRONA 500MG 2 CX 4,50 9,00\nSORO 0,9% 500ML UN 30 3,10 93,00");
    expect(t.itens.map((i: { descricao: string; unidade: string }) => [i.descricao, i.unidade])).toEqual([
      ["LUVA PROCEDIMENTO M", "CX"],
      ["DIPIRONA 500MG", "CX"],
      ["SORO 0,9% 500ML", "UN"],
    ]);
    // Texto qualquer entre a quantidade e o preço não é aceito como item.
    expect(L.ceLerTexto("Item 2 desconto 4,50 9,00").itens).toHaveLength(0);
  });

  it("fornecedor pelo CNPJ e categoria pela descrição, só com correspondência exata", () => {
    const idx = L.ceIndiceDaPlanilha([
      { cnpj: "33.444.555/0001-81", fornecedor: "Papelaria Gama Ltda", descricao: "Caneta azul", categoria: "escritório", unitario: "3,00" },
      { cnpj: "11.111.111/1111-11", fornecedor: "CNPJ inválido Ltda", descricao: "x" },
    ]);
    expect(idx.fornecedores).toEqual({ "33444555000181": "Papelaria Gama Ltda" });
    const linhas = [{ cnpj: "33.444.555/0001-81", fornecedor: "PAPELARIA GAMA DEMONSTRACAO ME", descricao: "Caneta azul", categoria: null, unitario: 3, total_item: 6 }];
    const doc = { incertos: ["fornecedor"] };
    const notas = L.ceAplicarHistorico(linhas, doc, idx);
    expect(linhas[0].fornecedor).toBe("Papelaria Gama Ltda");
    expect(linhas[0].categoria).toBe("escritório");
    expect(linhas[0]).toMatchObject({ unitario: 3, total_item: 6 });
    expect(doc.incertos).toEqual([]);
    expect(notas[0]).toMatch(/pelo CNPJ/);
    const outra = [{ cnpj: "22.333.444/0001-81", fornecedor: "Outra Ltda", descricao: "Caneta azul escura" }];
    L.ceAplicarHistorico(outra, { incertos: ["fornecedor"] }, idx);
    expect(outra[0]).toMatchObject({ fornecedor: "Outra Ltda" });
    expect((outra[0] as { categoria?: string }).categoria).toBeUndefined();
  });

  it("página da Sefaz vira itens que conferem; só abre site .gov.br", () => {
    const html = `<div class="txtTopo">Mercado Exemplo Ltda</div><table id="tabResult">
      <tr><td><span class="txtTit">DIPIRONA 500MG</span><span class="RCod">(Código: 7891)</span><br>
      <span class="Rqtd"><strong>Qtde.:</strong>2</span><span class="RUN"><strong>UN: </strong>CX</span>
      <span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;4,50</span></td><td><span class="valor">9,00</span></td></tr>
      <tr><td><span class="txtTit">LUVA PROCEDIMENTO M</span><span class="RCod">(Código: 55)</span><br>
      <span class="Rqtd"><strong>Qtde.:</strong>1</span><span class="RUN"><strong>UN: </strong>CX</span>
      <span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;39,90</span></td><td><span class="valor">39,90</span></td></tr>
      </table><div>Valor a pagar R$: 48,90</div><script>var x = "1 2,00 2,00";</script>`;
    const d = L.ceLerTexto(L.ceTextoDaSefaz(html));
    expect(d.itens.map((i: { descricao: string; total: number }) => [i.descricao, i.total])).toEqual([["DIPIRONA 500MG", 9], ["LUVA PROCEDIMENTO M", 39.9]]);
    expect(d.total).toBe(48.9);
    expect(L.ceUrlSefazPermitida("https://www.sefaz.exemplo.gov.br/nfce/qrcode?p=1")).toBe(true);
    expect(L.ceUrlSefazPermitida("https://exemplo.invalid/gov.br")).toBe(false);
    expect(L.ceUrlSefazPermitida("https://gov.br.exemplo.invalid/")).toBe(false);
    expect(L.ceUrlSefazPermitida("javascript:alert(1)")).toBe(false);
  });

  it("relatório de erro não leva nomes, números nem e-mails", () => {
    const r = L.ceRedigir("Repetida: na revisão (“nome da paciente.jpg”) CPF 123.456.789-00, chave 3526 1111 2222, contato pessoa@exemplo.invalid");
    expect(r).not.toMatch(/paciente|123\.456|3526|@/);
    expect(r).toMatch(/Repetida/);
  });
});

describe("lote, validade e produtos", () => {
  const comRastro = montarXmlNfe(NOTAS[0]).replace("</prod>", "<rastro><nLote>AB12</nLote><qLote>6</qLote><dFab>2026-01-01</dFab><dVal>2027-05-31</dVal></rastro><rastro><nLote>AB13</nLote><qLote>4</qLote><dFab>2026-01-01</dFab><dVal>2026-12-10</dVal></rastro></prod>");

  it("lote e validade vêm do XML; validade curta ou vencida vira aviso", () => {
    const d = L.ceLerXml(comRastro);
    expect(d.itens[0]).toMatchObject({ lote_produto: "AB12; AB13", validade: "2026-12-10", validades: ["2026-12-10", "2027-05-31"] });
    expect(d.itens[1]).toMatchObject({ lote_produto: null, validade: null });
    const linhas = L.ceLinhasDoDocumento(d, { granularidade: "item" });
    expect(L.ceValidar(linhas, d, ops)[0].map((p: { msg: string }) => p.msg)).toEqual(["Validade curta: vence em 10/12/2026. Confira."]);
    expect(L.ceValidar(linhas, d, { ...ops, hoje: "2026-12-20" })[0][0].msg).toMatch(/vencido/);
    expect(L.ceValorCelula("validade", "2026-12-10")).toBeInstanceOf(Date);
  });

  it("“Lote” é o do fabricante só quando a planilha tem coluna de validade", () => {
    expect(L.ceProporMapeamento(["Data", "Produto", "Lote", "Validade"], "item", [])).toEqual(["data", "descricao", "lote_produto", "validade"]);
    expect(L.ceProporMapeamento(["Data", "Produto", "Lote"], "item", [])).toEqual(["data", "descricao", "lote"]);
    // Vencimento costuma ser o do boleto: não é sugerido como validade.
    expect(L.ceProporMapeamento(["Data", "Produto", "Vencimento"], "item", [])[2]).toBeNull();
  });

  it("nome de paciente no nome do produto é apagado; leito hospitalar continua", () => {
    const xml = montarXmlNfe(NOTAS[0]).replace(/<xProd>[^<]*</, "<xProd>FRALDA G PACIENTE: FULANO DE TAL<");
    expect(L.ceLerXml(xml).itens[0].descricao).toBe("FRALDA G PACIENTE: [removido]");
    expect(L.ceLerXml(xml.replace(/FRALDA[^<]*/, "LENCOL P/ LEITO HOSPITALAR")).itens[0].descricao).toBe("LENCOL P/ LEITO HOSPITALAR");
    expect(L.ceMascarar("CPF: 12345678909 total 5")).toBe("[CPF removido] total 5");
  });

  it("caixa e unidade nunca se misturam, e 1,234 vindo da célula não vira 1234", () => {
    const r = (data: string, unidade: string, unitario: number) => ({ data, descricao: "Gaze", unidade, unitario });
    const c = L.ceConsultarProdutos([r("2026-11-01", "CX", 90), r("2026-11-02", "UN", 1.234)], "gaze", "2026-11-25");
    expect(c.itens.map((i: { unidade: string; menor: { unitario: number } }) => [i.unidade, i.menor.unitario])).toEqual([["UN", 1.234], ["CX", 90]]);
  });

  it("validades: só as próximas, com lote; e texto perigoso ganha apóstrofo", () => {
    const v = L.ceValidadesProximas([{ descricao: "Soro", validade: "10/12/2026", lote_produto: "X1", quantidade: 5 }, { descricao: "Gaze", validade: "10/12/2028" }, { descricao: "Sem" }], "2026-11-25", 90);
    expect(v).toEqual([{ nome: "Soro", lote: "X1", validade: "2026-12-10", quantidade: 5, faltam: 15 }]);
    expect(["=A1", "+5", "-1", "@x", "0012", "12e5", "nota 1.pdf"].map(L.ceTextoSeguro)).toEqual(["'=A1", "'+5", "'-1", "'@x", "'0012", "'12e5", "nota 1.pdf"]);
  });

  it("resumo conta as linhas sem data ou valor em vez de sumir com elas", () => {
    expect(L.ceResumir([{ data: "2026-11-01", total_item: 10 }, { data: "nov", total_item: 5 }], "2026-11", "item")).toMatchObject({ total: 10, semDataOuValor: 1 });
  });
});
