/**
 * Compras Express — versão gratuita para celular. PARTE DO SERVIDOR (roda no Google Apps Script).
 * Nada sai da sua conta Google:
 * - XML da NF-e é lido direto;
 * - foto, print e PDF passam pelo reconhecimento de texto (OCR) gratuito do Google Drive, num
 *   documento temporário que é apagado na hora;
 * - a revisão fica numa aba oculta "CE_Pendentes"; o histórico, em "CE_Registro".
 * Opcional (desligado até você ligar): buscar XMLs no Gmail, ler uma pasta do Drive e guardar comprovantes.
 */

var CE_ABA_PENDENTES = "CE_Pendentes";
var CE_ABA_REGISTRO = "CE_Registro";
var CE_ABA_DEPARA = "CE_DePara";
var CE_ABA_IMPORTADOS = "CE_Importados";
var CE_COL_PEND = ["id", "lote", "arquivoId", "arquivo", "hash", "doc", "indice", "valores", "problemas", "cor", "duplicata", "aprovada", "forcada", "criado"];
var CE_COL_REG = ["lote", "quando", "usuario", "aba", "linha", "gravado", "chaves", "hash", "arquivo", "desfeito", "desconto"];
var CE_COL_IMP = ["origem", "id", "quando", "resultado"];
/** Nomes diferentes do mesmo produto (só para as contas do app; a aba de compras não muda). */
var CE_ABA_NOMES = "CE_Nomes";
var CE_COL_NOMES = ["tipo", "nome", "unidade", "principal", "unidadePrincipal", "quando"];
/** Aba visível, da pessoa: ela pode editar ali mesmo ou pelo app. */
var CE_ABA_PADROES = "Valores padrão";
var CE_COL_PADROES = ["Produto", "Unidade", "Valor padrão", "Preço de venda"];
var CE_CAMPOS_NOTA = ["data", "fornecedor", "cnpj", "numero", "chave", "total_nota"];
/** Versão deste código. A mais nova fica no arquivo apps-script/VERSAO do repositório público do projeto. */
var CE_VERSAO = "2026.12.6";
var CE_URL_VERSAO = "https://raw.githubusercontent.com/gabrielfernandobc-sys/Ella-Home-care/main/apps-script/VERSAO";
var CE_LINHAS_INDICE = 5000;

// ---------------------------------------------------------------- entrada

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Compras Express")
    .addMetaTag("viewport", "width=device-width, initial-scale=1, viewport-fit=cover");
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Compras Express")
    .addItem("Abrir aqui", "ceAbrirAqui")
    .addItem("Link para abrir no celular", "ceMostrarLink")
    .addSeparator()
    .addItem("Preparar link para outras pessoas", "ceLigarLinkUnico")
    .addToUi();
}

function ceAbrirAqui() {
  var html = HtmlService.createHtmlOutputFromFile("Index").setWidth(1100).setHeight(760);
  SpreadsheetApp.getUi().showModalDialog(html, "Compras Express");
}

function ceMostrarLink() {
  var url = ScriptApp.getService().getUrl();
  var ui = SpreadsheetApp.getUi();
  if (!url) {
    ui.alert("O app ainda não foi publicado. Siga o passo “Implantar” do guia de instalação.");
    return;
  }
  ui.alert("Abra este link no navegador do celular e use “Adicionar à tela inicial”:\n\n" + url);
}

/**
 * "Link único": quem instalou publica uma vez e manda o link. Cada pessoa usa com a própria conta e
 * a própria planilha (cola o link dela na primeira vez). Os dados de cada uma ficam na planilha dela.
 */
function ceLigarLinkUnico() {
  PropertiesService.getScriptProperties().setProperty("ce_link_unico", "sim");
  SpreadsheetApp.getUi().alert(
    "Pronto. Agora, em Implantar → Gerenciar implantações (ou Nova implantação):\n" +
      "• Executar como: Usuário que acessa o app\n" +
      "• Quem pode acessar: Qualquer pessoa com Conta do Google\n\n" +
      "Mande o link para quem vai usar. Na primeira vez, a pessoa cola o link da planilha dela."
  );
}

// ---------------------------------------------------------------- utilidades

function ceLinkUnico_() {
  return PropertiesService.getScriptProperties().getProperty("ce_link_unico") === "sim";
}

/** Configuração de cada pessoa (as versões antigas guardavam na planilha). */
function ceConfig_() {
  var u = PropertiesService.getUserProperties().getProperty("ce_config");
  if (u) return ceJson_(u, null);
  if (ceLinkUnico_()) return null;
  try {
    return ceJson_(PropertiesService.getDocumentProperties().getProperty("ce_config"), null);
  } catch (e) {
    return null;
  }
}

function ceGuardarConfig_(cfg) {
  PropertiesService.getUserProperties().setProperty("ce_config", JSON.stringify(cfg));
}

function ceAbrirPlanilha_(idOuLink) {
  var id = String(idOuLink || "").trim();
  var m = id.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) id = m[1];
  if (!/^[a-zA-Z0-9_-]{20,}$/.test(id)) throw new Error("Esse link não parece de uma planilha do Google. Copie o endereço da planilha aberta.");
  try {
    return SpreadsheetApp.openById(id);
  } catch (e) {
    throw new Error("Não consegui abrir essa planilha. Confira se o link está certo e se ela é sua (ou compartilhada com você para editar).");
  }
}

/** A planilha das compras: a escolhida pela pessoa ou, se nenhuma, esta mesma. */
function cePlanilha_() {
  var cfg = ceConfig_();
  if (cfg && cfg.planilhaId) return ceAbrirPlanilha_(cfg.planilhaId);
  if (ceLinkUnico_()) throw new Error("Escolha a sua planilha primeiro.");
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Escolha a sua planilha primeiro.");
  return ss;
}

function ceAbaInterna_(nome, colunas) {
  var ss = cePlanilha_();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.getRange(1, 1, 1, colunas.length).setValues([colunas]);
    sh.hideSheet();
  }
  return sh;
}

function ceLerTabela_(nome, colunas) {
  var sh = ceAbaInterna_(nome, colunas);
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh
    .getRange(2, 1, n - 1, colunas.length)
    .getValues()
    .map(function (l, i) {
      var o = { _linha: i + 2 };
      colunas.forEach(function (c, j) {
        o[c] = l[j];
      });
      return o;
    });
}

function ceJson_(v, padrao) {
  try {
    return v ? JSON.parse(v) : padrao;
  } catch (e) {
    return padrao;
  }
}

function ceHoje_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function ceHash_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(function (b) {
      return ("0" + (b & 0xff).toString(16)).slice(-2);
    })
    .join("");
}

function ceNovoLote_() {
  return "L-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmm") + "-" + Math.random().toString(36).slice(2, 6);
}

/** Trava única do app: protege também quando várias pessoas usam a mesma planilha (link único). */
function ceTrava_() {
  var t = LockService.getScriptLock();
  if (!t.tryLock(30000)) throw new Error("Há outra operação em andamento. Aguarde alguns segundos e tente de novo.");
  return t;
}

/**
 * Faz uma mudança com a trava. O flush vem ANTES de soltar: sem ele, a próxima pessoa (ou o próximo toque)
 * poderia ler a revisão como estava antes e apagar a correção que acabou de ser feita.
 */
function ceComTrava_(fn) {
  var trava = ceTrava_();
  try {
    var r = fn();
    SpreadsheetApp.flush();
    return r;
  } finally {
    trava.releaseLock();
  }
}

/** Grava linhas nas abas internas sempre como texto (nunca viram fórmula). */
function ceAcrescentarInterna_(sh, linhas) {
  if (!linhas.length) return;
  sh.getRange(sh.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas.map(function (l) { return l.map(ceTextoSeguro); }));
}

function ceTemDrive_() {
  return typeof Drive !== "undefined" && !!Drive.Files;
}

// ---------------------------------------------------------------- estado e configuração

function ceEstado() {
  var cfg = ceConfig_();
  var base = {
    campos: CE_CAMPOS,
    url: ScriptApp.getService().getUrl() || null,
    linkUnico: ceLinkUnico_(),
    versao: CE_VERSAO,
    diagnostico: { driveApi: ceTemDrive_(), gmailApi: typeof Gmail !== "undefined", publicado: !!ScriptApp.getService().getUrl() },
    config: cfg,
    configurado: false,
  };
  var ss;
  try {
    ss = cePlanilha_();
  } catch (e) {
    base.precisaPlanilha = true;
    return base;
  }
  base.planilha = ss.getName();
  base.planilhaPropria = !(cfg && cfg.planilhaId);
  base.abas = ss
    .getSheets()
    .map(function (s) { return s.getName(); })
    .filter(function (n) { return n.indexOf("CE_") !== 0 && n !== CE_ABA_PADROES; });
  base.configurado = !!(cfg && cfg.aba && cfg.mapeamento && cfg.mapeamento.some(Boolean) && ss.getSheetByName(cfg.aba));
  if (!base.configurado) return base;
  var reg = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).filter(function (r) { return !r.desfeito; });
  base.pendentes = Math.max(0, ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND).getLastRow() - 1);
  base.ultimoLote = reg.length ? reg[reg.length - 1].lote : null;
  base.automacao = cfg.automacao || { gmail: false, marcador: "", pasta: false, avisarEmail: false };
  base.sefaz = !!cfg.sefaz;
  base.comprovantes = !!cfg.comprovantes;
  base.valorCheio = !!cfg.valorCheio;
  base.comprovantesId = cfg.comprovantesId || null;
  base.ultimaImportacao = ceJson_(PropertiesService.getUserProperties().getProperty("ce_ultima_importacao"), null);
  return base;
}

/** Usa outra planilha (cola o link). Vazio = volta a usar esta mesma. */
function ceEscolherPlanilha(link) {
  var cfg = ceConfig_() || {};
  if (!String(link || "").trim()) {
    if (ceLinkUnico_()) throw new Error("Cole o link da sua planilha.");
    delete cfg.planilhaId;
  } else {
    cfg.planilhaId = ceAbrirPlanilha_(link).getId();
  }
  delete cfg.aba;
  delete cfg.mapeamento;
  ceGuardarConfig_(cfg);
  return ceEstado();
}

/** Lê o cabeçalho da aba e sugere o que vai em cada coluna. */
function ceLerCabecalho(aba, granularidade) {
  var sh = cePlanilha_().getSheetByName(aba);
  if (!sh) throw new Error("A aba “" + aba + "” não existe.");
  var ult = Math.min(Math.max(sh.getLastRow(), 1), 400);
  var cols = Math.max(sh.getLastColumn(), 1);
  var vals = sh.getRange(1, 1, ult, cols).getDisplayValues();
  var forms = sh.getRange(1, 1, ult, cols).getFormulas();
  var linhaCab = ceDetectarCabecalho(vals);
  var comb = forms.map(function (l, r) {
    return l.map(function (f, c) { return f || vals[r][c]; });
  });
  var analise = ceAnalisarAba(comb, vals, linhaCab);
  var cab = vals[linhaCab - 1].map(function (x) { return String(x).trim(); });
  return {
    linhaCabecalho: linhaCab,
    cabecalhos: cab,
    colunasFormula: analise.colunasFormula,
    proposta: ceProporMapeamento(cab, granularidade || "item", analise.colunasFormula),
    linhasComDados: analise.ultimaLinha - linhaCab,
    temTotais: !!analise.linhaTotais,
  };
}

