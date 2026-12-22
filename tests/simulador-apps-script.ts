/** Simulador mínimo do Google Apps Script (planilha, Drive, Gmail, propriedades) para os testes. */
import crypto from "node:crypto";
import vm from "node:vm";
import { gerarCodigo } from "../scripts/gerar-apps-script.mjs";

type Cel = string | number | boolean | Date | null;

export class Aba {
  dados: Cel[][] = [];
  formulas: string[][] = [];
  oculta = false;
  formato: ((v: number) => string) | null = null;
  recusar: ((v: Cel) => boolean) | null = null;
  constructor(public nome: string) {}
  getName() { return this.nome; }
  hideSheet() { this.oculta = true; }
  getLastRow() {
    for (let r = this.dados.length; r > 0; r--) if ((this.dados[r - 1] || []).some((v, c) => (v !== null && v !== "") || this.formulas[r - 1]?.[c])) return r;
    return 0;
  }
  getLastColumn() { return Math.max(0, ...this.dados.map((l) => l.length)); }
  garantir(r: number, c: number) {
    while (this.dados.length < r) { this.dados.push([]); this.formulas.push([]); }
    for (let i = 0; i < r; i++) while (this.dados[i].length < c) { this.dados[i].push(""); this.formulas[i].push(""); }
  }
  exibir(v: Cel): string {
    if (Object.prototype.toString.call(v) === "[object Date]") { const d = v as Date; return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; }
    if (typeof v === "number") return this.formato?.(v) ?? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
    if (typeof v === "string" && v.startsWith("'")) return v.slice(1);
    return v === null ? "" : String(v);
  }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    this.garantir(r + nr - 1, c + nc - 1);
    const mapa = <T,>(f: (rr: number, cc: number) => T) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => f(r - 1 + i, c - 1 + j)));
    return {
      // Como no Google: o apóstrofo que força texto não volta na leitura.
      getValues: () => mapa((i, j) => { const v = this.dados[i][j]; return typeof v === "string" && v.startsWith("'") ? v.slice(1) : v; }),
      getDisplayValues: () => mapa((i, j) => this.formulas[i][j] ? "0" : this.exibir(this.dados[i][j])),
      getFormulas: () => mapa((i, j) => this.formulas[i][j]),
      // Como no Google: texto que começa com "=" vira fórmula; lista permitida recusa valor de fora.
      setValues: (v: Cel[][]) => {
        v.forEach((l, i) => l.forEach((x, j) => {
          if (this.recusar?.(x)) throw new Error("O valor viola as regras de validação de dados da célula.");
          this.dados[r - 1 + i][c - 1 + j] = x;
          this.formulas[r - 1 + i][c - 1 + j] = typeof x === "string" && x.startsWith("=") ? x : "";
        }));
      },
      setValue: (x: Cel) => { this.dados[r - 1][c - 1] = x; },
      setFormula: (f: string) => { this.formulas[r - 1][c - 1] = f; },
      copyTo: (destino: { _r: number; _c: number; _nr: number; _nc: number }, tipo: string) => {
        if (tipo !== "PASTE_FORMULA") return;
        for (let i = 0; i < destino._nr; i++) this.formulas[destino._r - 1 + i][destino._c - 1] = this.formulas[r - 1][c - 1];
      },
      _r: r, _c: c, _nr: nr, _nc: nc,
    };
  }
  insertRowsAfter(depois: number, n: number) {
    const w = this.getLastColumn();
    this.dados.splice(depois, 0, ...Array.from({ length: n }, () => Array(w).fill("")));
    this.formulas.splice(depois, 0, ...Array.from({ length: n }, () => Array(w).fill("")));
  }
  deleteRow(n: number) { this.dados.splice(n - 1, 1); this.formulas.splice(n - 1, 1); }
  appendRow(l: Cel[]) { const r = this.getLastRow() + 1; this.getRange(r, 1, 1, l.length).setValues([l]); }
}

function novaPlanilha(id: string, nome: string) {
  const abas: Aba[] = [];
  const compras = new Aba("Compras");
  abas.push(compras);
  const cab = ["Data", "Fornecedor", "CNPJ", "Nº NF", "Descrição", "Qtd", "Valor Unitário", "Valor Total", "Lote"];
  compras.getRange(1, 1, 1, cab.length).setValues([cab]);
  compras.getRange(2, 1, 1, 9).setValues([[new Date(2026, 9, 1), "Antiga Ltda", "", "'1", "Item antigo", 1, 5, 5, ""]]);
  compras.getRange(3, 1, 1, 9).setValues([["TOTAL", "", "", "", "", "", "", "", ""]]);
  compras.getRange(3, 8).setFormula("=SOMA(H2:H2)");
  const ss = {
    getId: () => id,
    getName: () => nome,
    getSheets: () => abas,
    getSheetByName: (n: string) => abas.find((a) => a.nome === n) ?? null,
    insertSheet: (n: string) => { const a = new Aba(n); abas.push(a); return a; },
    deleteSheet: (a: Aba) => { abas.splice(abas.indexOf(a), 1); },
  };
  return { ss, abas, compras };
}

