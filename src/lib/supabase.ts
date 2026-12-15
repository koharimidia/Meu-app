import { createClient } from '@supabase/supabase-js';
import { Task, CalendarEvent, FinanceItem, ClientProject, InvoiceNF, InvestGoal, InvestEntry } from '../types';

export const SUPABASE_URL = 'https://lejnasbocnqjbyecyudx.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_kfAWc8CtwymUsD5sNVNN9A_FJUKNke7';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

type Collection = 'tasks' | 'events' | 'finance' | 'clients' | 'invoices' | 'invest_goals' | 'invest_entries';

/**
 * Colunas que existem em cada tabela do Supabase (ver supabase/*.sql).
 * Campos fora desta lista são descartados antes de enviar, para um campo extra
 * não fazer o Supabase recusar o registro inteiro.
 */
const COLUMNS: Record<Collection, string[]> = {
  tasks: ['id', 'title', 'due', 'priority', 'category', 'done', 'created_at'],
  events: ['id', 'title', 'date', 'time', 'category', 'gcal_id', 'description', 'created_at'],
  finance: [
    'id', 'type', 'description', 'value', 'date', 'category', 'status', 'created_at',
    'is_recurring', 'recurrence_type', 'recurrence_months', 'installment_current', 'installment_total',
    'recurrence_group_id', 'is_course', 'course_platform', 'course_status', 'course_link', 'course_area',
    'payment_method', 'card_bill_value', 'has_nf', 'payment_term',
  ],
  clients: ['id', 'clientName', 'company', 'projectTitle', 'value', 'status', 'deadline', 'contact', 'notes', 'createdAt'],
  invoices: [
    'id', 'number', 'clientName', 'cnpjCpf', 'description', 'value', 'taxRate', 'netValue',
    'issueDate', 'dueDate', 'paymentDate', 'status', 'notes', 'sheetLink', 'createdAt',
  ],
  invest_goals: ['id', 'name', 'goal', 'position', 'createdAt'],
  invest_entries: ['id', 'goalId', 'value', 'date', 'note', 'createdAt'],
};

/** IDs dos dados de exemplo que versões antigas do app gravavam no navegador. */
const LEGACY_SEED_IDS = new Set([
  't-1', 't-2', 't-3', 't-4', 't-5',
  'e-1', 'e-2', 'e-3', 'e-4', 'e-5',
  'f-1', 'f-2', 'f-3', 'f-4', 'f-5', 'f-6', 'f-7', 'f-8',
  'c-1', 'c-2', 'c-3', 'c-4',
  'nf-001', 'nf-002', 'nf-003', 'nf-004',
]);

function toRow(collection: Collection, item: any): Record<string, any> {
  const row: Record<string, any> = {};
  for (const col of COLUMNS[collection]) {
    if (item[col] !== undefined) row[col] = item[col];
  }
  return row;
}

function reportSyncError(collection: Collection, message: string) {
  console.warn(`[sync] ${collection}: ${message}`);
  try {
    window.dispatchEvent(new CustomEvent('central:sync-error', { detail: { collection, message } }));
  } catch {
    // ignore
  }
}

function normalize(collection: Collection, rows: any[]): any[] {
  if (collection === 'finance' || collection === 'clients') {
    return rows.map((x) => ({
      ...x,
      value: Number(x.value || 0),
      card_bill_value: x.card_bill_value != null ? Number(x.card_bill_value) : undefined,
    }));
  }
  if (collection === 'invest_goals') {
    return rows.map((x) => ({ ...x, goal: Number(x.goal || 0), position: Number(x.position || 0) }));
  }
  if (collection === 'invest_entries') {
    return rows.map((x) => ({ ...x, value: Number(x.value || 0) }));
  }
  if (collection === 'invoices') {
    return rows.map((x) => ({
      ...x,
      value: Number(x.value || 0),
      taxRate: x.taxRate != null ? Number(x.taxRate) : undefined,
      netValue: x.netValue != null ? Number(x.netValue) : undefined,
    }));
  }
  return rows;
}

// LocalStorage helpers (cópia offline do que veio da nuvem)
export function getLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`central_${key}`);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function setLocal<T>(key: string, data: T): void {
  try {
    localStorage.setItem(`central_${key}`, JSON.stringify(data));
  } catch (e) {
    // Sem espaço: apaga a cópia antiga para não mostrar dados incompletos offline.
    try { localStorage.removeItem(`central_${key}`); } catch { /* ignore */ }
    console.warn('LocalStorage error:', e);
  }
}

function getLocalItems(collection: Collection): any[] {
  const items = getLocal<any[]>(collection, []);
  return Array.isArray(items) ? items.filter((x) => x && x.id && !LEGACY_SEED_IDS.has(x.id)) : [];
}

/**
 * Carrega uma coleção do Supabase. Se a nuvem estiver vazia mas este navegador
 * tiver dados salvos (de antes da sincronização funcionar), envia esses dados
 * para a nuvem uma única vez.
 */