function ceSalvarConfig(novo) {
  if (!novo || !novo.aba || !novo.mapeamento || !novo.mapeamento.some(Boolean)) throw new Error("Escolha a aba e pelo menos uma coluna.");
  var usados = {};
  novo.mapeamento.forEach(function (c, i) {
    if (!c) return;
    if (usados[c]) throw new Error("O campo “" + ceRotulo(c) + "” está em duas colunas.");
    if ((novo.colunasFormula || []).indexOf(i) >= 0) throw new Error("Uma coluna com fórmula não pode receber dados.");
    usados[c] = true;
  });
  var cfg = ceConfig_() || {};
  ["aba", "granularidade", "linhaCabecalho", "mapeamento", "colunasFormula"].forEach(function (k) { cfg[k] = novo[k]; });
  ceGuardarConfig_(cfg);
  return ceEstado();
}

// ---------------------------------------------------------------- o que já está na planilha (com cache)

/** Lê a aba (só leitura). Com "limite", só as últimas linhas: a planilha grande não deixa o app lento. */
function ceRegistrosPlanilha_(cfg, limite) {
  var sh = cePlanilha_().getSheetByName(cfg.aba);
  if (!sh || sh.getLastRow() <= cfg.linhaCabecalho) return { registros: [], sh: sh };
  var inicio = cfg.linhaCabecalho + 1;
  if (limite) inicio = Math.max(inicio, sh.getLastRow() - limite + 1);
  var faixa = sh.getRange(inicio, 1, sh.getLastRow() - inicio + 1, Math.max(sh.getLastColumn(), cfg.mapeamento.length));
  var vals = faixa.getDisplayValues();
  // Datas e números vêm da célula, não da tela: "nov/26" ou um valor arredondado não atrapalham.
  var crus = faixa.getValues();
  cfg.mapeamento.forEach(function (campo, c) {
    var ehData = CE_DATAS.indexOf(campo) >= 0, ehNum = CE_NUMERICOS.indexOf(campo) >= 0;
    if (!ehData && !ehNum) return;
    vals.forEach(function (l, i) {
      var v = crus[i][c];
      if (ehData && Object.prototype.toString.call(v) === "[object Date]") l[c] = ceData(v) || l[c];
      else if (ehNum && typeof v === "number") l[c] = v;
    });
  });
  return { registros: ceRegistrosDaGrade(vals, cfg.mapeamento), sh: sh };
}

/** Chaves de duplicata e preços de referência. Guardado por 10 min (muda sozinho quando a aba cresce). */
function ceIndice_(cfg) {
  var sh = cePlanilha_().getSheetByName(cfg.aba);
  var vazio = { chaves: {}, precos: {}, fornecedores: {}, categorias: {} };
  if (!sh) return vazio;
  var cache = CacheService.getUserCache();
  var chave = "ce_idx4_" + (cache ? cache.get("ce_idx_versao") || "0" : "0") + "_" + cePlanilha_().getId().slice(0, 20) + "_" + cfg.aba.slice(0, 40) + "_" + sh.getLastRow() + "_" + sh.getLastColumn();
  var guardado = cache ? cache.get(chave) : null;
  if (guardado) return ceJson_(guardado, vazio);
  var idx = ceIndiceDaPlanilha(ceRegistrosPlanilha_(cfg, CE_LINHAS_INDICE).registros, ceNomes_(cfg));
  var texto = JSON.stringify(idx);
  if (cache && texto.length < 95000) cache.put(chave, texto, 600);
  return idx;
}

/** Depois de lançar ou desfazer, o que estava guardado não vale mais. */
function ceEsquecerIndice_() {
  try { CacheService.getUserCache().put("ce_idx_versao", String(Date.now()), 21600); } catch (e) { /* sem cache */ }
}

// ---------------------------------------------------------------- comprovantes (opcional) no Drive da pessoa

function cePastaPorNome_(mae, nome) {
  var achadas = mae.getFoldersByName(nome);
  return achadas.hasNext() ? achadas.next() : mae.createFolder(nome);
}

/** Guarda o arquivo da nota em "Compras Express — Comprovantes/AAAA-MM". Falhou = a nota não entra na revisão. */
function ceGuardarComprovante_(cfg, nome, partes, data) {
  try {
    var mae = DriveApp.getFolderById(cfg.comprovantesId);
    var pasta = cePastaPorNome_(mae, (ceData(data) || ceHoje_()).slice(0, 7));
    return partes.map(function (p, i) {
      var n = partes.length > 1 ? nome.replace(/(\.\w+)?$/, " (parte " + (i + 1) + ")$1") : nome;
      return pasta.createFile(Utilities.newBlob(p.bytes, p.mime || "image/jpeg", n)).getId();
    });
  } catch (e) {
    throw new Error("Não consegui guardar o comprovante no Drive, por isso a nota não entrou. Tente de novo ou desligue essa opção em Ajustes.");
  }
}

function ceLinkDrive_(id) {
  return "https://drive.google.com/file/d/" + id + "/view";
}

/** Manda para a lixeira só os comprovantes que o próprio app criou. */
function ceJogarForaComprovantes_(ids) {
  (ids || []).forEach(function (id) {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* já não existe */ }
  });
}

// ---------------------------------------------------------------- leitura dos arquivos

function ceOcr_(blob) {
  if (!ceTemDrive_()) throw new Error("Falta ativar o serviço “Drive API” no Apps Script (veja o guia de instalação).");
  var nome = "CE-temporario-" + Date.now();
  var arq;
  if (Drive.Files.create) {
    arq = Drive.Files.create({ name: nome, mimeType: MimeType.GOOGLE_DOCS }, blob, { ocrLanguage: "pt" });
  } else {
    arq = Drive.Files.insert({ title: nome, mimeType: blob.getContentType() }, blob, { ocr: true, ocrLanguage: "pt" });
  }
  try {
    return DocumentApp.openById(arq.id).getBody().getText();
  } finally {
    try {
      if (Drive.Files.remove) Drive.Files.remove(arq.id);
      else DriveApp.getFileById(arq.id).setTrashed(true);
    } catch (e) {
      try { DriveApp.getFileById(arq.id).setTrashed(true); } catch (e2) { /* o Drive apaga sozinho da lixeira */ }
    }
  }
}

function ceDePara_() {
  var t = {};
  ceLerTabela_(CE_ABA_DEPARA, ["campo", "de", "para"]).forEach(function (r) {
    t[r.campo + "|" + r.de] = r.para;
  });
  return t;
}

/** Chaves de duplicata do que está na revisão e do que já foi lançado (e não desfeito). */
function ceChavesInternas_(pend, reg, ignorarArquivoId) {
  var outras = {};
  pend.forEach(function (p) {
    if (p.arquivoId === ignorarArquivoId) return;
    (ceJson_(p.doc, {}).chaves || []).forEach(function (k) { outras[k] = "na revisão (" + p.arquivo + ")"; });
  });
  reg.forEach(function (r) {
    ceJson_(r.chaves, []).forEach(function (k) { outras[k] = "lote " + r.lote; });
  });
  return outras;
}

function ceAcharDuplicata_(chaves, idxChaves, outras) {
  var dup = null;
  chaves.forEach(function (k) {
    if (dup) return;
    if (idxChaves[k]) dup = "Já está na planilha (" + ceExplicarChave(k) + ").";
    else if (outras[k]) dup = "Repetida: " + outras[k] + " (" + ceExplicarChave(k) + ").";
  });
  return dup;
}

/** Avisos de preço (só avisam; nunca mudam valor). */
function ceAvisosPreco_(linhas, precos, cfg) {
  var nomes = ceNomes_(cfg);
  return linhas.map(function (l) {
    var m = ceAlertaPreco(precos, ceNomePrincipal(l, nomes).descricao, l.unitario);
    return m ? [{ nivel: "aviso", campo: "unitario", msg: m }] : [];
  });
}

/**
 * Núcleo comum (celular, Gmail e pasta do Drive): lê, confere e põe na revisão.
 * partes: [{ bytes, mime }] — mais de uma parte = várias fotos da MESMA nota.
 * origem (opcional): { link, driveId } de onde o arquivo já está guardado (Gmail ou pasta do Drive).
 */
function ceProcessarConteudo_(nome, partes, codigo, origem) {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) return { ok: false, mensagem: "Configure a planilha primeiro." };
  var dadosCodigo = codigo ? ceDadosDoCodigo(codigo) : null;
  if (!partes.length && !dadosCodigo) return { ok: false, mensagem: "O código não é de uma nota fiscal. Tire uma foto da nota." };
  var todos = [];
  partes.forEach(function (p) { todos = todos.concat(p.bytes); });
  // Só o código (sem foto): a "impressão digital" é a chave de acesso.
  var hash = partes.length ? ceHash_(todos) : ceHash_(Utilities.newBlob("codigo:" + dadosCodigo.chave).getBytes());
  var repetido = ceJaVisto_(hash);
  if (repetido) return repetido;

  nome = String(nome || "arquivo").slice(0, 150);
  var ehXml = partes.length === 1 && (/\.xml$/i.test(nome) || /xml/.test(partes[0].mime || ""));
  var doc;
  if (!partes.length) {
    doc = { origem: "codigo", fornecedor: null, cnpj: null, numero: null, data: null, chave: null, total: null, acrescimos: 0, desconto: 0, itens: [], incertos: [] };
  } else if (ehXml) {
    doc = ceLerXml(Utilities.newBlob(partes[0].bytes).getDataAsString("UTF-8"));
  } else {
    var textos = partes.map(function (p, i) {
      return ceOcr_(Utilities.newBlob(p.bytes, p.mime || "image/jpeg", "parte-" + (i + 1)));
    });
    var texto = textos.join("\n");
    if (texto.replace(/\s/g, "").length < 20 && !dadosCodigo) {
      return { ok: false, mensagem: "Não consegui ler texto neste arquivo. Tire outra foto, mais nítida e de frente." };
    }
    doc = ceLerTexto(texto);
  }
  if (dadosCodigo) doc = ceAplicarCodigo(doc, dadosCodigo);
  if (dadosCodigo && cfg.sefaz && !ehXml) ceItensDaSefaz_(doc, codigo);

  var arquivoId = Utilities.getUuid();
  var linhas = ceLinhasDoDocumento(doc, { granularidade: cfg.granularidade || "item", arquivo: nome, lote: "revisao", valor: cfg.valorCheio ? "cheio" : "pago" });
  doc.valor = cfg.valorCheio ? "cheio" : "pago";

  // De/para: o que você já corrigiu antes é aplicado (com aviso informativo).
  var dp = ceDePara_();
  var notas = [];
  linhas.forEach(function (l) {
    ["descricao", "fornecedor"].forEach(function (c) {
      var para = l[c] ? dp[c + "|" + ceNormalizar(l[c])] : null;
      if (para && para !== l[c]) {
        notas.push("“" + l[c] + "” → “" + para + "”");
        l["_orig_" + c] = l[c];
        l[c] = para;
      }
    });
  });

  // O que já está na planilha: fornecedor pelo CNPJ e categoria pela mesma descrição (só correspondência exata).
  var idx = ceIndice_(cfg);
  notas = notas.concat(ceAplicarHistorico(linhas, doc, idx));

  var pend = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND);
  var reg = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).filter(function (r) { return !r.desfeito; });
  var chaves = ceChavesDaNota(linhas[0], doc.desconto, doc.valor);
  var duplicata = ceAcharDuplicata_(chaves, idx.chaves, ceChavesInternas_(pend, reg, null));
  var probs = ceValidar(linhas, doc, { hoje: ceHoje_(), granularidade: cfg.granularidade || "item", mapeados: cfg.mapeamento.filter(Boolean) });
  var precos = ceAvisosPreco_(linhas, idx.precos, cfg);
  var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
  origem = origem || {};
  var guardados = cfg.comprovantes && partes.length && !origem.driveId ? ceGuardarComprovante_(cfg, nome, partes, linhas[0].data) : [];
  var links = origem.driveId ? [ceLinkDrive_(origem.driveId)] : guardados.map(ceLinkDrive_);
  linhas.forEach(function (l) { l.comprovante = links.length ? links.join(" ") : null; });
  var docInfo = JSON.stringify({
    chaves: chaves, acrescimos: doc.acrescimos, desconto: doc.desconto, valor: doc.valor, incertos: doc.incertos, avisos: doc.avisos || [], origem: doc.origem,
    links: links.length ? links : origem.link ? [origem.link] : [], guardados: guardados,
  });
  var novas = linhas.map(function (l, i) {
    var p = probs[i].concat(precos[i]);
    if (notas.length) p.push({ nivel: "info", msg: "Ajustado pelo que já está na planilha ou pelo que você ensinou: " + notas.join(", ") + "." });
    var validades = (cfg.granularidade || "item") === "item" && doc.itens[i] ? doc.itens[i].validades || [] : [];
    if (validades.length > 1) p.push({ nivel: "info", msg: "Este item veio com validades diferentes (" + validades.map(ceDataBR).join(", ") + "). Ficou a que vence primeiro." });
    return [Utilities.getUuid(), "revisao", arquivoId, nome, hash, docInfo, i, JSON.stringify(l), JSON.stringify(p), ceCor(p, !!duplicata), duplicata || "", false, false, new Date()];
  });
  var deNovo;
  try {
    deNovo = ceComTrava_(function () {
      // Confere de novo dentro da trava: dois envios do mesmo arquivo ao mesmo tempo não duplicam.
      var visto = ceJaVisto_(hash);
      if (!visto) ceAcrescentarInterna_(sh, novas);
      return visto;
    });
  } catch (e) {
    ceJogarForaComprovantes_(guardados);
    throw e;
  }
  if (deNovo) {
    ceJogarForaComprovantes_(guardados);
    return deNovo;
  }
  var como = ehXml ? "XML lido" : doc.sefaz ? "Itens do site da Sefaz" : dadosCodigo && doc.chave ? "Código lido" : "Texto reconhecido";
  return { ok: true, linhas: novas.length, arquivoId: arquivoId, mensagem: como + ": " + novas.length + " linha(s)" + (duplicata ? " — possível duplicata" : "") };
}

