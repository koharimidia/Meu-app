import React, { useMemo, useState } from 'react';
import { PiggyBank, Target, Plus, Minus, History, Trash2, X, Check } from 'lucide-react';
import { InvestGoal, InvestEntry } from '../types';
import { formatMoney, formatDateBR, todayISO } from '../lib/formatters';
import { EquipmentPaybackCard, EQUIPMENT_GOAL_ID } from './EquipmentPaybackCard';

/** Metas que aparecem mesmo antes de existir algo salvo na nuvem. */
export const DEFAULT_INVEST_GOALS: InvestGoal[] = [
  { id: 'goal-reserva', name: 'Investimento da família', goal: 0, position: 1 },
  { id: 'goal-viagem', name: 'Viagem', goal: 0, position: 2 },
  { id: 'goal-equipamentos', name: 'Investimento em equipamentos', goal: 0, position: 3 },
  { id: 'goal-pessoal', name: 'Investimentos pessoais', goal: 0, position: 4 },
];

const GOAL_STYLE: Record<string, { icon: string; accent: string }> = {
  'goal-reserva': { icon: '👨‍👩‍👧', accent: 'text-cyan-300' },
  'goal-viagem': { icon: '✈️', accent: 'text-sky-300' },
  'goal-equipamentos': { icon: '🎥', accent: 'text-violet-300' },
  'goal-pessoal': { icon: '📈', accent: 'text-emerald-300' },
};

