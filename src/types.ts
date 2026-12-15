export type Priority = 'Alta' | 'Média' | 'Baixa';

export type Category =
  | 'Trabalho'
  | 'Custos de Trabalho'
  | 'Cursos'
  | 'Doação'
  | 'Pessoal'
  | 'Esporte'
  | 'Família'
  | 'Financeiro'
  | 'Alimentação'
  | 'Transporte'
  | 'Moradia'
  | 'Lazer'
  | 'Outros';


export interface Task {
  id: string;
  title: string;
  due: string; // YYYY-MM-DD
  priority: Priority;
  category: Category;
  done: boolean;
  created_at?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM or 'Dia todo'
  category: Category;
  gcal_id?: string;
  description?: string;
}

export type FinanceType = 'income' | 'expense';

export interface FinanceItem {
  id: string;
  type: FinanceType;
  description: string;
  value: number;
  date: string; // YYYY-MM-DD or DD/MM/YYYY
  category: string;
  status: 'paid' | 'pending' | 'pago' | 'recebido' | 'a receber';
  is_recurring?: boolean;
  recurrence_type?: 'monthly' | 'yearly';
  recurrence_months?: number;
  installment_current?: number;
  installment_total?: number;
  recurrence_group_id?: string;
  // Forma de pagamento (despesas)
  payment_method?: 'pix' | 'credito';
  card_bill_value?: number; // valor real da fatura, sem juros (quando cartão de crédito)
  // Entradas de trabalho
  has_nf?: boolean; // emitido com nota fiscal
  payment_term?: number; // prazo de pagamento em dias (30, 45, 60); date = data prevista de recebimento
  // Course specific metadata
  is_course?: boolean;
  course_platform?: string;
  course_status?: 'em_andamento' | 'concluido' | 'desejado';
  course_link?: string;
  course_area?: string;
}

export type ProjectStage = 'proposta' | 'negociacao' | 'em_andamento' | 'espera' | 'concluido';

export interface ClientProject {
  id: string;
  clientName: string;
  company?: string;
  projectTitle: string;
  value: number;
  status: ProjectStage;
  deadline?: string;
  contact?: string;
  notes?: string;
  createdAt?: string;
}

export type InvoiceStatus = 'emitida' | 'paga' | 'cancelada';

export interface InvoiceNF {
  id: string;
  number: string;
  clientName: string;
  cnpjCpf?: string;
  description: string;
  value: number;
  taxRate?: number;
  netValue?: number;
  issueDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  paymentDate?: string; // YYYY-MM-DD
  status: InvoiceStatus;
  notes?: string;
  sheetLink?: string;
  createdAt?: string;
}

export type NavView = 'home' | 'agenda' | 'tasks' | 'finance' | 'investments' | 'invoices' | 'work';

export interface InvestGoal {
  id: string;
  name: string;
  goal: number;
  position: number;
  createdAt?: string;
}

export interface InvestEntry {
  id: string;
  goalId: string;
  value: number; // positivo = aporte, negativo = resgate
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt?: string;
}

export interface SheetExpensePoint {
  date: string;
  amount: number;
  day?: number;
  fullDate?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  role?: string;
  avatar?: string;
  provider?: 'supabase' | 'local' | 'google';
}