/** Já está na revisão ou já foi lançado? (idempotência por "impressão digital" do arquivo) */
function ceJaVisto_(hash) {
  var pend = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND);
  if (pend.some(function (p) { return p.hash === hash; })) return { ok: false, repetido: true, mensagem: "Este arquivo já está na revisão." };
  var reg = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).filter(function (r) { return !r.desfeito; });
  var jaLancado = reg.filter(function (r) { return r.hash === hash; })[0];
  if (jaLancado) return { ok: false, repetido: true, mensagem: "Este arquivo já foi lançado (lote " + jaLancado.lote + ")." };
  return null;
}

/**
 * Experimental (ligado em Ajustes): com o QR Code do cupom (NFC-e), busca os itens no site oficial da Sefaz.
 * Só abre endereço .gov.br. Os itens só são usados se cada um conferir (qtd × unitário = total) e a soma bater
 * com o total da nota. Se não der, fica o que foi lido e aparece um aviso.
 */
function ceItensDaSefaz_(doc, codigo) {
  var k = ceDadosDaChave(doc.chave);
  if (!k || k.modelo !== "65") return;
  var url = String(codigo).trim();
  doc.avisos = doc.avisos || [];
  if (!ceUrlSefazPermitida(url)) return;
  try {
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (resp.getResponseCode() !== 200) throw new Error("site indisponível");
    var lido = ceLerTexto(ceTextoDaSefaz(resp.getContentText()));
    var soma = lido.itens.reduce(function (a, i) { return a + i.total; }, 0);
    var total = doc.total !== null && doc.total !== undefined ? doc.total : lido.total;
    if (!lido.itens.length || total === null || total === undefined || Math.abs(soma - (lido.desconto || 0) - total) > 0.05) throw new Error("itens não conferem");
    doc.itens = lido.itens;
    doc.desconto = lido.desconto || 0;
    if (doc.total === null || doc.total === undefined) {
      doc.total = lido.total;
      doc.incertos = (doc.incertos || []).concat(["total_nota"]);
    }
    if (!doc.fornecedor && lido.fornecedor) {
      doc.fornecedor = lido.fornecedor;
      doc.incertos = (doc.incertos || []).concat(["fornecedor"]);
    }
    if (!doc.data && lido.data) {
      doc.data = lido.data;
      doc.incertos = (doc.incertos || []).concat(["data"]);
    }
    doc.sefaz = true;
  } catch (e) {
    doc.avisos.push({ campo: "descricao", msg: "Não deu para usar os itens do site da Sefaz (" + (e && e.message ? e.message : "erro") + "). Confira os itens." });
  }
}

/**
 * Recebe do celular UM arquivo ({nome, mime, base64}) ou várias fotos da mesma nota
 * ({nome, partes:[{mime, base64}]}), e o conteúdo do código de barras/QR, se a câmera achou.
 * Um arquivo com problema não atrapalha os outros: o erro volta só para ele.
 */
function ceProcessar(arq) {
  try {
    var lista = arq.partes || (arq.base64 ? [{ mime: arq.mime, base64: arq.base64 }] : []);
    var partes = lista.map(function (p) {
      return { mime: p.mime, bytes: Utilities.base64Decode(p.base64) };
    });
    if (partes.length > 8 || (!partes.length && !arq.codigo)) return { ok: false, mensagem: "Envie de 1 a 8 fotos por nota." };
    return ceProcessarConteudo_(arq.nome, partes, arq.codigo || null);
  } catch (e) {
    return { ok: false, mensagem: e && e.message ? e.message : "Erro ao ler este arquivo." };
  }
}

// ---------------------------------------------------------------- revisão

function cePendentes() {
  var cfg = ceConfig_() || {}, padroes = null, nomes = null;
  // Um problema na tabela de valores padrão não pode travar a revisão.
  try {
    nomes = ceNomes_(cfg);
    padroes = ceIndicePadroes(ceLerPadroes_(), ceSemUnidade_(cfg), nomes).idx;
  } catch (e) { padroes = null; }
  return ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).map(function (p) {
    var info = ceJson_(p.doc, {}), v = ceJson_(p.valores, {});
    v.desconto_nota = info.desconto || null;
    var pago = v.total_item === null || v.total_item === undefined ? null : v.total_item - (info.valor === "cheio" ? v.desconto || 0 : 0);
    var padrao = padroes && cfg.granularidade !== "nota" ? padroes[ceRaiz(nomes, ceChaveProduto(v.descricao, v.unidade, ceSemUnidade_(cfg)))] : null;
    return {
      valor: info.valor === "cheio" ? "cheio" : "pago",
      previsto: padrao ? ceComparar(padrao, v.quantidade, pago) : null,
      links: info.links || [],
      origem: info.origem || "",
      id: p.id,
      arquivoId: p.arquivoId,
      arquivo: p.arquivo,
      valores: v,
      problemas: ceJson_(p.problemas, []),
      cor: p.cor,
      duplicata: p.duplicata || null,
      aprovada: p.aprovada === true,
      forcada: p.forcada === true,
    };
  });
}

/** Depois de uma correção: recalcula chaves de duplicata, avisos e cores do arquivo todo. */
function ceRevalidarArquivo_(arquivoId) {
  var cfg = ceConfig_();
  var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
  var todas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND);
  var linhas = todas.filter(function (p) { return p.arquivoId === arquivoId; });
  if (!linhas.length) return;
  var info = ceJson_(linhas[0].doc, {});
  var vals = linhas.map(function (p) { return ceJson_(p.valores, {}); });
  var idx = ceIndice_(cfg);
  var reg = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).filter(function (r) { return !r.desfeito; });
  info.chaves = ceChavesDaNota(vals[0], info.desconto, info.valor);
  // Parte desta mesma nota já foi lançada? O resto dela não é "repetida" de si mesma, nem precisa somar o total.
  var daMesma = {}, parcial = false;
  reg = reg.filter(function (r) {
    if (r.hash !== linhas[0].hash) return true;
    parcial = true;
    ceJson_(r.chaves, []).forEach(function (k) { daMesma[k] = 1; });
    return false;
  });
  var outrasChaves = info.chaves.filter(function (k) { return !daMesma[k]; });
  var duplicata = ceAcharDuplicata_(outrasChaves, idx.chaves, ceChavesInternas_(todas, reg, arquivoId));
  var probs = ceValidar(vals, { parcial: parcial, acrescimos: info.acrescimos, desconto: info.desconto, valor: info.valor, incertos: info.incertos || [], avisos: info.avisos || [] }, {
    hoje: ceHoje_(),
    granularidade: cfg.granularidade || "item",
    mapeados: cfg.mapeamento.filter(Boolean),
  });
  var precos = ceAvisosPreco_(vals, idx.precos, cfg);
  var c0 = CE_COL_PEND.indexOf("doc") + 1;
  linhas.forEach(function (p, i) {
    // As notas informativas ("ajustado pelo que você ensinou") continuam aparecendo depois de uma correção.
    var infos = ceJson_(p.problemas, []).filter(function (x) { return x.nivel === "info"; });
    var pr = probs[i].concat(precos[i], infos);
    var cor = ceCor(pr, !!duplicata);
    var forcada = p.forcada === true && cor === "vermelho";
    var aprovada = p.aprovada === true && (cor !== "vermelho" || forcada);
    sh.getRange(p._linha, c0).setValue(JSON.stringify(info));
    sh.getRange(p._linha, CE_COL_PEND.indexOf("problemas") + 1, 1, 6).setValues([[JSON.stringify(pr), cor, duplicata || "", aprovada, forcada, p.criado]]);
  });
}

/** Edição de um campo. Campos da nota valem para todos os itens do mesmo arquivo. Ensina o de/para. */
function ceEditar(id, campo, valor) {
  return ceComTrava_(function () { return ceEditar_(id, campo, valor); });
}

