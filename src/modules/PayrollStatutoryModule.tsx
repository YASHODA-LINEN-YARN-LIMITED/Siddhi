import React, { useEffect, useState, useCallback } from 'react';
import { Play, Lock, RotateCcw, IndianRupee, Landmark, Scale, Award, Wallet, SlidersHorizontal, Calculator, FileText } from 'lucide-react';
import { apiFetch, formatINR, formatINRDecimal } from '../services/siddhiApi';
import { SalaryBreakupEditor, SalaryStructureRow, StatutoryConfig } from '../components/SalaryBreakupEditor';
import { SalarySlipAndBankPanel } from '../components/SalarySlipAndBankPanel';

interface PayrollStatutoryModuleProps {
  globalQuery: string;
}

const DEFAULT_STATUTORY_CONFIG: StatutoryConfig = {
  epfCeiling: 15000,
  epfEmpRatePercent: 12,
  epfErRatePercent: 13,
  esiCeiling: 21000,
  esiEmpRatePercent: 0.75,
  esiErRatePercent: 3.25,
  lwfEmployee: 3,
  ptSlabs: [
    { min: 0, max: 10000, tax: 0 },
    { min: 10001, max: 15000, tax: 110 },
    { min: 15001, max: 25000, tax: 130 },
    { min: 25001, max: 40000, tax: 150 },
    { min: 40001, max: null, tax: 200 },
  ],
};

