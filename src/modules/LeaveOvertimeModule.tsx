import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, Clock, Check, AlertTriangle, BookOpen } from 'lucide-react';
import { apiFetch, formatINRDecimal } from '../services/siddhiApi';

interface LeaveOvertimeModuleProps {
  globalQuery: string;
}

export const LeaveOvertimeModule: React.FC<LeaveOvertimeModuleProps> = ({ globalQuery }) => {
  const [tab, setTab] = useState<'leaves' | 'ledger' | 'overtime'>('leaves');
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [leaveForm, setLeaveForm] = useState({ employeeId: '', leaveTypeId: '', fromDate: today, toDate: today, appliedDays: '1', reason: '' });
  const [adjForm, setAdjForm] = useState({ employeeId: '', leaveTypeId: '', creditDays: '2', debitDays: '0', sourceType: 'COMP_OFF', remarks: '' });
  const [otForm, setOtForm] = useState({ employeeId: '', workDate: today, dayType: 'NORMAL', actualExtraMinutes: '120', rateMultiplier: '2.00', remarks: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lo, empRes] = await Promise.all([apiFetch('/leave-overtime'), apiFetch('/employees')]);
      setData(lo);
      setEmployees(empRes.employees || []);
      if (empRes.employees?.[0] && !leaveForm.employeeId) {
        const firstEmp = String(empRes.employees[0].id);
        const firstLt = String(lo.leaveTypes?.[0]?.id || '');
        setLeaveForm((p) => ({ ...p, employeeId: firstEmp, leaveTypeId: firstLt }));
        setAdjForm((p) => ({ ...p, employeeId: firstEmp, leaveTypeId: firstLt }));
        setOtForm((p) => ({ ...p, employeeId: firstEmp }));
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

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/leaves/apply', { method: 'POST', body: JSON.stringify(leaveForm) });
      notify('ok', 'Leave application submitted.');
      setLeaveForm((p) => ({ ...p, reason: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleDecideLeave = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/leaves/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) });
      notify('ok', decision === 'APPROVED' ? 'Leave approved and transactional debit posted to Leave Ledger.' : 'Leave rejected.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleLedgerAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/leaves/ledger-adjustment', { method: 'POST', body: JSON.stringify(adjForm) });
      notify('ok', 'Transactional entry posted to leave ledger.');
      setAdjForm((p) => ({ ...p, remarks: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateOt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/overtime', { method: 'POST', body: JSON.stringify(otForm) });
      notify('ok', 'Overtime logged with Factories Act eligibility check.');
      setOtForm((p) => ({ ...p, remarks: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleDecideOt = async (id: number, decision: 'APPROVED' | 'REJECTED', eligibleMinutes: number) => {
    try {
      await apiFetch(`/overtime/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision, approvedMinutes: eligibleMinutes }) });
      notify('ok', decision === 'APPROVED' ? 'Overtime approved for payroll.' : 'Routed to Compliance Review (never silently discarded).');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const q = globalQuery.trim().toLowerCase();

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading Leave Ledger &amp; Overtime compliance...</div>;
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

      <div className="flex flex-wrap gap-1.5 text-xs font-medium border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'leaves', label: `Leave Applications (${data?.applications?.length || 0})`, icon: Calendar },
          { id: 'ledger', label: `Transactional Leave Ledger (${data?.balances?.length || 0})`, icon: BookOpen },
          { id: 'overtime', label: `Factories Act Overtime (${data?.overtime?.length || 0})`, icon: Clock },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer ${
                tab === item.id ? 'bg-teal-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LEAVE APPLICATIONS */}
      {tab === 'leaves' && (
        <div className="space-y-4">
          <form onSubmit={handleApplyLeave} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs items-end">
            <select value={leaveForm.employeeId} onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={leaveForm.leaveTypeId} onChange={(e) => setLeaveForm({ ...leaveForm, leaveTypeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {(data?.leaveTypes || []).map((lt: any) => <option key={lt.id} value={lt.id}>{lt.code} · {lt.name}</option>)}
            </select>
            <input type="date" value={leaveForm.fromDate} onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="date" value={leaveForm.toDate} onChange={(e) => setLeaveForm({ ...leaveForm, toDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" step="0.5" placeholder="Days" value={leaveForm.appliedDays} onChange={(e) => setLeaveForm({ ...leaveForm, appliedDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input required placeholder="Leave reason" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Apply Leave</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Doc No</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Type &amp; Period</th>
                  <th className="px-4 py-3 font-medium text-right">Days</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.applications || [])
                  .filter((a: any) => !q || a.employeeName.toLowerCase().includes(q) || a.employeeCode.toLowerCase().includes(q))
                  .map((a: any) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 font-mono">{a.documentNo}</td>
                      <td className="px-4 py-2.5 font-semibold">{a.employeeCode} · {a.employeeName}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-mono font-semibold">{a.leaveCode}</span> · {a.fromDate} to {a.toDate}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{a.appliedDays}</td>
                      <td className="px-4 py-2.5 text-slate-500">{a.reason}</td>
                      <td className="px-4 py-2.5 text-right">
                        {a.status === 'PENDING' ? (
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => handleDecideLeave(a.id, 'APPROVED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer">
                              <Check className="w-3 h-3" /> Approve
                            </button>
                            <button type="button" onClick={() => handleDecideLeave(a.id, 'REJECTED')} className="px-2.5 py-1 rounded-md border border-rose-300 text-rose-700 dark:text-rose-400 font-semibold cursor-pointer">
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono font-semibold text-slate-500">{a.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: TRANSACTIONAL LEAVE LEDGER */}
      {tab === 'ledger' && (
        <div className="space-y-4">
          <form onSubmit={handleLedgerAdjustment} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs">
            <select value={adjForm.employeeId} onChange={(e) => setAdjForm({ ...adjForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={adjForm.leaveTypeId} onChange={(e) => setAdjForm({ ...adjForm, leaveTypeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {(data?.leaveTypes || []).map((lt: any) => <option key={lt.id} value={lt.id}>{lt.code} · {lt.name}</option>)}
            </select>
            <select value={adjForm.sourceType} onChange={(e) => setAdjForm({ ...adjForm, sourceType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="COMP_OFF">Comp-Off Credit</option>
              <option value="ACCRUAL">Monthly Accrual</option>
              <option value="ADJUSTMENT">HR Adjustment</option>
              <option value="ENCASHMENT">Leave Encashment</option>
            </select>
            <input type="number" step="0.5" placeholder="Credit Days" value={adjForm.creditDays} onChange={(e) => setAdjForm({ ...adjForm, creditDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" step="0.5" placeholder="Debit Days" value={adjForm.debitDays} onChange={(e) => setAdjForm({ ...adjForm, debitDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input placeholder="Ledger narration" value={adjForm.remarks} onChange={(e) => setAdjForm({ ...adjForm, remarks: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Post Ledger</button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h3 className="text-sm font-semibold mb-3">Computed Live Balances (Credits − Debits)</h3>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                      <th className="py-2">Employee</th>
                      <th className="py-2">Leave</th>
                      <th className="py-2 text-right">Credited</th>
                      <th className="py-2 text-right">Debited</th>
                      <th className="py-2 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(data?.balances || []).map((b: any, i: number) => (
                      <tr key={i}>
                        <td className="py-2 font-medium">{b.employeeCode} · {b.employeeName}</td>
                        <td className="py-2 font-mono">{b.leaveCode}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">+{b.credited}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">-{b.debited}</td>
                        <td className="py-2 text-right font-mono tabular-nums font-bold">{b.balance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h3 className="text-sm font-semibold mb-3">Immutable Ledger Journal</h3>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                      <th className="py-2">Date / Source</th>
                      <th className="py-2">Employee</th>
                      <th className="py-2 text-right">Cr / Dr</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(data?.ledger || []).map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2">
                          <div className="font-mono">{l.transactionDate} · {l.sourceType}</div>
                          <div className="text-[11px] text-slate-500">{l.remarks || l.sourceRef}</div>
                        </td>
                        <td className="py-2">{l.employeeCode} ({l.leaveCode})</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {Number(l.creditDays) > 0 ? <span className="text-emerald-700 dark:text-emerald-400">+{l.creditDays}</span> : <span className="text-rose-700 dark:text-rose-400">-{l.debitDays}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FACTORIES ACT OVERTIME */}
      {tab === 'overtime' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateOt} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <select value={otForm.employeeId} onChange={(e) => setOtForm({ ...otForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <input type="date" value={otForm.workDate} onChange={(e) => setOtForm({ ...otForm, workDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <select value={otForm.dayType} onChange={(e) => setOtForm({ ...otForm, dayType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="NORMAL">Normal Day (2.0x)</option>
              <option value="WEEKLY_OFF">Weekly Off (2.0x)</option>
              <option value="HOLIDAY">Paid Holiday (2.0x)</option>
            </select>
            <input type="number" placeholder="Actual Extra Mins" value={otForm.actualExtraMinutes} onChange={(e) => setOtForm({ ...otForm, actualExtraMinutes: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input placeholder="Shopfloor reason" value={otForm.remarks} onChange={(e) => setOtForm({ ...otForm, remarks: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Log Overtime</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Doc / Date</th>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium text-right">Actual / Eligible / Approved</th>
                    <th className="px-4 py-3 font-medium text-right">Rate &amp; Amount</th>
                    <th className="px-4 py-3 font-medium">Compliance Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(data?.overtime || []).map((o: any) => (
                    <tr key={o.id}>
                      <td className="px-4 py-2.5 font-mono">{o.documentNo} · {o.workDate}</td>
                      <td className="px-4 py-2.5 font-semibold">{o.employeeCode} · {o.employeeName}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {o.actualExtraMinutes}m / {o.eligibleMinutes}m / <strong>{o.approvedMinutes}m</strong>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {o.rateMultiplier}x · {formatINRDecimal(o.computedOtAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {o.complianceFlag !== 'NORMAL' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" /> {o.status} ({o.complianceFlag})
                          </span>
                        ) : (
                          <span className="font-mono text-slate-500">{o.status}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {o.status === 'PENDING' || o.status === 'COMPLIANCE_REVIEW' ? (
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => handleDecideOt(o.id, 'APPROVED', o.eligibleMinutes)} className="px-2.5 py-1 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer">
                              Approve OT
                            </button>
                            <button type="button" onClick={() => handleDecideOt(o.id, 'REJECTED', 0)} className="px-2.5 py-1 rounded-md border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold cursor-pointer">
                              Compliance Review
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">{o.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