type Anexo = { nome: string; conteudo: string };
export type Opcoes = { web?: Record<string, { codigo: number; texto: string }>; ocr?: string | string[]; gmail?: { id: string; anexos: Anexo[] }[]; pasta?: { id: string; nome: string; conteudo: string }[]; linkUnico?: boolean; driveCheio?: boolean };

export function ambiente(opcoes: Opcoes | string = {}) {
  const op: Opcoes = typeof opcoes === "string" ? { ocr: opcoes } : opcoes;
  const principal = novaPlanilha("planilha-principal-ficticia-0001", "Planilha fictícia");
  const outra = novaPlanilha("outra-planilha-ficticia-00000002", "Outra planilha fictícia");
  const { compras, abas } = principal;
  const mapa = (o: Record<string, string>) => ({ getProperty: (k: string) => o[k] ?? null, setProperty: (k: string, v: string) => { o[k] = v; } });
  const docProps: Record<string, string> = {}, userProps: Record<string, string> = {}, scriptProps: Record<string, string> = {};
  if (op.linkUnico) scriptProps.ce_link_unico = "sim";
  const ocrs = Array.isArray(op.ocr) ? op.ocr.slice() : null;
  const cacheUsuario: Record<string, string> = {};
  const gatilhos: { f: string }[] = [];
  const guardados: { id: string; nome: string; pasta: string; lixo: boolean }[] = [];
  const pastaFalsa = (nome: string): unknown => ({
    getId: () => nome,
    isTrashed: () => false,
    getFoldersByName: (n: string) => { let visto = false; return { hasNext: () => !visto && guardados.some((g2) => g2.pasta === nome + "/" + n), next: () => { visto = true; return pastaFalsa(nome + "/" + n); } }; },
    createFolder: (n: string) => pastaFalsa(nome + "/" + n),
    createFile: (b: { getName: () => string }) => {
      if (op.driveCheio) throw new Error("Sem espaço no Drive");
      const f = { id: "arquivo-" + (guardados.length + 1), nome: b.getName(), pasta: nome, lixo: false };
      guardados.push(f);
      return { getId: () => f.id };
    },
  });
  const consultasGmail: string[] = [];
  const travas: string[] = [];
  const buscas: string[] = [];
  const emails: { to: string; subject: string; body: string }[] = [];
  const trava = (tipo: string) => ({ tryLock: () => { travas.push(tipo); return true; }, releaseLock: () => {} });
  const b64url = (t: string) => Buffer.from(t, "utf8").toString("base64url");
  const g = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (op.linkUnico ? null : principal.ss),
      openById: (id: string) => { if (id === outra.ss.getId()) return outra.ss; if (id === principal.ss.getId()) return principal.ss; throw new Error("sem acesso"); },
      CopyPasteType: { PASTE_FORMAT: "PASTE_FORMAT", PASTE_DATA_VALIDATION: "PASTE_DATA_VALIDATION", PASTE_FORMULA: "PASTE_FORMULA" },
      flush: () => {},
    },
    PropertiesService: { getDocumentProperties: () => mapa(docProps), getUserProperties: () => mapa(userProps), getScriptProperties: () => mapa(scriptProps) },
    CacheService: { getUserCache: () => { const c = cacheUsuario; return { get: (k: string) => c[k] ?? null, put: (k: string, v: string) => { c[k] = v; } }; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" },
      computeDigest: (_: string, b: number[]) => Array.from(crypto.createHash("sha256").update(Buffer.from(b)).digest()).map((x) => (x > 127 ? x - 256 : x)),
      base64Decode: (s: string) => Array.from(Buffer.from(s, "base64")),
      base64DecodeWebSafe: (s: string) => Array.from(Buffer.from(s, "base64url")),
      newBlob: (dado: number[] | string, tipo?: string, nome?: string) => {
        const b = typeof dado === "string" ? Array.from(Buffer.from(dado, "utf8")) : dado;
        return { getDataAsString: () => Buffer.from(b).toString("utf8"), getContentType: () => tipo, getName: () => nome ?? "", getBytes: () => b };
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d: Date, _tz: string, f: string) => (f === "yyyy-MM-dd" ? "2026-11-25" : d.toISOString()),
    },
    Session: { getScriptTimeZone: () => "America/Sao_Paulo", getActiveUser: () => ({ getEmail: () => "" }), getEffectiveUser: () => ({ getEmail: () => "pessoa@exemplo.invalid" }) },
    LockService: { getScriptLock: () => trava("script"), getDocumentLock: () => trava("documento"), getUserLock: () => trava("usuario") },
    UrlFetchApp: {
      fetch: (url: string) => {
        buscas.push(url);
        const r = (op.web ?? {})[url];
        if (!r) throw new Error("Endereço indisponível: " + url);
        return { getResponseCode: () => r.codigo, getContentText: () => r.texto };
      },
    },
    MailApp: { sendEmail: (m: { to: string; subject: string; body: string }) => emails.push(m) },
    ScriptApp: {
      getService: () => ({ getUrl: () => null }),
      getProjectTriggers: () => gatilhos.map((t) => ({ getHandlerFunction: () => t.f, _t: t })),
      deleteTrigger: (t: { _t: { f: string } }) => gatilhos.splice(gatilhos.indexOf(t._t), 1),
      newTrigger: (f: string) => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, create: () => gatilhos.push({ f }) }; return b; },
    },
    MimeType: { GOOGLE_DOCS: "application/vnd.google-apps.document" },
    Drive: { Files: { create: () => ({ id: "tmp" }), remove: () => {} } },
    DocumentApp: { openById: () => ({ getBody: () => ({ getText: () => (ocrs ? ocrs.shift() ?? "" : (op.ocr as string) ?? "") }) }) },
    Gmail: {
      Users: {
        Labels: { list: () => ({ labels: [] }) },
        Messages: {
          list: (_: string, o: { q: string }) => { consultasGmail.push(o.q); return { messages: (op.gmail ?? []).map((m) => ({ id: m.id })) }; },
          get: (_: string, id: string) => {
            const m = (op.gmail ?? []).find((x) => x.id === id)!;
            return { id, payload: { parts: [{ filename: "", body: { data: b64url("corpo") } }, ...m.anexos.map((a, i) => ({ filename: a.nome, body: { attachmentId: "a" + i } }))] } };
          },
          Attachments: { get: (_: string, id: string, anexo: string) => ({ data: b64url((op.gmail ?? []).find((x) => x.id === id)!.anexos[+anexo.slice(1)].conteudo) }) },
        },
      },
    },
    DriveApp: {
      getFileById: (id: string) => ({ setTrashed: (v: boolean) => { const f = guardados.find((x) => x.id === id); if (f) f.lixo = v; } }),
      createFolder: (nome: string) => ({ getId: () => (nome.includes("Comprovantes") ? "comprovantes" : "pasta-ficticia") }),
      getFolderById: (idPasta: string) => {
        if (idPasta === "comprovantes") return pastaFalsa(idPasta);
        const fs2 = (op.pasta ?? []).slice();
        return {
          getFiles: () => ({
            hasNext: () => fs2.length > 0,
            next: () => {
              const f = fs2.shift()!;
              return { getId: () => f.id, getName: () => f.nome, getMimeType: () => (f.nome.endsWith(".xml") ? "text/xml" : "image/jpeg"), getBlob: () => g.Utilities.newBlob(Array.from(Buffer.from(f.conteudo)), f.nome.endsWith(".xml") ? "text/xml" : "image/jpeg") };
            },
          }),
        };
      },
    },
    console,
  };
  const ctx = vm.createContext(g);
  vm.runInContext(gerarCodigo(), ctx);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- funções do Apps Script sem tipos
  return { ctx: ctx as unknown as Record<string, (...a: unknown[]) => any>, compras, abas, outra, gatilhos, consultasGmail, docProps, travas, buscas, emails, guardados };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
export function configurar(ctx: Record<string, (...a: unknown[]) => any>, extra: string[] = []) {
  const c = ctx.ceLerCabecalho("Compras", "item");
  const mapeamento = c.proposta.map((x: string | null, i: number) => (i === 8 && extra.includes("lote") ? "lote" : x));
  ctx.ceSalvarConfig({ aba: "Compras", granularidade: "item", linhaCabecalho: c.linhaCabecalho, mapeamento, colunasFormula: c.colunasFormula });
  return c;
}

