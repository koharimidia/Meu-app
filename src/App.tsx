import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Task,
  CalendarEvent,
  FinanceItem,
  InvestGoal,
  InvestEntry,
  ClientProject,
  InvoiceNF,
  InvoiceStatus,
  NavView,
  Priority,
  Category,
  ProjectStage,
  AuthUser,
} from './types';
import {
  fetchAllData,
  saveTask,
  deleteTask,
  saveEvent,
  deleteEvent,
  saveFinance,
  saveFinanceBulk,
  saveInvestGoal,
  saveInvestEntry,
  deleteInvestEntry,
  deleteFinanceBulk,
  deleteFinance,
  saveClient,
  deleteClient,
  saveInvoice,
  deleteInvoice,
  setLocal,
  supabase,
} from './lib/supabase';
import { getActiveUser, signOutUser, toAuthUser } from './lib/auth';
import { AuthView } from './components/AuthView';
import { readSheetCsvFiles } from './lib/sheetImport';
import { InvestmentsView, DEFAULT_INVEST_GOALS } from './components/InvestmentsView';
import { fetchSheetExpenses, SheetFetchResult } from './lib/googleSheets';
import {
  initGoogleApis,
  requestCalendarAuth,
  addEventToGoogleCalendarRemote,
} from './lib/googleCalendar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { AgendaView } from './components/AgendaView';
import { TasksView } from './components/TasksView';
import { FinanceView } from './components/FinanceView';
import { InvoicesView } from './components/InvoicesView';
import { WorkView } from './components/WorkView';
import { Modals } from './components/Modals';
import { Toast } from './components/Toast';
import { todayISO, formatMoney } from './lib/formatters';

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [currentView, setCurrentView] = useState<NavView>('home');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [finance, setFinance] = useState<FinanceItem[]>([]);
  const [clients, setClients] = useState<ClientProject[]>([]);
  const [invoices, setInvoices] = useState<InvoiceNF[]>([]);
  const [investGoals, setInvestGoals] = useState<InvestGoal[]>([]);
  const [investEntries, setInvestEntries] = useState<InvestEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSupabaseConnected, setIsSupabaseConnected] = useState(false);
  const [isGcalConnected, setIsGcalConnected] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncingGcal, setIsSyncingGcal] = useState(false);
  const [isSheetLoading, setIsSheetLoading] = useState(false);
  const [agendaDateFilter, setAgendaDateFilter] = useState('');

  const [sheetData, setSheetData] = useState<SheetFetchResult>({
    points: [],
    total: 0,
    avg: 0,
    highest: { date: '', amount: 0 },
    statusMessage: 'Carregando dados da planilha...',
    isRealData: false,
  });

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    type: 'task' | 'event' | 'finance' | 'client' | 'invoice' | 'course' | null;
    editItem: any;
  }>({
    isOpen: false,
    type: null,
    editItem: null,
  });

  const [toast, setToast] = useState<{ message: string | null; type: 'success' | 'error' | 'info' }>({
    message: null,
    type: 'success',
  });

  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kohari_privacy_mode') === 'true';
    } catch {
      return false;
    }
  });

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev.message === message ? { message: null, type: 'success' } : prev));
    }, 2800);
  }, []);

  // Avisa quando algo não conseguiu ser salvo/lido na nuvem (no máximo 1 aviso a cada 30s)
  useEffect(() => {
    let lastShown = 0;
    const onSyncError = () => {
      const now = Date.now();
      if (now - lastShown < 30000) return;
      lastShown = now;
      showToast('Não foi possível sincronizar com a nuvem. Verifique sua conexão.', 'error');
    };
    window.addEventListener('central:sync-error', onSyncError);
    return () => window.removeEventListener('central:sync-error', onSyncError);
  }, [showToast]);

  const togglePrivacyMode = useCallback(() => {
    setIsPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kohari_privacy_mode', String(next));
      } catch (err) {
        console.warn('Could not save privacy mode in localStorage', err);
      }
      showToast(next ? 'Modo Privacidade ativado: valores ocultos' : 'Modo Privacidade desativado: valores visíveis', 'info');
      return next;
    });
  }, [showToast]);

  // Initial data loading
  const loadAppData = useCallback(async () => {
    setIsSyncing(true);
    try {
      const data = await fetchAllData();
      setTasks(data.tasks);
      setEvents(data.events);
      setFinance(data.finance);
      setClients(data.clients);
      setInvoices(data.invoices || []);
      // Renomeia a meta antiga "Reserva de emergência" (mesmo id) uma única vez.
      const goals = (data.investGoals || []).map((g) =>
        g.id === 'goal-reserva' && g.name === 'Reserva de emergência' ? { ...g, name: 'Investimento da família' } : g
      );
      setInvestGoals(goals);
      goals
        .filter((g, i) => g !== (data.investGoals || [])[i])
        .forEach((g) => saveInvestGoal(g));
      setInvestEntries(data.investEntries || []);
      setIsSupabaseConnected(data.isConnected);
    } catch (err) {
      console.warn('Error loading initial app data:', err);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const loadSheets = useCallback(async () => {
    setIsSheetLoading(true);
    try {
      const res = await fetchSheetExpenses();
      setSheetData(res);
    } catch (err) {
      console.warn('Error loading sheet data:', err);
    } finally {
      setIsSheetLoading(false);
    }
  }, []);

  // Initial Auth check and listener
  useEffect(() => {
    let isMounted = true;
    const checkInitialAuth = async () => {
      try {
        const user = await getActiveUser();
        if (isMounted) {
          setCurrentUser(user);
        }
      } catch (err) {
        console.warn('Auth check error:', err);
      } finally {
        if (isMounted) {
          setIsAuthChecking(false);
        }
      }
    };

    checkInitialAuth();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        const u = toAuthUser(session.user);
        // Evita recarregar tudo quando só o token é renovado.
        setCurrentUser((prev) => (prev?.id === u.id ? prev : u));
      } else if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe?.();
    };
  }, []);

  // Load app data when user is authenticated
  useEffect(() => {
    if (currentUser) {
      loadAppData();
      loadSheets();
      initGoogleApis();
    }
  }, [currentUser, loadAppData, loadSheets]);

  // Auto-sync when window gains focus or on interval so changes on other devices appear immediately
  useEffect(() => {
    if (!currentUser) return;

    const handleFocus = () => {
      loadAppData();
    };

    window.addEventListener('focus', handleFocus);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadAppData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const interval = setInterval(() => {
      loadAppData();
    }, 20000); // Poll every 20 seconds

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, [currentUser, loadAppData]);

  const handleLoginSuccess = useCallback((user: AuthUser) => {
    setCurrentUser(user);
    showToast(`Bem-vindo, ${user.name || user.email}!`, 'success');
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setCurrentUser(null);
    showToast('Sessão encerrada com sucesso', 'info');
  }, [showToast]);

  // Task Handlers
  const handleToggleTask = async (id: string) => {
    const updated = tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
    setTasks(updated);
    setLocal('tasks', updated);
    const target = updated.find((t) => t.id === id);
    if (target) {
      await saveTask(target);
      showToast(target.done ? 'Tarefa marcada como concluída ✓' : 'Tarefa reaberta');
    }
  };

  const handleSaveTask = async (taskData: Partial<Task>) => {
    const isEdit = !!taskData.id;
    const newTask: Task = {
      id: taskData.id || `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: taskData.title || 'Sem título',
      due: taskData.due || todayISO(),
      priority: taskData.priority || 'Média',
      category: taskData.category || 'Trabalho',
      done: taskData.done || false,
    };

    const nextTasks = isEdit
      ? tasks.map((t) => (t.id === newTask.id ? newTask : t))
      : [newTask, ...tasks];

    setTasks(nextTasks);
    setLocal('tasks', nextTasks);
    await saveTask(newTask);
    showToast(isEdit ? 'Tarefa atualizada ✓' : 'Tarefa criada com sucesso ✓');
  };

  const handleDeleteTask = async (id: string) => {
    const nextTasks = tasks.filter((t) => t.id !== id);
    setTasks(nextTasks);
    setLocal('tasks', nextTasks);
    await deleteTask(id);
    showToast('Tarefa excluída');
  };

  const handleQuickAddTask = async (title: string, priority: Priority, category: Category, due: string) => {
    const newTask: Task = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      due,
      priority,
      category,
      done: false,
    };
    const nextTasks = [newTask, ...tasks];
    setTasks(nextTasks);
    setLocal('tasks', nextTasks);
    await saveTask(newTask);
    showToast('Tarefa adicionada ✓');
  };

  // Event Handlers
  const handleSaveEvent = async (eventData: Partial<CalendarEvent>, syncGcal: boolean) => {
    const isEdit = !!eventData.id;
    let gcalId = eventData.gcal_id;

    const newEvent: CalendarEvent = {
      id: eventData.id || `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: eventData.title || 'Sem título',
      date: eventData.date || todayISO(),
      time: eventData.time || '09:00',
      category: eventData.category || 'Trabalho',
      description: eventData.description,
      gcal_id: gcalId,
    };

    if (syncGcal && isGcalConnected && !gcalId) {
      try {
        const remoteId = await addEventToGoogleCalendarRemote(newEvent);
        if (remoteId) {
          newEvent.gcal_id = remoteId;
        }
      } catch (err) {
        console.warn('Erro ao sincronizar com Google Agenda:', err);
      }
    }

    const nextEvents = isEdit
      ? events.map((e) => (e.id === newEvent.id ? newEvent : e))
      : [...events, newEvent];

    setEvents(nextEvents);
    setLocal('events', nextEvents);
    await saveEvent(newEvent);
    showToast(isEdit ? 'Compromisso atualizado ✓' : 'Compromisso agendado com sucesso ✓');
  };

  const handleDeleteEvent = async (id: string) => {
    const nextEvents = events.filter((e) => e.id !== id);
    setEvents(nextEvents);
    setLocal('events', nextEvents);
    await deleteEvent(id);
    showToast('Compromisso excluído');
  };

  const handleConnectGcal = () => {
    setIsSyncingGcal(true);
    requestCalendarAuth(
      async (gcalEvents) => {
        setIsGcalConnected(true);
        setIsSyncingGcal(false);

        // Merge with existing events avoiding duplicates
        const existingIds = new Set(events.map((e) => e.gcal_id || e.id));
        const newOnes = gcalEvents.filter((ge) => !existingIds.has(ge.gcal_id));

        const merged = [...events, ...newOnes];
        setEvents(merged);
        setLocal('events', merged);

        // Save new events to Supabase in background
        for (const ne of newOnes) {
          saveEvent(ne);
        }

        showToast(`Google Agenda conectado! ${newOnes.length} novos eventos sincronizados ✓`);
      },
      (errorMsg) => {
        setIsSyncingGcal(false);
        showToast(String(errorMsg || 'Erro na conexão com Google Agenda'), 'error');
      }
    );
  };

  // Finance Handlers
  const handleSaveFinance = async (finData: Partial<FinanceItem>, recurringBatch?: Partial<FinanceItem>[]) => {
    if (recurringBatch && recurringBatch.length > 0) {
      const formattedBatch: FinanceItem[] = recurringBatch.map((item, idx) => ({
        id: item.id || `fin-rec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        type: item.type || 'expense',
        description: item.description || 'Despesa Recorrente',
        value: item.value || 0,
        date: item.date || todayISO(),
        category: item.category || 'Outros',
        status: item.status || (idx === 0 ? 'paid' : 'pending'),
        is_recurring: true,
        recurrence_type: item.recurrence_type || 'monthly',
        recurrence_months: item.recurrence_months,
        installment_current: item.installment_current,
        installment_total: item.installment_total,
        recurrence_group_id: item.recurrence_group_id,
        payment_method: item.payment_method,
        card_bill_value: item.card_bill_value,
        has_nf: item.has_nf,
        payment_term: item.payment_term,
      }));

      const nextFinance = [...formattedBatch, ...finance];
      setFinance(nextFinance);
      setLocal('finance', nextFinance);

      // Save each in Supabase in background
      for (const recItem of formattedBatch) {
        saveFinance(recItem);
      }

      showToast(`${formattedBatch.length} despesas mensais recorrentes programadas ✓`, 'success');
      return;
    }

    const isEdit = !!finData.id;
    const newItem: FinanceItem = {
      id: finData.id || `fin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type: finData.type || 'income',
      description: finData.description || 'Lançamento',
      value: finData.value || 0,
      date: finData.date || todayISO(),
      category: finData.category || 'Trabalho',
      status: finData.status || 'paid',
      is_recurring: finData.is_recurring,
      recurrence_type: finData.recurrence_type,
      recurrence_months: finData.recurrence_months,
      installment_current: finData.installment_current,
      installment_total: finData.installment_total,
      recurrence_group_id: finData.recurrence_group_id,
      // null limpa o campo na nuvem quando a forma de pagamento é removida
      payment_method: (finData.payment_method ?? null) as FinanceItem['payment_method'],
      card_bill_value: (finData.card_bill_value ?? null) as FinanceItem['card_bill_value'],
      has_nf: (finData.has_nf ?? null) as FinanceItem['has_nf'],
      payment_term: (finData.payment_term ?? null) as FinanceItem['payment_term'],
    };

    const nextFinance = isEdit
      ? finance.map((f) => (f.id === newItem.id ? newItem : f))
      : [newItem, ...finance];

    setFinance(nextFinance);
    setLocal('finance', nextFinance);
    await saveFinance(newItem);
    showToast(isEdit ? 'Lançamento financeiro atualizado ✓' : 'Lançamento salvo ✓');
  };

  const handleImportSheet = async (files: File[]): Promise<string> => {
    const res = await readSheetCsvFiles(files);
    if (res.items.length === 0) {
      return res.errors.join(' · ') || 'Nenhum lançamento encontrado nos arquivos.';
    }
    const current = new Map<string, FinanceItem>(finance.map((f) => [f.id, f]));
    const isPendingStatus = (s?: string) => ['pending', 'pendente', 'a receber'].includes((s || '').toLowerCase().trim());
    // Se já foi marcado como recebido/pago no app, não volta para pendente.
    const items = res.items.map((it) => {
      const old = current.get(it.id);
      return old && isPendingStatus(it.status) && !isPendingStatus(old.status)
        ? { ...it, status: old.status, date: old.date }
        : it;
    });
    const err = await saveFinanceBulk(items);
    if (err) return `Erro ao salvar na nuvem: ${err}`;
    // Remove linhas importadas antes que não fazem mais parte da planilha/filtro.
    const keep = new Set(items.map((it) => it.id));
    const stale = finance
      .filter((f) => res.prefixes.some((p) => f.id.startsWith(p)) && !keep.has(f.id))
      .map((f) => f.id);
    if (stale.length) {
      const delErr = await deleteFinanceBulk(stale);
      if (delErr) return `Erro ao remover lançamentos antigos: ${delErr}`;
    }
    const staleSet = new Set(stale);
    const byId = new Map<string, FinanceItem>(finance.filter((f) => !staleSet.has(f.id)).map((f) => [f.id, f]));
    items.forEach((it) => byId.set(it.id, it));
    const next = Array.from(byId.values());
    setFinance(next);
    setLocal('finance', next);
    const parts = [];
    if (res.gastos) parts.push(`${res.gastos} gastos`);
    if (res.entradas) parts.push(`${res.entradas} entradas`);
    showToast('Planilha importada ✓');
    if (stale.length) parts.push(`${stale.length} removidos`);
    return `Importados ${parts.join(', ')} da planilha.` + (res.errors.length ? ` Avisos: ${res.errors.join(' · ')}` : '');
  };

  const handleToggleReceived = async (item: FinanceItem) => {
    const pending = ['pending', 'pendente', 'a receber'].includes((item.status || '').toLowerCase().trim());
    const updated: FinanceItem = pending
      ? { ...item, status: 'paid', date: todayISO() }
      : { ...item, status: 'pending' };
    const next = finance.map((f) => (f.id === item.id ? updated : f));
    setFinance(next);
    setLocal('finance', next);
    await saveFinance(updated);
    showToast(pending ? 'Marcado como recebido ✓' : 'Voltou para a receber');
  };

  // Investimentos
  const handleSaveInvestGoal = async (goal: InvestGoal) => {
    const next = [...investGoals.filter((g) => g.id !== goal.id), goal];
    setInvestGoals(next);
    setLocal('invest_goals', next);
    await saveInvestGoal(goal);
    showToast('Meta salva ✓');
  };

  const handleAddInvestEntry = async (entry: InvestEntry) => {
    // A meta precisa existir na nuvem antes do primeiro aporte.
    if (!investGoals.some((g) => g.id === entry.goalId)) {
      const base = DEFAULT_INVEST_GOALS.find((g) => g.id === entry.goalId);
      if (base) {
        setInvestGoals((prev) => [...prev, base]);
        await saveInvestGoal(base);
      }
    }
    const next = [...investEntries, entry];
    setInvestEntries(next);
    setLocal('invest_entries', next);
    await saveInvestEntry(entry);
    showToast(entry.id.startsWith('eqp-buy-') ? 'Compra registrada ✓' : entry.id.startsWith('eqp-rent-') ? 'Aluguel registrado ✓' : entry.value >= 0 ? 'Investimento registrado ✓' : 'Resgate registrado');
  };

  const handleDeleteInvestEntry = async (id: string) => {
    const next = investEntries.filter((e) => e.id !== id);
    setInvestEntries(next);
    setLocal('invest_entries', next);
    await deleteInvestEntry(id);
    showToast('Registro apagado');
  };

  const handleDeleteFinance = async (id: string) => {
    const nextFinance = finance.filter((f) => f.id !== id);
    setFinance(nextFinance);
    setLocal('finance', nextFinance);
    await deleteFinance(id);
    showToast('Lançamento excluído');
  };

  // Client & Project Handlers
  const handleSaveClient = async (clientData: Partial<ClientProject>) => {
    const isEdit = !!clientData.id;
    const newClient: ClientProject = {
      id: clientData.id || `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      clientName: clientData.clientName || 'Cliente',
      company: clientData.company || '',
      projectTitle: clientData.projectTitle || 'Projeto',
      value: clientData.value || 0,
      status: clientData.status || 'em_andamento',
      deadline: clientData.deadline || '',
      contact: clientData.contact || '',
      notes: clientData.notes || '',
      createdAt: clientData.createdAt || new Date().toISOString(),
    };

    const nextClients = isEdit
      ? clients.map((c) => (c.id === newClient.id ? newClient : c))
      : [newClient, ...clients];

    setClients(nextClients);
    setLocal('clients', nextClients);
    await saveClient(newClient);
    showToast(isEdit ? 'Projeto de cliente atualizado ✓' : 'Novo cliente cadastrado com sucesso ✓');
  };

  const handleDeleteClient = async (id: string) => {
    const nextClients = clients.filter((c) => c.id !== id);
    setClients(nextClients);
    setLocal('clients', nextClients);
    await deleteClient(id);
    showToast('Projeto excluído do pipeline');
  };

  const handleUpdateClientStage = async (id: string, stage: ProjectStage) => {
    const target = clients.find((c) => c.id === id);
    if (!target) return;
    const updatedClient = { ...target, status: stage };
    const nextClients = clients.map((c) => (c.id === id ? updatedClient : c));
    setClients(nextClients);
    setLocal('clients', nextClients);
    await saveClient(updatedClient);
    showToast(`Etapa alterada para: ${stage}`);
  };

  const handleGenerateInvoice = async (client: ClientProject) => {
    // 1. Generate Invoice NF in the invoices tab
    const nextNfNumber = String(invoices.length + 1).padStart(3, '0');
    const newInvoice: InvoiceNF = {
      id: `nf-gen-${Date.now().toString(36)}`,
      number: nextNfNumber,
      clientName: client.clientName,
      cnpjCpf: undefined,
      description: client.projectTitle,
      value: client.value,
      taxRate: 6,
      netValue: Math.round(client.value * 0.94 * 100) / 100,
      issueDate: todayISO(),
      dueDate: client.deadline || todayISO(),
      status: client.status === 'concluido' ? 'paga' : 'emitida',
      notes: `Faturado do projeto: ${client.projectTitle}`,
      createdAt: new Date().toISOString(),
    };

    const nextInvoices = [newInvoice, ...invoices];
    setInvoices(nextInvoices);
    setLocal('invoices', nextInvoices);
    await saveInvoice(newInvoice);

    // 2. Also record in finance module
    const newFin: FinanceItem = {
      id: `fin-client-${Date.now().toString(36)}`,
      type: 'income',
      description: `NF #${nextNfNumber} — ${client.clientName} (${client.projectTitle})`,
      value: client.value,
      date: client.deadline || todayISO(),
      category: 'Trabalho',
      status: client.status === 'concluido' ? 'paid' : 'pending',
    };

    const nextFinance = [newFin, ...finance];
    setFinance(nextFinance);
    setLocal('finance', nextFinance);
    await saveFinance(newFin);
    showToast(`NF #${nextNfNumber} gerada na aba de notas e integrada a Finanças! ✓`);
  };

  // Invoice Handlers
  const handleSaveInvoice = async (invoiceData: Partial<InvoiceNF>) => {
    const isEdit = !!invoiceData.id;
    const newInv: InvoiceNF = {
      id: invoiceData.id || `nf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      number: invoiceData.number || '001',
      clientName: invoiceData.clientName || 'Cliente',
      cnpjCpf: invoiceData.cnpjCpf,
      description: invoiceData.description || 'Serviços prestados',
      value: invoiceData.value || 0,
      taxRate: invoiceData.taxRate,
      netValue: invoiceData.netValue,
      issueDate: invoiceData.issueDate || todayISO(),
      dueDate: invoiceData.dueDate,
      paymentDate: invoiceData.paymentDate,
      status: invoiceData.status || 'emitida',
      notes: invoiceData.notes,
      sheetLink: invoiceData.sheetLink,
      createdAt: invoiceData.createdAt || new Date().toISOString(),
    };

    const nextInvoices = isEdit
      ? invoices.map((inv) => (inv.id === newInv.id ? newInv : inv))
      : [newInv, ...invoices];

    setInvoices(nextInvoices);
    setLocal('invoices', nextInvoices);
    await saveInvoice(newInv);
    showToast(isEdit ? `NF #${newInv.number} atualizada com sucesso ✓` : `NF #${newInv.number} emitida e cadastrada ✓`);
  };

  // Importação dos XMLs oficiais da NFS-e Nacional (Emissor Nacional)
  const handleImportNfse = async (
    imported: InvoiceNF[],
    canceledKeys: string[]
  ): Promise<{ added: number; updated: number; canceled: number }> => {
    const byId = new Map<string, InvoiceNF>(invoices.map((i) => [i.id, i]));
    const toSave: InvoiceNF[] = [];
    let added = 0;
    let updated = 0;
    let canceled = 0;

    const replacedIds: string[] = [];
    for (const inv of imported) {
      let existing = byId.get(inv.id);
      // Nota cadastrada antes à mão/por PDF com o mesmo número: o XML oficial a substitui
      if (!existing) {
        const sameNumber = Array.from(byId.values()).find(
          (i) => !i.id.startsWith('nfse-') && i.number.replace(/^0+/, '') === inv.number.replace(/^0+/, '')
        );
        if (sameNumber) {
          existing = sameNumber;
          byId.delete(sameNumber.id);
          replacedIds.push(sameNumber.id);
        }
      }
      // Mantém o que o usuário controla no app (pagamento, vencimento, cancelamento)
      const merged: InvoiceNF = existing
        ? {
            ...inv,
            status: existing.status,
            paymentDate: existing.paymentDate,
            dueDate: existing.dueDate,
            sheetLink: existing.sheetLink,
            createdAt: existing.createdAt || inv.createdAt,
          }
        : inv;
      existing ? updated++ : added++;
      byId.set(merged.id, merged);
      toSave.push(merged);
    }

    for (const chave of canceledKeys) {
      const target = byId.get(`nfse-${chave}`);
      if (target && target.status !== 'cancelada') {
        const c: InvoiceNF = { ...target, status: 'cancelada', paymentDate: undefined };
        byId.set(c.id, c);
        toSave.push(c);
        canceled++;
      }
    }

    const ids = new Set(invoices.map((i) => i.id));
    const next = [
      ...Array.from(byId.values()).filter((i) => !ids.has(i.id)),
      ...invoices.filter((i) => byId.has(i.id)).map((i) => byId.get(i.id)!),
    ];
    setInvoices(next);
    setLocal('invoices', next);
    await Promise.all([
      ...toSave.map((i) => saveInvoice(i)),
      ...replacedIds.map((id) => deleteInvoice(id)),
    ]);
    return { added, updated, canceled };
  };

  const handleDeleteInvoice = async (id: string) => {
    const nextInvoices = invoices.filter((i) => i.id !== id);
    setInvoices(nextInvoices);
    setLocal('invoices', nextInvoices);
    await deleteInvoice(id);
    showToast('Nota fiscal excluída');
  };

  const handleToggleInvoiceStatus = async (id: string, newStatus: InvoiceStatus) => {
    const target = invoices.find((i) => i.id === id);
    if (!target) return;
    const updated: InvoiceNF = {
      ...target,
      status: newStatus,
      paymentDate: newStatus === 'paga' ? (target.paymentDate || todayISO()) : undefined,
    };
    const nextInvoices = invoices.map((i) => (i.id === id ? updated : i));
    setInvoices(nextInvoices);
    setLocal('invoices', nextInvoices);
    await saveInvoice(updated);
    showToast(newStatus === 'paga' ? `NF #${updated.number} marcada como Paga ✓` : `NF #${updated.number} reaberta`);
  };

  // Global search filtering
  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return tasks;
    const q = searchQuery.toLowerCase();
    return tasks.filter((t) => [t.title, t.category, t.priority].join(' ').toLowerCase().includes(q));
  }, [tasks, searchQuery]);

  const filteredEvents = useMemo(() => {
    if (!searchQuery.trim()) return events;
    const q = searchQuery.toLowerCase();
    return events.filter((e) => [e.title, e.category, e.date, e.description || ''].join(' ').toLowerCase().includes(q));
  }, [events, searchQuery]);

  const filteredFinance = useMemo(() => {
    if (!searchQuery.trim()) return finance;
    const q = searchQuery.toLowerCase();
    return finance.filter((f) => [f.description, f.category, f.type, f.date].join(' ').toLowerCase().includes(q));
  }, [finance, searchQuery]);

  const filteredClients = useMemo(() => {
    if (!searchQuery.trim()) return clients;
    const q = searchQuery.toLowerCase();
    return clients.filter((c) =>
      [c.clientName, c.company || '', c.projectTitle, c.notes || '', c.contact || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [clients, searchQuery]);

  const filteredInvoices = useMemo(() => {
    if (!searchQuery.trim()) return invoices;
    const q = searchQuery.toLowerCase();
    return invoices.filter((inv) =>
      [inv.number, inv.clientName, inv.description, inv.cnpjCpf || '', inv.notes || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [invoices, searchQuery]);

  const pendingTasksCount = tasks.filter((t) => !t.done).length;
  const todayEventsCount = events.filter((e) => e.date === todayISO()).length;
  const pendingInvoicesCount = invoices.filter((i) => i.status === 'emitida').length;

  const currentYear = new Date().getFullYear();
  const isPaid = (status: string) => ['paid', 'pago', 'recebido', 'received'].includes((status || '').toLowerCase().trim());
  const isPending = (status: string) => ['pending', 'pendente', 'a receber'].includes((status || '').toLowerCase().trim());

  const balance = useMemo(() => {
    const incomePaid = finance
      .filter((f) => f.type === 'income' && isPaid(f.status) && (f.date || '').slice(0, 4) >= `${currentYear}`)
      .reduce((acc, f) => acc + Number(f.value || 0), 0);
    const expensePaid = finance
      .filter((f) => f.type === 'expense' && isPaid(f.status))
      .reduce((acc, f) => acc + Number(f.value || 0), 0);
    return incomePaid - expensePaid;
  }, [finance, currentYear]);

  const receivablesTotal = useMemo(() => {
    return finance
      .filter((f) => f.type === 'income' && isPending(f.status))
      .reduce((acc, f) => acc + Number(f.value || 0), 0);
  }, [finance]);

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#04080e] flex flex-col items-center justify-center p-4">
        <div className="w-10 h-10 border-3 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-3.5" />
        <div className="text-xs font-medium text-[#8ea4b8] tracking-wide">
          Verificando credenciais de acesso...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthView onLoginSuccess={handleLoginSuccess} />
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: null, type: 'success' })}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#050b12] text-[#eef5fb] font-sans flex flex-col">
      {/* Top Header with Brand, Navigation & Actions */}
      <TopBar
        currentView={currentView}
        onSelectView={(v) => {
          setCurrentView(v);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        pendingTasksCount={pendingTasksCount}
        todayEventsCount={todayEventsCount}
        pendingInvoicesCount={pendingInvoicesCount}
        isSupabaseConnected={isSupabaseConnected}
        isGcalConnected={isGcalConnected}
        onSyncAll={async () => {
          await Promise.all([loadAppData(), loadSheets()]);
          showToast('Todos os dados sincronizados com sucesso ✓');
        }}
        isSyncing={isSyncing || isSheetLoading}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenModal={(type) => setModalState({ isOpen: true, type, editItem: null })}
        isPrivacyMode={isPrivacyMode}
        onTogglePrivacyMode={togglePrivacyMode}
        balance={balance}
        receivablesTotal={receivablesTotal}
        user={currentUser}
        onSignOut={handleSignOut}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 md:p-7">
        {/* Active View */}
        {currentView === 'home' && (
          <HomeView
            tasks={filteredTasks}
            events={filteredEvents}
            finance={filteredFinance}
            onToggleTask={handleToggleTask}
            onEditTask={(t) => setModalState({ isOpen: true, type: 'task', editItem: t })}
            onDeleteTask={handleDeleteTask}
            onOpenModal={(type) => setModalState({ isOpen: true, type, editItem: null })}
            onSelectDateAgenda={(dateStr) => {
              setAgendaDateFilter(dateStr);
              setCurrentView('agenda');
            }}
            isPrivacyMode={isPrivacyMode}
            onTogglePrivacyMode={togglePrivacyMode}
          />
        )}

          {currentView === 'agenda' && (
            <AgendaView
              events={filteredEvents}
              isGcalConnected={isGcalConnected}
              onConnectGcal={handleConnectGcal}
              onOpenModal={(type, item) => setModalState({ isOpen: true, type, editItem: item || null })}
              onDeleteEvent={handleDeleteEvent}
              selectedDateFilter={agendaDateFilter}
              onSelectDateFilter={setAgendaDateFilter}
              isSyncingGcal={isSyncingGcal}
            />
          )}

          {currentView === 'tasks' && (
            <TasksView
              tasks={filteredTasks}
              onToggleTask={handleToggleTask}
              onOpenModal={(type, item) => setModalState({ isOpen: true, type, editItem: item || null })}
              onDeleteTask={handleDeleteTask}
              onQuickAddTask={handleQuickAddTask}
            />
          )}

          {currentView === 'finance' && (
            <FinanceView
              finance={filteredFinance}
              onOpenModal={(type, item) => setModalState({ isOpen: true, type, editItem: item || null })}
              onDeleteFinance={handleDeleteFinance}
              onImportSheet={handleImportSheet}
              onToggleReceived={handleToggleReceived}
              isPrivacyMode={isPrivacyMode}
              onTogglePrivacyMode={togglePrivacyMode}
            />
          )}

          {currentView === 'investments' && (
            <InvestmentsView
              goals={investGoals}
              entries={investEntries}
              isPrivacyMode={isPrivacyMode}
              onSaveGoal={handleSaveInvestGoal}
              onAddEntry={handleAddInvestEntry}
              onDeleteEntry={handleDeleteInvestEntry}
            />
          )}

          {currentView === 'invoices' && (
            <InvoicesView
              invoices={filteredInvoices}
              onOpenModal={(type, item) => setModalState({ isOpen: true, type, editItem: item || null })}
              onDeleteInvoice={handleDeleteInvoice}
              onToggleStatus={handleToggleInvoiceStatus}
              onImportNfse={handleImportNfse}
              isPrivacyMode={isPrivacyMode}
            />
          )}

          {currentView === 'work' && (
            <WorkView
              clients={filteredClients}
              onOpenModal={(type, item) => setModalState({ isOpen: true, type, editItem: item || null })}
              onDeleteClient={handleDeleteClient}
              onUpdateStage={handleUpdateClientStage}
              onGenerateInvoice={handleGenerateInvoice}
              isPrivacyMode={isPrivacyMode}
            />
          )}
      </main>

      {/* Unified Modals */}
      <Modals
        isOpen={modalState.isOpen}
        type={modalState.type}
        editItem={modalState.editItem}
        onClose={() => setModalState({ isOpen: false, type: null, editItem: null })}
        onSaveTask={handleSaveTask}
        onSaveEvent={handleSaveEvent}
        onSaveFinance={handleSaveFinance}
        onSaveClient={handleSaveClient}
        onSaveInvoice={handleSaveInvoice}
        isGcalConnected={isGcalConnected}
      />

      {/* Global Toast */}
      <Toast message={toast.message} type={toast.type} />
    </div>
  );
}
