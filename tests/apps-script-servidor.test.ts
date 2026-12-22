/**
 * Simula o Google Apps Script (planilha, Drive, propriedades) para rodar o fluxo completo do
 * Codigo.gs gerado: enviar → revisar → lançar (só acrescenta) → reenviar (0 novas) → desfazer.
 */
import fs from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { montarXmlNfe, NOTAS } from "@/lib/exemplos/ficticios";
import { gerarCodigo } from "../scripts/gerar-apps-script.mjs";
import { ambiente, configurar } from "./simulador-apps-script";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("Apps Script: fluxo completo na planilha simulada", () => {
  it("o arquivo gerado está atualizado com o código-fonte", () => {
    expect(fs.readFileSync("apps-script/dist/Codigo.gs", "utf8")).toBe(gerarCodigo());
    for (const f of ["Index.html", "appsscript.json"]) expect(fs.readFileSync(`apps-script/dist/${f}`, "utf8")).toBe(fs.readFileSync(`apps-script/src/${f}`, "utf8"));
    const manifesto = JSON.parse(fs.readFileSync("apps-script/src/appsscript.json", "utf8"));
    expect(manifesto.oauthScopes).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(manifesto.oauthScopes.join(" ")).not.toMatch(/mail\.google\.com|gmail\.modify|gmail\.send/);
  });

  it("o JavaScript da tela não tem erro de sintaxe", () => {
    const html = fs.readFileSync("apps-script/src/Index.html", "utf8");
    const js = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    expect(() => new vm.Script(js)).not.toThrow();
  });

  it("lança só o aprovado, antes dos totais, estende a soma, é idempotente e desfaz", () => {
    const { ctx, compras, abas } = ambiente("");
    const c = ctx.ceLerCabecalho("Compras", "item");
    expect(c.temTotais).toBe(true);
    ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento: [...c.proposta.slice(0, 8), "lote"], colunasFormula: c.colunasFormula });

    const xml = montarXmlNfe(NOTAS[0]);
    const r = ctx.ceProcessar({ nome: "nota.xml", mime: "text/xml", base64: b64(xml) });
    expect(r.ok).toBe(true);
    const pend = ctx.cePendentes();
    expect(pend).toHaveLength(3);
    expect(pend.every((p: { cor: string }) => p.cor === "verde")).toBe(true);

    // Nada é gravado sem aprovação.
    expect(ctx.ceLancar().lancadas).toBe(0);
    expect(compras.getLastRow()).toBe(3);

    ctx.ceAprovarVerdes();
    const l = ctx.ceLancar();
    expect(l.lancadas).toBe(3);
    // Linha antiga intacta; novas entre ela e os totais; soma estendida.
    expect(compras.dados[1][4]).toBe("Item antigo");
    expect(compras.dados[2][1]).toBe(NOTAS[0].fornecedor);
    expect(compras.dados[5][0]).toBe("TOTAL");
    expect(compras.formulas[5][7]).toBe("=SOMA(H2:H5)");
    expect(compras.dados[2][8]).toBe(l.lote);
    expect(abas.find((a) => a.nome === "CE_Pendentes")!.oculta).toBe(true);

    // Reenviar o mesmo arquivo: 0 linhas novas.
    const de_novo = ctx.ceProcessar({ nome: "nota.xml", mime: "text/xml", base64: b64(xml) });
    expect(de_novo.ok).toBe(false);
    expect(de_novo.repetido).toBe(true);
    // O mesmo conteúdo com outro arquivo (outro hash) vira duplicata vermelha.
    const outro = ctx.ceProcessar({ nome: "copia.xml", mime: "text/xml", base64: b64(xml + "\n") });
    expect(outro.ok).toBe(true);
    expect(ctx.cePendentes()[0].cor).toBe("vermelho");
    expect(() => ctx.ceAprovar(ctx.cePendentes()[0].id, true, false)).toThrow(/vermelha/);

    // Desfazer remove só as 3 linhas do lote.
    const d = ctx.ceDesfazer();
    expect(d.removidas).toBe(3);
    expect(compras.getLastRow()).toBe(3);
    expect(compras.dados[1][4]).toBe("Item antigo");
    expect(compras.dados[2][0]).toBe("TOTAL");
  });

  it("não desfaz se alguém mudou uma linha do lote", () => {
    const { ctx, compras } = ambiente("");
    const c = ctx.ceLerCabecalho("Compras", "item");
    ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento: c.proposta, colunasFormula: c.colunasFormula });
    ctx.ceProcessar({ nome: "n.xml", mime: "text/xml", base64: b64(montarXmlNfe(NOTAS[2])) });
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    compras.dados[2][4] = "mudado à mão";
    expect(() => ctx.ceDesfazer()).toThrow(/nada foi desfeito/);
  });

  it("foto: o que não dá para conferir fica amarelo e editar ensina o de/para", () => {
    const ocr = "Papelaria Exemplo Ltda\nCNPJ 33.444.555/0001-81\nEmissão 21/11/2026\nCaneta azul 2 42,00 84,00\nTotal R$ 84,00";
    const { ctx } = ambiente(ocr);
    const c = ctx.ceLerCabecalho("Compras", "item");
    ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento: c.proposta, colunasFormula: c.colunasFormula });
    const r = ctx.ceProcessar({ nome: "foto.jpg", mime: "image/jpeg", base64: b64("imagem fictícia") });
    expect(r.ok).toBe(true);
    let p = ctx.cePendentes();
    expect(p[0].cor).toBe("amarelo");
    p = ctx.ceEditar(p[0].id, "fornecedor", "Papelaria Exemplo Ltda");
    expect(p[0].cor).toBe("verde");
    p = ctx.ceEditar(p[0].id, "descricao", "Caneta esferográfica azul");
    expect(p[0].valores.descricao).toBe("Caneta esferográfica azul");
  });

  it("várias fotos da mesma nota viram um documento só; o QR Code dá chave e total exatos", () => {
    const xml = montarXmlNfe(NOTAS[1]);
    const chave = (xml.match(/Id="NFe(\d{44})"/) || [])[1]!;
    const partes = [
      "Farmácia Exemplo Ltda\nEmissão 05/11/2026\nDIPIRONA 500MG CX 10 9,00 90,00",
      "SORO FISIOLOGICO 0,9% 500ML UN 30 3,10 93,00\nTOTAL R$ 999,99",
    ];
    const { ctx } = ambiente({ ocr: partes });
    configurar(ctx);
    const r = ctx.ceProcessar({
      nome: "nota-2-fotos.jpg",
      partes: [{ mime: "image/jpeg", base64: b64("parte 1") }, { mime: "image/jpeg", base64: b64("parte 2") }],
      codigo: "https://www.sefaz.exemplo/nfce/qrcode?p=" + chave + "|2|1|05|183.00|digest|1|hash",
    });
    expect(r.ok).toBe(true);
    expect(r.mensagem).toMatch(/Código lido/);
    const p = ctx.cePendentes();
    expect(p).toHaveLength(2); // itens das duas fotos
    expect(p[0].valores.chave).toBe(chave);
    expect(p[0].valores.total_nota).toBe(183);
    // O texto dizia 999,99: não some em silêncio, vira aviso.
    expect(p[0].problemas.some((x: { msg: string }) => /QR Code diz/.test(x.msg))).toBe(true);
  });

  it("corrigir CNPJ e número recalcula a duplicata", () => {
    const { ctx } = ambiente({ ocr: ["Loja Um Ltda\nNF 77\nEmissão 10/11/2026\nCaneta 2 3,00 6,00\nTotal R$ 6,00", "Loja Um Ltda\nNF 78\nEmissão 10/11/2026\nLápis 2 1,00 2,00\nTotal R$ 2,00"] });
    configurar(ctx);
    ctx.ceProcessar({ nome: "a.jpg", mime: "image/jpeg", base64: b64("a") });
    ctx.ceProcessar({ nome: "b.jpg", mime: "image/jpeg", base64: b64("b") });
    let p = ctx.cePendentes();
    const a = p.find((x: { arquivo: string }) => x.arquivo === "a.jpg");
    const b = p.find((x: { arquivo: string }) => x.arquivo === "b.jpg");
    expect(b.duplicata).toBeNull();
    ctx.ceEditar(a.id, "cnpj", "33.444.555/0001-81");
    ctx.ceEditar(b.id, "cnpj", "33.444.555/0001-81");
    p = ctx.ceEditar(b.id, "numero", "77");
    const b2 = p.find((x: { arquivo: string }) => x.arquivo === "b.jpg");
    expect(b2.duplicata).toMatch(/mesmo CNPJ e número/);
    expect(b2.cor).toBe("vermelho");
  });

  it("preço bem acima do normal só gera aviso (o valor não muda)", () => {
    const { ctx, compras } = ambiente({ ocr: "Loja Dois Ltda\nCNPJ 33.444.555/0001-81\nEmissão 10/11/2026\nLuva procedimento 1 80,00 80,00\nTotal R$ 80,00" });
    // Três compras antigas da mesma luva a R$ 40.
    compras.insertRowsAfter(2, 3);
    for (let i = 0; i < 3; i++) compras.getRange(3 + i, 1, 1, 8).setValues([[new Date(2026, 9, 2 + i), "Loja Dois Ltda", "", "'" + (10 + i), "Luva procedimento", 1, 40, 40]]);
    configurar(ctx);
    ctx.ceProcessar({ nome: "luva.jpg", mime: "image/jpeg", base64: b64("luva") });
    const p = ctx.cePendentes()[0];
    expect(p.valores.unitario).toBe(80);
    expect(p.problemas.some((x: { msg: string }) => /100% acima do normal/.test(x.msg))).toBe(true);
    expect(p.cor).toBe("amarelo");
  });

  it("resumo do mês só lê a planilha", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    const antes = JSON.stringify(compras.dados);
    const r = ctx.ceResumo("2026-10");
    expect(r.total).toBe(5);
    expect(r.porFornecedor[0]).toEqual({ nome: "Antiga Ltda", valor: 5 });
    expect(r.meses).toHaveLength(6);
    expect(JSON.stringify(compras.dados)).toBe(antes);
  });

  it("Gmail (só leitura) e pasta do Drive: tudo cai na revisão, cada anexo uma vez só", () => {
    const xml1 = montarXmlNfe(NOTAS[0]);
    const xml2 = montarXmlNfe(NOTAS[2]);
    const { ctx, gatilhos, consultasGmail, compras } = ambiente({
      gmail: [{ id: "m1", anexos: [{ nome: "nfe.xml", conteudo: xml1 }, { nome: "foto.png", conteudo: "x" }] }],
      pasta: [{ id: "f1", nome: "outra.xml", conteudo: xml2 }],
    });
    configurar(ctx);
    const e = ctx.ceSalvarAutomacao({ gmail: true, marcador: "", pasta: true });
    expect(gatilhos).toHaveLength(1);
    expect(e.automacao.pastaId).toBe("pasta-ficticia");
    const r = ctx.ceBuscarAgora();
    expect(consultasGmail[0]).toBe("has:attachment filename:xml newer_than:30d");
    expect(r.lidos).toBe(2); // o .png do e-mail é ignorado
    expect(ctx.cePendentes().length).toBe(NOTAS[0].itens.length + NOTAS[2].itens.length);
    expect(compras.getLastRow()).toBe(3); // nada lançado sozinho
    expect(ctx.ceBuscarAgora().lidos).toBe(0); // idempotente
    ctx.ceSalvarAutomacao({ gmail: false, marcador: "", pasta: false });
    expect(gatilhos).toHaveLength(0);
  });

  it("dá para usar outra planilha; com link único, a pessoa precisa escolher a dela", () => {
    const { ctx, outra, abas } = ambiente({ linkUnico: true });
    const e = ctx.ceEstado();
    expect(e.precisaPlanilha).toBe(true);
    expect(() => ctx.ceEscolherPlanilha("https://exemplo.invalido/nada")).toThrow(/não parece/);
    const e2 = ctx.ceEscolherPlanilha("https://docs.google.com/spreadsheets/d/" + outra.ss.getId() + "/edit#gid=0");
    expect(e2.planilha).toBe("Outra planilha fictícia");
    configurar(ctx);
    ctx.ceProcessar({ nome: "n.xml", mime: "text/xml", base64: b64(montarXmlNfe(NOTAS[0])) });
    ctx.ceAprovarVerdes();
    expect(ctx.ceLancar().lancadas).toBe(NOTAS[0].itens.length);
    // Tudo na planilha escolhida; a do app fica intacta.
    expect(outra.compras.getLastRow()).toBe(3 + NOTAS[0].itens.length);
    expect(abas.map((a) => a.nome)).toEqual(["Compras"]);
  });

  it("fornecedor pelo CNPJ que já está na planilha: deixa de ser amarelo", () => {
    const { ctx, compras } = ambiente({ ocr: "PAPELARIA GAMA DEMONSTRACAO ME\nCNPJ 33.444.555/0001-81\nEmissão 21/11/2026\nCaneta azul 2 42,00 84,00\nTotal R$ 84,00" });
    compras.insertRowsAfter(2, 1);
    compras.getRange(3, 1, 1, 8).setValues([[new Date(2026, 9, 5), "Papelaria Gama Ltda", "'33.444.555/0001-81", "'2100", "Papel A4", 1, 30, 30]]);
    configurar(ctx);
    ctx.ceProcessar({ nome: "print.jpg", mime: "image/jpeg", base64: b64("print") });
    const p = ctx.cePendentes()[0];
    expect(p.valores.fornecedor).toBe("Papelaria Gama Ltda");
    expect(p.problemas.some((x: { campo?: string; nivel: string }) => x.campo === "fornecedor" && x.nivel !== "info")).toBe(false);
    expect(p.cor).toBe("verde");
  });

  it("corrigir o CNPJ à mão também traz o fornecedor da planilha", () => {
    const { ctx, compras } = ambiente({ ocr: "Loja Qualquer Ltda\nNF 5\nEmissão 21/11/2026\nCaneta azul 2 42,00 84,00\nTotal R$ 84,00" });
    compras.insertRowsAfter(2, 1);
    compras.getRange(3, 1, 1, 8).setValues([[new Date(2026, 9, 5), "Papelaria Gama Ltda", "'33.444.555/0001-81", "'2100", "Papel A4", 1, 30, 30]]);
    configurar(ctx);
    ctx.ceProcessar({ nome: "print.jpg", mime: "image/jpeg", base64: b64("print") });
    const p = ctx.ceEditar(ctx.cePendentes()[0].id, "cnpj", "33.444.555/0001-81");
    expect(p[0].valores.fornecedor).toBe("Papelaria Gama Ltda");
  });

  it("cupom: só com o QR Code e os itens do site da Sefaz (ligado em Ajustes)", () => {
    // Chave fictícia de NFC-e (modelo 65), com dígito verificador calculado.
    const base = "35261133444555000181650010000012341000012345".slice(0, 43);
    let soma = 0, peso = 2;
    for (let i = base.length - 1; i >= 0; i--) { soma += +base[i] * peso; peso = peso === 9 ? 2 : peso + 1; }
    const dv = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    const chave = base + dv;
    const url = "https://www.sefaz.exemplo.gov.br/nfce/qrcode?p=" + chave + "|2|1|21|48.90|dig|1|hash";
    const html = "<table><tr><td>DIPIRONA 500MG (Código: 1)<br>Qtde.:2 UN: CX Vl. Unit.: 4,50</td><td>9,00</td></tr><tr><td>LUVA PROCEDIMENTO M<br>Qtde.:1 UN: CX Vl. Unit.: 39,90</td><td>39,90</td></tr></table>";
    const { ctx, buscas } = ambiente({ web: { [url]: { codigo: 200, texto: html } } });
    configurar(ctx);
    // Desligado: não abre site nenhum.
    const sem = ctx.ceProcessar({ nome: "cupom", codigo: url });
    expect(sem.ok).toBe(true);
    expect(buscas).toHaveLength(0);
    ctx.ceDescartarArquivo(ctx.cePendentes()[0].arquivoId);
    ctx.ceSalvarAutomacao({ gmail: false, pasta: false, sefaz: true });
    const r = ctx.ceProcessar({ nome: "cupom", codigo: url });
    expect(r.mensagem).toMatch(/Sefaz/);
    const p = ctx.cePendentes();
    expect(p.map((x: { valores: { descricao: string } }) => x.valores.descricao)).toEqual(["DIPIRONA 500MG", "LUVA PROCEDIMENTO M"]);
    expect(p[0].valores).toMatchObject({ total_nota: 48.9, data: "2026-11-21", numero: "1234" });
    // Mandar o mesmo código de novo não duplica.
    expect(ctx.ceProcessar({ nome: "cupom", codigo: url }).repetido).toBe(true);
    // QR de site que não é .gov.br: nunca é aberto.
    const falso = "https://exemplo.invalid/qr?p=" + chave + "|2|1|21|48.90|d|1|h";
    ctx.ceDescartarArquivo(p[0].arquivoId);
    ctx.ceProcessar({ nome: "cupom2", codigo: falso });
    expect(buscas.filter((b) => b.includes("exemplo.invalid"))).toHaveLength(0);
  });

  it("lançar e desfazer usam a trava geral do script (protege no link único)", () => {
    const { ctx, travas } = ambiente();
    configurar(ctx);
    ctx.ceProcessar({ nome: "n.xml", mime: "text/xml", base64: b64(montarXmlNfe(NOTAS[0])) });
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    ctx.ceDesfazer();
    expect(travas.length).toBeGreaterThanOrEqual(3);
    expect(new Set(travas)).toEqual(new Set(["script"]));
  });

  it("aviso por e-mail da busca automática só leva números", () => {
    const xml = montarXmlNfe(NOTAS[0]);
    const { ctx, emails } = ambiente({ gmail: [{ id: "m1", anexos: [{ nome: "nfe.xml", conteudo: xml }] }] });
    configurar(ctx);
    ctx.ceSalvarAutomacao({ gmail: true, pasta: false, avisarEmail: true });
    ctx.ceImportarAutomatico();
    expect(emails).toHaveLength(1);
    expect(emails[0].subject).toMatch(/linha\(s\) esperando/);
    expect(emails[0].body).not.toContain(NOTAS[0].fornecedor);
    ctx.ceImportarAutomatico();
    expect(emails).toHaveLength(1); // nada novo, nenhum e-mail
  });

  it("testar tudo: confere cada parte sem mexer nas compras", () => {
    const versao = fs.readFileSync("apps-script/VERSAO", "utf8").trim();
    const { ctx, compras, abas } = ambiente({ ocr: "COMPRAS EXPRESS TESTE", web: { [urlVersao()]: { codigo: 200, texto: versao + "\n" } } });
    configurar(ctx);
    const antes = JSON.stringify(compras.dados);
    const nomes = abas.map((a) => a.nome).join();
    const r = ctx.ceTestarTudo();
    const porNome = Object.fromEntries(r.itens.map((i: { nome: string; ok: boolean | null }) => [i.nome, i.ok]));
    expect(porNome).toMatchObject({
      "Planilha de compras": true,
      "Gravar e apagar (numa aba de teste)": true,
      "Ler fotos e PDFs (Drive)": true,
      "Gmail (só leitura)": true,
      "Busca automática": null,
      "Internet (Sefaz e atualizações)": true,
      "Link para o celular": false, // não publicado no simulador
    });
    expect(JSON.stringify(compras.dados)).toBe(antes);
    expect(abas.map((a) => a.nome).join()).toBe(nomes);
  });

  it("versão: o arquivo VERSAO bate com o código e a atualização é detectada", () => {
    const versao = fs.readFileSync("apps-script/VERSAO", "utf8").trim();
    expect(fs.readFileSync("apps-script/src/Servidor.js", "utf8")).toContain(`var CE_VERSAO = "${versao}";`);
    const { ctx } = ambiente({ web: { [urlVersao()]: { codigo: 200, texto: "2999.1.0" } } });
    expect(ctx.ceVerificarVersao()).toMatchObject({ atual: versao, nova: "2999.1.0", haNova: true });
  });
});

