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
