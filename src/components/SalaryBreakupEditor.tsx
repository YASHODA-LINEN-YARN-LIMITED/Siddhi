import React, { useState, useMemo } from 'react';
import { Calculator, Save, X, Sparkles } from 'lucide-react';
import { apiFetch, formatINR, formatINRDecimal } from '../services/siddhiApi';

export interface StatutoryConfig {
  epfCeiling: number;
  epfEmpRatePercent: number;
  epfErRatePercent: number;
  esiCeiling: number;
  esiEmpRatePercent: number;
  esiErRatePercent: number;
  lwfEmployee: number;
  ptSlabs: Array<{ min?: number; max?: number | null; from?: number; to?: number | null; tax: number }>;
}

export interface SalaryStructureRow {
  employeeId: number;
  employeeCode: string;
  ticketNo: string;
  employeeName: string;
  departmentName: string;
  designationName: string;
  categoryName: string;
  employmentStatus: string;
  wageBasis: string;
  payCycle: string;
  pfApplicable: boolean;
  pfTrustApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
  lwfApplicable: boolean;
  tdsApplicable: boolean;
  isConfigured: boolean;
  effectiveFrom: string;
  basicPay: number;
  daAllowance: number;
  hraAllowance: number;
  conveyanceAllowance: number;
  medicalAllowance: number;
  specialAllowance: number;
  otherAllowance: number;
  pfOnFullBasic: boolean;
  remarks: string;
  monthlyGross: number;
  dailyWageRate: number;
  pfBase: number;
  epfEmployee: number;
  epfEmployer: number;
  esiEligible: boolean;
  esiEmployee: number;
  esiEmployer: number;
  professionalTax: number;
  lwfEmployee: number;
  tdsEstimate: number;
  totalDeductions: number;
  estimatedNetPay: number;
  monthlyCtc: number;
  annualCtc: number;
}

interface SalaryBreakupEditorProps {
  structure: SalaryStructureRow;
  statutoryConfig: StatutoryConfig;
  onSaved: (message: string) => void;
  onClose: () => void;
}

