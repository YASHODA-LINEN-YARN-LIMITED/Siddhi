import React, { useEffect, useState, useCallback } from 'react';
import { Cpu, Lock, Check, X, Shield, Clock, CalendarDays, RefreshCw } from 'lucide-react';
import { apiFetch } from '../services/siddhiApi';

interface TimeOfficeModuleProps {
  globalQuery: string;
}

export const TimeOfficeModule: React.FC<TimeOfficeModuleProps> = ({ globalQuery }) => {
  const [tab, setTab] = useState<'attendance' | 'biometric' | 'roster' | 'gate' | 'regularisation'>('attendance');
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [masters, setMasters] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [punchForm, setPunchForm] = useState({ employeeId: '', deviceSerial: 'RSS202508123408', punchDate: today, punchTime: '06:02', direction: 'IN' });
  const [sheetUrl, setSheetUrl] = useState('');
  const [manualAtt, setManualAtt] = useState({ employeeId: '', workDate: today, shiftId: '', actualIn: '06:00', actualOut: '14:30', statusCode: 'P', remarks: '' });
  const [rosterForm, setRosterForm] = useState({ employeeId: '', dutyDate: today, shiftId: '', isBadliReplacement: false, replacedEmployeeId: '', remarks: '' });
  const [gateForm, setGateForm] = useState({ employeeId: '', visitorName: '', passCategory: 'OFFICIAL_DUTY', gateName: 'Main Mill Gate #1', passDate: today, outTime: '11:30', expectedReturnTime: '13:00', reason: '' });
  const [regForm, setRegForm] = useState({ employeeId: '', workDate: today, requestType: 'MISSING_PUNCH', requestedIn: '06:05', requestedOut: '14:05', requestedStatusCode: 'P', reason: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [to, empRes, mast] = await Promise.all([apiFetch('/time-office'), apiFetch('/employees'), apiFetch('/masters')]);
      setData(to);
      setEmployees(empRes.employees || []);
      setMasters(mast);
      if (empRes.employees?.[0] && !punchForm.employeeId) {
        const firstEmp = String(empRes.employees[0].id);
        const firstShift = String(mast.shifts?.[0]?.id || '');
        setPunchForm((p) => ({ ...p, employeeId: firstEmp }));
        setManualAtt((p) => ({ ...p, employeeId: firstEmp, shiftId: firstShift }));
        setRosterForm((p) => ({ ...p, employeeId: firstEmp, shiftId: firstShift }));
        setGateForm((p) => ({ ...p, employeeId: firstEmp }));
        setRegForm((p) => ({ ...p, employeeId: firstEmp }));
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

  const handleSimulatePunch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/biometric/simulate-punch', { method: 'POST', body: JSON.stringify(punchForm) });
      notify('ok', 'Biometric punch ingested and daily attendance recalculated.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleSyncSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/biometric/sync-google-sheet', { method: 'POST', body: JSON.stringify({ webAppUrl: sheetUrl }) });
      notify('ok', `Pulled ${res.synced} new punches (${res.totalRowsRead} sheet rows inspected).`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleManualAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/attendance/manual', { method: 'POST', body: JSON.stringify(manualAtt) });
      notify('ok', 'Attendance entry saved.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleLockAttendance = async (lock: boolean) => {
    try {
      const monthStart = `${today.slice(0, 7)}-01`;
      const res = await apiFetch('/attendance/lock', { method: 'POST', body: JSON.stringify({ fromDate: monthStart, toDate: today, lock }) });
      notify('ok', `${lock ? 'Locked' : 'Unlocked'} ${res.count} attendance rows for current period.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleAddRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/rosters', { method: 'POST', body: JSON.stringify(rosterForm) });
      notify('ok', 'Shift duty roster assigned.');
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleGatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/gate-passes', { method: 'POST', body: JSON.stringify(gateForm) });
      notify('ok', 'Gate pass issued.');
      setGateForm((g) => ({ ...g, reason: '', visitorName: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleSubmitReg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/attendance/regularisations', { method: 'POST', body: JSON.stringify(regForm) });
      notify('ok', 'Attendance regularisation submitted.');
      setRegForm((r) => ({ ...r, reason: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleDecideReg = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/attendance/regularisations/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) });
      notify('ok', `Regularisation ${decision.toLowerCase()}.`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const q = globalQuery.trim().toLowerCase();
  const webhookUrl = `${window.location.origin}/api/biometric/webhook`;

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading Time Office &amp; Biometric console...</div>;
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

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap gap-1.5 text-xs font-medium">
          {[
            { id: 'attendance', label: `Daily Attendance (${data?.attendance?.length || 0})`, icon: Clock },
            { id: 'biometric', label: `Biometric ADMS (${data?.devices?.length || 0})`, icon: Cpu },
            { id: 'roster', label: `Shift Roster & Badli (${data?.rosters?.length || 0})`, icon: CalendarDays },
            { id: 'gate', label: `Gate Passes (${data?.gatePasses?.length || 0})`, icon: Shield },
            { id: 'regularisation', label: `Regularisations (${data?.regularisations?.length || 0})`, icon: RefreshCw },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as any)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer ${
                  tab === item.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === 'attendance' && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleLockAttendance(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#170E15] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" /> Lock Period
            </button>
            <button
              type="button"
              onClick={() => handleLockAttendance(false)}
              className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Unlock
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: DAILY ATTENDANCE */}
      {tab === 'attendance' && (
        <div className="space-y-4">
          <form
            onSubmit={handleManualAttendance}
            className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs items-end"
          >
            <label className="space-y-1">
              <span className="text-slate-500">Employee</span>
              <select value={manualAtt.employeeId} onChange={(e) => setManualAtt({ ...manualAtt, employeeId: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Work Date</span>
              <input type="date" value={manualAtt.workDate} onChange={(e) => setManualAtt({ ...manualAtt, workDate: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Shift</span>
              <select value={manualAtt.shiftId} onChange={(e) => setManualAtt({ ...manualAtt, shiftId: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {(masters?.shifts || []).map((sh: any) => <option key={sh.id} value={sh.id}>{sh.code} ({sh.startTime}-{sh.endTime})</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Actual In</span>
              <input type="time" value={manualAtt.actualIn} onChange={(e) => setManualAtt({ ...manualAtt, actualIn: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Actual Out</span>
              <input type="time" value={manualAtt.actualOut} onChange={(e) => setManualAtt({ ...manualAtt, actualOut: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Status Code</span>
              <select value={manualAtt.statusCode} onChange={(e) => setManualAtt({ ...manualAtt, statusCode: e.target.value })} className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono">
                {['P', 'A', 'HD', 'WO', 'H', 'PL', 'CL', 'SL', 'LWP', 'OD', 'CO', 'MP', 'INJ'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer">
              Record Entry
            </button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Shift</th>
                    <th className="px-4 py-3 font-medium">In / Out</th>
                    <th className="px-4 py-3 font-medium text-right">Net Mins</th>
                    <th className="px-4 py-3 font-medium text-right">Late / OT</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Lock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(data?.attendance || [])
                    .filter((a: any) => !q || a.employeeName.toLowerCase().includes(q) || a.employeeCode.toLowerCase().includes(q))
                    .map((a: any) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono">{a.workDate}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold">{a.employeeName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{a.employeeCode} · {a.ticketNo}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          {a.shiftCode} {a.crossMidnight ? '(Overnight)' : ''}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">
                          {a.actualIn || '--:--'} → {a.actualOut || '--:--'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{a.netWorkingMinutes}m</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          <span className={a.lateMinutes > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-400'}>
                            {a.lateMinutes}m
                          </span>
                          {' / '}
                          <span className={a.eligibleOtMinutes > 0 ? 'text-teal-700 dark:text-teal-400 font-semibold' : 'text-slate-400'}>
                            {a.eligibleOtMinutes}m
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold">
                          <span className={a.statusCode === 'P' ? 'text-emerald-700 dark:text-emerald-400' : a.statusCode === 'MP' ? 'text-rose-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}>
                            {a.statusCode} ({a.payableDayFraction})
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                          {a.isLocked ? 'LOCKED' : 'OPEN'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BIOMETRIC ADMS & RAW PUNCHES */}
      {tab === 'biometric' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Live Punch Simulator */}
            <form onSubmit={handleSimulatePunch} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs">
              <div className="text-sm font-semibold">Live Biometric Terminal Punch Ingestion</div>
              <p className="text-slate-500">
                Direct ADMS Webhook Endpoint: <code className="text-teal-700 dark:text-teal-400 break-all">{webhookUrl}</code>
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <select value={punchForm.employeeId} onChange={(e) => setPunchForm({ ...punchForm, employeeId: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2">
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} (Card {e.cardNo || '-'}) · {e.displayName}</option>)}
                </select>
                <input type="date" value={punchForm.punchDate} onChange={(e) => setPunchForm({ ...punchForm, punchDate: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                <input type="time" value={punchForm.punchTime} onChange={(e) => setPunchForm({ ...punchForm, punchTime: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                <select value={punchForm.deviceSerial} onChange={(e) => setPunchForm({ ...punchForm, deviceSerial: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono">
                  {(data?.devices || []).map((d: any) => <option key={d.id} value={d.serialNumber}>{d.serialNumber} · {d.gateLocation}</option>)}
                </select>
                <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer">
                  Ingest Punch
                </button>
              </div>
            </form>

            {/* Google Sheets Bridge */}
            <form onSubmit={handleSyncSheet} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3 text-xs">
              <div className="text-sm font-semibold">Google Sheet Raw_Punches Bridge Sync</div>
              <p className="text-slate-500">
                Pull biometric rows formatted as <code className="font-mono">Card No. | Punch Date-Time | Device Sr. No.</code> directly into immutable punch logs with SHA-256 deduplication.
              </p>
              <input
                type="url"
                required
                placeholder="https://script.google.com/macros/s/.../exec"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
              />
              <button type="submit" className="px-4 py-2 rounded-md bg-slate-900 dark:bg-teal-700 text-white font-semibold cursor-pointer">
                Pull &amp; Reconcile Sheet Punches
              </button>
            </form>
          </div>

          {/* Registered Terminals & Raw Punches */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h3 className="text-sm font-semibold mb-3">Registered Biometric Terminals</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                    <th className="py-2">Device / Serial</th>
                    <th className="py-2">Gate Location</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(data?.devices || []).map((d: any) => (
                    <tr key={d.id}>
                      <td className="py-2.5">
                        <div className="font-semibold">{d.deviceName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{d.serialNumber} · {d.ipAddress || d.connectionType}</div>
                      </td>
                      <td className="py-2.5">{d.gateLocation}</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {d.deviceStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
              <h3 className="text-sm font-semibold mb-3">Immutable Raw Biometric Punches</h3>
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                      <th className="py-2">Employee / Card</th>
                      <th className="py-2">Timestamp</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {(data?.rawPunches || []).map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2">
                          <div className="font-medium">{p.employeeName}</div>
                          <div className="font-mono text-[11px] text-slate-500">Card {p.deviceUserCode} · {p.deviceSerial}</div>
                        </td>
                        <td className="py-2 font-mono tabular-nums text-[11px]">
                          {new Date(p.punchDateTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td className="py-2 text-right font-mono text-[11px] text-teal-700 dark:text-teal-400">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SHIFT ROSTER & BADLI REPLACEMENT */}
      {tab === 'roster' && (
        <div className="space-y-4">
          <form onSubmit={handleAddRoster} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs items-end">
            <select value={rosterForm.employeeId} onChange={(e) => setRosterForm({ ...rosterForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <input type="date" value={rosterForm.dutyDate} onChange={(e) => setRosterForm({ ...rosterForm, dutyDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <select value={rosterForm.shiftId} onChange={(e) => setRosterForm({ ...rosterForm, shiftId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {(masters?.shifts || []).map((sh: any) => <option key={sh.id} value={sh.id}>{sh.code} · {sh.name}</option>)}
            </select>
            <label className="inline-flex items-center gap-2 py-2 cursor-pointer">
              <input type="checkbox" checked={rosterForm.isBadliReplacement} onChange={(e) => setRosterForm({ ...rosterForm, isBadliReplacement: e.target.checked })} />
              <span>Badli Replacement</span>
            </label>
            <select disabled={!rosterForm.isBadliReplacement} value={rosterForm.replacedEmployeeId} onChange={(e) => setRosterForm({ ...rosterForm, replacedEmployeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 disabled:opacity-40">
              <option value="">Absent Worker (Optional)</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Assign Roster</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Duty Date</th>
                  <th className="px-4 py-3 font-medium">Assigned Employee</th>
                  <th className="px-4 py-3 font-medium">Shift</th>
                  <th className="px-4 py-3 font-medium">Deployment Type</th>
                  <th className="px-4 py-3 font-medium">Workstation / Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.rosters || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono">{r.dutyDate}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.employeeCode} · {r.employeeName}</td>
                    <td className="px-4 py-2.5 font-mono">{r.shiftCode} · {r.shiftName}</td>
                    <td className="px-4 py-2.5">
                      {r.isBadliReplacement ? `Badli replacing ${r.replacedEmployeeName || 'Absentee'}` : r.isWeeklyOff ? 'Weekly Off' : 'Regular Duty'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{r.workstationLabel || r.remarks || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: GATE PASSES */}
      {tab === 'gate' && (
        <div className="space-y-4">
          <form onSubmit={handleGatePass} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <select value={gateForm.employeeId} onChange={(e) => setGateForm({ ...gateForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="">Visitor (No Employee)</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <select value={gateForm.passCategory} onChange={(e) => setGateForm({ ...gateForm, passCategory: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              <option value="OFFICIAL_DUTY">Official Duty</option>
              <option value="PERSONAL_EXIT">Personal Exit</option>
              <option value="MEDICAL">Medical Gate Pass</option>
              <option value="VISITOR">Mill Visitor</option>
            </select>
            <input placeholder="Visitor Name (if visitor)" value={gateForm.visitorName} onChange={(e) => setGateForm({ ...gateForm, visitorName: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <input type="time" value={gateForm.outTime} onChange={(e) => setGateForm({ ...gateForm, outTime: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input required placeholder="Reason / Purpose" value={gateForm.reason} onChange={(e) => setGateForm({ ...gateForm, reason: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Issue Pass</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Pass No / Date</th>
                  <th className="px-4 py-3 font-medium">Holder</th>
                  <th className="px-4 py-3 font-medium">Category &amp; Gate</th>
                  <th className="px-4 py-3 font-medium">Out / Return</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.gatePasses || []).map((g: any) => (
                  <tr key={g.id}>
                    <td className="px-4 py-2.5 font-mono">{g.documentNo} · {g.passDate}</td>
                    <td className="px-4 py-2.5 font-semibold">{g.employeeName}</td>
                    <td className="px-4 py-2.5">{g.passCategory} · {g.gateName}</td>
                    <td className="px-4 py-2.5 font-mono">{g.outTime} → {g.expectedReturnTime || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-500">{g.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: REGULARISATIONS */}
      {tab === 'regularisation' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitReg} className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <select value={regForm.employeeId} onChange={(e) => setRegForm({ ...regForm, employeeId: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.displayName}</option>)}
            </select>
            <input type="date" value={regForm.workDate} onChange={(e) => setRegForm({ ...regForm, workDate: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="time" value={regForm.requestedIn} onChange={(e) => setRegForm({ ...regForm, requestedIn: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input type="time" value={regForm.requestedOut} onChange={(e) => setRegForm({ ...regForm, requestedOut: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
            <input required placeholder="Reason for missing punch" value={regForm.reason} onChange={(e) => setRegForm({ ...regForm, reason: e.target.value })} className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
            <button type="submit" className="px-3 py-2 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Submit Request</button>
          </form>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Doc No / Date</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Requested Timing</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(data?.regularisations || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono">{r.documentNo} · {r.workDate}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.employeeCode} · {r.employeeName}</td>
                    <td className="px-4 py-2.5 font-mono">{r.requestedIn || '-'} → {r.requestedOut || '-'} ({r.requestedStatusCode})</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.reason}</td>
                    <td className="px-4 py-2.5 text-right">
                      {r.status === 'PENDING' ? (
                        <div className="inline-flex gap-1.5">
                          <button type="button" onClick={() => handleDecideReg(r.id, 'APPROVED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer">
                            <Check className="w-3 h-3" /> Approve
                          </button>
                          <button type="button" onClick={() => handleDecideReg(r.id, 'REJECTED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-300 text-rose-700 dark:text-rose-400 font-semibold cursor-pointer">
                            <X className="w-3 h-3" /> Reject
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono font-semibold text-slate-500">{r.status}</span>
                      )}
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