function ceEditar_(id, campo, valor) {
  var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
  var todas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND);
  var alvo = todas.filter(function (p) { return p.id === id; })[0];
  if (!alvo) throw new Error("Linha não encontrada.");
  if (campo === "desconto_nota" || campo === "desconto") return ceEditarDesconto_(alvo, campo, valor, todas);
  var daNota = CE_CAMPOS_NOTA.indexOf(campo) >= 0;
  if (!CE_CAMPOS.some(function (c) { return c[0] === campo; }) || ["lote", "arquivo", "comprovante", "total_cheio"].indexOf(campo) >= 0) throw new Error("Este campo não pode ser mudado.");
  var texto = valor === null || valor === undefined ? "" : String(valor).trim();
  var limpo = null;
  if (texto && CE_NUMERICOS.indexOf(campo) >= 0) {
    limpo = ceNumero(texto);
    // Antes, um número mal digitado sumia sem aviso.
    if (limpo === null) throw new Error(ceRotulo(campo) + ": “" + texto + "” não é um número. O valor anterior foi mantido.");
  } else if (texto && CE_DATAS.indexOf(campo) >= 0) {
    limpo = ceData(texto);
    if (!limpo) throw new Error(ceRotulo(campo) + ": “" + texto + "” não é uma data. Use dia/mês/ano, como 05/11/2026.");
  } else if (texto) limpo = texto;
  todas
    .filter(function (p) { return daNota ? p.arquivoId === alvo.arquivoId : p.id === id; })
    .forEach(function (p) {
      var v = ceJson_(p.valores, {});
      var antes = v["_orig_" + campo] || v[campo];
      v[campo] = limpo;
      // A usuária conferiu este campo: sai o aviso de "lido do texto da imagem" e o do código.
      var info = ceJson_(p.doc, {});
      info.incertos = (info.incertos || []).filter(function (c) { return c !== campo; });
      info.avisos = (info.avisos || []).filter(function (a) { return a.campo !== campo; });
      sh.getRange(p._linha, CE_COL_PEND.indexOf("doc") + 1).setValue(JSON.stringify(info));
      sh.getRange(p._linha, CE_COL_PEND.indexOf("valores") + 1).setValue(JSON.stringify(v));
      if (p.id === id && (campo === "descricao" || campo === "fornecedor") && antes && limpo && ceNormalizar(antes) !== ceNormalizar(limpo)) {
        ceAcrescentarInterna_(ceAbaInterna_(CE_ABA_DEPARA, ["campo", "de", "para"]), [[campo, ceNormalizar(antes), limpo]]);
      }
    });
  if (campo === "cnpj" && limpo) ceFornecedorPeloCnpj_(alvo.arquivoId);
  ceRevalidarArquivo_(alvo.arquivoId);
  return cePendentes();
}

/** Grava de volta os valores das linhas de uma nota e a informação comum dela. */
function ceGravarNota_(linhas, vals, info) {
  var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
  linhas.forEach(function (p, i) {
    sh.getRange(p._linha, CE_COL_PEND.indexOf("doc") + 1).setValue(JSON.stringify(info));
    sh.getRange(p._linha, CE_COL_PEND.indexOf("valores") + 1).setValue(JSON.stringify(vals[i]));
  });
}

/**
 * Desconto digitado. O valor cheio de cada item e o total pago da nota são o que está escrito no papel: não mudam;
 * o que muda é o valor pago do item (cheio − desconto) e o total cheio da nota (pago + desconto).
 */
function ceEditarDesconto_(alvo, campo, valor, todas) {
  var porNota = (ceConfig_().granularidade || "item") === "nota";
  var linhas = todas.filter(function (p) { return p.arquivoId === alvo.arquivoId; });
  var vals = linhas.map(function (p) { return ceJson_(p.valores, {}); }), info = ceJson_(linhas[0].doc, {});
  var texto = String(valor === null || valor === undefined ? "" : valor).trim(), n = texto ? ceNumero(texto) : 0;
  if (n === null || n < 0) throw new Error("Desconto: “" + texto + "” não é um valor. Digite em reais, como 12,50. O anterior foi mantido.");
  var modo = info.valor === "cheio" ? "cheio" : "pago", antes = info.desconto || 0, depois = n;
  // Mudou um desconto: a divisão calculada antes não vale mais (o botão de dividir volta a aparecer).
  vals = ceTirarRateio(vals, modo);
  if (!porNota && (campo === "desconto" || linhas.length === 1)) {
    linhas.forEach(function (p, i) {
      if (p.id !== alvo.id) return;
      var cheio = vals[i].total_item === null || vals[i].total_item === undefined ? null : vals[i].total_item + (modo === "pago" ? vals[i].desconto || 0 : 0);
      if (cheio !== null && n > cheio) throw new Error("O desconto (" + ceMoeda(n) + ") é maior que o valor do item (" + ceMoeda(cheio) + "). O anterior foi mantido.");
      vals[i] = ceTrocarValor(vals[i], modo, modo, texto ? n : null);
      // Digitado pela pessoa (até zero): dividir o desconto da nota não mexe neste item.
      if (texto) vals[i]._desconto_fixo = true;
      else delete vals[i]._desconto_fixo;
    });
    if (campo === "desconto") depois = Math.max(antes, ceArred(vals.reduce(function (a, v) { return a + (v.desconto || 0); }, 0)));
  }
  vals.forEach(function (v) {
    if (modo === "cheio" && v.total_nota !== null && v.total_nota !== undefined) v.total_nota = ceArred(v.total_nota + depois - antes);
    if (porNota) {
      if (modo === "cheio" && v.total_item !== null && v.total_item !== undefined) v.total_item = ceArred(v.total_item + depois - antes);
      v.desconto = texto ? n : null;
    }
  });
  info.desconto = depois;
  info.avisos = (info.avisos || []).filter(function (a) { return a.campo !== "desconto_nota"; });
  ceGravarNota_(linhas, vals, info);
  ceRevalidarArquivo_(alvo.arquivoId);
  return cePendentes();
}

/** Botão "Dividir o desconto entre os itens" (e o de desfazer). Só na revisão e só a pedido da pessoa. */
function ceDividirDesconto(arquivoId, dividir) {
  return ceComTrava_(function () {
    if ((ceConfig_().granularidade || "item") === "nota") throw new Error("Na sua planilha cada linha é uma nota inteira: não há itens para dividir.");
    var linhas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) { return p.arquivoId === arquivoId; });
    if (!linhas.length) throw new Error("Esta nota não está mais na revisão.");
    var info = ceJson_(linhas[0].doc, {}), vals = linhas.map(function (p) { return ceJson_(p.valores, {}); });
    if (dividir) {
      var parcial = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).some(function (r) { return !r.desfeito && r.hash === linhas[0].hash; });
      if (parcial) throw new Error("Parte desta nota já foi lançada, então a divisão ficaria errada. Preencha o desconto em cada item.");
      vals = ceRatearDesconto(vals, info);
    } else vals = ceTirarRateio(vals, info.valor);
    ceGravarNota_(linhas, vals, info);
    ceRevalidarArquivo_(arquivoId);
    // O valor do item mudou: a conferência feita antes não vale para o número novo.
    var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    linhas.forEach(function (p) { if (p.aprovada === true) sh.getRange(p._linha, CE_COL_PEND.indexOf("aprovada") + 1).setValue(false); });
    return cePendentes();
  });
}

/** Escolha da pessoa, nota por nota: lançar o valor "pago" (com desconto) ou "cheio" (sem desconto). */
function ceEscolherValor(arquivoId, modo) {
  if (modo !== "cheio" && modo !== "pago") throw new Error("Escolha o valor pago ou o valor cheio.");
  return ceComTrava_(function () {
    var linhas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) { return p.arquivoId === arquivoId; });
    if (!linhas.length) throw new Error("Esta nota não está mais na revisão.");
    var info = ceJson_(linhas[0].doc, {}), de = info.valor === "cheio" ? "cheio" : "pago";
    if (de !== modo) {
      var vals = linhas.map(function (p) {
        var v = ceTrocarValor(ceJson_(p.valores, {}), de, modo);
        if (v.total_nota !== null && v.total_nota !== undefined) v.total_nota = ceArred(v.total_nota + (modo === "cheio" ? 1 : -1) * (info.desconto || 0));
        return v;
      });
      info.valor = modo;
      ceGravarNota_(linhas, vals, info);
      ceRevalidarArquivo_(arquivoId);
    }
    return cePendentes();
  });
}

/** Depois de corrigir o CNPJ: se ele já está na planilha, o fornecedor fica com o mesmo nome de lá. */
function ceFornecedorPeloCnpj_(arquivoId) {
  var cfg = ceConfig_();
  var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
  var linhas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) { return p.arquivoId === arquivoId; });
  var vals = linhas.map(function (p) { return ceJson_(p.valores, {}); });
  var info = ceJson_(linhas[0].doc, {});
  var idx = ceIndice_(cfg);
  var nome = idx.fornecedores[ceDigitos(vals[0].cnpj)];
  if (!nome) return;
  linhas.forEach(function (p, i) {
    vals[i].fornecedor = nome;
    info.incertos = (info.incertos || []).filter(function (c) { return c !== "fornecedor"; });
    sh.getRange(p._linha, CE_COL_PEND.indexOf("doc") + 1).setValue(JSON.stringify(info));
    sh.getRange(p._linha, CE_COL_PEND.indexOf("valores") + 1).setValue(JSON.stringify(vals[i]));
  });
}

function ceAprovar(id, aprovada, forcar) {
  return ceComTrava_(function () {
    var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    var p = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (x) { return x.id === id; })[0];
    if (!p) throw new Error("Linha não encontrada.");
    if (aprovada && p.cor === "vermelho" && !forcar) throw new Error("Linha vermelha: corrija ou use “Lançar mesmo assim”.");
    sh.getRange(p._linha, CE_COL_PEND.indexOf("aprovada") + 1, 1, 2).setValues([[!!aprovada, !!(aprovada && p.cor === "vermelho" && forcar)]]);
    return cePendentes();
  });
}

/** Várias caixinhas de uma vez: { id: true/false }. Linha vermelha nunca é marcada por aqui. */
function ceAprovarVarias(mapa) {
  return ceComTrava_(function () {
    var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).forEach(function (p) {
      if (!Object.prototype.hasOwnProperty.call(mapa || {}, p.id)) return;
      var sim = mapa[p.id] === true;
      if (sim && p.cor === "vermelho") return;
      sh.getRange(p._linha, CE_COL_PEND.indexOf("aprovada") + 1, 1, 2).setValues([[sim, false]]);
    });
    return cePendentes();
  });
}

/** Só marca as caixinhas das verdes. Lançar continua exigindo o clique. */
function ceAprovarVerdes() {
  return ceComTrava_(function () {
    var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).forEach(function (p) {
      if (p.cor === "verde" && p.aprovada !== true) sh.getRange(p._linha, CE_COL_PEND.indexOf("aprovada") + 1).setValue(true);
    });
    return cePendentes();
  });
}

/** Quem estava vermelha por repetir um arquivo que saiu da revisão é conferida de novo. */
function ceReverRepetidas_() {
  var ids = {};
  ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).forEach(function (p) {
    if (/^Repetida: na revisão/.test(p.duplicata)) ids[p.arquivoId] = 1;
  });
  Object.keys(ids).forEach(ceRevalidarArquivo_);
}

/** Tira um arquivo da revisão (não mexe na planilha). */
function ceDescartarArquivo(arquivoId) {
  return ceComTrava_(function () {
    var sh = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    var linhas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) { return p.arquivoId === arquivoId; });
    if (!linhas.length) return cePendentes();
    linhas
      .map(function (p) { return p._linha; })
      .sort(function (a, b) { return b - a; })
      .forEach(function (n) { sh.deleteRow(n); });
    // Se parte da nota já foi lançada, o comprovante dela continua guardado.
    var jaLancada = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).some(function (r) { return r.hash === linhas[0].hash && !r.desfeito; });
    if (!jaLancada) ceJogarForaComprovantes_(ceJson_(linhas[0].doc, {}).guardados);
    ceReverRepetidas_();
    return cePendentes();
  });
}

