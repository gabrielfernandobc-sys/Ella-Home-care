// Compras Express — versão gratuita para celular.
// ARQUIVO GERADO por `npm run apps-script`. Copie TUDO e cole no arquivo Código.gs do Apps Script.

/**
 * Compras Express — versão gratuita para celular (Google Apps Script).
 * LÓGICA PURA: roda igual no Apps Script e no Node (testes em tests/apps-script.test.ts).
 * Nada aqui acessa a planilha, o Drive ou a internet.
 *
 * Regras inegociáveis (as mesmas do app completo):
 * - nunca inventar valor: o que não dá para ler fica vazio e amarelo;
 * - nada é gravado sem aprovação; só acrescenta linhas; dá para desfazer o último lote.
 */

// ---------------------------------------------------------------- texto, números, datas

function ceNormalizar(s) {
  if (s === null || s === undefined) return "";
  return String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[º°ª]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function ceDigitos(s) {
  return s === null || s === undefined ? "" : String(s).replace(/\D/g, "");
}

/** "1.234,56" / "1234,56" / "1234.56" / "R$ 12,50" -> número; null se não der para ter certeza. */
function ceNumero(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  var s = String(v).trim().replace(/R\$\s*/i, "").replace(/\s/g, "");
  var neg = false;
  if (s.charAt(0) === "-") {
    neg = true;
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s)) return null;
  var virg = s.indexOf(",") >= 0;
  var ponto = s.indexOf(".") >= 0;
  if (virg && ponto) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (virg) {
    if ((s.match(/,/g) || []).length > 1) return null;
    s = s.replace(",", ".");
  } else if (ponto) {
    var p = s.split(".");
    if (p.length > 2) s = p.join("");
    else if (p[1].length === 3 && p[0].length <= 3 && p[0] !== "0") s = p.join("");
  }
  var n = Number(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

function ceArred(n, casas) {
  var f = Math.pow(10, casas === undefined ? 2 : casas);
  return Math.round(n * f) / f;
}

/** Aceita AAAA-MM-DD, DD/MM/AAAA, DD/MM/AA, DD.MM.AAAA. Devolve AAAA-MM-DD ou null. */
function ceData(v) {
  if (v === null || v === undefined || v === "") return null;
  if (Object.prototype.toString.call(v) === "[object Date]") {
    if (isNaN(v.getTime())) return null;
    return v.getFullYear() + "-" + ("0" + (v.getMonth() + 1)).slice(-2) + "-" + ("0" + v.getDate()).slice(-2);
  }
  var s = String(v).trim();
  var a, m, d, r;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    a = +r[1];
    m = +r[2];
    d = +r[3];
  } else if ((r = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/))) {
    d = +r[1];
    m = +r[2];
    a = +r[3];
    if (r[3].length === 2) a += 2000;
  } else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || a < 1990 || a > 2999) return null;
  var dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return a + "-" + ("0" + m).slice(-2) + "-" + ("0" + d).slice(-2);
}

function ceDataBR(iso) {
  var r = iso ? String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return r ? r[3] + "/" + r[2] + "/" + r[1] : iso || "";
}

/** Dias de "de" até "ate" (AAAA-MM-DD). */
function ceDias(de, ate) {
  var x = de.split("-"), y = ate.split("-");
  return Math.round((Date.UTC(+y[0], +y[1] - 1, +y[2]) - Date.UTC(+x[0], +x[1] - 1, +x[2])) / 86400000);
}

function ceMoeda(n) {
  if (n === null || n === undefined || !isFinite(n)) return "";
  var s = Math.abs(n).toFixed(2).split(".");
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (n < 0 ? "-" : "") + "R$ " + s[0] + "," + s[1];
}

// ---------------------------------------------------------------- CNPJ e chave de acesso