type Pend = { id: string; arquivoId: string; cor: string; aprovada: boolean; duplicata: string | null; links: string[]; valores: Record<string, unknown>; problemas: { campo?: string; nivel: string; msg: string }[] };
const mandarXml = (ctx: ReturnType<typeof ambiente>["ctx"], i: number, extra = "") => ctx.ceProcessar({ nome: `n${i}.xml`, mime: "text/xml", base64: b64(montarXmlNfe(NOTAS[i]) + extra) });

describe("Apps Script: correções da verificação", () => {
  it("nome de anexo que parece fórmula nunca vira fórmula nas abas do app", () => {
    const { ctx, abas } = ambiente({ gmail: [{ id: "m1", anexos: [{ nome: '=IMPORTXML("http://exemplo.invalid","a").xml', conteudo: montarXmlNfe(NOTAS[0]) }] }] });
    configurar(ctx);
    ctx.ceSalvarAutomacao({ gmail: true, pasta: false });
    expect(ctx.ceBuscarAgora().linhas).toBe(3);
    const p: Pend[] = ctx.cePendentes();
    ctx.ceEditar(p[0].id, "descricao", "=1+1");
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    for (const a of abas.filter((x) => x.nome.startsWith("CE_"))) expect(a.formulas.flat().filter(Boolean), a.nome).toEqual([]);
    expect(ctx.ceHistorico()[0].arquivos).toEqual(['=IMPORTXML("http://exemplo.invalid","a").xml']);
  });

  it("se o Google recusar um valor no meio do lançamento, a planilha volta a ficar como estava", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    ctx.ceAprovarVerdes();
    const antes = JSON.stringify([compras.dados, compras.formulas]);
    compras.recusar = (v) => typeof v === "string" && /SERINGA/.test(v);
    expect(() => ctx.ceLancar()).toThrow(/A planilha ficou como estava/);
    expect(JSON.stringify([compras.dados, compras.formulas])).toBe(antes);
    expect(ctx.cePendentes()).toHaveLength(3);
    expect(ctx.ceHistorico()).toHaveLength(0);
    compras.recusar = null;
    expect(ctx.ceLancar().lancadas).toBe(3); // tentar de novo funciona e não duplica
    expect(compras.getLastRow()).toBe(6);
  });

  it("número ou data mal digitados avisam e mantêm o valor anterior", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    const p: Pend = ctx.cePendentes()[0];
    expect(() => ctx.ceEditar(p.id, "quantidade", "1o")).toThrow(/não é um número/);
    expect(() => ctx.ceEditar(p.id, "data", "31/02/2026")).toThrow(/não é uma data/);
    expect(() => ctx.ceEditar(p.id, "lote", "x")).toThrow(/não pode ser mudado/);
    expect(ctx.cePendentes()[0].valores).toEqual(p.valores);
  });

  it("lança só as linhas que a pessoa está vendo marcadas", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    const p: Pend[] = ctx.ceAprovarVerdes();
    expect(ctx.ceLancar([p[0].id]).lancadas).toBe(1);
    expect(ctx.cePendentes()).toHaveLength(2);
  });

  it("o resto de uma nota lançada em parte não é repetido de si mesmo", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    ctx.ceLancar([ctx.ceAprovarVerdes()[0].id]);
    const resto: Pend[] = ctx.ceEditar(ctx.cePendentes()[0].id, "descricao", "Seringa 5 ml");
    expect(resto.map((x) => [x.cor, x.duplicata])).toEqual([["verde", null], ["verde", null]]);
    // Outra cópia da mesma nota continua vermelha.
    mandarXml(ctx, 0, "\n");
    expect(ctx.cePendentes().at(-1).cor).toBe("vermelho");
  });

  it("tirar uma nota da revisão libera a outra que estava vermelha por repetição", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    mandarXml(ctx, 0, "\n");
    const p: Pend[] = ctx.cePendentes();
    expect(p[3].duplicata).toMatch(/na revisão/);
    const depois: Pend[] = ctx.ceDescartarArquivo(p[0].arquivoId);
    expect(depois.map((x) => x.cor)).toEqual(["verde", "verde", "verde"]);
  });

  it("depois de desfazer, a nota pode ser enviada de novo sem duplicata falsa guardada", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    mandarXml(ctx, 2); // guarda o índice com a nota 0 na planilha
    ctx.ceDesfazer();
    // Alguém digita 3 linhas na planilha: ela volta ao mesmo tamanho de quando o índice foi guardado.
    compras.insertRowsAfter(2, 3);
    ctx.ceDescartarArquivo(ctx.cePendentes()[0].arquivoId);
    expect(mandarXml(ctx, 0).ok).toBe(true);
    expect(ctx.cePendentes()[0].duplicata).toBeNull();
  });

  it("desfaz mesmo quando a planilha mostra os números arredondados", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    compras.formato = (v) => String(Math.round(v));
    mandarXml(ctx, 0);
    ctx.ceAprovarVerdes();
    ctx.ceLancar();
    expect(ctx.ceDesfazer().removidas).toBe(3);
  });

  it("toda mudança na revisão usa a trava", () => {
    const { ctx, travas } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    const p: Pend = ctx.cePendentes()[0];
    for (const f of [() => ctx.ceEditar(p.id, "unidade", "CX"), () => ctx.ceAprovar(p.id, true, false), () => ctx.ceAprovarVarias({ [p.id]: false }), () => ctx.ceAprovarVerdes(), () => ctx.ceAdicionarItem(p.arquivoId), () => ctx.ceRemoverItem(p.id), () => ctx.ceNovaManual(), () => ctx.ceDescartarArquivo(p.arquivoId)]) {
      const n = travas.length;
      f();
      expect(travas.length, f.toString()).toBe(n + 1);
    }
  });
});