/** Item que a foto não pegou: linha vazia (amarela) na mesma nota, para preencher à mão. */
function ceAdicionarItem(arquivoId) {
  return ceComTrava_(function () {
    var cfg = ceConfig_();
    if ((cfg.granularidade || "item") === "nota") throw new Error("Na sua planilha cada linha é uma nota inteira: não há itens para adicionar.");
    var linhas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) { return p.arquivoId === arquivoId; });
    if (!linhas.length) throw new Error("Esta nota não está mais na revisão.");
    var base = linhas[0], v = ceJson_(base.valores, {}), novo = {};
    CE_CAMPOS_NOTA.concat(["arquivo", "lote", "comprovante"]).forEach(function (c) { novo[c] = v[c] === undefined ? null : v[c]; });
    ["descricao", "categoria", "quantidade", "unidade", "unitario", "total_item", "desconto", "lote_produto", "validade"].forEach(function (c) { novo[c] = null; });
    var indice = Math.max.apply(null, linhas.map(function (p) { return Number(p.indice) || 0; })) + 1;
    ceAcrescentarInterna_(ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND), [
      [Utilities.getUuid(), "revisao", arquivoId, base.arquivo, base.hash, base.doc, indice, JSON.stringify(novo), "[]", "amarelo", base.duplicata || "", false, false, new Date()],
    ]);
    ceRevalidarArquivo_(arquivoId);
    return cePendentes();
  });
}

/** Tira um item da revisão (ex.: linha que não era produto). Se era o único, use "Tirar esta nota". */
function ceRemoverItem(id) {
  return ceComTrava_(function () {
    var todas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND);
    var alvo = todas.filter(function (p) { return p.id === id; })[0];
    if (!alvo) return cePendentes();
    if (todas.filter(function (p) { return p.arquivoId === alvo.arquivoId; }).length < 2) throw new Error("Este é o único item. Para tirar, use “Tirar esta nota da revisão”.");
    ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND).deleteRow(alvo._linha);
    ceRevalidarArquivo_(alvo.arquivoId);
    return cePendentes();
  });
}

/** Compra sem nota (ou que o leitor não entendeu): começa vazia e passa pela mesma conferência. */
function ceNovaManual() {
  return ceComTrava_(function () {
    var cfg = ceConfig_();
    if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
    var id = Utilities.getUuid();
    var nome = "Digitada à mão em " + ceDataBR(ceHoje_());
    var linha = ceLinhasDoDocumento({ data: null, fornecedor: null, cnpj: null, numero: null, chave: null, total: null, itens: [] }, { granularidade: cfg.granularidade || "item", arquivo: nome, lote: "revisao" })[0];
    var info = JSON.stringify({ chaves: [], acrescimos: 0, desconto: 0, valor: cfg.valorCheio ? "cheio" : "pago", incertos: [], avisos: [], origem: "manual", links: [], guardados: [] });
    ceAcrescentarInterna_(ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND), [
      [Utilities.getUuid(), "revisao", id, nome, "manual-" + id, info, 0, JSON.stringify(linha), "[]", "amarelo", "", false, false, new Date()],
    ]);
    ceRevalidarArquivo_(id);
    return cePendentes();
  });
}

// ---------------------------------------------------------------- lançar (só acrescenta) e desfazer