function ceCnpjValido(v) {
  var c = String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  var vals = c.split("").map(function (ch) {
    return ch.charCodeAt(0) - 48;
  });
  function dv(base) {
    var peso = 2,
      soma = 0;
    for (var i = base.length - 1; i >= 0; i--) {
      soma += base[i] * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    var r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  }
  var d1 = dv(vals.slice(0, 12));
  var d2 = dv(vals.slice(0, 12).concat([d1]));
  return d1 === vals[12] && d2 === vals[13];
}

function ceFormatarCnpj(v) {
  var c = String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (c.length !== 14) return String(v || "").trim();
  return c.slice(0, 2) + "." + c.slice(2, 5) + "." + c.slice(5, 8) + "/" + c.slice(8, 12) + "-" + c.slice(12);
}

function ceChaveValida(chave) {
  var c = ceDigitos(chave);
  if (c.length !== 44) return false;
  var peso = 2,
    soma = 0;
  for (var i = 42; i >= 0; i--) {
    soma += Number(c[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  var r = soma % 11;
  return (r < 2 ? 0 : 11 - r) === Number(c[43]);
}

/** A chave de acesso traz CNPJ do emitente, modelo, série e número — leitura 100% confiável. */
function ceDadosDaChave(chave) {
  var c = ceDigitos(chave);
  if (!ceChaveValida(c)) return null;
  return {
    chave: c,
    anoMes: "20" + c.slice(2, 4) + "-" + c.slice(4, 6),
    cnpj: c.slice(6, 20),
    modelo: c.slice(20, 22),
    serie: String(Number(c.slice(22, 25))),
    numero: String(Number(c.slice(25, 34))),
  };
}

// ---------------------------------------------------------------- categoria

var CE_PALAVRAS = [
  ["material de consumo", ["luva", "seringa", "agulha", "gaze", "atadura", "esparadrapo", "mascara", "algodao", "sonda", "cateter", "curativo", "fralda", "equipo", "scalp", "coletor", "touca", "avental", "abaixador", "termometro", "micropore", "compressa", "lanceta"]],
  ["medicamento", ["comprimido", "capsula", "ampola", "xarope", "gotas", "pomada", "injetavel", "dipirona", "paracetamol", "ibuprofeno", "amoxicilina", "insulina", "losartana", "omeprazol", "soro fisiologico", "metformina", "captopril", "dexametasona"]],
  ["limpeza", ["detergente", "desinfetante", "agua sanitaria", "sabao", "sabonete", "hipoclorito", "saco de lixo", "saco lixo", "papel toalha", "papel higienico", "limpador", "multiuso", "vassoura", "alcool 70", "alcool gel", "esponja"]],
  ["escritório", ["papel a4", "sulfite", "caneta", "lapis", "grampeador", "grampo", "clips", "envelope", "toner", "cartucho", "etiqueta", "caderno", "borracha", "post it", "fita adesiva", "marca texto"]],
];

function ceCategoria(descricao, ncm) {
  var n = ceDigitos(ncm);
  if (n) {
    if (/^(3005|3006|4015|392620|630790|9018|9019|9025)/.test(n)) return "material de consumo";
    if (/^30/.test(n)) return "medicamento";
    if (/^(3401|3402|380894|2828|4818|392321|9603)/.test(n)) return "limpeza";
    if (/^(4802|4820|4817|9608|9609|8443|3215|8305)/.test(n)) return "escritório";
  }
  var d = " " + ceNormalizar(descricao) + " ";
  for (var i = 0; i < CE_PALAVRAS.length; i++) {
    var lista = CE_PALAVRAS[i][1];
    for (var j = 0; j < lista.length; j++) if (d.indexOf(" " + lista[j]) >= 0) return CE_PALAVRAS[i][0];
  }
  if (/\b\d+\s?(mg|mcg|ui)\b/.test(d)) return "medicamento";
  return null;
}

// ---------------------------------------------------------------- privacidade

/** Remove CPF, cartão SUS e nome de paciente de qualquer texto guardado. */
function ceMascarar(t) {
  if (!t) return t;
  return String(t)
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF removido]")
    .replace(/\bCPF\b[^\d\n]{0,12}\d{3}[ .]?\d{3}[ .]?\d{3}[ -]?\d{2}(?!\d)/gi, "[CPF removido]")
    .replace(/\b(paciente|prontu[aá]rio|leito|cart[aã]o\s+sus|cns)\b\s*[:\-]?\s*[^\n;|]*/gi, "$1: [removido]");
}

/** Nome de produto do XML: há fornecedor que escreve o paciente ali. "Lençol para leito" fica como está. */
function ceMascararProduto(t) {
  if (!t) return t;
  return String(t)
    .replace(/\b(?:CPF\b[^\d]{0,12})?\d{3}\.\d{3}\.\d{3}-\d{2}\b/gi, "[CPF removido]")
    .replace(/\bCPF\b[^\d]{0,12}\d{11}(?!\d)/gi, "[CPF removido]")
    .replace(/\b(paciente|pac|prontu[aá]rio|cart[aã]o\s+sus|cns)\b\.?\s*[:\-]\s*[^;|]*/gi, "$1: [removido]")
    .trim();
}

// ---------------------------------------------------------------- XML da NF-e (sem IA, 100% fiel)

function ceEntidades(s) {
  return String(s)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, function (_m, n) {
      return String.fromCharCode(Number(n));
    })
    .replace(/&#x([0-9a-f]+);/gi, function (_m, n) {
      return String.fromCharCode(parseInt(n, 16));
    })
    .replace(/&amp;/g, "&");
}

function ceTag(xml, tag) {
  var r = new RegExp("<(?:\\w+:)?" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?" + tag + ">").exec(xml);
  return r ? ceEntidades(r[1].trim()) : null;
}

function ceBlocos(xml, tag) {
  var re = new RegExp("<(?:\\w+:)?" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?" + tag + ">", "g");
  var out = [],
    m;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}

/** Lê o XML da NF-e/NFC-e. Destinatário e informações complementares NUNCA são lidos. */
function ceLerXml(texto) {
  if (/<!DOCTYPE|<!ENTITY/i.test(texto)) throw new Error("XML com estrutura não permitida.");
  if (!/<(?:\w+:)?infNFe[\s>]/.test(texto)) {
    if (/procEventoNFe|envEvento/.test(texto)) throw new Error("Este XML é de um evento (cancelamento ou correção), não de uma nota.");
    throw new Error("Este XML não é de uma NF-e.");
  }
  var inf = ceBlocos(texto, "infNFe")[0];
  var ide = ceTag(inf, "ide") || "";
  var emit = ceTag(inf, "emit") || "";
  var tot = ceTag(inf, "ICMSTot") || "";
  var idAttr = /<(?:\w+:)?infNFe[^>]*\sId="NFe(\d{44})"/.exec(texto);
  var chave = ceTag(texto, "chNFe") || (idAttr ? idAttr[1] : null);
  var num = function (b, t) {
    var v = ceTag(b, t);
    return v === null ? null : Number(v);
  };
  var itens = ceBlocos(inf, "det").map(function (det) {
    var p = ceTag(det, "prod") || "";
    var desc = ceMascararProduto(ceTag(p, "xProd"));
    // Rastreabilidade (medicamentos e materiais): lote e validade vêm prontos no XML.
    var rastros = ceBlocos(p, "rastro").map(function (r) {
      return { lote: ceTag(r, "nLote"), validade: ceData(ceTag(r, "dVal")) };
    });
    var lotes = rastros.map(function (r) { return r.lote; }).filter(Boolean);
    var vals = rastros.map(function (r) { return r.validade; }).filter(Boolean).sort();
    return {
      lote_produto: lotes.length ? lotes.join("; ") : null,
      validade: vals[0] || null,
      validades: vals.filter(function (v, i) { return vals.indexOf(v) === i; }),
      descricao: desc,
      quantidade: num(p, "qCom"),
      unidade: ceTag(p, "uCom"),
      unitario: num(p, "vUnCom"),
      total: num(p, "vProd"),
      desconto: num(p, "vDesc") || 0,
      categoria: ceCategoria(desc, ceTag(p, "NCM")),
      certo: true,
    };
  });
  var acresc = ["vFrete", "vSeg", "vOutro", "vST", "vFCPST", "vIPI", "vIPIDevol", "vII"].reduce(function (s, t) {
    return s + (num(tot, t) || 0);
  }, 0);
  var cnpj = ceTag(emit, "CNPJ");
  return {
    origem: "xml",
    fornecedor: ceTag(emit, "xNome") || ceTag(emit, "xFant"),
    cnpj: cnpj ? ceFormatarCnpj(cnpj) : null,
    numero: ceTag(ide, "nNF"),
    data: ceData(ceTag(ide, "dhEmi") || ceTag(ide, "dEmi")),
    chave: chave,
    total: num(tot, "vNF"),
    acrescimos: ceArred(acresc),
    desconto: num(tot, "vDesc") || 0,
    itens: itens,
    incertos: [],
  };
}

// ---------------------------------------------------------------- texto de DANFE / print (OCR gratuito do Google Drive)

var CE_NUMERO_RE = /-?\d{1,3}(?:\.\d{3})*,\d{2,4}|-?\d+,\d{2,4}|-?\d+(?:\.\d{1,4})?/g;

/**
 * Lê o texto reconhecido (OCR) de um DANFE, cupom ou print.
 * Só aceita o que dá para conferir:
 * - chave de acesso com dígito verificador válido (dela saem CNPJ e número);
 * - CNPJ com dígito válido; data válida;
 * - total depois de um rótulo de total;
 * - item só se quantidade × unitário = total da linha.
 * O resto fica vazio e marcado para conferir (amarelo). Nunca inventa.
 */
function ceLerTexto(textoBruto) {
  var texto = ceMascarar(String(textoBruto || "").replace(/\r/g, ""));
  var linhas = texto
    .split("\n")
    .map(function (l) {
      return l.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);
  var incertos = [];

  // Chave de acesso: 44 dígitos, às vezes em grupos de 4.
  var chave = null;
  var candidatos = texto.match(/(?:\d[\s.]?){44}/g) || [];
  for (var i = 0; i < candidatos.length && !chave; i++) {
    var d = ceDigitos(candidatos[i]);
    for (var k = 0; k + 44 <= d.length && !chave; k++) if (ceChaveValida(d.slice(k, k + 44))) chave = d.slice(k, k + 44);
  }
  var daChave = chave ? ceDadosDaChave(chave) : null;

  // CNPJ: o da chave; senão o primeiro CNPJ válido (normalmente o do emitente vem primeiro).
  var cnpj = daChave ? daChave.cnpj : null;
  if (!cnpj) {
    var cs = texto.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g) || [];
    for (var j = 0; j < cs.length; j++)
      if (ceCnpjValido(cs[j])) {
        cnpj = ceDigitos(cs[j]);
        break;
      }
  }

  // Número da nota.
  var numero = daChave ? daChave.numero : null;
  if (!numero) {
    var rn = texto.match(/\b(?:N[º°o.]?\s*|NF-?e?\s*(?:N[º°o.]?)?\s*|NOTA\s+FISCAL\s*(?:N[º°o.]?)?\s*|PEDIDO\s*(?:N[º°o.]?)?\s*)(\d[\d.]{0,11})\b/i);
    if (rn) {
      numero = String(Number(ceDigitos(rn[1])));
      incertos.push("numero");
    }
  }

  // Data: perto de "emissão"; senão a primeira data válida.
  var data = null;
  var re = /(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/g,
    m;
  var emissao = texto.search(/emiss[aã]o/i);
  var datas = [];
  while ((m = re.exec(texto))) {
    var iso = ceData(m[1]);
    if (iso) datas.push({ iso: iso, pos: m.index });
  }
  if (datas.length) {
    if (emissao >= 0) {
      datas.sort(function (a, b) {
        return Math.abs(a.pos - emissao) - Math.abs(b.pos - emissao);
      });
    }
    data = datas[0].iso;
    if (emissao < 0 && datas.length > 1) incertos.push("data");
  }

  // Total: valor logo após um rótulo de total (preferindo "total da nota").
  var total = null;
  var rotulos = [/valor\s+total\s+da\s+nota/i, /total\s+da\s+nota/i, /valor\s+a\s+pagar/i, /total\s+do\s+pedido/i, /valor\s+total/i, /\btotal\b/i];
  for (var r = 0; r < rotulos.length && total === null; r++) {
    for (var li = 0; li < linhas.length && total === null; li++) {
      if (!rotulos[r].test(linhas[li])) continue;
      var resto = linhas[li].split(rotulos[r])[1] || "";
      var nums = (resto.match(CE_NUMERO_RE) || []).filter(function (x) {
        return x.indexOf(",") >= 0;
      });
      // Só "total da nota" pode ter o valor na linha de baixo (layout do DANFE); os outros, na mesma linha.
      if (!nums.length && r < 2 && li + 1 < linhas.length) {
        nums = (linhas[li + 1].match(CE_NUMERO_RE) || []).filter(function (x) {
          return x.indexOf(",") >= 0;
        });
      }
      if (nums.length) total = ceNumero(nums[0]);
    }
  }

  // Fornecedor: linha após "emitente"/"razão social", ou uma linha com Ltda/ME/EIRELI/S.A.
  var fornecedor = null;
  for (var f = 0; f < linhas.length && !fornecedor; f++) {
    var L = linhas[f];
    if (/^(emitente|raz[aã]o social|fornecedor)\s*:?\s*$/i.test(L) && linhas[f + 1]) fornecedor = linhas[f + 1];
    else if (/^(emitente|raz[aã]o social|fornecedor)\s*:\s*(.+)$/i.test(L)) fornecedor = L.replace(/^[^:]+:\s*/, "");
  }
  for (var g = 0; g < linhas.length && !fornecedor; g++) {
    if (/\b(ltda|eireli|me|epp|s\/?a)\b\.?/i.test(linhas[g]) && !/destinat|cliente|comprador/i.test(linhas[g]) && linhas[g].length < 90) {
      // Num título como "Sistema — Empresa X Ltda", fica só o pedaço com Ltda/ME/etc.
      var partes = linhas[g].replace(/^.*?:\s*/, "").split(/\s[—–-]\s|\s·\s|\|/);
      fornecedor = partes.filter(function (pt) { return /\b(ltda|eireli|me|epp|s\/?a)\b/i.test(pt); })[0] || partes[0];
    }
  }
  if (fornecedor) {
    fornecedor = fornecedor.replace(/\s*CNPJ.*$/i, "").trim();
    incertos.push("fornecedor");
  }

  // Itens: linhas que terminam com quantidade, unitário e total, e que CONFEREM (qtd × unit = total).
  var itens = [];
  // Unidades sem ambiguidade. "M", "L", "G" e "ML" ficam de fora: podem ser tamanho ou dose e fazem parte do nome.
  var UNID = /^(UN|UND|UNID|CX|PCT|PC|FR|FRS|GL|KG|AMP|TB|SC|RL|RS)$/i;
  for (var t = 0; t < linhas.length; t++) {
    var linha = linhas[t].replace(/R\$\s*/g, "");
    var achados = [], mm;
    var reN = new RegExp(CE_NUMERO_RE.source, "g");
    while ((mm = reN.exec(linha))) achados.push({ texto: mm[0], ini: mm.index, fim: mm.index + mm[0].length });
    if (achados.length < 3) continue;
    var nTot = achados[achados.length - 1], nUnit = achados[achados.length - 2], nQtd = achados[achados.length - 3];
    var tot = ceNumero(nTot.texto);
    var unit = ceNumero(nUnit.texto);
    var qtd = ceNumero(nQtd.texto);
    if (tot === null || unit === null || qtd === null || qtd <= 0 || tot <= 0) continue;
    if (Math.abs(qtd * unit - tot) > Math.max(0.02, tot * 0.005)) continue;
    // Entre a quantidade e o unitário só pode haver uma unidade (ex.: "2 CX 4,50 9,00").
    var entre = linha.slice(nQtd.fim, nUnit.ini).trim();
    var un = null;
    if (entre) {
      if (!UNID.test(entre)) continue;
      un = entre.toUpperCase();
    }
    var desc = linha.slice(0, nQtd.ini).trim();
    if (!un) {
      var mu = desc.match(/\s(\S+)$/);
      if (mu && UNID.test(mu[1])) {
        un = mu[1].toUpperCase();
        desc = desc.slice(0, mu.index).trim();
      }
    }
    desc = desc.replace(/^\d+\s+/, "").replace(/[|•·]+/g, " ").trim();
    if (desc.length < 3 || /total|subtotal|desconto|frete/i.test(desc)) continue;
    itens.push({ descricao: desc, quantidade: qtd, unidade: un, unitario: unit, total: tot, categoria: ceCategoria(desc, null), certo: true });
  }

  var desc = ceDescontoDoTexto(linhas, itens, total);
  // Um item só: o desconto da nota é todo dele. Com vários, o app não divide por conta própria.
  if (desc.valor && itens.length === 1) itens[0].desconto = desc.valor;

  return {
    origem: "texto",
    fornecedor: fornecedor,
    cnpj: cnpj ? ceFormatarCnpj(cnpj) : null,
    numero: numero,
    data: data,
    chave: chave,
    total: total,
    acrescimos: 0,
    desconto: desc.valor,
    itens: itens,
    incertos: incertos,
    avisos: desc.aviso ? [{ campo: "desconto_nota", msg: desc.aviso }] : [],
  };
}

/**
 * Desconto escrito na nota. Só vale se fechar a conta: itens (ou subtotal escrito) − desconto = total.
 * Se há um desconto escrito que não fecha, vira aviso e o campo fica para a pessoa preencher.
 */
function ceDescontoDoTexto(linhas, itens, total) {
  var valores = function (t) {
    return (t.replace(/\d+(?:[.,]\d+)?\s*%/g, " ").match(CE_NUMERO_RE) || []).filter(function (x) { return x.indexOf(",") >= 0; })
      .map(function (x) { return Math.abs(ceNumero(x)); }).filter(function (n) { return n > 0; });
  };
  var cheios = [], cands = [], naLinha = null;
  if (itens.length) cheios.push(itens.reduce(function (a, i) { return a + i.total; }, 0));
  linhas.forEach(function (l, i) {
    if (/subtotal|sub-total|total\s+(?:dos|de)\s+(?:produtos|itens)/i.test(l)) cheios = cheios.concat(valores(l));
    var m = /\bdescontos?\b(.*)$/i.exec(l);
    if (!m || /sem\s+desconto/i.test(l)) return;
    var aqui = valores(m[1]);
    if (aqui.length && naLinha === null) naLinha = aqui[0];
    cands = cands.concat(aqui.length ? aqui : valores(linhas[i + 1] || ""));
  });
  if (!cands.length) return { valor: 0, aviso: null };
  if (total !== null) {
    for (var c = 0; c < cands.length; c++) for (var s = 0; s < cheios.length; s++) {
      if (Math.abs(cheios[s] - cands[c] - total) <= 0.02) return { valor: cands[c], aviso: null };
    }
  }
  return { valor: 0, aviso: naLinha === null ? null : "A nota parece ter desconto de " + ceMoeda(naLinha) + ", mas a conta não fechou. Confira e preencha “Desconto da nota”." };
}

// ---------------------------------------------------------------- linhas, validação e cores

var CE_CAMPOS = [
  ["data", "Data da compra"],
  ["fornecedor", "Fornecedor"],
  ["cnpj", "CNPJ"],
  ["numero", "Número da nota"],
  ["chave", "Chave de acesso"],
  ["descricao", "Descrição do item"],
  ["categoria", "Categoria"],
  ["quantidade", "Quantidade"],
  ["unidade", "Unidade"],
  ["unitario", "Valor unitário"],
  ["total_item", "Valor total do item"],
  ["total_nota", "Total da nota"],
  ["desconto", "Desconto do item"],
  ["total_cheio", "Valor cheio do item (sem desconto)"],
  ["lote_produto", "Lote do produto (fabricante)"],
  ["validade", "Validade do produto"],
  ["arquivo", "Arquivo de origem"],
  ["comprovante", "Link do comprovante"],
  ["lote", "ID do lote (do app)"],
];
var CE_NUMERICOS = ["quantidade", "unitario", "total_item", "total_nota", "desconto", "total_cheio"];
var CE_DATAS = ["data", "validade"];

var CE_OBRIGATORIOS = ["data", "fornecedor", "descricao", "total_item"];

// ---------------------------------------------------------------- valor pago (com desconto) ou valor cheio

/**
 * Troca a linha entre "pago" (com desconto) e "cheio" (sem). O valor cheio do item é sempre o que foi lido;
 * o pago é ele menos o desconto. desconto (opcional): novo desconto do item.
 */
function ceTrocarValor(v, de, para, desconto) {
  var o = Object.assign({}, v), antes = v.desconto || 0;
  if (desconto !== undefined) o.desconto = desconto;
  var d = o.desconto || 0, temTotal = v.total_item !== null && v.total_item !== undefined;
  var cheio = temTotal ? ceArred(v.total_item + (de === "pago" ? antes : 0), 6) : null;
  var unit = de === "pago" && antes > 0 && v._unit_cheio !== undefined ? v._unit_cheio : v.unitario;
  delete o._unit_cheio;
  o.total_item = cheio;
  o.unitario = unit;
  if (para === "pago" && d > 0) {
    o._unit_cheio = unit;
    if (temTotal) {
      o.total_item = ceArred(cheio - d, 6);
      if (unit !== null && unit !== undefined && v.quantidade > 0) o.unitario = ceArred(o.total_item / v.quantidade, 6);
    }
  }
  return o;
}

/** Tira a divisão calculada: cada item volta a ter o desconto que veio na nota. */
function ceTirarRateio(linhas, valor) {
  var modo = valor === "cheio" ? "cheio" : "pago";
  return linhas.map(function (v) {
    if (!v._rateado) return v;
    var o = ceTrocarValor(v, modo, modo, v._rateado.antes);
    delete o._rateado;
    return o;
  });
}

/**
 * Divide entre os itens a parte do desconto da nota que não veio separada, na proporção do valor cheio de cada um.
 * É um valor CALCULADO: só roda quando a pessoa pede, fica marcado em "_rateado" (vira aviso) e pode ser desfeito.
 * Quem já tem desconto (da nota ou digitado) não muda. A soma sai exata nos centavos.
 * Se os itens não fecham com o total da nota, algum foi lido errado ou está faltando: nesse caso não divide.
 */
function ceRatearDesconto(linhasAntes, doc) {
  var modo = doc.valor === "cheio" ? "cheio" : "pago", linhas = ceTirarRateio(linhasAntes, modo), total = doc.desconto || 0;
  var vazio = function (x) { return x === null || x === undefined; };
  if (linhas.some(function (v) { return vazio(v.total_item) || v.total_item < 0; })) throw new Error("Há item sem valor. Preencha o total de cada item antes de dividir o desconto.");
  if (!linhas.length || vazio(linhas[0].total_nota)) throw new Error("Preencha o total da nota antes de dividir o desconto.");
  var cheios = linhas.map(function (v) { return v.total_item + (modo === "pago" ? v.desconto || 0 : 0); });
  var somar = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
  var livre = linhas.map(function (v) { return !(v.desconto > 0) && !v._desconto_fixo; });
  var resto = ceArred(total - somar(linhas.map(function (v) { return v.desconto || 0; })));
  if (resto < 0.01) throw new Error("Não há desconto para dividir nesta nota.");
  var pago = somar(cheios) + (doc.acrescimos || 0) - total, daNota = linhas[0].total_nota - (modo === "cheio" ? total : 0);
  if (Math.abs(pago - daNota) > Math.max(0.05, linhas.length * 0.01)) {
    throw new Error("Os itens menos o desconto dão " + ceMoeda(pago) + ", mas o total da nota é " + ceMoeda(daNota) + ". Confira os itens antes de dividir.");
  }
  var base = somar(cheios.filter(function (c, i) { return livre[i]; })), centavos = Math.round(resto * 100);
  if (resto > base + 0.001) throw new Error("O desconto que falta (" + ceMoeda(resto) + ") é maior que o valor dos itens sem desconto. Confira os descontos.");
  var partes = cheios.map(function (c, i) {
    var exato = livre[i] ? (centavos * c) / base : 0, inteiro = Math.floor(exato + 1e-9);
    return { i: i, c: inteiro, sobra: exato - inteiro };
  });
  var faltam = centavos - somar(partes.map(function (p) { return p.c; }));
  partes.slice().sort(function (a, b) { return b.sobra - a.sobra || a.i - b.i; }).forEach(function (p) {
    if (faltam > 0 && livre[p.i] && (p.c + 1) / 100 <= cheios[p.i] + 0.001) { p.c++; faltam--; }
  });
  if (faltam) throw new Error("Não deu para dividir o desconto sem sobrar centavos. Preencha o desconto em cada item.");
  return linhas.map(function (v, i) {
    if (!partes[i].c) return v;
    var o = ceTrocarValor(v, modo, modo, partes[i].c / 100);
    o._rateado = { antes: vazio(v.desconto) ? null : v.desconto };
    return o;
  });
}

/** Valor cheio do item, para a coluna própria. Sem saber o desconto, fica vazio (nunca adivinha). */
function ceTotalCheio(v, valor) {
  if (v.total_item === null || v.total_item === undefined) return null;
  if (valor === "cheio") return v.total_item;
  return v.desconto === null || v.desconto === undefined ? null : ceArred(v.total_item + v.desconto, 6);
}

/** Chaves de duplicata da nota pelos dois totais: a mesma nota é reconhecida lançada com ou sem desconto. */
function ceChavesDaNota(l, desconto, valor) {
  var chaves = ceChavesDocumento(l), total = ceNumero(l.total_nota);
  if (!(desconto > 0) || total === null) return chaves;
  var outra = ceChavesDocumento(Object.assign({}, l, { total_nota: ceArred(total + (valor === "cheio" ? -desconto : desconto)) }));
  return chaves.concat(outra.filter(function (k) { return chaves.indexOf(k) < 0; }));
}

/** Uma linha por item (ou uma por nota), já com o valor pedido. Campos que não foram lidos ficam null. */
function ceLinhasDoDocumento(doc, opcoes) {
  var linhas = ceLinhasLidas_(doc, opcoes);
  // Por nota, o total lido já é o pago; por item, o valor lido é o cheio.
  var de = opcoes.granularidade === "nota" ? "pago" : "cheio", para = opcoes.valor === "cheio" ? "cheio" : "pago";
  return linhas.map(function (l) {
    var o = l.desconto > 0 && de !== para ? ceTrocarValor(l, de, para) : l;
    if (para === "cheio" && doc.desconto > 0 && o.total_nota !== null && o.total_nota !== undefined) o.total_nota = ceArred(o.total_nota + doc.desconto);
    return o;
  });
}

function ceLinhasLidas_(doc, opcoes) {
  var semDesconto = doc.origem === "xml" ? 0 : null;
  var base = {
    data: doc.data,
    fornecedor: doc.fornecedor,
    cnpj: doc.cnpj,
    numero: doc.numero,
    chave: doc.chave,
    total_nota: doc.total,
    arquivo: opcoes.arquivo,
    lote: opcoes.lote,
  };
  if (opcoes.granularidade === "nota") {
    var nomes = doc.itens.map(function (i) {
      return i.descricao;
    });
    return [
      Object.assign({}, base, {
        descricao: nomes.length ? nomes.slice(0, 3).join("; ") + (nomes.length > 3 ? " e mais " + (nomes.length - 3) : "") : null,
        categoria: doc.itens.length ? doc.itens[0].categoria : null,
        quantidade: null,
        unidade: null,
        unitario: null,
        total_item: doc.total,
        desconto: doc.desconto || semDesconto,
        lote_produto: null,
        validade: null,
      }),
    ];
  }
  if (!doc.itens.length) {
    return [Object.assign({}, base, { descricao: null, categoria: null, quantidade: null, unidade: null, unitario: null, total_item: null, desconto: null, lote_produto: null, validade: null })];
  }
  return doc.itens.map(function (i) {
    return Object.assign({}, base, {
      descricao: i.descricao,
      categoria: i.categoria,
      quantidade: i.quantidade,
      unidade: i.unidade,
      unitario: i.unitario,
      total_item: i.total,
      desconto: i.desconto || semDesconto,
      lote_produto: i.lote_produto || null,
      validade: i.validade || null,
    });
  });
}

/**
 * Problemas de um documento (todas as linhas dele). nivel: "erro" (vermelho) ou "aviso" (amarelo).
 * opcoes: { hoje: "AAAA-MM-DD", granularidade, incertos: [campos], mapeados: [campos] }
 */
function ceValidar(linhas, doc, opcoes) {
  var hoje = opcoes.hoje;
  var mapeados = opcoes.mapeados || [];
  var usa = function (c) {
    return !mapeados.length || mapeados.indexOf(c) >= 0;
  };
  var probs = [];
  var p0 = linhas[0] || {};
  if (p0.cnpj && !ceCnpjValido(p0.cnpj)) probs.push({ nivel: "erro", campo: "cnpj", msg: "CNPJ inválido (dígito verificador não confere)." });
  if (p0.data && hoje && p0.data > hoje) probs.push({ nivel: "erro", campo: "data", msg: "Data no futuro (" + ceDataBR(p0.data) + ")." });
  // Desconto da nota que não está em nenhum item. Com o valor cheio, ele não entra na conta.
  var resto = doc.valor === "cheio" ? 0 : Math.max(0, ceArred((doc.desconto || 0) - linhas.reduce(function (a, l) { return a + (l.desconto || 0); }, 0)));
  if (opcoes.granularidade !== "nota" && !doc.parcial && resto > 0.009) {
    probs.push({ nivel: "aviso", campo: "desconto_nota", msg: "O desconto de " + ceMoeda(resto) + " não veio separado por item: os itens estão com o valor cheio. Toque em “Dividir o desconto entre os itens”, escolha “Valor cheio” ou preencha o desconto em cada item." });
  }
  if (opcoes.granularidade !== "nota" && !doc.parcial && p0.total_nota !== null && p0.total_nota !== undefined && linhas.length) {
    var valores = linhas.map(function (l) {
      return l.total_item;
    });
    if (valores.every(function (v) {
      return v !== null && v !== undefined;
    })) {
      var soma = valores.reduce(function (a, b) {
        return a + b;
      }, 0) + (doc.acrescimos || 0) - resto;
      if (Math.abs(soma - p0.total_nota) > Math.max(0.05, linhas.length * 0.01)) {
        probs.push({ nivel: "aviso", campo: "total_nota", msg: "A soma dos itens (" + ceMoeda(soma) + ") é diferente do total da nota (" + ceMoeda(p0.total_nota) + ")." });
      }
    }
  }
  (doc.avisos || []).forEach(function (a) {
    probs.push({ nivel: "aviso", campo: a.campo, msg: a.msg });
  });
  var daChave = p0.chave ? ceDadosDaChave(p0.chave) : null;
  if (daChave && p0.data && String(p0.data).slice(0, 7) !== daChave.anoMes) {
    probs.push({ nivel: "aviso", campo: "data", msg: "A data não é do mês que está na chave de acesso (" + daChave.anoMes.slice(5) + "/" + daChave.anoMes.slice(0, 4) + "). Confira." });
  }
  (doc.incertos || []).forEach(function (c) {
    if (usa(c) && p0[c] !== null && p0[c] !== undefined && p0[c] !== "") {
      probs.push({ nivel: "aviso", campo: c, msg: "Lido do texto da imagem: confira " + ceRotulo(c).toLowerCase() + "." });
    }
  });
  return linhas.map(function (l) {
    var p = probs.slice();
    CE_OBRIGATORIOS.forEach(function (c) {
      if (usa(c) && (l[c] === null || l[c] === undefined || l[c] === "")) p.push({ nivel: "aviso", campo: c, msg: "Falta: " + ceRotulo(c) + "." });
    });
    if (l.quantidade != null && l.unitario != null && l.total_item != null && Math.abs(l.quantidade * l.unitario - l.total_item) > Math.max(0.02, Math.abs(l.total_item) * 0.005)) {
      p.push({ nivel: "aviso", campo: "total_item", msg: "Quantidade × unitário não bate com o total do item." });
    }
    if (l._rateado && (doc.valor !== "cheio" || usa("desconto"))) {
      p.push({ nivel: "aviso", campo: "desconto", msg: "Desconto de " + ceMoeda(l.desconto) + " calculado pelo app: é a parte deste item no desconto da nota. Não está escrito na nota. Confira." });
    }
    var iso = ceData(l.validade);
    if (iso && hoje && ceDias(hoje, iso) <= 30) {
      p.push({ nivel: "aviso", campo: "validade", msg: iso < hoje ? "Produto vencido em " + ceDataBR(iso) + ". Confira." : "Validade curta: vence em " + ceDataBR(iso) + ". Confira." });
    }
    return p;
  });
}

function ceRotulo(campo) {
  for (var i = 0; i < CE_CAMPOS.length; i++) if (CE_CAMPOS[i][0] === campo) return CE_CAMPOS[i][1];
  return campo;
}

/** "info" é só uma nota: não muda a cor. */
function ceCor(problemas, duplicada) {
  if (duplicada || problemas.some(function (p) { return p.nivel === "erro"; })) return "vermelho";
  return problemas.some(function (p) { return p.nivel === "aviso"; }) ? "amarelo" : "verde";
}

/** O valor que está na célula (como aparece na tela) é o que o app gravou? Usado antes de desfazer. */
function ceConfere(gravado, naTela) {
  var t = String(naTela === null || naTela === undefined ? "" : naTela).trim();
  if (gravado === null || gravado === undefined || gravado === "") return t === "";
  if (typeof gravado === "number") {
    var n = ceNumero(t.replace(/[^\d.,-]/g, ""));
    return n !== null && Math.abs(n - gravado) < 0.005;
  }
  var g = String(gravado);
  if (g.charAt(0) === "'") g = g.slice(1);
  var iso = ceData(g);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(g)) return ceData(t) === iso || ceData(t.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/, "$1/$2/20$3")) === iso;
  return g.trim() === t;
}

/** Como ceConfere, mas olhando o valor guardado: um formato que arredonda ou abrevia não atrapalha o desfazer. */
function ceConfereValor(gravado, valor) {
  if (typeof gravado === "number") return typeof valor === "number" && Math.abs(valor - gravado) < 1e-9;
  if (Object.prototype.toString.call(valor) === "[object Date]") return ceData(valor) === String(gravado);
  return false;
}

/**
 * Texto que vai para as abas internas do app. Um nome de anexo como "=IMPORTXML(…)" viria de um e-mail de
 * qualquer pessoa: com o apóstrofo, fica sempre como texto e nunca vira fórmula, número ou data.
 */
function ceTextoSeguro(v) {
  if (typeof v !== "string") return v;
  return /^[=+\-@']/.test(v) || /^[\d.,/%:\seE-]+$/.test(v) ? "'" + v : v;
}

// ---------------------------------------------------------------- duplicatas

/** Chaves que identificam a mesma nota (qualquer uma em comum = duplicata). */
function ceChavesDocumento(l) {
  var out = [];
  var ch = ceDigitos(l.chave);
  if (ch && ceChaveValida(ch)) out.push("nfe:" + ch);
  var cnpj = String(l.cnpj || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  var num = ceDigitos(l.numero).replace(/^0+/, "");
  var data = ceData(l.data);
  var total = ceNumero(l.total_nota);
  if (cnpj && num) out.push("cnpj-num:" + cnpj + "|" + num);
  if (cnpj && data && total !== null) out.push("cnpj-data-valor:" + cnpj + "|" + data + "|" + Math.round(total * 100));
  var forn = ceNormalizar(l.fornecedor)
    .split(" ")
    .filter(function (t) {
      return t && ["ltda", "me", "epp", "eireli", "sa", "s", "a", "cia"].indexOf(t) < 0;
    })
    .slice(0, 2)
    .join(" ");
  if (forn && data && total) out.push("forn-data-valor:" + forn + "|" + data + "|" + Math.round(total * 100));
  return out;
}

function ceExplicarChave(k) {
  if (k.indexOf("nfe:") === 0) return "mesma chave de acesso";
  if (k.indexOf("cnpj-num:") === 0) return "mesmo CNPJ e número";
  if (k.indexOf("cnpj-data-valor:") === 0) return "mesmo CNPJ, data e valor";
  return "mesmo fornecedor, data e valor";
}

// ---------------------------------------------------------------- mapeamento de colunas

var CE_SINONIMOS = {
  data: ["data", "data compra", "data da compra", "data emissao", "data de emissao", "emissao", "dt", "dt emissao"],
  fornecedor: ["fornecedor", "empresa", "loja", "razao social", "emitente", "farmacia", "distribuidora"],
  cnpj: ["cnpj", "cnpj fornecedor", "cnpj do fornecedor", "cpf cnpj", "cnpj cpf"],
  numero: ["n nf", "no nf", "num nf", "numero nf", "nf", "nfe", "nota", "nota fiscal", "n nota", "numero da nota", "numero nota"],
  chave: ["chave", "chave de acesso", "chave nfe", "chave acesso"],
  descricao: ["descricao", "descricao do item", "item", "produto", "material", "medicamento", "insumo", "especificacao"],
  categoria: ["categoria", "tipo", "classificacao", "grupo"],
  quantidade: ["qtd", "qtde", "quant", "quantidade", "qt"],
  unidade: ["un", "und", "unid", "unidade", "unidade de medida", "embalagem"],
  unitario: ["valor unitario", "vl unit", "vlr unit", "vl unitario", "preco unitario", "unitario", "preco", "valor unit"],
  total_item: ["valor total", "vl total", "vlr total", "total", "valor", "total item", "valor do item", "subtotal", "valor pago", "total pago", "valor com desconto", "total com desconto", "valor liquido", "total liquido"],
  total_nota: ["total da nota", "total nf", "total nota", "valor da nota", "valor nota", "valor nf"],
  desconto: ["desconto", "descontos", "vl desconto", "vlr desconto", "valor desconto", "valor do desconto", "desconto do item"],
  total_cheio: ["valor cheio", "total cheio", "preco cheio", "valor bruto", "total bruto", "valor sem desconto", "total sem desconto"],
  arquivo: ["arquivo", "arquivo de origem", "origem", "documento de origem"],
  lote_produto: ["lote do produto", "lote produto", "lote fabricante", "lote do fabricante", "n lote", "numero do lote"],
  validade: ["validade", "data de validade", "data validade", "dt validade", "val"],
  comprovante: ["comprovante", "link", "link do comprovante", "link da nota", "anexo"],
  lote: ["lote", "id lote", "id do lote", "id lancamento"],
};

function cePontuar(cab, campo, granularidade) {
  var h = ceNormalizar(cab);
  if (!h) return 0;
  var sin = CE_SINONIMOS[campo].slice();
  var genericos = ["valor total", "vl total", "vlr total", "total", "valor"];
  if (granularidade === "nota") {
    if (campo === "total_item") sin = sin.filter(function (s) { return genericos.indexOf(s) < 0; });
    if (campo === "total_nota") sin = sin.concat(genericos);
  }
  var tokensH = h.split(" ");
  var melhor = 0;
  for (var i = 0; i < sin.length; i++) {
    if (h === sin[i]) return 100;
    var ts = sin[i].split(" ");
    if (ts.every(function (t) { return tokensH.indexOf(t) >= 0; })) melhor = Math.max(melhor, 50 + sin[i].length - (tokensH.length - ts.length) * 3);
  }
  return melhor;
}

/** Sugere "coluna -> campo". Colunas com fórmula nunca recebem campo. */
function ceProporMapeamento(cabecalhos, granularidade, colunasFormula) {
  var cands = [];
  cabecalhos.forEach(function (cab, col) {
    if ((colunasFormula || []).indexOf(col) >= 0) return;
    Object.keys(CE_SINONIMOS).forEach(function (campo) {
      var n = cePontuar(cab, campo, granularidade);
      if (n > 0) cands.push({ col: col, campo: campo, n: n });
    });
  });
  // Planilha com coluna de validade: "Lote" ali é o lote do fabricante, não o do app.
  var temValidade = cabecalhos.some(function (c) { return cePontuar(c, "validade", granularidade) >= 50; });
  if (temValidade) cands.forEach(function (c) { if (c.campo === "lote" && ceNormalizar(cabecalhos[c.col]) === "lote") c.campo = "lote_produto"; });
  cands.sort(function (a, b) { return b.n - a.n || a.col - b.col; });
  var mapa = cabecalhos.map(function () { return null; });
  var usados = {};
  cands.forEach(function (c) {
    if (mapa[c.col] === null && !usados[c.campo]) {
      mapa[c.col] = c.campo;
      usados[c.campo] = true;
    }
  });
  return mapa;
}

function ceDetectarCabecalho(valores) {
  var melhor = -1, nota = 0;
  for (var r = 0; r < Math.min(valores.length, 15); r++) {
    var n = (valores[r] || []).filter(function (c) {
      return c && Object.keys(CE_SINONIMOS).some(function (campo) { return cePontuar(c, campo, "item") > 0; });
    }).length;
    if (n > nota) { nota = n; melhor = r; }
  }
  return melhor >= 0 && nota >= 2 ? melhor + 1 : 1;
}

// ---------------------------------------------------------------- onde acrescentar (nunca sobrescreve)

var CE_TEXTOS_TOTAL = ["total", "totais", "total geral", "soma", "subtotal", "total do mes", "total mes", "total mensal"];

function ceIntervalos(f) {
  var out = [], m;
  var re = /(\$?[A-Z]{1,3}\$?)(\d{1,7})\s*:\s*(\$?[A-Z]{1,3}\$?)(\d{1,7})/g;
  var s = String(f).replace(/"(?:[^"]|"")*"/g, '""');
  while ((m = re.exec(s))) out.push({ inicio: +m[2], fim: +m[4] });
  return out;
}

function ceEhTotais(formulasLinha, valoresLinha, numeroLinha) {
  for (var i = 0; i < Math.min(3, valoresLinha.length); i++) {
    var v = String(valoresLinha[i] || "");
    if (v && !String(formulasLinha[i] || "").startsWith("=") && CE_TEXTOS_TOTAL.indexOf(ceNormalizar(v)) >= 0) return true;
  }
  return formulasLinha.some(function (f) {
    f = String(f || "");
    return /^=.*(SUM|SOMA|SUBTOTAL)\s*\(/i.test(f) && ceIntervalos(f).some(function (iv) { return iv.fim > iv.inicio && iv.fim < numeroLinha; });
  });
}

/**
 * Analisa a aba (linhas 1-based). Devolve a última linha com dados, a linha de totais (se houver)
 * e as colunas com fórmula (0-based). As linhas novas entram logo depois da última com dados.
 */
function ceAnalisarAba(formulas, valores, linhaCabecalho) {
  var totais = null;
  for (var r = linhaCabecalho; r < formulas.length; r++) {
    if (ceEhTotais(formulas[r] || [], valores[r] || [], r + 1)) { totais = r + 1; break; }
  }
  var fim = totais ? totais - 1 : formulas.length;
  var colsFormula = [];
  for (var r2 = linhaCabecalho; r2 < fim; r2++) {
    (formulas[r2] || []).forEach(function (f, c) {
      if (String(f || "").startsWith("=") && colsFormula.indexOf(c) < 0) colsFormula.push(c);
    });
  }
  var ultima = linhaCabecalho;
  for (var r3 = linhaCabecalho; r3 < fim; r3++) {
    var temDado = (valores[r3] || []).some(function (v, c) {
      return colsFormula.indexOf(c) < 0 && v !== "" && v !== null && v !== undefined;
    });
    if (temDado) ultima = r3 + 1;
  }
  return { ultimaLinha: ultima, linhaTotais: totais, colunasFormula: colsFormula.sort(function (a, b) { return a - b; }) };
}

/** "=SOMA(J2:J10)" com fimAntigo 10 e fimNovo 13 -> "=SOMA(J2:J13)". */
function ceEstenderIntervalos(formula, fimAntigo, fimNovo) {
  return String(formula).replace(/(\$?[A-Z]{1,3}\$?)(\d{1,7})\s*:\s*(\$?[A-Z]{1,3}\$?)(\d{1,7})/g, function (m, c1, l1, c2, l2) {
    return +l2 === fimAntigo && +l1 <= +l2 ? c1 + l1 + ":" + c2 + fimNovo : m;
  });
}

/**
 * Valor que vai para a célula. Datas viram Date; números, number; texto que o Sheets poderia
 * transformar (fórmula, data, número, %) ganha apóstrofo para ficar como texto.
 */
function ceValorCelula(campo, v) {
  if (v === null || v === undefined || v === "") return "";
  if (CE_DATAS.indexOf(campo) >= 0) {
    var iso = ceData(v);
    if (iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  }
  if (CE_NUMERICOS.indexOf(campo) >= 0) {
    var n = ceNumero(v);
    if (n !== null) return n;
  }
  var t = String(v).replace(/[\r\n\t]+/g, " ").trim();
  if (campo === "cnpj") t = ceFormatarCnpj(t);
  if (/^[=+\-@]/.test(t) || /^[\d.,/%\s-]+$/.test(t)) return "'" + t;
  return t;
}

// ---------------------------------------------------------------- código de barras e QR Code

/**
 * Lê o conteúdo de um código de barras (DANFE: 44 dígitos) ou do QR Code do cupom (NFC-e).
 * Tudo que sai daqui é exato: a chave tem dígito verificador e o QR é assinado pela Sefaz.
 * Devolve { chave, total, dia } (total e dia só no QR "offline"), ou null.
 */
function ceDadosDoCodigo(texto) {
  var s = String(texto || "").trim();
  if (!s) return null;
  var chave = null, total = null, dia = null;
  var p = s.match(/[?&]p=([^&#\s]+)/i);
  if (p) {
    var partes = decodeURIComponent(p[1]).split("|");
    var c = ceDigitos(partes[0]);
    if (ceChaveValida(c)) chave = c;
    // Versões 2 e 3 "offline": chave|versão|ambiente|dia|valor|...
    if (chave && partes.length >= 6 && /^(2|3)$/.test(partes[1]) && /^\d{1,2}$/.test(partes[3]) && /^\d+(\.\d{1,2})?$/.test(partes[4])) {
      dia = +partes[3];
      total = Number(partes[4]);
    }
  } else if (/chNFe=/i.test(s)) {
    var ch = ceDigitos((s.match(/chNFe=([\d\s]+)/i) || [])[1]);
    if (ceChaveValida(ch)) chave = ch;
    var v = s.match(/vNF=(\d+(?:\.\d{1,2})?)/i);
    if (chave && v) total = Number(v[1]);
  } else {
    var d = ceDigitos(s);
    if (d.length === 44 && ceChaveValida(d)) chave = d;
  }
  return chave ? { chave: chave, total: total, dia: dia } : null;
}

/** Junta ao documento o que veio do código (exato). Diferenças com o texto lido viram aviso. */
function ceAplicarCodigo(doc, codigo) {
  if (!codigo || !codigo.chave) return doc;
  var k = ceDadosDaChave(codigo.chave);
  if (!k) return doc;
  var avisos = (doc.avisos || []).slice();
  var tirar = function (c) { doc.incertos = (doc.incertos || []).filter(function (x) { return x !== c; }); };
  doc.chave = k.chave;
  doc.cnpj = ceFormatarCnpj(k.cnpj);
  doc.numero = k.numero;
  tirar("numero");
  if (codigo.total !== null && codigo.total !== undefined) {
    if (doc.total !== null && doc.total !== undefined && Math.abs(doc.total - codigo.total) > 0.009) {
      avisos.push({ campo: "total_nota", msg: "O texto dizia " + ceMoeda(doc.total) + ", mas o QR Code diz " + ceMoeda(codigo.total) + ". Ficou o do QR Code." });
    }
    doc.total = codigo.total;
  }
  if (codigo.dia) {
    var iso = ceData(k.anoMes + "-" + ("0" + codigo.dia).slice(-2));
    if (iso) {
      if (doc.data && doc.data !== iso) avisos.push({ campo: "data", msg: "O texto dizia " + ceDataBR(doc.data) + ", mas o QR Code diz " + ceDataBR(iso) + ". Ficou a do QR Code." });
      doc.data = iso;
      tirar("data");
    }
  }
  doc.avisos = avisos;
  return doc;
}

// ---------------------------------------------------------------- o que já está na planilha

/**
 * Transforma as linhas da aba (valores como aparecem na tela) em registros, usando o mapeamento.
 * Só lê; serve para duplicatas, alerta de preço e resumo do mês.
 */
function ceRegistrosDaGrade(valores, mapeamento) {
  var out = [];
  (valores || []).forEach(function (l) {
    var o = {};
    var vazio = true;
    mapeamento.forEach(function (c, i) {
      if (!c) return;
      o[c] = l[i];
      if (l[i] !== "" && l[i] !== null && l[i] !== undefined) vazio = false;
    });
    if (vazio || CE_TEXTOS_TOTAL.indexOf(ceNormalizar(l[0])) >= 0) return;
    out.push(o);
  });
  return out;
}

/** Índice para achar duplicatas e preços de referência. Os preços só vêm da coluna "valor unitário". */
function ceIndiceDaPlanilha(registros, nomes) {
  var chaves = {}, precos = {}, fornecedores = {}, categorias = {};
  registros.forEach(function (r) {
    ceChavesDocumento(r).forEach(function (k) { chaves[k] = 1; });
    var d = ceNormalizar(r.descricao);
    var u = ceNumero(r.unitario);
    var dp = nomes ? ceNormalizar(ceNomePrincipal(r, nomes).descricao) : d;
    if (dp && u !== null && u > 0) (precos[dp] = precos[dp] || []).push(u);
    // Nome do fornecedor como já está escrito na planilha, pelo CNPJ (válido). Vale o mais recente.
    var cnpj = ceDigitos(r.cnpj);
    var nome = String(r.fornecedor || "").trim();
    if (nome && ceCnpjValido(cnpj)) fornecedores[cnpj] = nome;
    var cat = String(r.categoria || "").trim();
    if (d && cat) categorias[d] = cat;
  });
  return { chaves: chaves, precos: precos, fornecedores: fornecedores, categorias: categorias };
}

/**
 * Usa o que já está na planilha, só por correspondência EXATA:
 * - fornecedor: pelo CNPJ (válido) — o nome fica igual ao que você já usa;
 * - categoria: pela mesma descrição de produto.
 * Devolve as notas (avisos informativos) do que foi trocado. Nunca mexe em número.
 */
function ceAplicarHistorico(linhas, doc, idx) {
  var notas = [];
  var p0 = linhas[0] || {};
  var cnpj = ceDigitos(p0.cnpj);
  var nome = ceCnpjValido(cnpj) ? (idx.fornecedores || {})[cnpj] : null;
  if (nome) {
    if (p0.fornecedor && ceNormalizar(p0.fornecedor) !== ceNormalizar(nome)) notas.push("fornecedor “" + p0.fornecedor + "” → “" + nome + "” (pelo CNPJ)");
    linhas.forEach(function (l) { l.fornecedor = nome; });
    doc.incertos = (doc.incertos || []).filter(function (c) { return c !== "fornecedor"; });
  }
  linhas.forEach(function (l) {
    var cat = (idx.categorias || {})[ceNormalizar(l.descricao)];
    if (cat && cat !== l.categoria) {
      if (l.categoria) notas.push("categoria de “" + l.descricao + "” → “" + cat + "”");
      l.categoria = cat;
    }
  });
  return notas;
}

// ---------------------------------------------------------------- site da Sefaz (cupom NFC-e)

/** Só endereços oficiais (https, terminando em .gov.br). Um QR Code qualquer não faz o app abrir outro site. */
function ceUrlSefazPermitida(url) {
  var m = String(url || "").match(/^https?:\/\/([^\/?#:]+)(?::\d+)?([\/?#]|$)/i);
  return !!m && /(^|\.)gov\.br$/i.test(m[1]);
}

/** Página de consulta do cupom → texto com um item por linha, no formato que ceLerTexto entende. */
function ceTextoDaSefaz(html) {
  var t = String(html || "")
    .replace(/\s+/g, " ")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(tr|div|p|li|h\d|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  t = ceEntidades(t.replace(/&nbsp;/gi, " "))
    .replace(/\(\s*C[óo]digo:?\s*[\w.-]+\s*\)/gi, " ")
    .replace(/Qtde\.?:?/gi, " ")
    .replace(/\bUN:\s*([A-Za-z]{1,4})\b/g, " $1 ")
    .replace(/Vl\.?\s*Unit\.?:?/gi, " ")
    .replace(/Vl\.?\s*Total:?/gi, " ")
    .replace(/[ \t\u00a0]+/g, " ");
  return t
    .split("\n")
    .map(function (l) { return l.trim(); })
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------- relatório de erro sem dados

/** Tira do texto o que pode ser dado de nota ou pessoa: nomes entre aspas, números longos e e-mails. */
function ceRedigir(texto) {
  return String(texto || "")
    .replace(/[“"«][^”"»]{0,200}[”"»]/g, "“…”")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(e-mail)")
    .replace(/\d[\d.\/\-\s]{6,}\d/g, "(número)")
    .slice(0, 300);
}

/** Só AVISA quando o preço está bem acima do que costuma ser. Nunca muda valor. */
function ceAlertaPreco(precos, descricao, unitario) {
  var hist = (precos || {})[ceNormalizar(descricao)];
  if (!hist || hist.length < 3 || unitario === null || unitario === undefined || !(unitario > 0)) return null;
  var ult = hist.slice(-10).slice().sort(function (a, b) { return a - b; });
  var meio = Math.floor(ult.length / 2);
  var mediana = ult.length % 2 ? ult[meio] : (ult[meio - 1] + ult[meio]) / 2;
  if (unitario <= mediana * 1.3) return null;
  var pct = Math.round((unitario / mediana - 1) * 100);
  return "Preço " + pct + "% acima do normal: " + ceMoeda(unitario) + " (costuma ser " + ceMoeda(mediana) + ").";
}

// ---------------------------------------------------------------- produtos: histórico de preço, reposição e validade

/** Junta as compras do mesmo produto E da mesma unidade (caixa e unidade nunca se misturam). */
function ceAgruparProdutos(registros) {
  var grupos = {};
  registros.forEach(function (r) {
    var d = ceNormalizar(r.descricao), data = ceData(r.data);
    if (!d || !data) return;
    var k = d + "|" + ceNormalizar(r.unidade);
    var g = (grupos[k] = grupos[k] || { busca: d, nome: "", unidade: "", compras: [], outros: [] });
    if (r._original) {
      var o = String(r._original.descricao).trim();
      if (g.outros.indexOf(o) < 0) { g.outros.push(o); g.busca += " " + ceNormalizar(o); }
    }
    g.compras.push({ data: data, fornecedor: String(r.fornecedor || "").trim(), cnpj: ceDigitos(r.cnpj), unitario: ceNumero(r.unitario), quantidade: ceNumero(r.quantidade), nome: String(r.descricao).trim(), unidade: String(r.unidade || "").trim() });
  });
  return Object.keys(grupos).map(function (k) {
    var g = grupos[k];
    g.compras.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
    g.nome = g.compras[0].nome;
    g.unidade = g.compras[0].unidade;
    return g;
  });
}

/** De quanto em quanto tempo o produto é comprado (mediana, em dias). Só com 3 datas ou mais. */
function ceRitmo(compras) {
  var datas = compras.map(function (c) { return c.data; }).filter(function (d, i, l) { return l.indexOf(d) === i; }).sort();
  if (datas.length < 3) return null;
  datas = datas.slice(-9);
  var vaos = [];
  for (var i = 1; i < datas.length; i++) vaos.push(ceDias(datas[i - 1], datas[i]));
  vaos.sort(function (a, b) { return a - b; });
  var m = Math.floor(vaos.length / 2);
  return Math.round(vaos.length % 2 ? vaos[m] : (vaos[m - 1] + vaos[m]) / 2);
}

function ceFichaProduto(g, hoje) {
  var anoAtras = String(+hoje.slice(0, 4) - 1) + hoje.slice(4);
  var menor = null;
  g.compras.forEach(function (c) {
    if (c.unitario > 0 && c.data >= anoAtras && (!menor || c.unitario < menor.unitario)) menor = c;
  });
  var limpa = function (c) { return c && { data: c.data, fornecedor: c.fornecedor, unitario: c.unitario, quantidade: c.quantidade }; };
  return {
    nome: g.nome,
    unidade: g.unidade,
    outros: g.outros,
    vezes: g.compras.length,
    ultima: limpa(g.compras[0]),
    menor: limpa(menor),
    fornecedores: cePorFornecedor(g.compras, hoje),
    compras: g.compras.slice(0, 6).map(limpa),
    ritmo: ceRitmo(g.compras),
    diasDesde: ceDias(g.compras[0].data, hoje),
  };
}

/** Procura por palavras (em qualquer ordem, sem acento). */
function ceConsultarProdutos(registros, busca, hoje) {
  var palavras = ceNormalizar(busca).split(" ").filter(Boolean);
  if (!palavras.length) return { total: 0, itens: [] };
  var achados = ceAgruparProdutos(registros).filter(function (g) {
    return palavras.every(function (p) { return g.busca.indexOf(p) >= 0; });
  });
  achados.sort(function (a, b) { return a.compras[0].data < b.compras[0].data ? 1 : -1; });
  return { total: achados.length, itens: achados.slice(0, 20).map(function (g) { return ceFichaProduto(g, hoje); }) };
}

/** Produtos comprados com regularidade e cuja próxima compra já deveria estar perto. É só um lembrete. */
function ceHoraDeRepor(registros, hoje) {
  return ceAgruparProdutos(registros)
    .map(function (g) { return ceFichaProduto(g, hoje); })
    .filter(function (p) { return p.ritmo >= 5 && p.diasDesde >= p.ritmo * 0.9 && p.diasDesde <= p.ritmo * 3; })
    .sort(function (a, b) { return b.diasDesde / b.ritmo - a.diasDesde / a.ritmo; })
    .slice(0, 15);
}

/** Validades vencidas há até 30 dias ou que vencem nos próximos "dias". */
function ceValidadesProximas(registros, hoje, dias) {
  return registros
    .map(function (r) {
      var v = ceData(r.validade);
      return v && { nome: String(r.descricao || "").trim(), lote: String(r.lote_produto || "").trim(), validade: v, quantidade: ceNumero(r.quantidade), faltam: ceDias(hoje, v) };
    })
    .filter(function (x) { return x && x.faltam >= -30 && x.faltam <= dias; })
    .sort(function (a, b) { return a.faltam - b.faltam; })
    .slice(0, 30);
}

// ---------------------------------------------------------------- valores padrão: economia e lucro

function ceChaveProduto(descricao, unidade, semUnidade) {
  return ceNormalizar(descricao) + "|" + (semUnidade ? "" : ceNormalizar(unidade));
}

/**
 * Tabela "Valores padrão" → índice por produto e unidade. O mesmo produto duas vezes com valores diferentes
 * não entra na conta (o app não escolhe por você) e volta em "repetidos".
 */
function ceIndicePadroes(lista, semUnidade, nomes) {
  var idx = {}, repetidos = {}, ligados = {}, proprios = {};
  var por = function (onde, k, p) {
    var a = onde[k];
    if (a && (a.padrao !== p.padrao || a.venda !== p.venda)) repetidos[k] = p.produto;
    else onde[k] = { padrao: p.padrao, venda: p.venda };
  };
  lista.forEach(function (p) {
    if (!ceNormalizar(p.produto)) return;
    var k = ceChaveProduto(p.produto, p.unidade, semUnidade), raiz = nomes ? ceRaiz(nomes, k) : k;
    if (raiz === k) { proprios[k] = 1; por(idx, k, p); }
    else ligados[raiz] = (ligados[raiz] || []).concat([p]);
  });
  // A linha do nome principal vale; a de um nome ligado só entra se o principal não está na tabela.
  Object.keys(ligados).forEach(function (k) {
    if (!proprios[k]) ligados[k].forEach(function (p) { por(idx, k, p); });
  });
  Object.keys(repetidos).forEach(function (k) { delete idx[k]; });
  return { idx: idx, repetidos: Object.keys(repetidos).map(function (k) { return repetidos[k]; }) };
}

/** Economia = quanto custaria pelo valor padrão − o que foi pago. Lucro = venda − o que foi pago. */
function ceComparar(p, quantidade, pago) {
  if (!p || !(quantidade > 0) || pago === null || pago === undefined) return null;
  return {
    economia: p.padrao > 0 ? ceArred(p.padrao * quantidade - pago) : null,
    lucro: p.venda > 0 ? ceArred(p.venda * quantidade - pago) : null,
  };
}

/** Identifica uma linha lançada pelo valor cheio, para o desconto dela não se perder na conta da economia. */
function ceChaveLinha(r) {
  var n = function (x) { var v = ceNumero(x); return v === null ? "" : String(ceArred(v, 4)); };
  return [ceData(r.data) || "", ceNormalizar(r.descricao), ceNormalizar(r.unidade), n(r.quantidade), n(r.total_item)].join("|");
}

/** Quanto foi pago de verdade na linha: cheio − desconto, quando dá para saber; senão, o valor da planilha. */
function cePagoNaLinha(r, descontos) {
  var cheio = ceNumero(r.total_cheio), desc = ceNumero(r.desconto), total = ceNumero(r.total_item);
  if (cheio !== null && desc !== null) return cheio - desc;
  if (total === null) {
    var q = ceNumero(r.quantidade), u = ceNumero(r.unitario);
    return q !== null && u !== null ? q * u : null;
  }
  var fila = (descontos || {})[ceChaveLinha(r._original || r)];
  return fila && fila.length ? total - fila.shift() : total;
}

/**
 * Junta as compras com a tabela de valores padrão.
 * Previsão: média mensal comprada nos últimos 90 dias × diferença entre o valor da tabela e o último preço pago.
 * Só entra na previsão produto com pelo menos 90 dias de histórico.
 */
function ceEconomia(registros, padroes, op) {
  var hoje = op.hoje, prods = {}, itens = 0, semTabela = 0, semDados = 0, total = 0, coberto = 0;
  var descontos = JSON.parse(JSON.stringify(op.descontos || {}));
  registros.forEach(function (r) {
    var data = ceData(r.data), desc = ceNormalizar(r.descricao);
    if (!data || !desc) return;
    var k = ceChaveProduto(r.descricao, r.unidade, op.semUnidade), p = padroes[k];
    var q = ceNumero(r.quantidade), pago = cePagoNaLinha(r, descontos), noMes = data.slice(0, 7) === op.mes;
    if (noMes) { itens++; total += pago || 0; }
    if (!p || !(p.padrao > 0 || p.venda > 0)) { if (noMes) semTabela++; return; }
    if (!(q > 0) || pago === null) { if (noMes) semDados++; return; }
    var g = (prods[k] = prods[k] || { nome: "", unidade: "", quantidade: 0, pago: 0, p: p, primeira: data, ultima: "", preco: null, q90: 0 });
    if (data < g.primeira) g.primeira = data;
    if (data >= g.ultima && data <= hoje) { g.ultima = data; g.preco = pago / q; }
    if (!g.nome || data >= g.ultima) { g.nome = String(r.descricao).trim(); g.unidade = String(r.unidade || "").trim(); }
    var dias = ceDias(data, hoje);
    if (dias >= 0 && dias < 90) g.q90 += q;
    if (noMes) { g.quantidade += q; g.pago += pago; coberto += pago; }
  });
  var soma = function (lista, campo) {
    var com = lista.filter(function (x) { return x[campo] !== null; });
    return com.length ? ceArred(com.reduce(function (a, x) { return a + x[campo]; }, 0)) : null;
  };
  var todos = Object.keys(prods).map(function (k) { return prods[k]; });
  var doMes = todos.filter(function (g) { return g.quantidade > 0; }).map(function (g) {
    var c = ceComparar(g.p, g.quantidade, g.pago);
    return { nome: g.nome, unidade: g.unidade, quantidade: ceArred(g.quantidade, 4), pago: ceArred(g.pago), economia: c.economia, lucro: c.lucro };
  });
  doMes.sort(function (a, b) { return b.pago - a.pago; });
  var ativos = todos.filter(function (g) { return g.q90 > 0 && g.preco !== null; });
  var previstos = ativos.filter(function (g) { return ceDias(g.primeira, hoje) >= 90; }).map(function (g) {
    return ceComparar(g.p, g.q90 / 3, (g.q90 / 3) * g.preco);
  });
  return {
    mes: op.mes, itens: itens, semTabela: semTabela, semDados: semDados, total: ceArred(total), coberto: ceArred(coberto),
    economia: soma(doMes, "economia"), lucro: soma(doMes, "lucro"), produtos: doMes.slice(0, 30), maisProdutos: Math.max(0, doMes.length - 30),
    previsao: { produtos: previstos.length, semHistorico: ativos.length - previstos.length, economia: soma(previstos, "economia"), lucro: soma(previstos, "lucro") },
  };
}

/** Produtos comprados (e os que só estão na tabela), com o valor padrão de cada um. */
function ceListaPadroes(registros, lista, semUnidade, nomes) {
  var tab = ceIndicePadroes(lista, semUnidade, nomes), vistos = {};
  var out = ceAgruparProdutos(registros).map(function (g) {
    var k = ceChaveProduto(g.nome, g.unidade, semUnidade), p = tab.idx[k] || {}, ult = g.compras.filter(function (c) { return c.unitario > 0; })[0];
    vistos[k] = 1;
    return { produto: g.nome, unidade: g.unidade, outros: g.outros, padrao: p.padrao || null, venda: p.venda || null, ultimo: ult ? ult.unitario : null, data: g.compras[0].data };
  });
  out.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
  var soTabela = [];
  lista.forEach(function (p) {
    var n = nomes ? ceNomePrincipal({ descricao: p.produto, unidade: p.unidade }, nomes) : { descricao: p.produto, unidade: p.unidade };
    var k = ceChaveProduto(n.descricao, n.unidade, semUnidade), v = tab.idx[k];
    if (vistos[k] || !v) return;
    vistos[k] = 1;
    soTabela.push({ produto: n.descricao, unidade: n.unidade, outros: [], padrao: v.padrao, venda: v.venda, ultimo: null, data: null });
  });
  return { itens: out.concat(soTabela), semCompra: soTabela.length, repetidos: tab.repetidos };
}

/** Resumo do mês (AAAA-MM): total, por categoria, por fornecedor, e os últimos 6 meses. */
function ceResumir(registros, mes, granularidade) {
  var campoValor = granularidade === "nota" ? "total_nota" : "total_item";
  var porMes = {}, cat = {}, forn = {}, notas = {};
  var itens = 0, foraDoResumo = 0;
  registros.forEach(function (r) {
    var d = ceData(r.data);
    var v = ceNumero(r[campoValor] === undefined || r[campoValor] === "" ? (r.total_item || r.total_nota || "") : r[campoValor]);
    if (!d || v === null) {
      foraDoResumo++;
      return;
    }
    var m = d.slice(0, 7);
    porMes[m] = (porMes[m] || 0) + v;
    if (m !== mes) return;
    itens++;
    var c = String(r.categoria || "").trim() || "Sem categoria";
    var f = String(r.fornecedor || "").trim() || "Sem fornecedor";
    cat[c] = (cat[c] || 0) + v;
    forn[f] = (forn[f] || 0) + v;
    notas[(r.cnpj || f) + "|" + (r.numero || d)] = 1;
  });
  var lista = function (o, n) {
    return Object.keys(o).map(function (k) { return { nome: k, valor: ceArred(o[k]) }; })
      .sort(function (a, b) { return b.valor - a.valor; }).slice(0, n);
  };
  var meses = [];
  var a = +mes.slice(0, 4), mm = +mes.slice(5, 7);
  for (var i = 5; i >= 0; i--) {
    var dt = new Date(Date.UTC(a, mm - 1 - i, 1));
    var chave = dt.getUTCFullYear() + "-" + ("0" + (dt.getUTCMonth() + 1)).slice(-2);
    meses.push({ mes: chave, valor: ceArred(porMes[chave] || 0) });
  }
  return {
    mes: mes,
    total: ceArred(porMes[mes] || 0),
    anterior: meses[4].valor,
    linhas: itens,
    semDataOuValor: foraDoResumo,
    notas: Object.keys(notas).length,
    porCategoria: lista(cat, 8),
    porFornecedor: lista(forn, 8),
    meses: meses,
  };
}

// ---------------------------------------------------------------- preço pago, venda, fornecedores e limite do mês

/** Linhas lançadas pelo valor cheio passam a mostrar o preço pago (sem o desconto). As outras ficam como estão. */
function cePrecosPagos(registros, descontos) {
  var fila = JSON.parse(JSON.stringify(descontos || {}));
  return registros.map(function (r) {
    var total = ceNumero(r.total_item), q = ceNumero(r.quantidade), pago = cePagoNaLinha(r, fila);
    if (total === null || pago === null || !(q > 0) || Math.abs(total - pago) < 0.005) return r;
    return Object.assign({}, r, { unitario: ceArred(pago / q, 6) });
  });
}

/** Preço de venda para ganhar "pct" por cento EM CIMA do custo. Arredonda o centavo para cima. */
function cePrecoDeVenda(custo, pct) {
  if (!(custo > 0) || !(pct > 0)) return null;
  return Math.ceil(ceArred(custo * (100 + pct), 4)) / 100;
}

/** Último preço pago a cada fornecedor nos últimos 12 meses, do menor para o maior. "compras" vem da mais nova para a mais antiga. */
function cePorFornecedor(compras, hoje) {
  var lista = [], grupos = {}, pai = {};
  var raiz = function (k) { while (pai[k]) k = pai[k]; return k; };
  var validas = compras.map(function (c) {
    var dias = ceDias(c.data, hoje), nome = ceNormalizar(c.fornecedor), cnpj = ceCnpjValido(c.cnpj) ? c.cnpj : "";
    // Mesmo nome ou mesmo CNPJ = mesmo fornecedor, em qualquer ordem que as compras apareçam.
    if (nome && cnpj && raiz("n" + nome) !== raiz("c" + cnpj)) pai[raiz("n" + nome)] = raiz("c" + cnpj);
    return c.unitario > 0 && dias >= 0 && dias <= 365 && (nome || cnpj) ? { c: c, cnpj: cnpj, k: nome ? "n" + nome : "c" + cnpj } : null;
  }).filter(Boolean);
  validas.forEach(function (x) {
    var k = raiz(x.k), c = x.c;
    if (!grupos[k]) {
      grupos[k] = { nome: c.fornecedor || ceFormatarCnpj(x.cnpj), unitario: c.unitario, data: c.data, quantidade: c.quantidade, vezes: 0 };
      lista.push(grupos[k]);
    }
    grupos[k].vezes++;
  });
  return lista.sort(function (a, b) { return a.unitario - b.unitario || (a.data < b.data ? 1 : -1); });
}

/** Produtos em que a última compra saiu mais cara que o último preço de outro fornecedor (diferença de 1% ou mais). */
function ceMaisBarato(registros, hoje) {
  var out = [];
  ceAgruparProdutos(registros).forEach(function (g) {
    var l = cePorFornecedor(g.compras, hoje);
    if (l.length < 2) return;
    var atual = l.reduce(function (a, f) { return f.data > a.data ? f : a; }), melhor = l[0];
    if (atual === melhor || atual.unitario < melhor.unitario * 1.01) return;
    var dif = atual.unitario - melhor.unitario;
    out.push({
      nome: g.nome, unidade: g.unidade, atual: atual, melhor: melhor, pct: Math.round((dif / atual.unitario) * 100),
      naUltima: atual.quantidade > 0 ? ceArred(dif * atual.quantidade) : null,
    });
  });
  out.sort(function (a, b) { return (b.naUltima || 0) - (a.naUltima || 0); });
  return { total: out.length, itens: out.slice(0, 15) };
}

/** Quanto foi pago no mês, já sem os descontos das linhas lançadas pelo valor cheio. */
function ceGastoDoMes(registros, mes, granularidade, descontos) {
  var campo = granularidade === "nota" ? "total_nota" : "total_item", soma = 0;
  var fila = JSON.parse(JSON.stringify(descontos || {}));
  registros.forEach(function (r) {
    var d = ceData(r.data), v = ceNumero(r[campo] === undefined || r[campo] === "" ? (r.total_item || r.total_nota || "") : r[campo]);
    if (!d || v === null || d.slice(0, 7) !== mes) return;
    var cheio = ceNumero(r.total_cheio), desc = ceNumero(r.desconto), f = fila[ceChaveLinha(r)];
    if (cheio !== null && desc !== null) v = cheio - desc;
    else if (f && f.length) v -= f.shift();
    soma += v;
  });
  return ceArred(soma);
}

/** Situação do limite do mês. Só informa: nunca impede um lançamento. */
function ceLimite(gasto, limite, mes, hoje) {
  var fim = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).toISOString().slice(0, 10);
  return {
    mes: mes, limite: limite || null, gasto: gasto,
    pct: limite ? Math.floor((gasto / limite) * 100 + 1e-9) : null,
    resta: limite ? ceArred(limite - gasto) : null,
    dias: hoje.slice(0, 7) === mes ? ceDias(hoje, fim) : null,
  };
}

/** Aviso para depois de lançar: vazio enquanto o mês está abaixo de 80% do limite. */
function ceAvisoLimite(l) {
  if (!l.limite || l.gasto < l.limite * 0.8) return "";
  var mes = l.mes.slice(5) + "/" + l.mes.slice(0, 4), quanto = ceMoeda(l.gasto) + " de " + ceMoeda(l.limite);
  if (l.gasto > l.limite) return "O gasto de " + mes + " passou do limite em " + ceMoeda(-l.resta) + ": " + quanto + ".";
  return "O gasto de " + mes + " já está em " + l.pct + "% do limite: " + quanto + ".";
}

// ---------------------------------------------------------------- nomes diferentes do mesmo produto

var CE_UNIDADES_IGUAIS = { caixa: "cx", caixas: "cx", cxa: "cx", und: "un", unid: "un", unidade: "un", unidades: "un", pacote: "pct", pacotes: "pct", frasco: "fr", frascos: "fr", ampola: "amp", ampolas: "amp", comprimido: "cp", comprimidos: "cp", comp: "cp", cpr: "cp" };
var CE_MEDIDAS = ["mg", "g", "mcg", "ug", "ml", "l", "kg", "ui", "cm", "mm", "m", "un", "cp", "caps", "cps", "amp", "fr"];
var CE_TAMANHOS = ["pp", "p", "m", "g", "gg", "xg", "xgg", "eg", "egg", "rn"];
var CE_NEGACOES = ["nao", "sem", "livre", "isento", "isenta"];
var CE_PALAVRAS_IGUAIS = { comp: "cp", cpr: "cp", comprimido: "cp", comprimidos: "cp", cap: "caps", capsula: "caps", capsulas: "caps" };

function ceUnidadeIgual(a, b) {
  var n = function (u) { var x = ceNormalizar(u); return CE_UNIDADES_IGUAIS[x] || x; };
  return n(a) === n(b);
}

/** Lê as ligações que a pessoa fez. "igual": o nome é outro jeito de escrever o principal. "diferente": não sugerir de novo. */
function ceMapaNomes(lista, semUnidade) {
  var m = { sem: !!semUnidade, de: {}, diferentes: {} };
  lista.forEach(function (l) {
    var a = ceChaveProduto(l.nome, l.unidade, semUnidade), b = ceChaveProduto(l.principal, l.unidadePrincipal, semUnidade);
    if (!ceNormalizar(l.nome) || !ceNormalizar(l.principal) || a === b) return;
    if (l.tipo === "igual") m.de[a] = { k: b, descricao: String(l.principal), unidade: String(l.unidadePrincipal || "") };
    else if (l.tipo === "diferente") m.diferentes[[a, b].sort().join("||")] = 1;
  });
  return m;
}

/** Segue as ligações até o nome principal (A → B → C). */
function ceRaiz(nomes, k) {
  for (var n = 0; nomes.de[k] && n < 50; n++) k = nomes.de[k].k;
  return k;
}

/** {descricao, unidade} do nome principal de um item; sem ligação, os do próprio item. */
function ceNomePrincipal(item, nomes) {
  var k = ceChaveProduto(item.descricao, item.unidade, nomes.sem), fim = null;
  for (var n = 0; nomes.de[k] && n < 50; n++) { fim = nomes.de[k]; k = fim.k; }
  return fim ? { descricao: fim.descricao, unidade: nomes.sem ? item.unidade : fim.unidade } : { descricao: item.descricao, unidade: item.unidade };
}

/** Para as contas do app: cada compra passa a usar o nome principal. A linha como está na planilha fica em "_original". */
function ceAplicarNomes(registros, nomes) {
  return registros.map(function (r) {
    if (!nomes.de[ceChaveProduto(r.descricao, r.unidade, nomes.sem)]) return r;
    return Object.assign({}, r, ceNomePrincipal(r, nomes), { _original: r });
  });
}

function cePedacos_(texto) {
  return ceNormalizar(texto).replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2").split(" ")
    .filter(function (x) { return x && ["de", "da", "do", "tam", "tamanho"].indexOf(x) < 0; })
    .map(function (x, i, t) {
      // "c/ 100", "s/ talco"; mas "vitamina C" no fim é o nome.
      if ((x === "c" || x === "s") && i > 0 && i < t.length - 1) return x === "c" ? "com" : "sem";
      return CE_PALAVRAS_IGUAIS[x] || x;
    });
}

/** O que não pode ser diferente entre dois nomes parecidos: números com medida, tamanhos, negações e letras soltas (vitamina C / D). */
function ceAssinatura_(texto) {
  var t = cePedacos_(texto), numeros = [], outros = [];
  t.forEach(function (x, i) {
    if (/^\d+$/.test(x)) numeros.push(Number(x) + (CE_MEDIDAS.indexOf(t[i + 1]) >= 0 ? t[i + 1] : ""));
    else if (/^\d+$/.test(t[i - 1] || "") && CE_MEDIDAS.indexOf(x) >= 0) return;
    else if (CE_TAMANHOS.indexOf(x) >= 0 || CE_NEGACOES.indexOf(x) >= 0 || (x.length === 1 && ["e", "o", "x"].indexOf(x) < 0)) outros.push(x);
  });
  return numeros.sort().join(",") + "|" + outros.sort().join(",");
}

/** De 0 a 1: quanto dois nomes podem ser o mesmo produto. Zero se algum número, tamanho ou negação muda. */
function ceParecidos(a, b) {
  if (ceAssinatura_(a) !== ceAssinatura_(b)) return 0;
  var ta = cePedacos_(a), tb = cePedacos_(b);
  if (!ta.length || ta[0] !== tb[0]) return 0;
  var palavras = function (t) { return t.filter(function (x) { return x.length >= 4; }); };
  var curto = palavras(ta.length <= tb.length ? ta : tb), longo = palavras(ta.length <= tb.length ? tb : ta);
  if (!curto.every(function (x) { return longo.some(function (y) { return y.indexOf(x) === 0 || x.indexOf(y) === 0; }); })) return 0;
  var tri = function (t) {
    var s = " " + t.join(" ") + " ", o = {}, n = 0;
    for (var i = 0; i < s.length - 2; i++, n++) o[s.slice(i, i + 3)] = (o[s.slice(i, i + 3)] || 0) + 1;
    return { o: o, n: n };
  };
  var x = tri(ta), y = tri(tb), comum = 0;
  Object.keys(x.o).forEach(function (g) { comum += Math.min(x.o[g], y.o[g] || 0); });
  return (2 * comum) / (x.n + y.n);
}

/** Pares que talvez sejam o mesmo produto. É só sugestão: quem decide é a pessoa. */
function ceSugerirIguais(registros, nomes) {
  var baldes = {}, pares = [];
  ceAgruparProdutos(registros).forEach(function (g) {
    var k = ceNormalizar(g.unidade), b = cePedacos_(g.nome)[0] + "|" + (CE_UNIDADES_IGUAIS[k] || k) + "|" + ceAssinatura_(g.nome);
    (baldes[b] = baldes[b] || []).push(g);
  });
  var lado = function (g) { return { produto: g.nome, unidade: g.unidade, vezes: g.compras.length, ultimo: g.compras[0].unitario }; };
  Object.keys(baldes).forEach(function (b) {
    var l = baldes[b];
    for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length; j++) {
      var s = ceParecidos(l[i].nome, l[j].nome);
      var par = [ceChaveProduto(l[i].nome, l[i].unidade, nomes.sem), ceChaveProduto(l[j].nome, l[j].unidade, nomes.sem)].sort().join("||");
      if (s >= 0.72 && !nomes.diferentes[par]) pares.push({ s: s, a: lado(l[i]), b: lado(l[j]) });
    }
  });
  pares.sort(function (x, y) { return y.s - x.s; });
  return { total: pares.length, itens: pares.slice(0, 10) };
}

if (typeof module !== "undefined") {
  module.exports = {
    ceNormalizar: ceNormalizar, ceNumero: ceNumero, ceData: ceData, ceDataBR: ceDataBR, ceMoeda: ceMoeda,
    ceCnpjValido: ceCnpjValido, ceFormatarCnpj: ceFormatarCnpj, ceChaveValida: ceChaveValida, ceDadosDaChave: ceDadosDaChave,
    ceCategoria: ceCategoria, ceMascarar: ceMascarar, ceLerXml: ceLerXml, ceLerTexto: ceLerTexto,
    ceLinhasDoDocumento: ceLinhasDoDocumento, ceValidar: ceValidar, ceCor: ceCor, ceChavesDocumento: ceChavesDocumento,
    ceExplicarChave: ceExplicarChave, ceProporMapeamento: ceProporMapeamento, ceDetectarCabecalho: ceDetectarCabecalho,
    ceAnalisarAba: ceAnalisarAba, ceConfere: ceConfere, ceEstenderIntervalos: ceEstenderIntervalos, ceValorCelula: ceValorCelula, CE_CAMPOS: CE_CAMPOS,
    ceDadosDoCodigo: ceDadosDoCodigo, ceAplicarCodigo: ceAplicarCodigo, ceRegistrosDaGrade: ceRegistrosDaGrade,
    ceIndiceDaPlanilha: ceIndiceDaPlanilha, ceAlertaPreco: ceAlertaPreco, ceResumir: ceResumir,
    ceAplicarHistorico: ceAplicarHistorico, ceUrlSefazPermitida: ceUrlSefazPermitida, ceTextoDaSefaz: ceTextoDaSefaz, ceRedigir: ceRedigir,
    ceTextoSeguro: ceTextoSeguro, ceConfereValor: ceConfereValor, ceConsultarProdutos: ceConsultarProdutos,
    ceHoraDeRepor: ceHoraDeRepor, ceValidadesProximas: ceValidadesProximas,
    ceTrocarValor: ceTrocarValor, ceTotalCheio: ceTotalCheio, ceChavesDaNota: ceChavesDaNota, ceIndicePadroes: ceIndicePadroes,
    ceComparar: ceComparar, ceEconomia: ceEconomia, ceListaPadroes: ceListaPadroes, ceChaveLinha: ceChaveLinha, ceChaveProduto: ceChaveProduto,
    ceRatearDesconto: ceRatearDesconto, ceTirarRateio: ceTirarRateio, ceParecidos: ceParecidos, ceMapaNomes: ceMapaNomes, ceNomePrincipal: ceNomePrincipal,
    cePrecosPagos: cePrecosPagos, cePrecoDeVenda: cePrecoDeVenda, cePorFornecedor: cePorFornecedor, ceMaisBarato: ceMaisBarato,
    ceGastoDoMes: ceGastoDoMes, ceLimite: ceLimite, ceAvisoLimite: ceAvisoLimite,
    ceAplicarNomes: ceAplicarNomes, ceSugerirIguais: ceSugerirIguais, ceUnidadeIgual: ceUnidadeIgual,
  };
}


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


/** Imagem fictícia ("COMPRAS EXPRESS TESTE") usada só pelo botão "Testar tudo" para conferir o leitor de fotos. */
var CE_IMAGEM_TESTE = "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";
