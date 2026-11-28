import React, { useEffect, useState, useCallback } from 'react';
import { Hammer, HardHat, Award } from 'lucide-react';
import { apiFetch, formatINR, formatINRDecimal } from '../services/siddhiApi';

interface WagesContractorsModuleProps {
  globalQuery: string;
}

export const WagesContractorsModule: React.FC<WagesContractorsModuleProps> = ({ globalQuery }) => {
  const [tab, setTab] = useState<'production' | 'activities' | 'contractors'>('production');
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [masters, setMasters] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [prodForm, setProdForm] = useState({
    employeeId: '',
    activityId: '',
    workDate: today,
    shiftId: '',
    machineCode: 'LM-204',
    producedQty: '24',
    rejectedQty: '1',
    isTeamProduction: false,
    shareWeightPercent: '100',
  });
  const [actForm, setActForm] = useState({
    code: '',
    name: '',
    departmentId: '',
    unitName: 'Bales',
    ratePerUnit: '26',
    minDailyWageGuarantee: '485',
    dailyTargetQty: '20',
    incentivePerExcessUnit: '12',
  });
  const [conForm, setConForm] = useState({
    code: '',
    name: '',
    contactPerson: '',
    phone: '',
    licenceNumber: '',
    licenceExpiryDate: '2027-03-31',
    permittedWorkerCount: '30',
    serviceChargePercent: '10',
  });
  const [woForm, setWoForm] = useState({
    contractorId: '',
    workOrderNo: '',
    departmentId: '',
    fromDate: today,
    toDate: '2027-03-31',
    approvedManpower: '15',
    dailyRate: '485',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cw, empRes, mast] = await Promise.all([apiFetch('/contractors-wages'), apiFetch('/employees'), apiFetch('/masters')]);
      setData(cw);
      setEmployees(empRes.employees || []);
      setMasters(mast);
      if (empRes.employees?.[0] && !prodForm.employeeId) {
        setProdForm((p) => ({
          ...p,
          employeeId: String(empRes.employees[0].id),
          activityId: String(cw.activities?.[0]?.id || ''),
          shiftId: String(mast.shifts?.[0]?.id || ''),
        }));
        setActForm((p) => ({ ...p, departmentId: String(mast.departments?.[0]?.id || '') }));
        setWoForm((p) => ({
          ...p,
          contractorId: String(cw.contractors?.[0]?.id || ''),
          departmentId: String(mast.departments?.[0]?.id || ''),
        }));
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

  const handleAddProduction = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/production/entries', { method: 'POST', body: JSON.stringify(prodForm) });
      notify('ok', 'Piece-rate production recorded with automatic minimum-wage floor and incentive computation.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/masters/production-activities', { method: 'POST', body: JSON.stringify(actForm) });
      notify('ok', `Production activity ${actForm.name} added.`);
      setActForm((p) => ({ ...p, code: '', name: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/contractors', { method: 'POST', body: JSON.stringify(conForm) });
      notify('ok', `Contractor ${conForm.name} registered.`);
      setConForm((p) => ({ ...p, code: '', name: '', contactPerson: '', phone: '', licenceNumber: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleAddWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/contractors/work-orders', { method: 'POST', body: JSON.stringify(woForm) });
      notify('ok', `Work Order ${woForm.workOrderNo} issued.`);
      setWoForm((p) => ({ ...p, workOrderNo: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const q = globalQuery.trim().toLowerCase();

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading piece-rate wages &amp; contractor compliance...</div>;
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
          { id: 'production', label: `Piece-Rate Production (${data?.productionEntries?.length || 0})`, icon: Hammer },
          { id: 'activities', label: `Rate Cards & Targets (${data?.activities?.length || 0})`, icon: Award },
          { id: 'contractors', label: `Contractors & CLRA (${data?.contractors?.length || 0})`, icon: HardHat },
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

      {/* TAB 1: PRODUCTION ENTRIES */}
      {tab === 'production' && (
        <div className="space-y-4">
          <form onSubmit={handleAddProduction} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs items-end">
            <label className="space-y-1">
              <span className="text-slate-500">Worker</span>
              <select value={prodForm.employeeId} onChange={(e) => setProdForm({ ...prodForm, employeeId: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Jute Mill Activity</span>
              <select value={prodForm.activityId} onChange={(e) => setProdForm({ ...prodForm, activityId: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {(data?.activities || []).map((a: any) => <option key={a.id} value={a.id}>{a.name} (₹{Number(a.ratePerUnit)}/{a.unitName})</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Date</span>
              <input type="date" value={prodForm.workDate} onChange={(e) => setProdForm({ ...prodForm, workDate: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Machine Code</span>
              <input value={prodForm.machineCode} onChange={(e) => setProdForm({ ...prodForm, machineCode: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Produced Qty</span>
              <input type="number" step="0.5" value={prodForm.producedQty} onChange={(e) => setProdForm({ ...prodForm, producedQty: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Rejected Qty</span>
              <input type="number" step="0.5" value={prodForm.rejectedQty} onChange={(e) => setProdForm({ ...prodForm, rejectedQty: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer">
              Record Output
            </button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Doc / Date</th>
                    <th className="px-4 py-3 font-medium">Worker &amp; Machine</th>
                    <th className="px-4 py-3 font-medium">Activity</th>
                    <th className="px-4 py-3 font-medium text-right">Accepted / Rej</th>
                    <th className="px-4 py-3 font-medium text-right">Piece Wage</th>
                    <th className="px-4 py-3 font-medium text-right">Min Floor Top-Up</th>
                    <th className="px-4 py-3 font-medium text-right">Incentive</th>
                    <th className="px-4 py-3 font-medium text-right">Total Day Wage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(data?.productionEntries || [])
                    .filter((p: any) => !q || p.employeeName.toLowerCase().includes(q) || p.activityName.toLowerCase().includes(q))
                    .map((p: any) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono">{p.documentNo} · {p.workDate}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold">{p.employeeCode} · {p.employeeName}</div>
                          <div className="text-[11px] font-mono text-slate-500">Machine {p.machineCode || '-'}</div>
                        </td>
                        <td className="px-4 py-2.5">{p.activityName}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {p.acceptedQty} / <span className="text-rose-600 dark:text-rose-400">{p.rejectedQty}</span> {p.unitName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINRDecimal(p.pieceWageAmount)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {Number(p.minWageAdjustment) > 0 ? `+${formatINRDecimal(p.minWageAdjustment)}` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                          {Number(p.incentiveAmount) > 0 ? `+${formatINRDecimal(p.incentiveAmount)}` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">
                          {formatINRDecimal(p.totalDayWage)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RATE CARDS & TARGETS */}
      {tab === 'activities' && (
        <div className="space-y-4">
          <form onSubmit={handleAddActivity} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
            <input required placeholder="Code" value={actForm.code} onChange={(e) => setActForm({ ...actForm, code: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <input required placeholder="Activity Name" value={actForm.name} onChange={(e) => setActForm({ ...actForm, name: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2" />
            <select value={actForm.departmentId} onChange={(e) => setActForm({ ...actForm, departmentId: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {(masters?.departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input placeholder="Unit" value={actForm.unitName} onChange={(e) => setActForm({ ...actForm, unitName: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <input type="number" placeholder="Rate/Unit" value={actForm.ratePerUnit} onChange={(e) => setActForm({ ...actForm, ratePerUnit: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="number" placeholder="Min Floor" value={actForm.minDailyWageGuarantee} onChange={(e) => setActForm({ ...actForm, minDailyWageGuarantee: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Add Rate</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Code &amp; Activity</th>
                  <th className="px-4 py-3 font-medium">Department</th>
                  <th className="px-4 py-3 font-medium text-right">Piece Rate</th>
                  <th className="px-4 py-3 font-medium text-right">WB Min Wage Floor</th>
                  <th className="px-4 py-3 font-medium text-right">Daily Target</th>
                  <th className="px-4 py-3 font-medium text-right">Excess Incentive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.activities || []).map((a: any) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-semibold">{a.code} · {a.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{a.departmentName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatINRDecimal(a.ratePerUnit)} / {a.unitName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{formatINRDecimal(a.minDailyWageGuarantee)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{a.dailyTargetQty} {a.unitName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">+{formatINRDecimal(a.incentivePerExcessUnit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CONTRACTORS & WORK ORDERS */}
      {tab === 'contractors' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Registered Labour Contractors (CLRA Compliance)</h3>
            <form onSubmit={handleAddContractor} className="grid grid-cols-2 gap-2 text-xs">
              <input required placeholder="Code (e.g. CON-03)" value={conForm.code} onChange={(e) => setConForm({ ...conForm, code: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required placeholder="Contractor Firm Name" value={conForm.name} onChange={(e) => setConForm({ ...conForm, name: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input placeholder="CLRA Licence No" value={conForm.licenceNumber} onChange={(e) => setConForm({ ...conForm, licenceNumber: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <input type="date" value={conForm.licenceExpiryDate} onChange={(e) => setConForm({ ...conForm, licenceExpiryDate: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <button type="submit" className="col-span-2 px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Register Contractor</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(data?.contractors || []).map((c: any) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{c.code} · {c.name}</div>
                    <div className="text-slate-500 font-mono text-[11px]">
                      Licence {c.licenceNumber || '-'} · Exp {c.licenceExpiryDate || '-'}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold">{c.activeWorkers}/{c.permittedWorkerCount} workers</div>
                    <div className="text-emerald-700 dark:text-emerald-400">Compliance {c.complianceScore}%</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Active Contractor Work Orders</h3>
            <form onSubmit={handleAddWorkOrder} className="grid grid-cols-2 gap-2 text-xs">
              <select value={woForm.contractorId} onChange={(e) => setWoForm({ ...woForm, contractorId: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {(data?.contractors || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input required placeholder="WO No (e.g. WO-2026-09)" value={woForm.workOrderNo} onChange={(e) => setWoForm({ ...woForm, workOrderNo: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <input type="number" placeholder="Approved Manpower" value={woForm.approvedManpower} onChange={(e) => setWoForm({ ...woForm, approvedManpower: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <input type="number" placeholder="Daily Rate (INR)" value={woForm.dailyRate} onChange={(e) => setWoForm({ ...woForm, dailyRate: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <button type="submit" className="col-span-2 px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Issue Work Order</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(data?.workOrders || []).map((w: any) => (
                <div key={w.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold font-mono">{w.workOrderNo}</div>
                    <div className="text-slate-500">{w.contractorName} · {w.departmentName}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div>{w.approvedManpower} heads · {formatINR(w.dailyRate)}/day</div>
                    <div className="text-[11px] text-slate-400">{w.fromDate} → {w.toDate}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