function parseNum(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function calcMpPt(
  gross: number,
  slabs: Array<{ min?: number; max?: number | null; from?: number; to?: number | null; tax: number }>
): number {
  for (const sl of slabs) {
    const low = sl.min ?? sl.from ?? 0;
    const high = sl.max !== undefined ? sl.max : (sl.to ?? null);
    if (gross >= low && (high === null || gross <= high)) {
      return Number(sl.tax) || 0;
    }
  }
  return 0;
}

export const SalaryBreakupEditor: React.FC<SalaryBreakupEditorProps> = ({
  structure,
  statutoryConfig,
  onSaved,
  onClose,
}) => {
  const [targetGross, setTargetGross] = useState(String(Math.round(structure.monthlyGross || 0)));
  const [basicPay, setBasicPay] = useState(String(Math.round(structure.basicPay || 0)));
  const [daAllowance, setDaAllowance] = useState(String(Math.round(structure.daAllowance || 0)));
  const [hraAllowance, setHraAllowance] = useState(String(Math.round(structure.hraAllowance || 0)));
  const [conveyanceAllowance, setConveyanceAllowance] = useState(String(Math.round(structure.conveyanceAllowance || 0)));
  const [medicalAllowance, setMedicalAllowance] = useState(String(Math.round(structure.medicalAllowance || 0)));
  const [specialAllowance, setSpecialAllowance] = useState(String(Math.round(structure.specialAllowance || 0)));
  const [otherAllowance, setOtherAllowance] = useState(String(Math.round(structure.otherAllowance || 0)));
  const [effectiveFrom, setEffectiveFrom] = useState(structure.effectiveFrom || new Date().toISOString().slice(0, 10));
  const [wageBasis, setWageBasis] = useState(structure.wageBasis || 'MONTHLY');
  const [payCycle, setPayCycle] = useState(structure.payCycle || 'MONTHLY');
  const [pfApplicable, setPfApplicable] = useState(Boolean(structure.pfApplicable));
  const [pfOnFullBasic, setPfOnFullBasic] = useState(Boolean(structure.pfOnFullBasic));
  const [esiApplicable, setEsiApplicable] = useState(Boolean(structure.esiApplicable));
  const [ptApplicable, setPtApplicable] = useState(Boolean(structure.ptApplicable));
  const [lwfApplicable, setLwfApplicable] = useState(Boolean(structure.lwfApplicable));
  const [tdsApplicable, setTdsApplicable] = useState(Boolean(structure.tdsApplicable));
  const [remarks, setRemarks] = useState(structure.remarks || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAutoSplit = () => {
    const gross = parseNum(targetGross);
    if (gross <= 0) return;
    const b = Math.round(gross * 0.5);
    const da = Math.round(gross * 0.2);
    const hra = Math.round(gross * 0.15);
    const conv = Math.round(gross * 0.05);
    const med = Math.round(gross * 0.05);
    const spec = Math.max(0, Math.round(gross - (b + da + hra + conv + med)));
    setBasicPay(String(b));
    setDaAllowance(String(da));
    setHraAllowance(String(hra));
    setConveyanceAllowance(String(conv));
    setMedicalAllowance(String(med));
    setSpecialAllowance(String(spec));
    setOtherAllowance('0');
  };

  const live = useMemo(() => {
    const b = parseNum(basicPay);
    const da = parseNum(daAllowance);
    const hra = parseNum(hraAllowance);
    const conv = parseNum(conveyanceAllowance);
    const med = parseNum(medicalAllowance);
    const spec = parseNum(specialAllowance);
    const other = parseNum(otherAllowance);

    const monthlyGross = Math.round((b + da + hra + conv + med + spec + other) * 100) / 100;
    const dailyWageRate = Math.round((monthlyGross / 26) * 100) / 100;

    const pfWages = b + da;
    const pfBase = pfOnFullBasic ? pfWages : Math.min(pfWages, statutoryConfig.epfCeiling);
    const epfEmployee = pfApplicable ? Math.round(pfBase * (statutoryConfig.epfEmpRatePercent / 100)) : 0;
    const epfEmployer = pfApplicable ? Math.round(pfBase * (statutoryConfig.epfErRatePercent / 100)) : 0;

    const esiEligible = esiApplicable && monthlyGross > 0 && monthlyGross <= statutoryConfig.esiCeiling;
    const esiEmployee = esiEligible ? Math.ceil(monthlyGross * (statutoryConfig.esiEmpRatePercent / 100)) : 0;
    const esiEmployer = esiEligible ? Math.ceil(monthlyGross * (statutoryConfig.esiErRatePercent / 100)) : 0;

    const professionalTax = ptApplicable ? calcMpPt(monthlyGross, statutoryConfig.ptSlabs) : 0;
    const lwfEmployee = lwfApplicable ? statutoryConfig.lwfEmployee : 0;
    const tdsEstimate = tdsApplicable && monthlyGross > 60000 ? Math.round((monthlyGross - 60000) * 0.1) : 0;

    const totalDeductions = epfEmployee + esiEmployee + professionalTax + lwfEmployee + tdsEstimate;
    const estimatedNetPay = Math.max(0, Math.round((monthlyGross - totalDeductions) * 100) / 100);
    const monthlyCtc = Math.round((monthlyGross + epfEmployer + esiEmployer) * 100) / 100;
    const annualCtc = Math.round(monthlyCtc * 12 * 100) / 100;

    const pct = (part: number) => (monthlyGross > 0 ? `${Math.round((part / monthlyGross) * 100)}%` : '0%');

    return {
      monthlyGross,
      dailyWageRate,
      pfBase,
      epfEmployee,
      epfEmployer,
      esiEligible,
      esiEmployee,
      esiEmployer,
      professionalTax,
      lwfEmployee,
      tdsEstimate,
      totalDeductions,
      estimatedNetPay,
      monthlyCtc,
      annualCtc,
      pct,
    };
  }, [
    basicPay,
    daAllowance,
    hraAllowance,
    conveyanceAllowance,
    medicalAllowance,
    specialAllowance,
    otherAllowance,
    pfApplicable,
    pfOnFullBasic,
    esiApplicable,
    ptApplicable,
    lwfApplicable,
    tdsApplicable,
    statutoryConfig,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (live.monthlyGross <= 0) {
      setError('Total Monthly Gross Salary must be greater than ₹0.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/salary-structures/${structure.employeeId}`, {
        method: 'PUT',
        body: JSON.stringify({
          basicPay: parseNum(basicPay),
          daAllowance: parseNum(daAllowance),
          hraAllowance: parseNum(hraAllowance),
          conveyanceAllowance: parseNum(conveyanceAllowance),
          medicalAllowance: parseNum(medicalAllowance),
          specialAllowance: parseNum(specialAllowance),
          otherAllowance: parseNum(otherAllowance),
          effectiveFrom,
          wageBasis,
          payCycle,
          pfApplicable,
          pfOnFullBasic,
          esiApplicable,
          ptApplicable,
          lwfApplicable,
          tdsApplicable,
          remarks,
        }),
      });
      onSaved(
        `Saved full salary breakup for ${structure.employeeCode} (${structure.employeeName}) — Monthly Gross ${formatINR(live.monthlyGross)}, Annual CTC ${formatINR(live.annualCtc)}.`
      );
    } catch (err: any) {
      setError(err.message || 'Failed to save salary structure.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white dark:bg-[#170E15] border border-[#C82333]/35 dark:border-[#C82333]/50 rounded-xl overflow-hidden shadow-sm"
    >
      <div className="prism-accent-bar h-1 w-full" />

      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Calculator className="w-4 h-4 text-[#C82333] dark:text-[#F43F5E]" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Full Salary &amp; Component Breakup — {structure.employeeCode} · {structure.employeeName}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {structure.departmentName} · {structure.designationName} · {structure.categoryName} · Ticket {structure.ticketNo}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" /> Close
        </button>
      </div>

      {error && (
        <div className="mx-5 mt-4 px-3.5 py-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Quick Auto-Split Bar */}
      <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-[#1E131B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3 text-xs">
        <label className="space-y-1 flex-1 min-w-[180px] max-w-xs">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Quick Full Monthly Gross Salary (₹)
          </span>
          <input
            type="number"
            min="0"
            step="1"
            value={targetGross}
            onChange={(e) => setTargetGross(e.target.value)}
            placeholder="e.g. 24000"
            className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D070C] font-mono tabular-nums font-semibold"
          />
        </label>
        <button
          type="button"
          onClick={handleAutoSplit}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#8F1D58] hover:bg-[#761648] text-white font-semibold cursor-pointer transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Auto-Split Breakup (50/20/15/5/5/5%)
        </button>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Or edit any component below manually — Gross, Daily Rate, Statutory &amp; CTC recalculate live.
        </div>
      </div>

      {/* Main Grid: Components (Left) + Live CTC & Net Summary (Right) */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
        {/* Left: Earnings Breakup & Statutory Settings */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Monthly Earnings Components (INR)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Basic Pay', value: basicPay, set: setBasicPay, share: live.pct(parseNum(basicPay)) },
                { label: 'Dearness Allowance (DA)', value: daAllowance, set: setDaAllowance, share: live.pct(parseNum(daAllowance)) },
                { label: 'House Rent Allowance (HRA)', value: hraAllowance, set: setHraAllowance, share: live.pct(parseNum(hraAllowance)) },
                { label: 'Conveyance Allowance', value: conveyanceAllowance, set: setConveyanceAllowance, share: live.pct(parseNum(conveyanceAllowance)) },
                { label: 'Medical Allowance', value: medicalAllowance, set: setMedicalAllowance, share: live.pct(parseNum(medicalAllowance)) },
                { label: 'Special Allowance', value: specialAllowance, set: setSpecialAllowance, share: live.pct(parseNum(specialAllowance)) },
                { label: 'Other / Mill Allowance', value: otherAllowance, set: setOtherAllowance, share: live.pct(parseNum(otherAllowance)) },
              ].map((field) => (
                <label key={field.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{field.label}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">{field.share}</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={field.value}
                      onChange={(e) => field.set(e.target.value)}
                      className="w-full pl-7 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-mono tabular-nums text-right font-medium focus:outline-none focus:border-[#C82333]"
                    />
                  </div>
                </label>
              ))}

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Effective From</span>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C] font-mono"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Wage Basis</span>
              <select
                value={wageBasis}
                onChange={(e) => setWageBasis(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
              >
                <option value="MONTHLY">MONTHLY SALARY</option>
                <option value="DAILY">DAILY WAGE</option>
                <option value="PIECE_RATE">PIECE RATE</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Pay Cycle</span>
              <select
                value={payCycle}
                onChange={(e) => setPayCycle(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
              >
                <option value="MONTHLY">MONTHLY</option>
                <option value="FORTNIGHTLY">FORTNIGHTLY</option>
                <option value="WEEKLY">WEEKLY</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Revision Remarks</span>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Annual increment FY26-27"
                className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D070C]"
              />
            </label>
          </div>

          {/* Statutory Applicability Toggles */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Statutory Applicability
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { label: `EPF (${statutoryConfig.epfEmpRatePercent}%)`, checked: pfApplicable, set: setPfApplicable },
                { label: 'PF on Full Basic+DA', checked: pfOnFullBasic, set: setPfOnFullBasic },
                { label: `ESIC (≤ ${formatINR(statutoryConfig.esiCeiling)})`, checked: esiApplicable, set: setEsiApplicable },
                { label: 'MP Professional Tax', checked: ptApplicable, set: setPtApplicable },
                { label: 'MP LWF (Jun & Dec)', checked: lwfApplicable, set: setLwfApplicable },
                { label: 'Income Tax (TDS)', checked: tdsApplicable, set: setTdsApplicable },
              ].map((toggle) => (
                <label
                  key={toggle.label}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D070C]/70 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={toggle.checked}
                    onChange={(e) => toggle.set(e.target.checked)}
                    className="accent-[#C82333] w-3.5 h-3.5"
                  />
                  <span className="text-slate-700 dark:text-slate-200 font-medium">{toggle.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Live CTC & In-Hand Breakdown Card */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-slate-50 dark:bg-[#0D070C] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Total Monthly Gross</div>
                <div className="text-[11px] text-slate-400 font-mono">
                  Daily Rate (÷26): {formatINRDecimal(live.dailyWageRate)}/day
                </div>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatINRDecimal(live.monthlyGross)}
              </div>
            </div>

            {/* Deductions */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Employee Deductions (Monthly)
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">
                  Employee EPF ({statutoryConfig.epfEmpRatePercent}% on {formatINR(live.pfBase)})
                </span>
                <span className="text-rose-700 dark:text-rose-400">-{formatINR(live.epfEmployee)}</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">
                  Employee ESIC ({live.esiEligible ? `${statutoryConfig.esiEmpRatePercent}%` : 'Exempt'})
                </span>
                <span className="text-rose-700 dark:text-rose-400">-{formatINR(live.esiEmployee)}</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">Madhya Pradesh Professional Tax</span>
                <span className="text-rose-700 dark:text-rose-400">-{formatINR(live.professionalTax)}</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">MP LWF &amp; Est. TDS</span>
                <span className="text-rose-700 dark:text-rose-400">-{formatINR(live.lwfEmployee + live.tdsEstimate)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 font-mono tabular-nums font-semibold">
                <span>Total Deductions</span>
                <span className="text-rose-700 dark:text-rose-400">-{formatINRDecimal(live.totalDeductions)}</span>
              </div>
            </div>

            {/* Net In-Hand */}
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between">
              <span className="font-semibold text-emerald-900 dark:text-emerald-300">Estimated Net In-Hand</span>
              <span className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatINRDecimal(live.estimatedNetPay)}
              </span>
            </div>

            {/* Employer Share & CTC */}
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Employer Contributions (CTC)
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">Employer EPF ({statutoryConfig.epfErRatePercent}%)</span>
                <span>+{formatINR(live.epfEmployer)}</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">Employer ESIC ({statutoryConfig.esiErRatePercent}%)</span>
                <span>+{formatINR(live.esiEmployer)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-mono tabular-nums font-semibold">
                <span>Monthly CTC</span>
                <span>{formatINRDecimal(live.monthlyCtc)}</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums text-sm font-bold text-[#8F1D58] dark:text-[#F472B6]">
                <span>Annual CTC (× 12 Months)</span>
                <span>{formatINR(live.annualCtc)}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C82333] hover:bg-[#A31927] disabled:opacity-60 text-white font-semibold cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Salary & Breakup'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};