/** ids: as linhas que a pessoa está vendo marcadas na tela. Nada além delas é lançado. */
function ceLancar(ids) {
  var trava = ceTrava_();
  try {
    var cfg = ceConfig_();
    var sh = cePlanilha_().getSheetByName(cfg.aba);
    if (!sh) throw new Error("A aba “" + cfg.aba + "” não existe mais. Configure de novo.");
    var shPend = ceAbaInterna_(CE_ABA_PENDENTES, CE_COL_PEND);
    var aprovadas = ceLerTabela_(CE_ABA_PENDENTES, CE_COL_PEND).filter(function (p) {
      return p.aprovada === true && (p.cor !== "vermelho" || p.forcada === true) && (!ids || ids.indexOf(p.id) >= 0);
    });
    if (!aprovadas.length) return { lancadas: 0, mensagem: "Nenhuma linha aprovada." };

    var lote = ceNovoLote_();
    var n = aprovadas.length;
    var ultCol = Math.max(sh.getLastColumn(), cfg.mapeamento.length);
    var ultLin = Math.max(sh.getLastRow(), cfg.linhaCabecalho);
    var rng = sh.getRange(1, 1, ultLin, ultCol);
    var forms = rng.getFormulas();
    var vals = rng.getDisplayValues();
    var comb = forms.map(function (l, r) { return l.map(function (f, c) { return f || vals[r][c]; }); });
    var a = ceAnalisarAba(comb, vals, cfg.linhaCabecalho);
    var proibidas = (cfg.colunasFormula || []).concat(a.colunasFormula);
    var depois = a.ultimaLinha;

    var inseriu = false;
    var gravados = aprovadas.map(function () { return {}; });
    try {
      // 1) Linhas novas logo depois da última com dados (antes dos totais), com o formato da linha de cima.
      sh.insertRowsAfter(depois, n);
      inseriu = true;
      if (depois > cfg.linhaCabecalho) {
        var origem = sh.getRange(depois, 1, 1, ultCol);
        var destino = sh.getRange(depois + 1, 1, n, ultCol);
        origem.copyTo(destino, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        origem.copyTo(destino, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
        a.colunasFormula.forEach(function (c) {
          if (forms[depois - 1][c]) sh.getRange(depois, c + 1).copyTo(sh.getRange(depois + 1, c + 1, n, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
        });
      }

      // 2) Valores, coluna por coluna (nunca nas colunas com fórmula).
      cfg.mapeamento.forEach(function (campo, c) {
        if (!campo || proibidas.indexOf(c) >= 0) return;
        var coluna = aprovadas.map(function (p, i) {
          var v = ceJson_(p.valores, {});
          if (campo === "lote") v.lote = lote;
          if (campo === "total_cheio") v.total_cheio = ceTotalCheio(v, ceJson_(p.doc, {}).valor);
          var cel = ceValorCelula(campo, v[campo]);
          gravados[i][c] = Object.prototype.toString.call(cel) === "[object Date]" ? ceData(cel) : cel;
          return [cel];
        });
        sh.getRange(depois + 1, c + 1, n, 1).setValues(coluna);
      });

      // 3) A soma da linha de totais passa a incluir as linhas novas.
      if (a.linhaTotais && depois > cfg.linhaCabecalho) {
        var linTot = a.linhaTotais + n;
        var fTot = sh.getRange(linTot, 1, 1, ultCol).getFormulas()[0];
        fTot.forEach(function (f, c) {
          if (!f) return;
          var novo = ceEstenderIntervalos(f, depois, depois + n);
          if (novo !== f) sh.getRange(linTot, c + 1).setFormula(novo);
        });
      }

      // Aqui o Google confirma a gravação (ex.: recusa um valor fora da lista permitida da coluna).
      SpreadsheetApp.flush();

      // 4) Registro (para rastrear e desfazer) e limpeza da revisão.
      var shReg = ceAbaInterna_(CE_ABA_REGISTRO, CE_COL_REG);
      var usuario = "";
      try { usuario = Session.getActiveUser().getEmail() || ""; } catch (e) { usuario = ""; }
      var agora = new Date();
      var reg = aprovadas.map(function (p, i) {
        return [lote, agora, usuario, cfg.aba, depois + 1 + i, JSON.stringify(gravados[i]), JSON.stringify(ceJson_(p.doc, {}).chaves || []), p.hash, p.arquivo, "", ceDescontoDaLinha_(p, cfg)];
      });
      ceAcrescentarInterna_(shReg, reg);
    } catch (e) {
      var motivo = " (" + (e && e.message ? e.message : e) + ")";
      if (inseriu && !ceTirarLinhasNovas_(sh, depois, gravados, ultCol, a.colunasFormula)) {
        throw new Error("O lançamento falhou no meio. Confira na planilha as linhas " + (depois + 1) + " a " + (depois + n) + " antes de tentar de novo." + motivo);
      }
      throw new Error("Não deu para lançar. A planilha ficou como estava e suas linhas continuam na revisão." + motivo);
    }
    aprovadas
      .map(function (p) { return p._linha; })
      .sort(function (x, y) { return y - x; })
      .forEach(function (l) { shPend.deleteRow(l); });
    ceEsquecerIndice_();
    ceReverRepetidas_();
    SpreadsheetApp.flush();
    return { lancadas: n, lote: lote, limite: ceAvisosDoLimite_(cfg, aprovadas), mensagem: n + " linha(s) lançada(s) na aba “" + cfg.aba + "”, linhas " + (depois + 1) + " a " + (depois + n) + "." };
  } finally {
    trava.releaseLock();
  }
}

/** Meses das linhas lançadas que passaram de 80% do limite. Já está tudo gravado: um erro aqui só vira aviso. */
function ceAvisosDoLimite_(cfg, linhas) {
  if (!cfg.limiteMes) return "";
  try {
    var meses = {}, registros = ceRegistrosPlanilha_(cfg).registros;
    linhas.forEach(function (p) { var d = ceData(ceJson_(p.valores, {}).data); if (d) meses[d.slice(0, 7)] = 1; });
    return Object.keys(meses).sort().map(function (m) { return ceAvisoLimite(ceLimiteDoMes_(cfg, registros, m)); }).filter(Boolean).join(" ");
  } catch (e) {
    return "Não deu para conferir o limite do mês. Veja no Resumo.";
  }
}

/** Lançada pelo valor cheio: guarda o desconto, para a economia ser calculada pelo que foi pago. */
function ceDescontoDaLinha_(p, cfg) {
  var v = ceJson_(p.valores, {});
  if (ceJson_(p.doc, {}).valor !== "cheio" || !(v.desconto > 0)) return "";
  var r = {};
  cfg.mapeamento.forEach(function (c) { if (c) r[c] = v[c]; });
  return JSON.stringify({ k: ceChaveLinha(r), d: v.desconto });
}

/**
 * O lançamento falhou no meio: tira as linhas que acabaram de ser criadas, e só se cada uma está vazia ou com
 * exatamente o que o app gravou. Na dúvida, não apaga nada (devolve false).
 */
function ceTirarLinhasNovas_(sh, depois, gravados, ultCol, colunasFormula) {
  try {
    var faixa = sh.getRange(depois + 1, 1, gravados.length, ultCol);
    var tela = faixa.getDisplayValues(), crus = faixa.getValues();
    var nossas = gravados.every(function (g, i) {
      return tela[i].every(function (v, c) {
        return v === "" || colunasFormula.indexOf(c) >= 0 || (g[c] !== undefined && (ceConfere(g[c], v) || ceConfereValor(g[c], crus[i][c])));
      });
    });
    if (!nossas) return false;
    for (var x = gravados.length; x > 0; x--) sh.deleteRow(depois + x);
    SpreadsheetApp.flush();
    return true;
  } catch (e) {
    return false;
  }
}

/** Remove da planilha SÓ as linhas do último lote, e só se ainda estão como foram gravadas. */
function ceDesfazer() {
  var trava = ceTrava_();
  try {
    var reg = ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).filter(function (r) { return !r.desfeito; });
    if (!reg.length) return { removidas: 0, mensagem: "Não há lote para desfazer." };
    var lote = reg[reg.length - 1].lote;
    var doLote = reg.filter(function (r) { return r.lote === lote; });
    var sh = cePlanilha_().getSheetByName(doLote[0].aba);
    if (!sh) throw new Error("A aba do lote não existe mais. Nada foi desfeito.");
    var ultCol = sh.getLastColumn();
    var faixa = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), ultCol);
    var tela = faixa.getDisplayValues();
    var crus = faixa.getValues();
    var confere = function (linha, gravado) {
      var l = tela[linha - 1];
      if (!l) return false;
      return Object.keys(gravado).every(function (c) { return ceConfere(gravado[c], l[+c]) || ceConfereValor(gravado[c], crus[linha - 1][+c]); });
    };
    var usadas = {};
    var alvo = doLote.map(function (r) {
      var g = ceJson_(r.gravado, {});
      if (confere(r.linha, g) && !usadas[r.linha]) { usadas[r.linha] = true; return r.linha; }
      var achadas = [];
      for (var i = 1; i <= tela.length; i++) if (!usadas[i] && confere(i, g)) achadas.push(i);
      if (achadas.length === 1) { usadas[achadas[0]] = true; return achadas[0]; }
      return null;
    });
    if (alvo.some(function (x) { return x === null; })) {
      throw new Error("Por segurança, nada foi desfeito: alguma linha do lote foi alterada na planilha depois do lançamento. Corrija à mão.");
    }
    alvo.sort(function (x, y) { return y - x; }).forEach(function (l) { sh.deleteRow(l); });
    var shReg = ceAbaInterna_(CE_ABA_REGISTRO, CE_COL_REG);
    doLote.forEach(function (r) { shReg.getRange(r._linha, CE_COL_REG.indexOf("desfeito") + 1).setValue(new Date()); });
    ceEsquecerIndice_();
    SpreadsheetApp.flush();
    return { removidas: alvo.length, mensagem: alvo.length + " linha(s) do lote " + lote + " removida(s) da planilha." };
  } finally {
    trava.releaseLock();
  }
}

function ceHistorico() {
  var lotes = {};
  ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).forEach(function (r) {
    var l = (lotes[r.lote] = lotes[r.lote] || { lote: r.lote, quando: r.quando, linhas: 0, desfeito: !!r.desfeito, aba: r.aba, arquivos: [] });
    l.linhas++;
    if (r.arquivo && l.arquivos.indexOf(r.arquivo) < 0) l.arquivos.push(r.arquivo);
  });
  return Object.keys(lotes)
    .map(function (k) {
      var l = lotes[k];
      return { lote: l.lote, quando: Utilities.formatDate(new Date(l.quando), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"), linhas: l.linhas, desfeito: l.desfeito, aba: l.aba, arquivos: l.arquivos };
    })
    .reverse()
    .slice(0, 30);
}

// ---------------------------------------------------------------- resumo do mês (só lê a planilha)

function ceResumo(mes) {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  if (!/^\d{4}-\d{2}$/.test(String(mes || ""))) mes = ceHoje_().slice(0, 7);
  var registros = ceRegistrosPlanilha_(cfg).registros, r = ceResumir(registros, mes, cfg.granularidade);
  r.limite = ceLimiteDoMes_(cfg, registros, mes);
  return r;
}

function ceLimiteDoMes_(cfg, registros, mes) {
  return ceLimite(ceGastoDoMes(registros, mes, cfg.granularidade, ceDescontosLancados_(cfg)), cfg.limiteMes, mes, ceHoje_());
}

/** Limite de gasto por mês (vazio = sem limite). Fica nas configurações da pessoa, não na planilha. */
function ceSalvarLimite(valor) {
  return ceSalvarNumero_("limiteMes", valor, "Limite do mês", "em reais, como 5.000,00", null);
}

/** Quanto a pessoa quer ganhar em cima do custo, em % (vazio = não sugerir preço de venda). */
function ceSalvarGanho(valor) {
  return ceSalvarNumero_("ganho", String(valor === null || valor === undefined ? "" : valor).replace("%", ""), "Ganho", "em %, como 30", 1000);
}

function ceSalvarNumero_(campo, valor, nome, exemplo, maximo) {
  return ceComTrava_(function () {
    var cfg = ceConfig_();
    if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
    var texto = String(valor === null || valor === undefined ? "" : valor).trim(), n = ceNumero(texto);
    if (texto && (!(n > 0) || (maximo && n > maximo))) throw new Error(nome + ": “" + texto + "” não serve. Digite " + exemplo + ". O anterior foi mantido.");
    cfg[campo] = texto ? n : null;
    ceGuardarConfig_(cfg);
    return cfg[campo];
  });
}

// ---------------------------------------------------------------- produtos (só lê a planilha)

/** Sem busca: o que talvez esteja na hora de repor e as validades próximas. Com busca: histórico de preço. */
function ceProdutos(busca) {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  var tem = function (c) { return cfg.mapeamento.indexOf(c) >= 0; };
  var res = { porItem: cfg.granularidade !== "nota" && tem("descricao") && tem("data"), temPreco: tem("unitario"), temValidade: tem("validade") };
  if (!res.porItem) return res;
  var lidos = ceRegistrosPagos_(cfg), registros = ceAplicarNomes(lidos, ceNomes_(cfg)), hoje = ceHoje_();
  if (String(busca || "").trim()) {
    res.busca = ceConsultarProdutos(registros, busca, hoje);
  } else {
    res.repor = ceHoraDeRepor(registros, hoje);
    res.temFornecedor = res.temPreco && (tem("fornecedor") || tem("cnpj"));
    if (res.temFornecedor) res.maisBarato = ceMaisBarato(registros, hoje);
    res.validades = res.temValidade ? ceValidadesProximas(lidos, hoje, 90) : [];
  }
  return res;
}

// ---------------------------------------------------------------- valores padrão, economia e lucro

function ceSemUnidade_(cfg) {
  return (cfg.mapeamento || []).indexOf("unidade") < 0;
}

/** Onde está cada coluna da aba "Valores padrão" (a pessoa pode ter mudado a ordem ou acrescentado colunas). */
function ceColunasPadroes_(sh) {
  var cab = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(ceNormalizar);
  var cols = CE_COL_PADROES.map(function (c) { return cab.indexOf(ceNormalizar(c)); });
  if (cols.some(function (c) { return c < 0; })) {
    throw new Error("A aba “" + CE_ABA_PADROES + "” precisa ter na primeira linha: " + CE_COL_PADROES.join(", ") + ".");
  }
  return cols;
}

/** Lê a tabela (só leitura). Sem a aba, a lista é vazia. */
function ceLerPadroes_() {
  var sh = cePlanilha_().getSheetByName(CE_ABA_PADROES);
  if (!sh || sh.getLastRow() < 2) return [];
  var c = ceColunasPadroes_(sh);
  var valor = function (x) { var n = ceNumero(x); return n > 0 ? n : null; };
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues()
    .map(function (l, i) {
      return { linha: i + 2, produto: String(l[c[0]]).trim(), unidade: String(l[c[1]]).trim(), padrao: valor(l[c[2]]), venda: valor(l[c[3]]) };
    })
    .filter(function (p) { return p.produto; });
}

/** A aba só é criada quando a pessoa salva o primeiro valor. */
function ceAbaPadroes_() {
  var ss = cePlanilha_(), sh = ss.getSheetByName(CE_ABA_PADROES);
  if (!sh) {
    sh = ss.insertSheet(CE_ABA_PADROES);
    sh.getRange(1, 1, 1, CE_COL_PADROES.length).setValues([CE_COL_PADROES]);
  }
  return sh;
}

function ceAcrescentarPadroes_(sh, lista) {
  if (!lista.length) return;
  var cols = ceColunasPadroes_(sh), inicio = sh.getLastRow() + 1;
  [function (p) { return ceValorCelula("descricao", p.produto); }, function (p) { return ceValorCelula("unidade", p.unidade); },
    function (p) { return p.padrao || ""; }, function (p) { return p.venda || ""; }].forEach(function (f, i) {
    sh.getRange(inicio, cols[i] + 1, lista.length, 1).setValues(lista.map(function (p) { return [f(p)]; }));
  });
}

function ceConfigPorItem_() {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  if (cfg.granularidade === "nota" || cfg.mapeamento.indexOf("descricao") < 0 || cfg.mapeamento.indexOf("data") < 0) {
    throw new Error("Esta parte precisa de uma planilha com uma linha por item e as colunas de data e descrição.");
  }
  return cfg;
}

/** Compras da planilha com o preço que foi pago de verdade (só lê). */
function ceRegistrosPagos_(cfg) {
  return cePrecosPagos(ceRegistrosPlanilha_(cfg).registros, ceDescontosLancados_(cfg));
}

function ceListarPadroes_(cfg, tabela) {
  var nomes = ceNomes_(cfg);
  return ceListaPadroes(ceAplicarNomes(ceRegistrosPagos_(cfg), nomes), tabela, ceSemUnidade_(cfg), nomes);
}

function ceValoresPadrao() {
  var cfg = ceConfigPorItem_();
  var r = ceListarPadroes_(cfg, ceLerPadroes_());
  r.ganho = cfg.ganho || null;
  return r;
}

/**
 * Salva o que a pessoa digitou para UM produto. Só mexe nas duas células de valor desse produto, na aba
 * "Valores padrão" (nunca na aba de compras), e nunca por cima de uma fórmula.
 */
function ceSalvarPadrao(novo) {
  return ceComTrava_(function () {
    var cfg = ceConfigPorItem_(), produto = String((novo && novo.produto) || "").trim();
    if (!produto) throw new Error("Escreva o nome do produto.");
    var ler = function (x, nome) {
      var t = String(x === null || x === undefined ? "" : x).trim(), n = ceNumero(t);
      if (t && !(n > 0)) throw new Error(nome + ": “" + t + "” não é um valor. Digite em reais, como 12,50.");
      return t ? n : null;
    };
    var p = { produto: produto, unidade: String(novo.unidade || "").trim(), padrao: ler(novo.padrao, "Valor padrão"), venda: ler(novo.venda, "Preço de venda") };
    // Nome ligado a outro: o valor é do nome principal.
    var sem = ceSemUnidade_(cfg), nomes = ceNomes_(cfg), dono = ceNomePrincipal({ descricao: p.produto, unidade: p.unidade }, nomes);
    p.produto = produto = String(dono.descricao);
    p.unidade = String(dono.unidade || "");
    var k = ceChaveProduto(p.produto, p.unidade, sem), tabela = ceLerPadroes_();
    var iguais = tabela.filter(function (x) { return ceChaveProduto(x.produto, x.unidade, sem) === k; });
    if (iguais.length > 1) throw new Error("“" + produto + "” está mais de uma vez na aba “" + CE_ABA_PADROES + "”. Deixe só uma linha dele e tente de novo.");
    if (!iguais.length) {
      // Sem valor, a linha só é criada para deixar de valer a de um nome ligado.
      var deLigado = tabela.some(function (x) { return ceRaiz(nomes, ceChaveProduto(x.produto, x.unidade, sem)) === k; });
      if (p.padrao || p.venda || deLigado) ceAcrescentarPadroes_(ceAbaPadroes_(), [p]);
      return p;
    }
    var sh = ceAbaPadroes_(), cols = ceColunasPadroes_(sh);
    var mudar = [[cols[2], iguais[0].padrao, p.padrao], [cols[3], iguais[0].venda, p.venda]].filter(function (m) { return m[1] !== m[2]; });
    mudar.forEach(function (m) {
      if (sh.getRange(iguais[0].linha, m[0] + 1).getFormulas()[0][0]) throw new Error("Esse valor é calculado por uma fórmula na aba “" + CE_ABA_PADROES + "”. Mude direto na planilha.");
    });
    mudar.forEach(function (m) { sh.getRange(iguais[0].linha, m[0] + 1).setValue(m[2] || ""); });
    return p;
  });
}

/** Para começar rápido: quem ainda não está na tabela entra com o último preço pago. Não muda quem já está. */
function ceCompletarPadroes() {
  return ceComTrava_(function () {
    var cfg = ceConfigPorItem_(), sem = ceSemUnidade_(cfg), nomes = ceNomes_(cfg), tabela = ceLerPadroes_(), tem = {};
    tabela.forEach(function (p) { tem[ceRaiz(nomes, ceChaveProduto(p.produto, p.unidade, sem))] = 1; });
    var novos = ceListarPadroes_(cfg, tabela).itens
      .filter(function (p) { return p.ultimo > 0 && !tem[ceChaveProduto(p.produto, p.unidade, sem)]; })
      .map(function (p) { return { produto: p.produto, unidade: p.unidade, padrao: p.ultimo, venda: null }; });
    if (novos.length) ceAcrescentarPadroes_(ceAbaPadroes_(), novos);
    return novos.length;
  });
}

/**
 * Preenche o preço de venda de quem está sem, com o ganho escolhido em cima do último preço pago.
 * Só escreve em célula vazia da aba "Valores padrão": preço, texto ou fórmula que já está lá não muda.
 */
function ceCompletarVenda() {
  return ceComTrava_(function () {
    var cfg = ceConfigPorItem_(), sem = ceSemUnidade_(cfg), tabela = ceLerPadroes_(), linhas = {}, novos = [], feitos = 0, sh = null, cols;
    if (!(cfg.ganho > 0)) throw new Error("Diga primeiro quanto quer ganhar, em %.");
    tabela.forEach(function (p) { var k = ceChaveProduto(p.produto, p.unidade, sem); (linhas[k] = linhas[k] || []).push(p); });
    ceListarPadroes_(cfg, tabela).itens.forEach(function (p) {
      var venda = cePrecoDeVenda(p.ultimo, cfg.ganho), dela = linhas[ceChaveProduto(p.produto, p.unidade, sem)] || [];
      if (p.venda || !venda || dela.length > 1) return;
      // Quem ainda não tem linha própria leva junto o valor padrão que já valia (o de um nome ligado).
      if (!dela.length) return novos.push({ produto: p.produto, unidade: p.unidade, padrao: p.padrao, venda: venda });
      sh = sh || ceAbaPadroes_();
      cols = cols || ceColunasPadroes_(sh);
      var cel = sh.getRange(dela[0].linha, cols[3] + 1);
      if (cel.getFormulas()[0][0] || String(cel.getValues()[0][0]).trim()) return;
      cel.setValue(venda);
      feitos++;
    });
    if (novos.length) ceAcrescentarPadroes_(ceAbaPadroes_(), novos);
    return feitos + novos.length;
  });
}

/** Descontos das linhas lançadas pelo valor cheio (e não desfeitas). */
function ceDescontosLancados_(cfg) {
  var out = {};
  ceLerTabela_(CE_ABA_REGISTRO, CE_COL_REG).forEach(function (r) {
    var d = r.desfeito || r.aba !== cfg.aba ? null : ceJson_(r.desconto, null);
    if (d && d.k) (out[d.k] = out[d.k] || []).push(d.d);
  });
  return out;
}

/** Compras do mês × valores padrão (só lê as duas tabelas). */
function ceEconomiaDoMes(mes) {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  if (cfg.granularidade === "nota" || cfg.mapeamento.indexOf("descricao") < 0 || cfg.mapeamento.indexOf("quantidade") < 0) return { porItem: false };
  var hoje = ceHoje_(), lista = ceLerPadroes_();
  if (!lista.length) return { porItem: true, vazia: true };
  if (!/^\d{4}-\d{2}$/.test(String(mes || ""))) mes = hoje.slice(0, 7);
  var nomes = ceNomes_(cfg), tab = ceIndicePadroes(lista, ceSemUnidade_(cfg), nomes);
  var r = ceEconomia(ceAplicarNomes(ceRegistrosPlanilha_(cfg).registros, nomes), tab.idx, { mes: mes, hoje: hoje, semUnidade: ceSemUnidade_(cfg), descontos: ceDescontosLancados_(cfg) });
  r.porItem = true;
  r.repetidos = tab.repetidos;
  r.temPadrao = lista.some(function (p) { return p.padrao; });
  r.temVenda = lista.some(function (p) { return p.venda; });
  return r;
}

// ---------------------------------------------------------------- nomes diferentes do mesmo produto

/** Ligações feitas pela pessoa. Sem a aba (ninguém ligou nada), não cria: só devolve vazio. */
function ceNomes_(cfg) {
  var tem = cePlanilha_().getSheetByName(CE_ABA_NOMES);
  return ceMapaNomes(tem ? ceLerTabela_(CE_ABA_NOMES, CE_COL_NOMES) : [], ceSemUnidade_(cfg || {}));
}

/** Sugestões, o que já está junto e a lista de produtos para juntar à mão. */
function ceNomesIguais() {
  var cfg = ceConfigPorItem_(), nomes = ceNomes_(cfg), registros = ceAplicarNomes(ceRegistrosPagos_(cfg), nomes);
  var juntos = !cePlanilha_().getSheetByName(CE_ABA_NOMES) ? [] : ceLerTabela_(CE_ABA_NOMES, CE_COL_NOMES)
    .filter(function (l) { return l.tipo === "igual"; })
    .map(function (l) {
      var p = ceNomePrincipal({ descricao: l.nome, unidade: l.unidade }, nomes);
      return { produto: String(l.nome), unidade: String(l.unidade), principal: String(p.descricao), unidadePrincipal: String(p.unidade || "") };
    });
  var produtos = ceAgruparProdutos(registros).map(function (g) { return { produto: g.nome, unidade: g.unidade }; });
  produtos.sort(function (a, b) { return ceNormalizar(a.produto) < ceNormalizar(b.produto) ? -1 : 1; });
  return { sugestoes: ceSugerirIguais(registros, nomes), juntos: juntos, produtos: produtos };
}

/** Os dois lados precisam existir nas compras: assim um nome digitado errado não vira ligação perdida. */
function ceParDeProdutos_(cfg, a, b) {
  var sem = ceSemUnidade_(cfg), nomes = ceNomes_(cfg), existe = {};
  ceAgruparProdutos(ceAplicarNomes(ceRegistrosPlanilha_(cfg).registros, nomes)).forEach(function (g) { existe[ceChaveProduto(g.nome, g.unidade, sem)] = g; });
  var par = [a, b].map(function (x) {
    var p = ceNomePrincipal({ descricao: String((x && x.produto) || "").trim(), unidade: String((x && x.unidade) || "").trim() }, nomes);
    var g = existe[ceChaveProduto(p.descricao, p.unidade, sem)];
    if (!g) throw new Error("Não achei “" + p.descricao + "” nas suas compras. Escolha um nome da lista.");
    return { produto: g.nome, unidade: g.unidade, k: ceChaveProduto(g.nome, g.unidade, sem) };
  });
  if (par[0].k === par[1].k) throw new Error("Esses dois já são o mesmo produto para o app.");
  return par;
}

/**
 * "nome" passa a contar como "principal" nas contas do app. Nada muda na aba de compras.
 * Unidades diferentes não se juntam. Se um número ou tamanho é diferente, a pessoa confirma antes.
 */
function ceJuntarProdutos(nome, principal, confirmado) {
  return ceComTrava_(function () {
    var cfg = ceConfigPorItem_(), par = ceParDeProdutos_(cfg, nome, principal);
    if (!ceSemUnidade_(cfg) && !ceUnidadeIgual(par[0].unidade, par[1].unidade)) {
      throw new Error("As unidades são diferentes (" + (par[0].unidade || "sem unidade") + " e " + (par[1].unidade || "sem unidade") + "). Juntar misturaria os preços.");
    }
    if (!confirmado && ceAssinatura_(par[0].produto) !== ceAssinatura_(par[1].produto)) {
      return { confirmar: "Há número, medida ou tamanho diferente entre “" + par[0].produto + "” e “" + par[1].produto + "”. São mesmo o mesmo produto?" };
    }
    ceAcrescentarInterna_(ceAbaInterna_(CE_ABA_NOMES, CE_COL_NOMES), [["igual", par[0].produto, par[0].unidade, par[1].produto, par[1].unidade, new Date()]]);
    ceEsquecerIndice_();
    return ceNomesIguais();
  });
}

/** "São diferentes": só guarda para não sugerir de novo. */
function ceProdutosDiferentes(a, b) {
  return ceComTrava_(function () {
    var par = ceParDeProdutos_(ceConfigPorItem_(), a, b);
    ceAcrescentarInterna_(ceAbaInterna_(CE_ABA_NOMES, CE_COL_NOMES), [["diferente", par[0].produto, par[0].unidade, par[1].produto, par[1].unidade, new Date()]]);
    return ceNomesIguais();
  });
}

/** Desfaz a ligação de um nome (só apaga a linha da aba interna do app). */
function ceSepararProduto(nome) {
  return ceComTrava_(function () {
    var cfg = ceConfigPorItem_(), sem = ceSemUnidade_(cfg), k = ceChaveProduto(nome.produto, nome.unidade, sem), sh = ceAbaInterna_(CE_ABA_NOMES, CE_COL_NOMES);
    ceLerTabela_(CE_ABA_NOMES, CE_COL_NOMES)
      .filter(function (l) { return l.tipo === "igual" && ceChaveProduto(l.nome, l.unidade, sem) === k; })
      .reverse()
      .forEach(function (l) { sh.deleteRow(l._linha); });
    ceEsquecerIndice_();
    return ceNomesIguais();
  });
}

// ---------------------------------------------------------------- automático: Gmail e pasta do Drive

var CE_LIMITE_POR_VEZ = 15;
var CE_TEMPO_MAX_MS = 4.5 * 60 * 1000;

/** Liga/desliga a busca automática (uma vez por dia, de manhã). Tudo cai na revisão: nada é lançado sozinho. */
function ceSalvarAutomacao(op) {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  var auto = {
    gmail: !!op.gmail,
    marcador: String(op.marcador || "").trim().slice(0, 60),
    pasta: !!op.pasta,
    pastaId: (cfg.automacao || {}).pastaId || null,
    avisarEmail: !!op.avisarEmail,
  };
  cfg.sefaz = !!op.sefaz;
  cfg.comprovantes = !!op.comprovantes;
  cfg.valorCheio = !!op.valorCheio;
  if (cfg.comprovantes && !cfg.comprovantesId) cfg.comprovantesId = DriveApp.createFolder("Compras Express — Comprovantes").getId();
  if (auto.pasta && !auto.pastaId) {
    var pasta = DriveApp.createFolder("Notas a lançar (Compras Express)");
    auto.pastaId = pasta.getId();
  }
  cfg.automacao = auto;
  ceGuardarConfig_(cfg);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "ceImportarAutomatico") ScriptApp.deleteTrigger(t);
  });
  if (auto.gmail || auto.pasta) ScriptApp.newTrigger("ceImportarAutomatico").timeBased().everyDays(1).atHour(7).create();
  var est = ceEstado();
  if (auto.pastaId) est.pastaUrl = "https://drive.google.com/drive/folders/" + auto.pastaId;
  return est;
}

