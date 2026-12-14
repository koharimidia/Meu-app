import { InvoiceNF } from '../types';

/**
 * Leitor do XML oficial da NFS-e Padrão Nacional (Emissor Nacional / ADN).
 * Leiaute: <NFSe><infNFSe Id="NFS{chave}">…<emit/>…<valores><vLiq/></valores>
 *          <DPS><infDPS>…<toma/>…<serv><cServ><xDescServ/></cServ></serv>
 *          <valores><vServPrest><vServ/></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>
 * Também reconhece o XML do evento de cancelamento (pedRegEvento com e101101).
 * Tudo roda no navegador: o XML não é enviado a nenhum servidor.
 */

export type NfseXmlResult =
  | { kind: 'nfse'; invoice: InvoiceNF; emitenteDoc: string; emitenteNome: string; chave: string }
  | { kind: 'cancelamento'; chave: string };

// Busca ignorando namespace/prefixo
function all(root: Element | Document, tag: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', tag));
}
function first(root: Element | Document | null | undefined, tag: string): Element | null {
  if (!root) return null;
  return all(root, tag)[0] || null;
}
function text(root: Element | Document | null | undefined, tag: string): string {
  return first(root, tag)?.textContent?.trim() || '';
}
function num(v: string): number | undefined {
  if (!v) return undefined;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export function formatDoc(doc: string): string {
  const d = doc.replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return doc;
}

function docOf(el: Element | null): string {
  return text(el, 'CNPJ') || text(el, 'CPF') || text(el, 'NIF') || '';
}

export function parseNfseXml(xml: string, fileName = 'nota.xml'): NfseXmlResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error(`${fileName}: arquivo XML inválido ou corrompido.`);
  }

  // Evento de cancelamento
  const pedEvento = first(doc, 'pedRegEvento') || first(doc, 'infPedReg');
  if (pedEvento && (first(doc, 'e101101') || first(doc, 'e105102'))) {
    const chave = text(doc, 'chNFSe').replace(/\D/g, '');
    if (!chave) throw new Error(`${fileName}: evento sem chave da NFS-e.`);
    return { kind: 'cancelamento', chave };
  }

  const infNFSe = first(doc, 'infNFSe');
  if (!infNFSe) {
    throw new Error(`${fileName}: não é um XML de NFS-e do Padrão Nacional (falta <infNFSe>).`);
  }

  const chave = (infNFSe.getAttribute('Id') || '').replace(/\D/g, '');
  const infDPS = first(infNFSe, 'infDPS');
  const emit = first(infNFSe, 'emit');
  const toma = first(infDPS, 'toma');

  const numero = text(infNFSe, 'nNFSe') || text(infDPS, 'nDPS');
  const vServ = num(text(first(infDPS, 'vServPrest'), 'vServ')) ?? num(text(infDPS, 'vServ')) ?? 0;

  // <valores> do nível da NFS-e (não o da DPS) traz o líquido
  const valoresNfse = Array.from(infNFSe.children).find((c) => c.localName === 'valores') || null;
  const vLiq = num(text(valoresNfse, 'vLiq')) ?? vServ;

  const dhEmi = text(infDPS, 'dhEmi') || text(infNFSe, 'dhProc');
  const issueDate = dhEmi.slice(0, 10);
  const competencia = text(infDPS, 'dCompet');

  const tomaDoc = docOf(toma);
  const tomaNome = text(toma, 'xNome');
  const descricao = text(infDPS, 'xDescServ') || text(infNFSe, 'xTribNac') || 'Serviço prestado';

  const taxRate = vServ > 0 ? Math.round((1 - vLiq / vServ) * 10000) / 100 : 0;

  const notes = [
    chave ? `Chave de acesso: ${chave}` : '',
    competencia ? `Competência: ${competencia}` : '',
    emit ? `Emitente: ${text(emit, 'xNome')} (${formatDoc(docOf(emit))})` : '',
    'Importada do XML do Emissor Nacional',
  ]
    .filter(Boolean)
    .join(' | ');

  const invoice: InvoiceNF = {
    // ID fixo pela chave: importar o mesmo XML de novo atualiza em vez de duplicar
    id: chave ? `nfse-${chave}` : `nfse-${numero}-${issueDate}`,
    number: numero || '—',
    clientName: tomaNome || (tomaDoc ? formatDoc(tomaDoc) : 'Tomador não identificado'),
    cnpjCpf: tomaDoc ? formatDoc(tomaDoc) : undefined,
    description: descricao,
    value: vServ,
    taxRate,
    netValue: vLiq,
    issueDate: issueDate || new Date().toISOString().slice(0, 10),
    status: 'emitida',
    notes,
    createdAt: new Date().toISOString(),
  };

  return {
    kind: 'nfse',
    invoice,
    chave,
    emitenteDoc: docOf(emit).replace(/\D/g, ''),
    emitenteNome: text(emit, 'xNome'),
  };
}

export interface NfseImportSummary {
  invoices: InvoiceNF[];
  cancelamentos: string[]; // chaves canceladas
  errors: string[];
}

/** Lê vários arquivos .xml de uma vez. */
export async function readNfseFiles(files: File[]): Promise<NfseImportSummary> {
  const summary: NfseImportSummary = { invoices: [], cancelamentos: [], errors: [] };
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith('.xml') && file.type !== 'text/xml' && file.type !== 'application/xml') {
      summary.errors.push(`${file.name}: não é um arquivo .xml.`);
      continue;
    }
    try {
      const res = parseNfseXml(await file.text(), file.name);
      if (res.kind === 'nfse') summary.invoices.push(res.invoice);
      else summary.cancelamentos.push(res.chave);
    } catch (err: any) {
      summary.errors.push(err?.message || `${file.name}: erro ao ler.`);
    }
  }
  return summary;
}