export const PayrollStatutoryModule: React.FC<PayrollStatutoryModuleProps> = ({ globalQuery }) => {
  const [tab, setTab] = useState<'structures' | 'runs' | 'slips' | 'loans' | 'statutory' | 'bonus' | 'journals'>('structures');
  const [data, setData] = useState<any>(null);
  const [structures, setStructures] = useState<SalaryStructureRow[]>([]);
  const [statutoryConfig, setStatutoryConfig] = useState<StatutoryConfig>(DEFAULT_STATUTORY_CONFIG);
  const [editingStructure, setEditingStructure] = useState<SalaryStructureRow | null>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlip, setSelectedSlip] = useState<any>(null);
  const [jumpSlipId, setJumpSlipId] = useState<string>('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [periodForm, setPeriodForm] = useState({ periodCode: '2026-12-MONTHLY', periodName: 'December 2026', payCycle: 'MONTHLY', periodStart: '2026-12-01', periodEnd: '2026-12-31', calendarDays: '31' });
  const [loanForm, setLoanForm] = useState({ employeeId: '', loanType: 'SALARY_ADVANCE', principalAmount: '10000', installmentCount: '5', purpose: '' });
  const [bonusForm, setBonusForm] = useState({ employeeId: '', benefitType: 'STATUTORY_BONUS', financialYear: '2026-27', qualifyingServiceYears: '7', eligibleWageBase: '16500', ratePercent: '8.33' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pay, empRes, structRes] = await Promise.all([
        apiFetch('/payroll'),
        apiFetch('/employees'),
        apiFetch('/salary-structures'),
      ]);
      setData(pay);
      setEmployees(empRes.employees || []);
      setStructures(structRes.structures || []);
      if (structRes.statutoryConfig) {
        setStatutoryConfig(structRes.statutoryConfig);
      }
      if (empRes.employees?.[0] && !loanForm.employeeId) {
        const firstEmp = String(empRes.employees[0].id);
        setLoanForm((p) => ({ ...p, employeeId: firstEmp }));
        setBonusForm((p) => ({ ...p, employeeId: firstEmp }));
      }
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/payroll/periods', { method: 'POST', body: JSON.stringify(periodForm) });
      notify('ok', `Pay period ${periodForm.periodName} opened.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleRunPayroll = async (periodId: number) => {
    try {
      const res = await apiFetch(`/payroll/run/${periodId}`, { method: 'POST' });
      notify('ok', `Calculated payroll for ${res.employeesProcessed} employees and generated balanced Dr/Cr journals.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleLockPayroll = async (periodId: number) => {
    try {
      await apiFetch(`/payroll/lock/${periodId}`, { method: 'POST' });
      notify('ok', 'Payroll locked and NEFT bank disbursement references assigned.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleReversePayroll = async (periodId: number) => {
    try {
      await apiFetch(`/payroll/reverse/${periodId}`, { method: 'POST' });
      notify('ok', 'Payroll reversed and placed on HOLD for recalculation.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleAddLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/loans', { method: 'POST', body: JSON.stringify(loanForm) });
      notify('ok', 'Loan / advance sanctioned with automated monthly payroll EMI deduction.');
      setLoanForm((p) => ({ ...p, purpose: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleUpdateRule = async (rule: any, empRate: string, erRate: string, ceiling: string) => {
    try {
      await apiFetch(`/masters/statutory-rules/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          employeeRatePercent: Number(empRate),
          employerRatePercent: Number(erRate),
          wageCeiling: Number(ceiling),
        }),
      });
      notify('ok', `Updated statutory rule ${rule.schemeCode}. Re-run open payroll to apply new rates.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleComputeBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/payroll/bonus-gratuity', { method: 'POST', body: JSON.stringify(bonusForm) });
      notify('ok', `${bonusForm.benefitType} computed and saved.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const q = globalQuery.trim().toLowerCase();
  const totalDebit = (data?.journals || []).reduce((acc: number, j: any) => acc + Number(j.debitAmount || 0), 0);
  const totalCredit = (data?.journals || []).reduce((acc: number, j: any) => acc + Number(j.creditAmount || 0), 0);

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading Payroll Engine &amp; Indian Statutory Compliance...</div>;
  }

  return (
    <div className="space-y-5">
      {msg && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium border ${
            msg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="no-print flex flex-wrap gap-1.5 text-xs font-medium border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'structures', label: `Salary Structure & Breakup (${structures.length})`, icon: SlidersHorizontal },
          { id: 'runs', label: `Payroll Engine (${data?.periods?.length || 0})`, icon: IndianRupee },
          { id: 'slips', label: `Salary Slips & Bank RTGS/NEFT (${data?.results?.length || 0})`, icon: FileText },
          { id: 'loans', label: `Loans & Advances (${data?.loans?.length || 0})`, icon: Wallet },
          { id: 'statutory', label: `EPF / ESIC / MP PT Rules (${data?.statutoryRules?.length || 0})`, icon: Scale },
          { id: 'bonus', label: `Bonus & Gratuity (${data?.bonusGratuity?.length || 0})`, icon: Award },
          { id: 'journals', label: `Accounts Journals (${data?.journals?.length || 0})`, icon: Landmark },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer ${
                tab === item.id ? 'bg-[#C82333] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB: OFFICIAL SALARY SLIPS & BANK RTGS / NEFT TRANSFER FILE */}
      {tab === 'slips' && (
        <SalarySlipAndBankPanel
          periods={data?.periods || []}
          results={data?.results || []}
          globalQuery={globalQuery}
          initialResultId={jumpSlipId}
        />
      )}

      {/* TAB 0: EMPLOYEE FULL SALARY & COMPONENT BREAKUP */}
      {tab === 'structures' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-[11px] text-slate-500">Monthly Gross Roll</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1">
                {formatINR(structures.reduce((acc, s) => acc + Number(s.monthlyGross || 0), 0))}
              </div>
            </div>
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-[11px] text-slate-500">Est. Monthly Net In-Hand</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
                {formatINR(structures.reduce((acc, s) => acc + Number(s.estimatedNetPay || 0), 0))}
              </div>
            </div>
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-[11px] text-slate-500">Monthly Employer CTC</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1">
                {formatINR(structures.reduce((acc, s) => acc + Number(s.monthlyCtc || 0), 0))}
              </div>
            </div>
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-[11px] text-slate-500">Annual CTC Budget</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1 text-[#8F1D58] dark:text-[#F472B6]">
                {formatINR(structures.reduce((acc, s) => acc + Number(s.annualCtc || 0), 0))}
              </div>
            </div>
          </div>

          {editingStructure && (
            <SalaryBreakupEditor
              key={editingStructure.employeeId}
              structure={editingStructure}
              statutoryConfig={statutoryConfig}
              onSaved={async (message) => {
                setEditingStructure(null);
                notify('ok', message);
                await loadAll();
              }}
              onClose={() => setEditingStructure(null)}
            />
          )}

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Employee Full Salary &amp; Component Breakup Master</h3>
                <p className="text-[11px] text-slate-500">
                  Enter Basic, DA, HRA, Conveyance, Medical, Special &amp; Other Allowances per employee. Saved breakups feed directly into Payroll Engine runs.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium text-right">Basic</th>
                    <th className="px-4 py-3 font-medium text-right">DA</th>
                    <th className="px-4 py-3 font-medium text-right">HRA</th>
                    <th className="px-4 py-3 font-medium text-right">Other Allow.</th>
                    <th className="px-4 py-3 font-medium text-right">Monthly Gross</th>
                    <th className="px-4 py-3 font-medium text-right">Est. Net Pay</th>
                    <th className="px-4 py-3 font-medium text-right">Annual CTC</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {structures
                    .filter(
                      (s) =>
                        !q ||
                        s.employeeName.toLowerCase().includes(q) ||
                        s.employeeCode.toLowerCase().includes(q) ||
                        s.departmentName.toLowerCase().includes(q)
                    )
                    .map((s) => {
                      const otherSum =
                        Number(s.conveyanceAllowance || 0) +
                        Number(s.medicalAllowance || 0) +
                        Number(s.specialAllowance || 0) +
                        Number(s.otherAllowance || 0);
                      return (
                        <tr
                          key={s.employeeId}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                            editingStructure?.employeeId === s.employeeId ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {s.employeeCode} · {s.employeeName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {s.departmentName} · {s.wageBasis} · {s.isConfigured ? 'Custom Breakup' : 'Default Split'}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINR(s.basicPay)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINR(s.daAllowance)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINR(s.hraAllowance)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{formatINR(otherSum)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">{formatINR(s.monthlyGross)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatINR(s.estimatedNetPay)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#8F1D58] dark:text-[#F472B6] font-semibold">
                            {formatINR(s.annualCtc)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setEditingStructure(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white font-semibold cursor-pointer"
                            >
                              <Calculator className="w-3 h-3" />
                              Edit Breakup
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: PAYROLL PERIODS & PAYSLIPS */}
      {tab === 'runs' && (
        <div className="space-y-5">
          {/* Open New Pay Period */}
          <form onSubmit={handleCreatePeriod} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs items-end">
            <input required placeholder="Period Code" value={periodForm.periodCode} onChange={(e) => setPeriodForm({ ...periodForm, periodCode: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input required placeholder="Period Name" value={periodForm.periodName} onChange={(e) => setPeriodForm({ ...periodForm, periodName: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <select value={periodForm.payCycle} onChange={(e) => setPeriodForm({ ...periodForm, payCycle: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="MONTHLY">MONTHLY</option>
              <option value="FORTNIGHTLY">FORTNIGHTLY</option>
              <option value="WEEKLY">WEEKLY</option>
            </select>
            <input type="date" value={periodForm.periodStart} onChange={(e) => setPeriodForm({ ...periodForm, periodStart: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="date" value={periodForm.periodEnd} onChange={(e) => setPeriodForm({ ...periodForm, periodEnd: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" value={periodForm.calendarDays} onChange={(e) => setPeriodForm({ ...periodForm, calendarDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Open Period</button>
          </form>

          {/* Pay Periods List */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Pay Period</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Employees</th>
                    <th className="px-4 py-3 font-medium text-right">Gross</th>
                    <th className="px-4 py-3 font-medium text-right">Net Pay</th>
                    <th className="px-4 py-3 font-medium text-right">Employer Cost</th>
                    <th className="px-4 py-3 font-medium text-right">Engine Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(data?.periods || []).map((p: any) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{p.periodName} ({p.payCycle})</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.periodCode} · {p.periodStart} to {p.periodEnd}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-400">{p.status}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.totalEmployees}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(p.totalGrossEarnings)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">{formatINR(p.totalNetPay)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{formatINR(p.totalEmployerCost)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {p.status !== 'LOCKED_PAID' && (
                            <button type="button" onClick={() => handleRunPayroll(p.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer">
                              <Play className="w-3 h-3" /> Run / Calc
                            </button>
                          )}
                          {p.status === 'CALCULATED' && (
                            <button type="button" onClick={() => handleLockPayroll(p.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer">
                              <Lock className="w-3 h-3" /> Lock &amp; Pay
                            </button>
                          )}
                          {(p.status === 'CALCULATED' || p.status === 'LOCKED_PAID') && (
                            <button type="button" onClick={() => handleReversePayroll(p.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-300 text-rose-700 dark:text-rose-400 font-semibold cursor-pointer">
                              <RotateCcw className="w-3 h-3" /> Reverse
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Processed Payslips Table */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Processed Wage Sheets &amp; Calculation Traces</h3>
              <span className="text-xs text-slate-500">Click any row to inspect calculation trace JSON</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Payslip / Employee</th>
                    <th className="px-4 py-3 font-medium text-right">Days</th>
                    <th className="px-4 py-3 font-medium text-right">Gross</th>
                    <th className="px-4 py-3 font-medium text-right">EPF / ESI</th>
                    <th className="px-4 py-3 font-medium text-right">MP PT / Loan</th>
                    <th className="px-4 py-3 font-medium text-right">Net Pay</th>
                    <th className="px-4 py-3 font-medium text-right">Employer PF+ESI</th>
                    <th className="px-4 py-3 font-medium text-right">Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(data?.results || [])
                    .filter((r: any) => !q || r.employeeName.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q))
                    .map((r: any) => (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedSlip(selectedSlip?.id === r.id ? null : r)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-semibold">{r.employeeCode} · {r.employeeName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{r.payslipNo} · {r.paymentStatus}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.payableDays}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINRDecimal(r.grossEarnings)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                          {formatINR(r.epfEmployee)} / {formatINR(r.esiEmployee)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {formatINR(r.professionalTax)} / {formatINR(Number(r.loanRecovery) + Number(r.canteenRecovery))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatINRDecimal(r.netPay)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {formatINR(Number(r.epfEmployer) + Number(r.esiEmployer))}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setJumpSlipId(String(r.id));
                              setTab('slips');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            View / Print Slip
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {selectedSlip && (
            <div className="bg-white dark:bg-[#170E15] border border-teal-300 dark:border-teal-800 rounded-lg p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-sm">
                  Payslip Audit Trace · {selectedSlip.payslipNo} ({selectedSlip.employeeName})
                </div>
                <button type="button" onClick={() => setSelectedSlip(null)} className="text-slate-500 hover:underline cursor-pointer">
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                <div>Basic: {formatINRDecimal(selectedSlip.basicWage)}</div>
                <div>DA: {formatINRDecimal(selectedSlip.daAllowance)}</div>
                <div>Piece-Rate: {formatINRDecimal(selectedSlip.pieceRateWages)}</div>
                <div>Min Floor Top-Up: {formatINRDecimal(selectedSlip.minWageAdjustment)}</div>
                <div>Incentive: {formatINRDecimal(selectedSlip.productionIncentive)}</div>
                <div>OT Wages: {formatINRDecimal(selectedSlip.overtimeWages)}</div>
                <div>Bank: {selectedSlip.bankName} ({selectedSlip.bankAccountMasked})</div>
                <div>IFSC: {selectedSlip.ifscCode}</div>
              </div>
              <pre className="p-3 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto text-[11px]">
                {JSON.stringify(selectedSlip.calculationTrace, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LOANS & ADVANCES */}
      {tab === 'loans' && (
        <div className="space-y-4">
          <form onSubmit={handleAddLoan} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <select value={loanForm.employeeId} onChange={(e) => setLoanForm({ ...loanForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={loanForm.loanType} onChange={(e) => setLoanForm({ ...loanForm, loanType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="SALARY_ADVANCE">Salary Advance</option>
              <option value="FESTIVAL_ADVANCE">Festival Advance</option>
              <option value="PERSONAL_LOAN">Personal Loan</option>
              <option value="EMERGENCY_LOAN">Medical Emergency Loan</option>
            </select>
            <input type="number" placeholder="Principal (INR)" value={loanForm.principalAmount} onChange={(e) => setLoanForm({ ...loanForm, principalAmount: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="EMIs (Months)" value={loanForm.installmentCount} onChange={(e) => setLoanForm({ ...loanForm, installmentCount: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input placeholder="Purpose" value={loanForm.purpose} onChange={(e) => setLoanForm({ ...loanForm, purpose: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Sanction Loan</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Loan Doc / Date</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium text-right">Principal</th>
                  <th className="px-4 py-3 font-medium text-right">Monthly EMI</th>
                  <th className="px-4 py-3 font-medium text-right">Balance</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.loans || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono">{l.documentNo} · {l.disbursedDate}</td>
                    <td className="px-4 py-2.5 font-semibold">{l.employeeCode} · {l.employeeName}</td>
                    <td className="px-4 py-2.5">{l.loanType}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINR(l.principalAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINRDecimal(l.monthlyEmi)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">{formatINR(l.balanceRemaining)}</td>
                    <td className="px-4 py-2.5 font-mono text-emerald-700 dark:text-emerald-400">{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CONFIGURABLE STATUTORY RULES */}
      {tab === 'statutory' && (
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold">Configurable Effective-Dated Indian &amp; Madhya Pradesh Statutory Rules</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rates, ceilings, and Madhya Pradesh Professional Tax (Vritti Kar) slabs are stored dynamically and applied during payroll calculation.
            </p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {(data?.statutoryRules || []).map((rule: any) => (
              <StatutoryRuleRow key={rule.id} rule={rule} onSave={handleUpdateRule} />
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: BONUS & GRATUITY */}
      {tab === 'bonus' && (
        <div className="space-y-4">
          <form onSubmit={handleComputeBonus} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <select value={bonusForm.employeeId} onChange={(e) => setBonusForm({ ...bonusForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={bonusForm.benefitType} onChange={(e) => setBonusForm({ ...bonusForm, benefitType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="STATUTORY_BONUS">Statutory Bonus (8.33%-20%)</option>
              <option value="PUJA_EXGRATIA">Diwali / Festival Ex-Gratia</option>
              <option value="GRATUITY">Gratuity (15/26 x Years)</option>
            </select>
            <input type="number" placeholder="Wage Base (INR)" value={bonusForm.eligibleWageBase} onChange={(e) => setBonusForm({ ...bonusForm, eligibleWageBase: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" step="0.01" placeholder="Rate %" value={bonusForm.ratePercent} onChange={(e) => setBonusForm({ ...bonusForm, ratePercent: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="Service Years" value={bonusForm.qualifyingServiceYears} onChange={(e) => setBonusForm({ ...bonusForm, qualifyingServiceYears: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Compute Benefit</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Doc No / FY</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Benefit Scheme</th>
                  <th className="px-4 py-3 font-medium text-right">Wage Base</th>
                  <th className="px-4 py-3 font-medium text-right">Computed Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.bonusGratuity || []).map((b: any) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 font-mono">{b.documentNo} · {b.financialYear}</td>
                    <td className="px-4 py-2.5 font-semibold">{b.employeeCode} · {b.employeeName}</td>
                    <td className="px-4 py-2.5">{b.benefitType} ({b.qualifyingServiceYears} yrs · {b.ratePercent}%)</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINR(b.eligibleWageBase)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{formatINRDecimal(b.computedAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: BALANCED DR/CR ACCOUNTING JOURNALS */}
      {tab === 'journals' && (
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <h3 className="text-sm font-semibold">Balanced Payroll Accounting Journals (Cost Center Dr / Liability Cr)</h3>
            <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              Total Dr {formatINRDecimal(totalDebit)} = Total Cr {formatINRDecimal(totalCredit)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Journal Ref</th>
                  <th className="px-4 py-3 font-medium">GL Account</th>
                  <th className="px-4 py-3 font-medium">Cost Center</th>
                  <th className="px-4 py-3 font-medium text-right">Debit (INR)</th>
                  <th className="px-4 py-3 font-medium text-right">Credit (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.journals || []).map((j: any) => (
                  <tr key={j.id}>
                    <td className="px-4 py-2.5 font-mono">{j.journalRef} · {j.postingDate}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono font-semibold">{j.accountCode}</span> · {j.accountName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{j.costCenterCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {Number(j.debitAmount) > 0 ? formatINRDecimal(j.debitAmount) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {Number(j.creditAmount) > 0 ? formatINRDecimal(j.creditAmount) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const StatutoryRuleRow: React.FC<{
  rule: any;
  onSave: (rule: any, empRate: string, erRate: string, ceiling: string) => void;
}> = ({ rule, onSave }) => {
  const [empRate, setEmpRate] = useState(String(Number(rule.employeeRatePercent)));
  const [erRate, setErRate] = useState(String(Number(rule.employerRatePercent)));
  const [ceiling, setCeiling] = useState(String(Number(rule.wageCeiling)));

  return (
    <div className="py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
      <div className="lg:col-span-5">
        <div className="font-semibold">
          <span className="font-mono text-teal-700 dark:text-teal-400">{rule.schemeCode}</span> · {rule.schemeName}
        </div>
        <div className="text-[11px] text-slate-500 mt-0.5">
          {rule.stateOrAuthority} · Effective {rule.effectiveFrom} · {rule.legalReference}
        </div>
      </div>
      <label className="lg:col-span-2 space-y-0.5">
        <span className="text-[11px] text-slate-500">Wage Ceiling (₹)</span>
        <input type="number" value={ceiling} onChange={(e) => setCeiling(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
      </label>
      <label className="lg:col-span-2 space-y-0.5">
        <span className="text-[11px] text-slate-500">Employee Rate</span>
        <input type="number" step="0.01" value={empRate} onChange={(e) => setEmpRate(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
      </label>
      <label className="lg:col-span-2 space-y-0.5">
        <span className="text-[11px] text-slate-500">Employer Rate</span>
        <input type="number" step="0.01" value={erRate} onChange={(e) => setErRate(e.target.value)} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
      </label>
      <div className="lg:col-span-1 text-right">
        <button
          type="button"
          onClick={() => onSave(rule, empRate, erRate, ceiling)}
          className="px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
};
