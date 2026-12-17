'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  ANGOLA_PROVINCES,
  DIASPORA_REGIONS,
  PROVINCE_LABELS,
  PROVINCES_MUNICIPALITIES,
} from '@/src/lib/locations.ts';
import {
  CURRENCY_LIST,
  convertCurrencyToKz,
  type CurrencyCode,
} from '@/src/lib/currencies.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import type {
  MarketplaceProfessional,
  ServiceCategory,
} from '@/src/types/marketplace.ts';

interface RequestQuoteModalProps {
  categories: ServiceCategory[];
  targetPro: MarketplaceProfessional | null;
  onClose: () => void;
  onCreated: () => void;
}

export function RequestQuoteModal({
  categories,
  targetPro,
  onClose,
  onCreated,
}: RequestQuoteModalProps) {
  const { currency } = useCurrency();
  const [categoryId, setCategoryId] = useState<number>(
    targetPro?.primaryCategoryId ?? categories[0]?.id ?? 1,
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [province, setProvince] = useState(targetPro?.province ?? 'Luanda');
  const [municipality, setMunicipality] = useState(
    targetPro?.municipality ?? PROVINCES_MUNICIPALITIES['Luanda'][0],
  );
  const [addressDetails, setAddressDetails] = useState('');
  const [isDiasporaOrder, setIsDiasporaOrder] = useState(currency !== 'AOA');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>(currency);
  const [budgetMinInput, setBudgetMinInput] = useState('');
  const [budgetMaxInput, setBudgetMaxInput] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'urgent' | 'flexible'>('normal');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const municipalities = useMemo(
    () => PROVINCES_MUNICIPALITIES[province] ?? ['Luanda'],
    [province],
  );

  const handleProvinceChange = (nextProv: string) => {
    setProvince(nextProv);
    const list = PROVINCES_MUNICIPALITIES[nextProv] ?? [];
    setMunicipality(list[0] ?? nextProv);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await authFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: Number(categoryId),
          targetProfessionalId: targetPro?.id ?? null,
          title: title.trim(),
          description: description.trim(),
          province,
          municipality,
          addressDetails: addressDetails.trim() || undefined,
          isDiasporaOrder,
          preferredCurrency,
          budgetMinKz: budgetMinInput
            ? convertCurrencyToKz(Number(budgetMinInput), preferredCurrency)
            : null,
          budgetMaxKz: budgetMaxInput
            ? convertCurrencyToKz(Number(budgetMaxInput), preferredCurrency)
            : null,
          preferredDate: preferredDate || undefined,
          urgency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível publicar o pedido.');
        setSubmitting(false);
        return;
      }
      onCreated();
    } catch (err) {
      console.error(err);
      setError('Ocorreu um erro ao enviar o pedido. Tente novamente.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="bg-[#10151F] border border-white/[0.1] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-[#10151F]/95 backdrop-blur-md border-b border-white/[0.08] px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
              Etapa 01 · Novo Pedido de Serviço
            </p>
            <h3 className="font-display text-lg font-bold text-white">
              {targetPro
                ? `Pedir orçamento a ${targetPro.businessName}`
                : 'Publicar Pedido de Orçamento'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar formulário"
            className="p-2 text-slate-400 hover:text-white hover:bg-white/[0.06] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3.5 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Especialidade</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id} className="bg-[#0C1018]">
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Urgência</label>
              <select
                value={urgency}
                onChange={(e) =>
                  setUrgency(e.target.value as 'normal' | 'urgent' | 'flexible')
                }
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="normal" className="bg-[#0C1018]">
                  Normal (próximos dias)
                </option>
                <option value="urgent" className="bg-[#0C1018]">
                  Urgente (24–48 horas)
                </option>
                <option value="flexible" className="bg-[#0C1018]">
                  Flexível (sem pressa)
                </option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Título do pedido</label>
            <input
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Instalação de quadro elétrico e 8 tomadas em apartamento T3"
              className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Descrição detalhada do trabalho
            </label>
            <textarea
              required
              minLength={15}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva o escopo, área aproximada, materiais existentes e requisitos técnicos para receber propostas precisas."
              className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Província (Angola) ou País (Diáspora)
              </label>
              <select
                value={province}
                onChange={(e) => handleProvinceChange(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <optgroup label="Angola — Províncias" className="bg-[#0C1018]">
                  {ANGOLA_PROVINCES.map((prov) => (
                    <option key={prov} value={prov} className="bg-[#0C1018]">
                      {PROVINCE_LABELS[prov] ?? prov}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Diáspora — Países e Cidades" className="bg-[#0C1018]">
                  {DIASPORA_REGIONS.map((reg) => (
                    <option key={reg} value={reg} className="bg-[#0C1018]">
                      {PROVINCE_LABELS[reg] ?? reg}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Município / Cidade
              </label>
              <select
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                {municipalities.map((m) => (
                  <option key={m} value={m} className="bg-[#0C1018]">
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3.5 bg-[#0C1018] border border-white/[0.08] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isDiasporaOrder}
                onChange={(e) => setIsDiasporaOrder(e.target.checked)}
                className="mt-0.5 rounded border-white/[0.2] bg-[#0C1018] text-blue-600"
              />
              <span>
                <strong className="text-white">Pedido a partir da Diáspora</strong> — Ex.: contratar
                serviço para família ou imóvel em Angola pagando em USD, EUR ou BRL.
              </span>
            </label>
            <select
              aria-label="Moeda preferencial de pagamento"
              value={preferredCurrency}
              onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
              className="px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-100 bg-[#10151F] border border-white/[0.12] rounded-lg shrink-0"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code} className="bg-[#0C1018]">
                  {c.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Orçamento mín. ({preferredCurrency})
              </label>
              <input
                type="number"
                min={0}
                step={preferredCurrency === 'AOA' ? 1000 : 10}
                value={budgetMinInput}
                onChange={(e) => setBudgetMinInput(e.target.value)}
                placeholder="Mínimo"
                className="w-full px-3 py-2.5 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Orçamento máx. ({preferredCurrency})
              </label>
              <input
                type="number"
                min={0}
                step={preferredCurrency === 'AOA' ? 1000 : 10}
                value={budgetMaxInput}
                onChange={(e) => setBudgetMaxInput(e.target.value)}
                placeholder="Máximo"
                className="w-full px-3 py-2.5 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Data pretendida</label>
              <input
                type="date"
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Referência de morada ou contacto local (opcional)
            </label>
            <input
              type="text"
              value={addressDetails}
              onChange={(e) => setAddressDetails(e.target.value)}
              placeholder="Ex: Condomínio, rua ou contacto do familiar no local"
              className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'A publicar...' : 'Publicar Pedido'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
