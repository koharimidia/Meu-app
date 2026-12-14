import { FinanceItem } from '../types';
import { todayISO } from './formatters';

/**
 * Importa o histórico da planilha "GASTOS DIARIOS" (abas GASTOS DIARIOS e
 * ENTRADAS exportadas como CSV). Os ids são fixos por linha da planilha
 * (sheet-gd-N / sheet-en-N), então importar de novo atualiza em vez de duplicar.
 */

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const money = (s?: string): number | null => {
  if (!s) return null;
  const m = String(s).match(/^\s*(-)?\s*R\$\s*(-)?\s*([\d.]+(?:,\d+)?)\s*$/);
  if (!m) return null;
  const v = Number(m[3].replace(/\./g, '').replace(',', '.'));
  return m[1] || m[2] ? -v : v;
};

const dateParts = (s?: string) => String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);

const iso = (d: number, mo: number, y: number): string | null => {
  if (y < 100) y += 2000;
  if (y < 2019 || y > 2030 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const parseDate = (s?: string) => {
  const m = dateParts(s);
  return m ? iso(+m[1], +m[2], +m[3]) : null;
};

/** Códigos da coluna COD. (tabela do CUSTOS FIXO) → categorias do app. */
export const SHEET_CODE_CATEGORY: Record<number, string> = {
  1: 'Viagem',
  2: 'Consumo',
  3: 'Alimentação',
  4: 'Café',
  5: 'Transporte',
  6: 'Saúde',
  7: 'Lazer',
  8: 'Pessoal',
  9: 'Presente',
  10: 'Consumo',
  11: 'Outros',
  12: 'Custos de Trabalho',
  13: 'Moradia',
  14: 'Doação',
};

function parseGastos(rows: string[][], today: string): FinanceItem[] {
  const out: FinanceItem[] = [];
  let lastYear = 2020;
  rows.forEach((r, i) => {
    if (i < 2) return;
    const [a, b, c, d, e] = r;
    if (!a && !b) return;
    const value = money(c);
    let date = parseDate(a);
    const p = dateParts(a);
    // Anos digitados errado (ex.: 10/03/13 no meio de 2023) usam o ano da linha anterior.
    if (!date && p) date = iso(+p[1], +p[2], lastYear);
    if (!date || value === null) return;
    lastYear = Number(date.slice(0, 4));
    const desc = (b && b.trim() ? b.trim() : '(sem descrição)') + (d && d.trim() ? ` · ${d.trim()}` : '');
    out.push({
      id: `sheet-gd-${i + 1}`,
      type: 'expense',
      description: desc,
      value: Math.abs(value),
      date,
      category: SHEET_CODE_CATEGORY[parseInt(e, 10)] || 'Outros',
      status: date <= today ? 'paid' : 'pending',
    });
  });
  return out;
}

const MONTHS: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
  janeiro: 1, fevereiro: 2, marco: 3, 'março': 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function parseEntradas(rows: string[][], today: string): FinanceItem[] {
  const out: FinanceItem[] = [];
  let year = 2020;
  let month: number | null = null;
  const pendingFrom = `${today.slice(0, 4)}-01-01`;
  rows.forEach((r, i) => {
    if (i < 2) return;
    const [a, b, c, d] = r;
    const B = (b || '').trim();
    const vc = money(c);
    const vd = money(d);

    // Cabeçalho de mês: "NOVEMBRO", "jan./21", "12/2026"
    if (!a && B && vc === null && vd === null) {
      const mm = B.match(/^(\d{2})\/(\d{4})$/);
      if (mm) { month = +mm[1]; year = +mm[2]; return; }
      const k = B.toLowerCase().match(/^([a-zç]+)\.?(\/\d+)?$/);
      if (k && MONTHS[k[1]]) {
        const nm = MONTHS[k[1]];
        if (month !== null && nm < month) year++;
        month = nm;
      }
      return;
    }
    if (/^total$/i.test((a || '').trim()) || /^menos/i.test(B) || !B) return;

    const blockDate = month ? `${year}-${String(month).padStart(2, '0')}-01` : null;
    if (vc !== null && vc !== 0) {
      const date = parseDate(a) || blockDate;
      if (date) {
        const pay = d && vd === null && d.trim() ? ` · ${d.trim()}` : '';
        out.push({
          id: `sheet-en-${i + 1}`,
          type: 'income',
          description: B + pay,
          value: Math.abs(vc),
          date,
          category: 'Trabalho',
          status: 'paid',
        });
      }
    }
    // Coluna D com valor = ainda a receber (só do ano atual; antigos ficam de fora).
    if (vd !== null && vd > 0 && vd < 20000 && blockDate && blockDate >= pendingFrom) {
      out.push({
        id: `sheet-en-${i + 1}-r`,
        type: 'income',
        description: B,
        value: vd,
        date: blockDate,
        category: 'Trabalho',
        status: 'pending',
      });
    }
  });
  return out;
}

export interface SheetImportResult {
  items: FinanceItem[];
  gastos: number;
  entradas: number;
  errors: string[];
}

export async function readSheetCsvFiles(files: File[]): Promise<SheetImportResult> {
  const today = todayISO();
  const result: SheetImportResult = { items: [], gastos: 0, entradas: 0, errors: [] };
  for (const file of files) {
    const rows = parseCSV(await file.text());
    const title = (rows[0]?.[0] || '').trim().toUpperCase();
    if (title.startsWith('GASTOS DIARIOS')) {
      const items = parseGastos(rows, today);
      result.gastos += items.length;
      result.items.push(...items);
    } else if (title.startsWith('ENTRADAS')) {
      const items = parseEntradas(rows, today);
      result.entradas += items.length;
      result.items.push(...items);
    } else {
      result.errors.push(`${file.name}: não é a aba GASTOS DIARIOS nem ENTRADAS`);
    }
  }
  return result;
}