/** Aceita "1.234,56", "1234,56", "1234.56" ou "1234". */
export function parseMoneyInput(raw: string): number | null {
  const s = raw.replace(/[R$\s]/g, '');
  if (!s) return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

interface InvestmentsViewProps {
  goals: InvestGoal[];
  entries: InvestEntry[];
  isPrivacyMode?: boolean;
  onSaveGoal: (goal: InvestGoal) => void;
  onAddEntry: (entry: InvestEntry) => void;
  onDeleteEntry: (id: string) => void;
}

type Editing = { goalId: string; mode: 'goal' | 'deposit' | 'withdraw' } | null;

export const InvestmentsView: React.FC<InvestmentsViewProps> = ({
  goals,
  entries,
  isPrivacyMode = false,
  onSaveGoal,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [editing, setEditing] = useState<Editing>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);

  const list = useMemo(() => {
    const byId = new Map<string, InvestGoal>(DEFAULT_INVEST_GOALS.map((g) => [g.id, g]));
    goals.forEach((g) => byId.set(g.id, g));
    return Array.from(byId.values()).sort((a, b) => a.position - b.position);
  }, [goals]);

  const investedByGoal = useMemo(() => {
    const map: Record<string, number> = {};
    entries.forEach((e) => {
      map[e.goalId] = (map[e.goalId] || 0) + Number(e.value || 0);
    });
    return map;
  }, [entries]);

  // Equipamentos funcionam como "se pagar com aluguel" e ficam fora do total guardado.
  const savingsGoals = list.filter((g) => g.id !== EQUIPMENT_GOAL_ID);
  const totalGoal = savingsGoals.reduce((s, g) => s + Number(g.goal || 0), 0);
  const totalInvested = savingsGoals.reduce((s, g) => s + (investedByGoal[g.id] || 0), 0);
  const totalPct = totalGoal > 0 ? (totalInvested / totalGoal) * 100 : 0;

  const startEdit = (goal: InvestGoal, mode: 'goal' | 'deposit' | 'withdraw') => {
    setEditing({ goalId: goal.id, mode });
    setAmount(mode === 'goal' && goal.goal ? String(goal.goal).replace('.', ',') : '');
    setDate(todayISO());
    setNote('');
    setError(null);
  };

  const submit = (goal: InvestGoal) => {
    if (!editing) return;
    const value = parseMoneyInput(amount);
    if (value === null || value < 0 || (editing.mode !== 'goal' && value === 0)) {
      setError('Digite um valor válido.');
      return;
    }
    if (editing.mode === 'goal') {
      onSaveGoal({ ...goal, goal: value });
    } else {
      onAddEntry({
        id: `inv-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        goalId: goal.id,
        value: editing.mode === 'withdraw' ? -value : value,
        date: date || todayISO(),
        note: note.trim() || undefined,
      });
    }
    setEditing(null);
  };

  const pctLabel = (pct: number) => `${pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Cabeçalho com o total */}
      <section className="p-4 sm:p-5 rounded-xl bg-[#091522] border border-[#183147] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-300">
              <PiggyBank size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Investimentos</h2>
              <p className="text-[11px] text-[#8194a8]">Metas da família e quanto já foi guardado (sem contar equipamentos)</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black tracking-tight text-emerald-300">{pctLabel(totalPct)}</p>
            <p className="text-[11px] text-[#8194a8]">
              {formatMoney(totalInvested, isPrivacyMode)} de {formatMoney(totalGoal, isPrivacyMode)}
            </p>
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#0f2133] overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${Math.min(100, totalPct)}%` }} />
        </div>
      </section>

      {/* Uma linha por meta */}
      {list.map((goal) => {
        if (goal.id === EQUIPMENT_GOAL_ID) {
          return (
            <EquipmentPaybackCard
              key={goal.id}
              goal={goal}
              entries={entries.filter((e) => e.goalId === goal.id)}
              isPrivacyMode={isPrivacyMode}
              onSaveGoal={onSaveGoal}
              onAddEntry={onAddEntry}
              onDeleteEntry={onDeleteEntry}
            />
          );
        }
        const style = GOAL_STYLE[goal.id] || { icon: '💰', accent: 'text-blue-300' };
        const invested = investedByGoal[goal.id] || 0;
        const target = Number(goal.goal || 0);
        const pct = target > 0 ? (invested / target) * 100 : 0;
        const missing = Math.max(0, target - invested);
        const done = target > 0 && invested >= target;
        const bar = done ? 'bg-emerald-500' : pct >= 50 ? 'bg-cyan-500' : 'bg-blue-500';
        const isEditing = editing?.goalId === goal.id;
        const goalEntries = entries
          .filter((e) => e.goalId === goal.id)
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        return (
          <section
            key={goal.id}
            aria-label={goal.name}
            className={`p-4 rounded-xl bg-[#0b1a29] border space-y-3 ${done ? 'border-emerald-500/40' : 'border-[#183147]'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => startEdit(goal, 'goal')}
                className="flex items-center gap-2.5 text-left cursor-pointer group"
                title="Clique para definir a meta"
              >
                <span className="text-2xl" aria-hidden="true">{style.icon}</span>
                <span>
                  <span className="block text-sm font-bold text-white group-hover:underline">{goal.name}</span>
                  <span className="block text-[11px] text-[#8194a8]">
                    {target > 0 ? <>Meta: {formatMoney(target, isPrivacyMode)}</> : 'Sem meta — clique para definir'}
                  </span>
                </span>
              </button>
              <div className="text-right">
                <p className={`text-xl font-black tracking-tight ${done ? 'text-emerald-300' : style.accent}`}>
                  {target > 0 ? pctLabel(pct) : '—'}
                </p>
                <p className="text-[11px] text-[#8194a8]">{done ? 'Meta batida 🎉' : 'da meta'}</p>
              </div>
            </div>

            <div
              className="h-3 w-full rounded-full bg-[#0f2133] overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round(pct))}
              aria-label={`Progresso da meta ${goal.name}`}
            >
              <div className={`h-full rounded-full ${bar} transition-all duration-500`} style={{ width: `${Math.min(100, pct)}%` }} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                <span className="text-[#8194a8]">
                  Investido: <strong className="text-white">{formatMoney(invested, isPrivacyMode)}</strong>
                </span>
                <span className="text-[#8194a8]">
                  Falta: <strong className={done ? 'text-emerald-300' : 'text-amber-300'}>{formatMoney(missing, isPrivacyMode)}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => startEdit(goal, 'goal')}
                  className="px-3 py-1.5 rounded-lg bg-[#0d2235] border border-[#1f374d] text-white font-semibold hover:bg-[#13304a] flex items-center gap-1.5 cursor-pointer"
                >
                  <Target size={13} /> {target > 0 ? 'Mudar meta' : 'Definir meta'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(goal, 'deposit')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} /> Investi
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(goal, 'withdraw')}
                  className="px-3 py-1.5 rounded-lg bg-[#0d2235] border border-[#1f374d] text-rose-300 font-semibold hover:bg-[#13304a] flex items-center gap-1.5 cursor-pointer"
                  title="Registrar uma retirada desta meta"
                >
                  <Minus size={13} /> Resgatei
                </button>
                <button
                  type="button"
                  onClick={() => setOpenHistory(openHistory === goal.id ? null : goal.id)}
                  className="px-3 py-1.5 rounded-lg bg-[#0d2235] border border-[#1f374d] text-[#9eb2c5] hover:text-white flex items-center gap-1.5 cursor-pointer"
                  aria-expanded={openHistory === goal.id}
                >
                  <History size={13} /> Histórico ({goalEntries.length})
                </button>
              </div>
            </div>

            {/* Formulário: meta, aporte ou resgate */}
            {isEditing && editing && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(goal);
                }}
                className="p-3 rounded-lg bg-[#07131f] border border-[#1f374d] flex flex-wrap items-end gap-2 text-xs"
              >
                <label className="flex flex-col gap-1">
                  <span className="text-[#91a5b8] font-medium">
                    {editing.mode === 'goal' ? 'Valor da meta (R$)' : editing.mode === 'deposit' ? 'Valor investido (R$)' : 'Valor resgatado (R$)'}
                  </span>
                  <input
                    autoFocus
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-36 bg-[#0a1827] border border-[#243b50] rounded-lg px-3 py-2 text-white focus:border-blue-500 outline-none"
                  />
                </label>
                {editing.mode !== 'goal' && (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-[#91a5b8] font-medium">Data</span>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="bg-[#0a1827] border border-[#243b50] rounded-lg px-3 py-2 text-white focus:border-blue-500 outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 flex-1 min-w-[140px]">
                      <span className="text-[#91a5b8] font-medium">Observação (opcional)</span>
                      <input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Ex.: CDB Nubank"
                        className="bg-[#0a1827] border border-[#243b50] rounded-lg px-3 py-2 text-white focus:border-blue-500 outline-none"
                      />
                    </label>
                  </>
                )}
                <div className="flex gap-1.5">
                  <button type="submit" className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1 cursor-pointer">
                    <Check size={13} /> Salvar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="px-3 py-2 rounded-lg bg-[#0d2235] border border-[#1f374d] text-[#9eb2c5] hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <X size={13} /> Cancelar
                  </button>
                </div>
                {error && <p className="w-full text-rose-300">{error}</p>}
              </form>
            )}

            {/* Histórico de aportes */}
            {openHistory === goal.id && (
              <div className="rounded-lg border border-[#1b3043] divide-y divide-[#14283a] text-xs">
                {goalEntries.length === 0 ? (
                  <p className="p-3 text-[#8194a8]">Nenhum valor registrado ainda.</p>
                ) : (
                  goalEntries.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-[#c7d7e6]">
                        {formatDateBR(e.date)}
                        {e.note && <span className="text-[#8194a8]"> · {e.note}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <strong className={e.value >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          {e.value >= 0 ? '+' : '−'} {formatMoney(Math.abs(e.value), isPrivacyMode)}
                        </strong>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(e.id)}
                          className="p-1 rounded text-[#8194a8] hover:text-rose-300 cursor-pointer"
                          aria-label="Apagar este registro"
                          title="Apagar este registro"
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
