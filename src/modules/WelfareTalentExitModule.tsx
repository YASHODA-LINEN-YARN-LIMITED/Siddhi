import React, { useEffect, useState, useCallback } from 'react';
import { Utensils, HardHat, TrendingUp, Gavel, DoorOpen, MessageSquare } from 'lucide-react';
import { apiFetch, formatINRDecimal } from '../services/siddhiApi';

export const WelfareTalentExitModule: React.FC = () => {
  const [tab, setTab] = useState<'canteen' | 'safety' | 'appraisal' | 'disciplinary' | 'exit' | 'ess'>('canteen');
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [canteenForm, setCanteenForm] = useState({ employeeId: '', mealSlot: 'LUNCH', itemName: 'Subsidized Mill Thali', quantity: '1', employeeAmount: '15', companySubsidy: '35' });
  const [safetyForm, setSafetyForm] = useState({ recordType: 'PPE_ISSUE', employeeId: '', title: 'Safety Boots & Ear Muffs Issue', eventDate: today, severityOrScore: 'ISSUED', details: '' });
  const [appForm, setAppForm] = useState({ employeeId: '', kpiTitle: 'Loom Efficiency & Zero-Defect Output', targetValue: '92%', achievedValue: '95%', rating: '4.5', reviewerComments: '' });
  const [discForm, setDiscForm] = useState({ employeeId: '', caseCategory: 'SAFETY_VIOLATION', incidentDate: today, allegationOrSummary: '' });
  const [exitForm, setExitForm] = useState({ employeeId: '', separationType: 'RESIGNATION', resignationDate: today, lastWorkingDate: today, requiredNoticeDays: '30', servedNoticeDays: '30', remarks: '' });
  const [noticeForm, setNoticeForm] = useState({ title: '', message: '', audience: 'ALL_MILL' });
  const [ticketForm, setTicketForm] = useState({ employeeId: '', category: 'PAYROLL', subject: '', description: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ws, empRes] = await Promise.all([apiFetch('/welfare-safety'), apiFetch('/employees')]);
      setData(ws);
      setEmployees(empRes.employees || []);
      if (empRes.employees?.[0] && !canteenForm.employeeId) {
        const firstEmp = String(empRes.employees[0].id);
        setCanteenForm((p) => ({ ...p, employeeId: firstEmp }));
        setSafetyForm((p) => ({ ...p, employeeId: firstEmp }));
        setAppForm((p) => ({ ...p, employeeId: firstEmp }));
        setDiscForm((p) => ({ ...p, employeeId: firstEmp }));
        setExitForm((p) => ({ ...p, employeeId: firstEmp }));
        setTicketForm((p) => ({ ...p, employeeId: firstEmp }));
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

  const postAndReload = async (url: string, body: unknown, successText: string) => {
    try {
      await apiFetch(url, { method: 'POST', body: JSON.stringify(body) });
      notify('ok', successText);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const toggleClearance = async (sep: any, field: 'hrClearance' | 'timeOfficeClearance' | 'storesClearance' | 'accountsClearance') => {
    try {
      await apiFetch(`/separations/${sep.id}/clearance`, {
        method: 'PUT',
        body: JSON.stringify({ [field]: !sep[field] }),
      });
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const resolveTicket = async (id: number) => {
    try {
      await apiFetch(`/helpdesk/${id}/resolve`, { method: 'PUT', body: JSON.stringify({ resolutionNotes: 'Resolved by HR Desk' }) });
      notify('ok', 'Helpdesk ticket marked resolved.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading Welfare, Safety, Performance &amp; Exit workspace...</div>;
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
          { id: 'canteen', label: `Canteen (${data?.canteen?.length || 0})`, icon: Utensils },
          { id: 'safety', label: `Safety, PPE & Medical (${data?.safety?.length || 0})`, icon: HardHat },
          { id: 'appraisal', label: `Performance (${data?.appraisals?.length || 0})`, icon: TrendingUp },
          { id: 'disciplinary', label: `Disciplinary (${data?.disciplinary?.length || 0})`, icon: Gavel },
          { id: 'exit', label: `Exit & F&F (${data?.separations?.length || 0})`, icon: DoorOpen },
          { id: 'ess', label: `Notices & Helpdesk (${data?.helpdesk?.length || 0})`, icon: MessageSquare },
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

      {/* CANTEEN */}
      {tab === 'canteen' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              postAndReload('/canteen', canteenForm, 'Canteen meal logged for payroll recovery.');
            }}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs"
          >
            <select value={canteenForm.employeeId} onChange={(e) => setCanteenForm({ ...canteenForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={canteenForm.mealSlot} onChange={(e) => setCanteenForm({ ...canteenForm, mealSlot: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="BREAKFAST">Breakfast</option>
              <option value="LUNCH">Lunch</option>
              <option value="DINNER">Night Shift Dinner</option>
              <option value="TEA_SNACKS">Tea &amp; Snacks</option>
            </select>
            <input required value={canteenForm.itemName} onChange={(e) => setCanteenForm({ ...canteenForm, itemName: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <input type="number" placeholder="Worker Share (₹)" value={canteenForm.employeeAmount} onChange={(e) => setCanteenForm({ ...canteenForm, employeeAmount: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="Mill Subsidy (₹)" value={canteenForm.companySubsidy} onChange={(e) => setCanteenForm({ ...canteenForm, companySubsidy: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Log Coupon</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Date / Slot</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium text-right">Worker Recovery</th>
                  <th className="px-4 py-3 font-medium text-right">Mill Subsidy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.canteen || []).map((c: any) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-mono">{c.transactionDate} · {c.mealSlot}</td>
                    <td className="px-4 py-2.5 font-semibold">{c.employeeCode} · {c.employeeName}</td>
                    <td className="px-4 py-2.5">{c.itemName} (x{c.quantity})</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINRDecimal(c.employeeAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">{formatINRDecimal(c.companySubsidy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SAFETY, PPE & TRAINING */}
      {tab === 'safety' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              postAndReload('/safety-training', safetyForm, 'Safety / PPE / Training entry recorded.');
            }}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs"
          >
            <select value={safetyForm.recordType} onChange={(e) => setSafetyForm({ ...safetyForm, recordType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="PPE_ISSUE">PPE / Uniform Issue</option>
              <option value="TRAINING">Safety / Skill Training</option>
              <option value="MEDICAL_FITNESS">Medical Fitness Check</option>
              <option value="SAFETY_INCIDENT">Safety Incident / Near-Miss</option>
            </select>
            <select value={safetyForm.employeeId} onChange={(e) => setSafetyForm({ ...safetyForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <input required placeholder="Title" value={safetyForm.title} onChange={(e) => setSafetyForm({ ...safetyForm, title: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2" />
            <input type="date" value={safetyForm.eventDate} onChange={(e) => setSafetyForm({ ...safetyForm, eventDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Save Record</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Doc / Date</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Employee / Dept</th>
                  <th className="px-4 py-3 font-medium">Title &amp; Details</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.safety || []).map((x: any) => (
                  <tr key={x.id}>
                    <td className="px-4 py-2.5 font-mono">{x.documentNo} · {x.eventDate}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold">{x.recordType}</td>
                    <td className="px-4 py-2.5">{x.employeeName}</td>
                    <td className="px-4 py-2.5">{x.title}</td>
                    <td className="px-4 py-2.5 font-mono text-teal-700 dark:text-teal-400">{x.severityOrScore || x.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PERFORMANCE APPRAISALS */}
      {tab === 'appraisal' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              postAndReload('/appraisals', appForm, 'Performance appraisal recorded.');
            }}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs"
          >
            <select value={appForm.employeeId} onChange={(e) => setAppForm({ ...appForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <input required placeholder="KPI Title" value={appForm.kpiTitle} onChange={(e) => setAppForm({ ...appForm, kpiTitle: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2" />
            <input placeholder="Target" value={appForm.targetValue} onChange={(e) => setAppForm({ ...appForm, targetValue: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <input type="number" step="0.1" max="5" placeholder="Rating (1-5)" value={appForm.rating} onChange={(e) => setAppForm({ ...appForm, rating: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Save KPI</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Cycle &amp; KPI</th>
                  <th className="px-4 py-3 font-medium">Target / Achieved</th>
                  <th className="px-4 py-3 font-medium text-right">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.appraisals || []).map((a: any) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-semibold">{a.employeeCode} · {a.employeeName}</td>
                    <td className="px-4 py-2.5">{a.appraisalCycle} · {a.kpiTitle}</td>
                    <td className="px-4 py-2.5 font-mono">{a.targetValue} → {a.achievedValue}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-teal-700 dark:text-teal-400">{a.rating} / 5.0</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DISCIPLINARY & GRIEVANCE */}
      {tab === 'disciplinary' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              postAndReload('/disciplinary', discForm, 'Disciplinary / Grievance case logged.');
              setDiscForm((p) => ({ ...p, allegationOrSummary: '' }));
            }}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs"
          >
            <select value={discForm.employeeId} onChange={(e) => setDiscForm({ ...discForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={discForm.caseCategory} onChange={(e) => setDiscForm({ ...discForm, caseCategory: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="SHOW_CAUSE">Show-Cause Notice</option>
              <option value="GRIEVANCE">Worker Grievance</option>
              <option value="SAFETY_VIOLATION">Safety Violation</option>
              <option value="ABSENTEEISM">Habitual Absenteeism</option>
            </select>
            <input required placeholder="Incident summary / notice details" value={discForm.allegationOrSummary} onChange={(e) => setDiscForm({ ...discForm, allegationOrSummary: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Open Case</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Case No / Date</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Summary</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.disciplinary || []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5 font-mono">{d.documentNo} · {d.incidentDate}</td>
                    <td className="px-4 py-2.5 font-semibold">{d.employeeCode} · {d.employeeName}</td>
                    <td className="px-4 py-2.5 font-mono">{d.caseCategory}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{d.allegationOrSummary}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-amber-700 dark:text-amber-400">{d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SEPARATION & FULL AND FINAL SETTLEMENT */}
      {tab === 'exit' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              postAndReload('/separations', exitForm, 'Separation initiated and F&F settlement computed automatically.');
            }}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs"
          >
            <select value={exitForm.employeeId} onChange={(e) => setExitForm({ ...exitForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={exitForm.separationType} onChange={(e) => setExitForm({ ...exitForm, separationType: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="RESIGNATION">Resignation</option>
              <option value="RETIREMENT">Superannuation / Retirement</option>
              <option value="TERMINATION">Termination</option>
            </select>
            <input type="date" value={exitForm.lastWorkingDate} onChange={(e) => setExitForm({ ...exitForm, lastWorkingDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="Required Notice" value={exitForm.requiredNoticeDays} onChange={(e) => setExitForm({ ...exitForm, requiredNoticeDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="Served Notice" value={exitForm.servedNoticeDays} onChange={(e) => setExitForm({ ...exitForm, servedNoticeDays: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Initiate F&amp;F</button>
          </form>

          <div className="space-y-3">
            {(data?.separations || []).map((sep: any) => (
              <div key={sep.id} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 text-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">{sep.documentNo}</span>
                    <span className="mx-2 font-semibold text-sm">{sep.employeeCode} · {sep.employeeName}</span>
                    <span className="text-slate-500">{sep.separationType} · LWD {sep.lastWorkingDate}</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    Net F&amp;F Payable: {formatINRDecimal(sep.netSettlementAmount)} ({sep.status})
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  <div>Unpaid Wages: {formatINRDecimal(sep.unpaidWages)}</div>
                  <div>Leave Encashment: {formatINRDecimal(sep.leaveEncashment)}</div>
                  <div>Gratuity: {formatINRDecimal(sep.gratuityPayable)}</div>
                  <div className="text-rose-700 dark:text-rose-400">Recoveries: -{formatINRDecimal(sep.loanAndNoticeRecovery)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">No-Dues Clearance:</span>
                  {(
                    [
                      ['hrClearance', 'HR Office'],
                      ['timeOfficeClearance', 'Time Office'],
                      ['storesClearance', 'Stores & PPE'],
                      ['accountsClearance', 'Accounts'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={Boolean(sep[field])} onChange={() => toggleClearance(sep, field)} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MILL NOTICES & HELPDESK */}
      {tab === 'ess' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Publish Mill Circular / Notice</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                postAndReload('/announcements', noticeForm, 'Mill circular published.');
                setNoticeForm({ title: '', message: '', audience: 'ALL_MILL' });
              }}
              className="space-y-2.5 text-xs"
            >
              <input required placeholder="Circular Heading" value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <textarea required rows={2} placeholder="Notice details..." value={noticeForm.message} onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <button type="submit" className="px-4 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Publish Circular</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(data?.announcements || []).map((a: any) => (
                <div key={a.id} className="py-2.5">
                  <div className="font-semibold">{a.title}</div>
                  <div className="text-slate-500 mt-0.5">{a.message}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Employee Helpdesk &amp; Query Resolution</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                postAndReload('/helpdesk', ticketForm, 'Helpdesk ticket raised.');
                setTicketForm((p) => ({ ...p, subject: '', description: '' }));
              }}
              className="grid grid-cols-2 gap-2 text-xs"
            >
              <select value={ticketForm.employeeId} onChange={(e) => setTicketForm({ ...ticketForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
              </select>
              <select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <option value="PAYROLL">Payroll / Wages</option>
                <option value="PF_ESI">PF / ESIC / UAN</option>
                <option value="ATTENDANCE">Biometric / Attendance</option>
                <option value="CANTEEN">Canteen &amp; Welfare</option>
              </select>
              <input required placeholder="Subject" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} className="col-span-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required placeholder="Description" value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} className="col-span-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <button type="submit" className="col-span-2 px-4 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Raise Ticket</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(data?.helpdesk || []).map((tk: any) => (
                <div key={tk.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{tk.ticketNumber} · {tk.subject}</div>
                    <div className="text-slate-500">{tk.employeeName} · {tk.category}</div>
                  </div>
                  {tk.status !== 'RESOLVED' ? (
                    <button type="button" onClick={() => resolveTicket(tk.id)} className="px-2.5 py-1 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer">
                      Resolve
                    </button>
                  ) : (
                    <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">RESOLVED</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