/** Anexos de uma mensagem (procura em todas as partes). */
function ceAnexosGmail_(payload) {
  var out = [];
  var andar = function (p) {
    if (!p) return;
    if (p.filename && p.body && (p.body.attachmentId || p.body.data)) {
      out.push({ nome: p.filename, anexoId: p.body.attachmentId || null, dados: p.body.attachmentId ? null : p.body.data, indice: out.length });
    }
    (p.parts || []).forEach(andar);
  };
  andar(payload);
  return out;
}

function ceImportarAutomatico() {
  try {
    var r = ceBuscarAgora();
    var cfg = ceConfig_();
    // Aviso por e-mail (opcional): só números, nunca o conteúdo das notas.
    if (r.linhas > 0 && cfg.automacao && cfg.automacao.avisarEmail) {
      var url = ScriptApp.getService().getUrl();
      MailApp.sendEmail({
        to: Session.getEffectiveUser().getEmail(),
        subject: "Compras Express: " + r.linhas + " linha(s) esperando sua conferência",
        body: "A busca automática encontrou " + r.lidos + " arquivo(s) e colocou " + r.linhas + " linha(s) na revisão.\n" +
          "Nada foi lançado: abra o app para conferir." + (url ? "\n\n" + url : ""),
      });
    }
  } catch (e) {
    PropertiesService.getUserProperties().setProperty("ce_ultima_importacao", JSON.stringify({ quando: new Date().toISOString(), erro: e && e.message ? e.message : String(e) }));
  }
}