describe("Apps Script: revisão, produtos e comprovantes", () => {
  it("marcar várias de uma vez nunca marca linha vermelha", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    mandarXml(ctx, 0, "\n");
    const todas = Object.fromEntries(ctx.cePendentes().map((p: Pend) => [p.id, true]));
    const p: Pend[] = ctx.ceAprovarVarias(todas);
    expect(p.map((x) => x.aprovada)).toEqual([true, true, true, false, false, false]);
  });

  it("item que faltou entra vazio e amarelo; tirar um item acusa a diferença do total", () => {
    const { ctx } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 0);
    let p: Pend[] = ctx.ceAdicionarItem(ctx.cePendentes()[0].arquivoId);
    expect(p).toHaveLength(4);
    expect(p[3].cor).toBe("amarelo");
    expect(p[3].valores).toMatchObject({ fornecedor: NOTAS[0].fornecedor, descricao: null, total_item: null, quantidade: null });
    p = ctx.ceRemoverItem(p[3].id);
    expect(p.map((x) => x.cor)).toEqual(["verde", "verde", "verde"]);
    p = ctx.ceRemoverItem(p[0].id);
    expect(p[0].problemas.some((x) => /soma dos itens/.test(x.msg))).toBe(true);
    p = ctx.ceRemoverItem(p[0].id);
    expect(() => ctx.ceRemoverItem(p[0].id)).toThrow(/único item/);
  });

  it("compra digitada à mão começa vazia e passa pela mesma conferência", () => {
    const { ctx, compras } = ambiente();
    configurar(ctx);
    let p: Pend[] = ctx.ceNovaManual();
    expect(p[0].cor).toBe("amarelo");
    for (const [c, v] of [["data", "20/11/2026"], ["fornecedor", "Feira Exemplo"], ["descricao", "Fruta"], ["total_item", "12,50"]]) p = ctx.ceEditar(p[0].id, c, v);
    expect(p[0].cor).toBe("verde");
    expect(ctx.ceLancar().lancadas).toBe(0); // ainda falta a pessoa marcar
    ctx.ceAprovar(p[0].id, true, false);
    expect(ctx.ceLancar().lancadas).toBe(1);
    expect(compras.dados[2][7]).toBe(12.5);
  });

  it("comprovantes: guarda antes de entrar na revisão; se falhar, a nota não entra", () => {
    const cheio = ambiente({ driveCheio: true });
    configurar(cheio.ctx);
    cheio.ctx.ceSalvarAutomacao({ comprovantes: true });
    expect(mandarXml(cheio.ctx, 0)).toMatchObject({ ok: false, mensagem: expect.stringMatching(/comprovante/) });
    expect(cheio.ctx.cePendentes()).toHaveLength(0);

    const { ctx, guardados } = ambiente();
    configurar(ctx);
    mandarXml(ctx, 2);
    expect(guardados).toHaveLength(0); // desligado por padrão
    ctx.ceSalvarAutomacao({ comprovantes: true });
    mandarXml(ctx, 0);
    expect(guardados).toEqual([{ id: "arquivo-1", nome: "n0.xml", pasta: "comprovantes/2026-11", lixo: false }]);
    const p: Pend = ctx.cePendentes().at(-1);
    expect(p.links).toEqual(["https://drive.google.com/file/d/arquivo-1/view"]);
    expect(p.valores.comprovante).toBe(p.links[0]);
    ctx.ceDescartarArquivo(p.arquivoId);
    expect(guardados[0].lixo).toBe(true);
  });

  it("produtos: último preço, menor preço e hora de repor, sem mexer na planilha", () => {
    const { ctx, compras } = ambiente();
    compras.insertRowsAfter(2, 4);
    [[8, 1, 40, "Loja A"], [8, 29, 38, "Loja B"], [9, 26, 45, "Loja A"]].forEach(([m, d, v, f], i) =>
      compras.getRange(3 + i, 1, 1, 8).setValues([[new Date(2026, m as number, d as number), f, "", "'" + i, "Luva Procedimento M", 1, v, v]]));
    compras.getRange(6, 1, 1, 8).setValues([[new Date(2026, 9, 26), "Loja A", "", "'9", "Luva Procedimento G", 1, 50, 50]]);
    configurar(ctx);
    const antes = JSON.stringify(compras.dados);
    const b = ctx.ceProdutos("procedimento LUVA m").busca;
    expect(b.total).toBe(2); // "m" também está em "procedimento"
    const m = b.itens.find((x: { nome: string }) => x.nome.endsWith("M"));
    expect(m).toMatchObject({ vezes: 3, ritmo: 28, ultima: { data: "2026-10-26", unitario: 45, fornecedor: "Loja A" }, menor: { unitario: 38, fornecedor: "Loja B" } });
    expect(ctx.ceProdutos("").repor.map((x: { nome: string }) => x.nome)).toEqual(["Luva Procedimento M"]);
    expect(JSON.stringify(compras.dados)).toBe(antes);
  });
});

function urlVersao() {
  return fs.readFileSync("apps-script/src/Servidor.js", "utf8").match(/var CE_URL_VERSAO = "([^"]+)"/)![1];
}