/** PostgREST devolve no máximo 1000 linhas por pedido: busca em páginas. */
async function selectAll(collection: Collection): Promise<{ data: any[] | null; error: { message: string } | null }> {
  const PAGE = 1000;
  const all: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(collection).select('*').order('id').range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    all.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return { data: all, error: null };
}

async function loadCollection(collection: Collection): Promise<{ items: any[]; ok: boolean }> {
  const local = getLocalItems(collection);
  const { data, error } = await selectAll(collection);

  if (error) {
    reportSyncError(collection, error.message);
    return { items: local, ok: false };
  }

  if (data && data.length > 0) {
    const items = normalize(collection, data);
    setLocal(collection, items);
    return { items, ok: true };
  }

  if (local.length > 0) {
    const { error: upErr } = await supabase.from(collection).upsert(local.map((x) => toRow(collection, x)));
    if (upErr) reportSyncError(collection, `falha ao enviar dados locais: ${upErr.message}`);
  }
  setLocal(collection, local);
  return { items: local, ok: true };
}

export async function fetchAllData() {
  const [tasks, events, finance, clients, invoices, investGoals, investEntries] = await Promise.all([
    loadCollection('tasks'),
    loadCollection('events'),
    loadCollection('finance'),
    loadCollection('clients'),
    loadCollection('invoices'),
    loadCollection('invest_goals'),
    loadCollection('invest_entries'),
  ]);

  return {
    tasks: tasks.items as Task[],
    events: events.items as CalendarEvent[],
    finance: finance.items as FinanceItem[],
    clients: clients.items as ClientProject[],
    invoices: invoices.items as InvoiceNF[],
    investGoals: investGoals.items as InvestGoal[],
    investEntries: investEntries.items as InvestEntry[],
    isConnected: [tasks, events, finance, clients, invoices, investGoals, investEntries].every((r) => r.ok),
  };
}

async function saveItem(collection: Collection, item: any) {
  try {
    const row = toRow(collection, item);
    let { error } = await supabase.from(collection).upsert(row);
    // Se uma coluna nova ainda não existe no banco, salva sem ela em vez de perder o lançamento
    for (let tries = 0; error && tries < 4; tries++) {
      const missing = /'([a-z_]+)' column/i.exec(error.message || '')?.[1];
      if (!missing || !(missing in row)) break;
      console.warn(`[sync] ${collection}: coluna ${missing} não existe no banco; salvando sem ela`);
      delete row[missing];
      ({ error } = await supabase.from(collection).upsert(row));
    }
    if (error) reportSyncError(collection, error.message);
  } catch (err: any) {
    reportSyncError(collection, err?.message || 'erro de conexão');
  }
}

async function deleteItem(collection: Collection, id: string) {
  try {
    const { error } = await supabase.from(collection).delete().eq('id', id);
    if (error) reportSyncError(collection, error.message);
  } catch (err: any) {
    reportSyncError(collection, err?.message || 'erro de conexão');
  }
}

export const saveTask = (task: Task) => saveItem('tasks', task);
export const deleteTask = (id: string) => deleteItem('tasks', id);
export const saveEvent = (event: CalendarEvent) => saveItem('events', event);
export const deleteEvent = (id: string) => deleteItem('events', id);
export const saveFinance = (item: FinanceItem) => saveItem('finance', item);

/** Apaga muitos lançamentos de uma vez (em blocos de 200 ids). */
export async function deleteFinanceBulk(ids: string[]): Promise<string | null> {
  const CHUNK = 200;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { error } = await supabase.from('finance').delete().in('id', ids.slice(i, i + CHUNK));
    if (error) {
      reportSyncError('finance', error.message);
      return error.message;
    }
  }
  return null;
}

/** Grava muitos lançamentos de uma vez (em blocos de 500). */
export async function saveFinanceBulk(items: FinanceItem[], onProgress?: (done: number) => void): Promise<string | null> {
  const CHUNK = 500;
  for (let i = 0; i < items.length; i += CHUNK) {
    const { error } = await supabase.from('finance').upsert(items.slice(i, i + CHUNK).map((x) => toRow('finance', x)));
    if (error) {
      reportSyncError('finance', error.message);
      return error.message;
    }
    onProgress?.(Math.min(i + CHUNK, items.length));
  }
  return null;
}
export const deleteFinance = (id: string) => deleteItem('finance', id);
export const saveClient = (client: ClientProject) => saveItem('clients', client);
export const deleteClient = (id: string) => deleteItem('clients', id);
export const saveInvoice = (invoice: InvoiceNF) => saveItem('invoices', invoice);
export const deleteInvoice = (id: string) => deleteItem('invoices', id);

export const saveInvestGoal = (item: InvestGoal) => saveItem('invest_goals', item);
export const saveInvestEntry = (item: InvestEntry) => saveItem('invest_entries', item);
export const deleteInvestEntry = (id: string) => deleteItem('invest_entries', id);