/** Busca agora no Gmail e na pasta. Cada anexo/arquivo é lido uma vez só (anotado em CE_Importados). */
function ceBuscarAgora() {
  var cfg = ceConfig_();
  if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
  var auto = cfg.automacao || {};
  var inicio = Date.now();
  var vistos = {};
  ceLerTabela_(CE_ABA_IMPORTADOS, CE_COL_IMP).forEach(function (r) { vistos[r.origem + "|" + r.id] = 1; });
  var shImp = ceAbaInterna_(CE_ABA_IMPORTADOS, CE_COL_IMP);
  var res = { quando: new Date().toISOString(), lidos: 0, linhas: 0, problemas: 0, restam: false, detalhes: [] };
  var registrar = function (origem, id, nome, r) {
    ceAcrescentarInterna_(shImp, [[origem, id, new Date(), r.ok ? "ok" : r.mensagem]]);
    vistos[origem + "|" + id] = 1;
    res.lidos++;
    if (r.ok) res.linhas += r.linhas;
    else if (!r.repetido) res.problemas++;
    res.detalhes.push((r.ok ? "✅ " : r.repetido ? "↩️ " : "⚠️ ") + nome + ": " + r.mensagem);
  };
  var processar = function (origem, id, nome, blob, onde) {
    var r;
    try {
      r = ceProcessarConteudo_(nome, [{ bytes: blob.getBytes(), mime: blob.getContentType() }], null, onde);
    } catch (e) {
      r = { ok: false, mensagem: e && e.message ? e.message : "Erro ao ler." };
    }
    registrar(origem, id, nome, r);
  };
  var podeMais = function () {
    if (res.lidos >= CE_LIMITE_POR_VEZ || Date.now() - inicio > CE_TEMPO_MAX_MS) { res.restam = true; return false; }
    return true;
  };

  if (auto.gmail) {
    if (typeof Gmail === "undefined") throw new Error("Falta ativar o serviço “Gmail API” no Apps Script (veja o guia).");
    // Só leitura. Sem marcador: só anexos XML dos últimos 30 dias. Com marcador: XML e PDF com aquele marcador.
    var q = auto.marcador ? 'label:"' + auto.marcador.replace(/"/g, "") + '" has:attachment newer_than:60d' : "has:attachment filename:xml newer_than:30d";
    var lista = Gmail.Users.Messages.list("me", { q: q, maxResults: 50 }).messages || [];
    for (var i = 0; i < lista.length && podeMais(); i++) {
      var msg = Gmail.Users.Messages.get("me", lista[i].id);
      var anexos = ceAnexosGmail_(msg.payload);
      for (var k = 0; k < anexos.length && podeMais(); k++) {
        var nome = anexos[k].nome;
        var ehXml = /\.xml$/i.test(nome);
        var ehPdf = /\.pdf$/i.test(nome);
        if (!ehXml && !(ehPdf && auto.marcador)) continue;
        var id = msg.id + ":" + anexos[k].indice;
        if (vistos["gmail|" + id]) continue;
        var dados = anexos[k].dados || Gmail.Users.Messages.Attachments.get("me", msg.id, anexos[k].anexoId).data;
        processar("gmail", id, nome, Utilities.newBlob(Utilities.base64DecodeWebSafe(dados), ehXml ? "text/xml" : "application/pdf", nome), { link: "https://mail.google.com/mail/u/0/#all/" + encodeURIComponent(msg.id) });
      }
    }
  }

  if (auto.pasta && auto.pastaId) {
    var arquivos = DriveApp.getFolderById(auto.pastaId).getFiles();
    while (arquivos.hasNext() && podeMais()) {
      var f = arquivos.next();
      if (vistos["pasta|" + f.getId()]) continue;
      if (!/\.(xml|pdf|jpe?g|png|webp|heic)$/i.test(f.getName()) && !/^image\/|pdf|xml/.test(f.getMimeType())) continue;
      processar("pasta", f.getId(), f.getName(), f.getBlob(), { driveId: f.getId() });
    }
  }

  res.detalhes = res.detalhes.slice(-20);
  PropertiesService.getUserProperties().setProperty("ce_ultima_importacao", JSON.stringify(res));
  return res;
}

// ---------------------------------------------------------------- testar tudo e atualização

/**
 * Confere, um por um, tudo o que o app usa — sem mexer nas compras. A gravação é testada numa aba
 * temporária, que é apagada no fim. Os erros vêm sem dados das notas (podem ser mandados para suporte).
 */
function ceTestarTudo() {
  var itens = [];
  var testar = function (nome, fn) {
    try {
      var r = fn();
      itens.push({ nome: nome, ok: r && r.ok === null ? null : true, detalhe: (r && r.detalhe) || "" });
    } catch (e) {
      itens.push({ nome: nome, ok: false, detalhe: ceRedigir(e && e.message ? e.message : String(e)) });
    }
  };
  var cfg = ceConfig_();
  testar("Planilha de compras", function () {
    var ss = cePlanilha_();
    if (!cfg || !cfg.aba) throw new Error("Configure a planilha primeiro.");
    var sh = ss.getSheetByName(cfg.aba);
    if (!sh) throw new Error("A aba configurada não existe mais. Configure de novo.");
    return { detalhe: "aba encontrada, " + Math.max(0, sh.getLastRow() - cfg.linhaCabecalho) + " linha(s)" };
  });
  testar("Gravar e apagar (numa aba de teste)", function () {
    var ss = cePlanilha_();
    var nome = "CE_Teste_" + Date.now();
    var sh = ss.insertSheet(nome);
    try {
      sh.hideSheet();
      sh.getRange(1, 1, 1, 2).setValues([["teste", 123.45]]);
      var v = sh.getRange(1, 1, 1, 2).getValues()[0];
      if (v[0] !== "teste" || v[1] !== 123.45) throw new Error("O valor gravado não voltou igual.");
    } finally {
      ss.deleteSheet(sh);
    }
    return { detalhe: "gravou, conferiu e apagou a aba de teste" };
  });
  testar("Ler fotos e PDFs (Drive)", function () {
    var t = ceOcr_(Utilities.newBlob(Utilities.base64Decode(CE_IMAGEM_TESTE), "image/png", "teste.png"));
    if (!/TESTE/i.test(t)) throw new Error("O leitor de texto não reconheceu a imagem de teste.");
    return { detalhe: "leu a imagem de teste" };
  });
  testar("Gmail (só leitura)", function () {
    if (typeof Gmail === "undefined") {
      if (cfg && cfg.automacao && cfg.automacao.gmail) throw new Error("Falta ativar o serviço Gmail API.");
      return { ok: null, detalhe: "não ativado (só precisa para a busca no Gmail)" };
    }
    Gmail.Users.Labels.list("me");
    return { detalhe: "acesso de leitura funcionando" };
  });
  testar("Guardar comprovantes", function () {
    if (!cfg || !cfg.comprovantes) return { ok: null, detalhe: "desligado" };
    if (DriveApp.getFolderById(cfg.comprovantesId).isTrashed()) throw new Error("A pasta dos comprovantes está na lixeira do Drive. Restaure a pasta.");
    return { detalhe: "pasta encontrada" };
  });
  testar("Tabela de valores padrão", function () {
    if (!cePlanilha_().getSheetByName(CE_ABA_PADROES)) return { ok: null, detalhe: "ainda não criada" };
    return { detalhe: ceLerPadroes_().length + " produto(s)" };
  });
  testar("Busca automática", function () {
    var auto = (cfg && cfg.automacao) || {};
    var n = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === "ceImportarAutomatico"; }).length;
    if ((auto.gmail || auto.pasta) && !n) throw new Error("Está ligada, mas sem agendamento. Abra Ajustes e toque em Salvar.");
    if (!auto.gmail && !auto.pasta) return { ok: null, detalhe: "desligada" };
    return { detalhe: "agendada uma vez por dia" };
  });
  testar("Internet (Sefaz e atualizações)", function () {
    var r = UrlFetchApp.fetch(CE_URL_VERSAO, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error("Não consegui acessar a internet pelo app (código " + r.getResponseCode() + ").");
    return { detalhe: "ok" };
  });
  testar("Link para o celular", function () {
    var url = ScriptApp.getService().getUrl();
    if (!url) throw new Error("O app ainda não foi publicado (Implantar → Nova implantação → App da Web).");
    return { detalhe: "publicado" };
  });
  return { versao: CE_VERSAO, quando: new Date().toISOString(), itens: itens };
}

/** Procura versão nova no repositório público do projeto (só lê um número). */
function ceVerificarVersao() {
  var r = UrlFetchApp.fetch(CE_URL_VERSAO, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error("Não consegui verificar agora. Tente mais tarde.");
  var nova = String(r.getContentText()).trim();
  if (!/^\d{4}\.\d{1,2}\.\d{1,3}$/.test(nova)) throw new Error("Resposta inesperada ao verificar a versão.");
  var comparar = function (a, b) {
    var x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (var i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  };
  return { atual: CE_VERSAO, nova: nova, haNova: comparar(nova, CE_VERSAO) > 0 };
}
