import React, { useState } from 'react';
import { Plus, History, Trash2, X, Check, Pencil } from 'lucide-react';
import { InvestGoal, InvestEntry } from '../types';
import { formatMoney, formatDateBR, todayISO } from '../lib/formatters';

/**
 * Equipamentos comprados para alugar: o valor total da compra fica em goal.goal
 * e cada aluguel recebido abate desse valor até o equipamento se pagar.
 * Compras novas são registradas com id "eqp-buy-…" (somam ao valor total);
 * qualquer outro registro desta meta conta como aluguel recebido.
 */
export const EQUIPMENT_GOAL_ID = 'goal-equipamentos';
export const isPurchaseEntry = (e: InvestEntry) => e.id.startsWith('eqp-buy-');

const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function parseMoney(raw: string): number | null {
  const s = raw.replace(/[R$\s]/g, '');
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}

interface Props {
  goal: InvestGoal;
  entries: InvestEntry[];
  isPrivacyMode: boolean;
  onSaveGoal: (goal: InvestGoal) => void;
  onAddEntry: (entry: InvestEntry) => void;
  onDeleteEntry: (id: string) => void;
}

type Mode = 'total' | 'buy' | 'rent' | null;

export const EquipmentPaybackCard: React.FC<Props> = ({ goal, entries, isPrivacyMode, onSaveGoal, onAddEntry, onDeleteEntry }) => {
  const [mode, setMode] = useState<Mode>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const cost = Number(goal.goal || 0);
  const rentals = entries.filter((e) => !isPurchaseEntry(e)).reduce((s, e) => s + Number(e.value || 0), 0);
  const pct = cost > 0 ? (rentals / cost) * 100 : 0;
  const paid = cost > 0 && rentals >= cost;
  const missing = Math.max(0, cost - rentals);
  const profit = Math.max(0, rentals - cost);
  const history = [...entries].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const open = (m: Exclude<Mode, null>) => {
    setMode(m);
    setAmount(m === 'total' && cost ? String(cost).replace('.', ',') : '');
    setDate(todayISO());
    setNote('');
    setError(null);
  };

  const submit = () => {
    const value = parseMoney(amount);
    if (value === null || value < 0 || (mode !== 'total' && value === 0)) {
      setError('Digite um valor válido.');
      return;
    }
    if (mode === 'total') {
      onSaveGoal({ ...goal, goal: value });
    } else if (mode === 'buy') {
      onSaveGoal({ ...goal, goal: cost + value });
      onAddEntry({ id: newId('eqp-buy-'), goalId: goal.id, value, date: date || todayISO(), note: note.trim() || undefined });
    } else if (mode === 'rent') {
      onAddEntry({ id: newId('eqp-rent-'), goalId: goal.id, value, date: date || todayISO(), note: note.trim() || undefined });
    }
    setMode(null);
  };

  const removeEntry = (e: InvestEntry) => {
    if (isPurchaseEntry(e)) onSaveGoal({ ...goal, goal: Math.max(0, cost - Number(e.value || 0)) });
    onDeleteEntry(e.id);
  };

  const pctLabel = `${pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  return (
    <section
      aria-label="Equipamentos para aluguel"
      className={`p-4 rounded-xl bg-[#0b1a29] border space-y-3 ${paid ? 'border-emerald-500/40' : 'border-violet-500/30'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => open('total')} className="flex items-center gap-2.5 text-left cursor-pointer group" title="Clique para definir o valor total dos equipamentos">
          <span className="text-2xl" aria-hidden="true">🎥</span>
          <span>
            <span className="block text-sm font-bold text-white group-hover:underline">Equipamentos para aluguel</span>
            <span className="block text-[11px] text-[#8194a8]">
              {cost > 0 ? <>Valor dos equipamentos: {formatMoney(cost, isPrivacyMode)}</> : 'Clique para colocar o valor total dos equipamentos'}
            </span>
          </span>
        </button>
        <div className="text-right">
          <p className={`text-xl font-black tracking-tight ${paid ? 'text-emerald-300' : 'text-violet-300'}`}>{cost > 0 ? pctLabel : '—'}</p>
          <p className="text-[11px] text-[#8194a8]">{paid ? 'Já se pagou 🎉' : 'já se pagou'}</p>
        </div>
      </div>

      <div
        className="h-3 w-full rounded-full bg-[#0f2133] overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(pct))}
        aria-label="Quanto os aluguéis já pagaram dos equipamentos"
      >
        <div className={`h-full rounded-full transition-all duration-500 ${paid ? 'bg-emerald-500' : 'bg-violet-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <p className="text-[#8194a8]">Valor dos equipamentos</p>
          <p className="text-sm font-bold text-white">{formatMoney(cost, isPrivacyMode)}</p>
        </div>
        <div>
          <p className="text-[#8194a8]">Já voltou com aluguel</p>
          <p className="text-sm font-bold text-emerald-300">{formatMoney(rentals, isPrivacyMode)}</p>
        </div>
        <div>
          <p className="text-[#8194a8]">{paid ? 'Lucro depois de pago' : 'Falta para se pagar'}</p>
          <p className={`text-sm font-bold ${paid ? 'text-emerald-300' : 'text-amber-300'}`}>{formatMoney(paid ? profit : missing, isPrivacyMode)}</p>
        </div>
        <div>
          <p className="text-[#8194a8]">Aluguéis registrados</p>
          <p className="text-sm font-bold text-white">{entries.filter((e) => !isPurchaseEntry(e)).length}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        <button type="button" onClick={() => open('rent')} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer">
          <Plus size={13} /> Recebi aluguel
        </button>
        <button type="button" onClick={() => open('buy')} className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer">
          <Plus size={13} /> Comprei equipamento
        </button>
        <button type="button" onClick={() => open('total')} className="px-3 py-1.5 rounded-lg bg-[#0d2235] border border-[#1f374d] text-white font-semibold hover:bg-[#13304a] flex items-center gap-1.5 cursor-pointer">
          <Pencil size={13} /> Valor total
        </button>
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          aria-expanded={showHistory}
          className="px-3 py-1.5 rounded-lg bg-[#0d2235] border border-[#1f374d] text-[#9eb2c5] hover:text-white flex items-center gap-1.5 cursor-pointer"
        >
          <History size={13} /> Histórico ({entries.length})
        </button>
      </div>

      {mode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="p-3 rounded-lg bg-[#07131f] border border-[#1f374d] flex flex-wrap items-end gap-2 text-xs"
        >
          <label className="flex flex-col gap-1">
            <span className="text-[#91a5b8] font-medium">
              {mode === 'total' ? 'Valor total dos equipamentos (R$)' : mode === 'buy' ? 'Valor da compra (R$)' : 'Valor do aluguel (R$)'}
            </span>
            <input
              autoFocus
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
              className="w-40 bg-[#0a1827] border border-[#243b50] rounded-lg px-3 py-2 text-white focus:border-blue-500 outline-none"
            />
          </label>
          {mode !== 'total' && (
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
                <span className="text-[#91a5b8] font-medium">{mode === 'buy' ? 'Equipamento' : 'Para quem / qual equipamento'}</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={mode === 'buy' ? 'Ex.: Drone DJI Mini 4' : 'Ex.: Drone — Produtora X'}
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
              onClick={() => setMode(null)}
              className="px-3 py-2 rounded-lg bg-[#0d2235] border border-[#1f374d] text-[#9eb2c5] hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <X size={13} /> Cancelar
            </button>
          </div>
          {mode === 'total' && (
            <p className="w-full text-[#8194a8]">Soma de tudo que você gastou comprando equipamentos para alugar.</p>
          )}
          {error && <p className="w-full text-rose-300">{error}</p>}
        </form>
      )}

      {showHistory && (
        <div className="rounded-lg border border-[#1b3043] divide-y divide-[#14283a] text-xs">
          {history.length === 0 ? (
            <p className="p-3 text-[#8194a8]">Nenhuma compra ou aluguel registrado ainda.</p>
          ) : (
            history.map((e) => {
              const buy = isPurchaseEntry(e);
              return (
                <div key={e.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-[#c7d7e6] flex items-center gap-2 min-w-0">
                    <span
                      className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        buy ? 'bg-violet-500/15 text-violet-300' : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {buy ? 'Compra' : 'Aluguel'}
                    </span>
                    <span className="truncate">
                      {formatDateBR(e.date)}
                      {e.note && <span className="text-[#8194a8]"> · {e.note}</span>}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <strong className={buy ? 'text-violet-300' : 'text-emerald-300'}>{formatMoney(Math.abs(e.value), isPrivacyMode)}</strong>
                    <button
                      type="button"
                      onClick={() => removeEntry(e)}
                      className="p-1 rounded text-[#8194a8] hover:text-rose-300 cursor-pointer"
                      aria-label="Apagar este registro"
                      title="Apagar este registro"
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
