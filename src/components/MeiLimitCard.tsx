import React, { useMemo } from 'react';
import { Gauge, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { InvoiceNF } from '../types';
import { formatMoney } from '../lib/formatters';

/** Teto anual de faturamento do MEI usado pelo app. Altere aqui se o limite mudar. */
export const MEI_ANNUAL_LIMIT = 91000;

interface MeiLimitCardProps {
  invoices: InvoiceNF[];
  year: number;
  isPrivacyMode?: boolean;
}

/**
 * Quanto do teto do MEI já foi usado no ano, pelas notas emitidas (exceto canceladas).
 * Cores: verde até 75%, amarelo até 90%, vermelho acima disso.
 */
export const MeiLimitCard: React.FC<MeiLimitCardProps> = ({ invoices, year, isPrivacyMode = false }) => {
  const data = useMemo(() => {
    const faturado = invoices
      .filter((i) => i.status !== 'cancelada' && (i.issueDate || '').startsWith(String(year)))
      .reduce((s, i) => s + Number(i.value || 0), 0);

    const pct = (faturado / MEI_ANNUAL_LIMIT) * 100;
    const restante = Math.max(0, MEI_ANNUAL_LIMIT - faturado);
    const excesso = Math.max(0, faturado - MEI_ANNUAL_LIMIT);

    const now = new Date();
    const isCurrentYear = now.getFullYear() === year;
    // Meses ainda disponíveis no ano, contando o mês atual
    const mesesRestantes = isCurrentYear ? 12 - now.getMonth() : year > now.getFullYear() ? 12 : 0;
    const porMes = mesesRestantes > 0 ? restante / mesesRestantes : 0;

    // Projeção para o fim do ano no ritmo atual
    let projecao: number | null = null;
    if (isCurrentYear) {
      const inicio = new Date(year, 0, 1).getTime();
      const fim = new Date(year + 1, 0, 1).getTime();
      const fracao = (now.getTime() - inicio) / (fim - inicio);
      if (fracao > 0.05) projecao = faturado / fracao;
    }

    return { faturado, pct, restante, excesso, mesesRestantes, porMes, projecao, isCurrentYear };
  }, [invoices, year]);

  const { faturado, pct, restante, excesso, mesesRestantes, porMes, projecao, isCurrentYear } = data;

  const tone =
    pct >= 90
      ? { bar: 'bg-rose-500', text: 'text-rose-300', border: 'border-rose-500/40', bg: 'bg-rose-500/10' }
      : pct >= 75
        ? { bar: 'bg-amber-400', text: 'text-amber-300', border: 'border-amber-500/40', bg: 'bg-amber-500/10' }
        : { bar: 'bg-emerald-500', text: 'text-emerald-300', border: 'border-emerald-500/30', bg: 'bg-emerald-500/5' };

  const pctLabel = `${pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  return (
    <section
      aria-label={`Teto do MEI ${year}`}
      className={`p-4 sm:p-5 rounded-xl bg-[#091522] border ${tone.border} space-y-3.5`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className={`p-2 rounded-lg ${tone.bg} ${tone.text}`}>
            <Gauge size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Teto do MEI {year}</h3>
            <p className="text-[11px] text-[#8194a8]">
              Limite anual de {formatMoney(MEI_ANNUAL_LIMIT, false)} · notas emitidas no ano, exceto canceladas
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className={`text-2xl font-black tracking-tight ${tone.text}`}>{pctLabel}</p>
          <p className="text-[11px] text-[#8194a8]">do teto usado</p>
        </div>
      </div>

      {/* Barra de progresso */}
      <div
        className="h-3 w-full rounded-full bg-[#0f2133] overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(pct))}
        aria-label="Porcentagem do teto do MEI usada"
      >
        <div className={`h-full rounded-full ${tone.bar} transition-all duration-500`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <p className="text-[#8194a8]">Faturado no ano</p>
          <p className="text-base font-bold text-white">{formatMoney(faturado, isPrivacyMode)}</p>
        </div>
        <div>
          <p className="text-[#8194a8]">{excesso > 0 ? 'Acima do teto' : 'Falta para o teto'}</p>
          <p className={`text-base font-bold ${excesso > 0 ? 'text-rose-300' : tone.text}`}>
            {formatMoney(excesso > 0 ? excesso : restante, isPrivacyMode)}
          </p>
        </div>
        <div>
          <p className="text-[#8194a8]">
            {mesesRestantes > 0 ? `Pode faturar por mês (${mesesRestantes} ${mesesRestantes === 1 ? 'mês' : 'meses'})` : 'Ano encerrado'}
          </p>
          <p className="text-base font-bold text-white">{mesesRestantes > 0 ? formatMoney(porMes, isPrivacyMode) : '—'}</p>
        </div>
        <div>
          <p className="text-[#8194a8]">{isCurrentYear ? 'Projeção no ritmo atual' : 'Situação'}</p>
          <p
            className={`text-base font-bold ${
              projecao !== null && projecao > MEI_ANNUAL_LIMIT ? 'text-rose-300' : 'text-white'
            }`}
          >
            {projecao !== null ? formatMoney(projecao, isPrivacyMode) : excesso > 0 ? 'Ultrapassou' : 'Dentro do teto'}
          </p>
        </div>
      </div>

      {/* Avisos */}
      {excesso > 0 ? (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 leading-relaxed">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-rose-400" />
          <span>
            O teto foi ultrapassado. Até 20% acima ({formatMoney(MEI_ANNUAL_LIMIT * 1.2, false)}), o MEI paga imposto
            sobre o excesso e vira ME a partir de janeiro do ano seguinte. Acima disso, o desenquadramento é retroativo
            a janeiro deste ano. Fale com um contador.
          </span>
        </div>
      ) : pct >= 75 ? (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
          <span>
            Atenção: restam {formatMoney(restante, isPrivacyMode)} até o teto. Antes de emitir notas grandes, confira
            este quadro{projecao !== null && projecao > MEI_ANNUAL_LIMIT ? ' — no ritmo atual, o ano fecha acima do limite' : ''}.
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-[11px] text-emerald-300/80">
          <CheckCircle2 size={13} className="shrink-0" />
          <span>Dentro do limite com folga.</span>
        </div>
      )}
    </section>
  );
};
