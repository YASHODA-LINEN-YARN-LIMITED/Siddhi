import React, { useEffect, useState, useCallback } from 'react';
import { Plus, UserCheck, CheckSquare, Square, Building2, Users, Briefcase, Calculator } from 'lucide-react';
import { apiFetch, formatINR } from '../services/siddhiApi';
import { SalaryBreakupEditor, SalaryStructureRow, StatutoryConfig } from '../components/SalaryBreakupEditor';

interface MastersEmployeesModuleProps {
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

export const MastersEmployeesModule: React.FC<MastersEmployeesModuleProps> = ({ globalQuery }) => {
  const [tab, setTab] = useState<'employees' | 'masters' | 'recruitment' | 'onboarding'>('employees');
  const [masters, setMasters] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [salaryMap, setSalaryMap] = useState<Map<number, SalaryStructureRow>>(new Map());
  const [statutoryConfig, setStatutoryConfig] = useState<StatutoryConfig>(DEFAULT_STATUTORY_CONFIG);
  const [editingSalary, setEditingSalary] = useState<SalaryStructureRow | null>(null);
  const [recruitment, setRecruitment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Employee form state
  const [showEmpForm, setShowEmpForm] = useState(false);
  const [empForm, setEmpForm] = useState({
    employeeCode: '',
    ticketNo: '',
    cardNo: '',
    firstName: '',
    lastName: '',
    mobileNo: '',
    departmentId: '',
    designationId: '',
    categoryId: '',
    wageBasis: 'DAILY',
    payCycle: 'MONTHLY',
    dailyWageRate: '560',
    monthlyGrossSalary: '14560',
    basicPay: '7280',
    daAllowance: '2912',
    hraAllowance: '2184',
    conveyanceAllowance: '728',
    medicalAllowance: '728',
    specialAllowance: '728',
    uanNumber: '',
    esicNumber: '',
    bankName: 'State Bank of India',
    bankAccountMasked: '',
    ifscCode: 'SBIN0001234',
  });

  // Quick Master creation states
  const [deptForm, setDeptForm] = useState({ code: '', name: '', sanctionedStrength: '40', description: '' });
  const [shiftForm, setShiftForm] = useState({ code: '', name: '', startTime: '06:00', endTime: '14:00', crossMidnight: false, shiftAllowance: '0' });
  const [holidayForm, setHolidayForm] = useState({ holidayDate: '', name: '', holidayType: 'FESTIVAL' });
  const [reqForm, setReqForm] = useState({ departmentId: '', designationId: '', categoryId: '', requiredCount: '2', requiredDate: '', budgetMonthly: '16500', reason: '' });
  const [candForm, setCandForm] = useState({ requisitionId: '', fullName: '', mobile: '', qualification: 'ITI / Mill Trade', experienceYears: '3', skillSummary: '', proposedDailyOrMonthlyWage: '580' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [m, e, r, sRes] = await Promise.all([
        apiFetch('/masters'),
        apiFetch('/employees'),
        apiFetch('/recruitment'),
        apiFetch('/salary-structures'),
      ]);
      setMasters(m);
      setEmployees(e.employees || []);
      setRecruitment(r);
      const map = new Map<number, SalaryStructureRow>();
      for (const row of (sRes.structures || []) as SalaryStructureRow[]) {
        map.set(row.employeeId, row);
      }
      setSalaryMap(map);
      if (sRes.statutoryConfig) setStatutoryConfig(sRes.statutoryConfig);
      if (m.departments?.[0] && !empForm.departmentId) {
        setEmpForm((prev) => ({
          ...prev,
          departmentId: String(m.departments[0].id),
          designationId: String(m.designations?.[0]?.id || ''),
          categoryId: String(m.categories?.[0]?.id || ''),
        }));
        setReqForm((prev) => ({
          ...prev,
          departmentId: String(m.departments[0].id),
          designationId: String(m.designations?.[0]?.id || ''),
          categoryId: String(m.categories?.[0]?.id || ''),
        }));
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/employees', { method: 'POST', body: JSON.stringify(empForm) });
      notify('ok', `Employee ${empForm.employeeCode} created with auto leave credits and onboarding checklist.`);
      setShowEmpForm(false);
      setEmpForm((prev) => ({ ...prev, employeeCode: '', ticketNo: '', cardNo: '', firstName: '', lastName: '', mobileNo: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/masters/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      notify('ok', `Department ${deptForm.name} added.`);
      setDeptForm({ code: '', name: '', sanctionedStrength: '40', description: '' });
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/masters/shifts', { method: 'POST', body: JSON.stringify(shiftForm) });
      notify('ok', `Shift ${shiftForm.code} added.`);
      setShiftForm({ code: '', name: '', startTime: '06:00', endTime: '14:00', crossMidnight: false, shiftAllowance: '0' });
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/masters/holidays', { method: 'POST', body: JSON.stringify(holidayForm) });
      notify('ok', `Holiday ${holidayForm.name} added.`);
      setHolidayForm({ holidayDate: '', name: '', holidayType: 'FESTIVAL' });
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateReq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/recruitment/requisitions', { method: 'POST', body: JSON.stringify(reqForm) });
      notify('ok', 'Manpower requisition created.');
      setReqForm((prev) => ({ ...prev, reason: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleCreateCand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/recruitment/candidates', { method: 'POST', body: JSON.stringify(candForm) });
      notify('ok', `Candidate ${candForm.fullName} added to pipeline.`);
      setCandForm((prev) => ({ ...prev, fullName: '', mobile: '', skillSummary: '' }));
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleConvertCandidate = async (id: number, name: string) => {
    try {
      const res = await apiFetch(`/recruitment/candidates/${id}/convert`, { method: 'POST', body: JSON.stringify({}) });
      notify('ok', `Converted ${name} to Employee ${res.employee.employeeCode} (${res.employee.ticketNo}).`);
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const handleToggleOnboarding = async (id: number) => {
    try {
      await apiFetch(`/onboarding/${id}/toggle`, { method: 'PUT' });
      await loadAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  };

  const q = globalQuery.trim().toLowerCase();
  const filteredEmployees = employees.filter(
    (e) =>
      !q ||
      e.displayName?.toLowerCase().includes(q) ||
      e.employeeCode?.toLowerCase().includes(q) ||
      e.ticketNo?.toLowerCase().includes(q) ||
      e.departmentName?.toLowerCase().includes(q)
  );

  if (loading && !masters) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading workforce &amp; organisation masters...</div>;
  }

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap gap-1.5 text-xs font-medium">
          {[
            { id: 'employees', label: `Employees (${employees.length})`, icon: Users },
            { id: 'masters', label: 'Org Masters & Holidays', icon: Building2 },
            { id: 'recruitment', label: `Hiring & Manpower (${recruitment?.candidates?.length || 0})`, icon: Briefcase },
            { id: 'onboarding', label: `Onboarding Checklists (${recruitment?.onboardingTasks?.length || 0})`, icon: CheckSquare },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as any)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md cursor-pointer transition-colors ${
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

        {tab === 'employees' && (
          <button
            type="button"
            onClick={() => setShowEmpForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showEmpForm ? 'Close Form' : 'New Employee'}
          </button>
        )}
      </div>

      {/* TAB 1: EMPLOYEE DIRECTORY */}
      {tab === 'employees' && (
        <div className="space-y-4">
          {showEmpForm && (
            <form
              onSubmit={handleCreateEmployee}
              className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5 text-xs"
            >
              <div className="text-sm font-semibold pb-2 border-b border-slate-100 dark:border-slate-800">
                Enrol New Mill Employee (Full Salary Breakup, Bank RTGS Details &amp; Auto Leave Ledger)
              </div>

              {/* Section 1: Identity & Placement */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  1. Employee Identity &amp; Department
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Employee Code *</span>
                    <input required placeholder="e.g. MILL-012" value={empForm.employeeCode} onChange={(e) => setEmpForm({ ...empForm, employeeCode: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Ticket No *</span>
                    <input required placeholder="e.g. TKT-1012" value={empForm.ticketNo} onChange={(e) => setEmpForm({ ...empForm, ticketNo: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Biometric Card No</span>
                    <input placeholder="e.g. 105" value={empForm.cardNo} onChange={(e) => setEmpForm({ ...empForm, cardNo: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Mobile Number</span>
                    <input placeholder="+91 98300 00000" value={empForm.mobileNo} onChange={(e) => setEmpForm({ ...empForm, mobileNo: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">First Name *</span>
                    <input required placeholder="First Name" value={empForm.firstName} onChange={(e) => setEmpForm({ ...empForm, firstName: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Last Name</span>
                    <input placeholder="Last Name" value={empForm.lastName} onChange={(e) => setEmpForm({ ...empForm, lastName: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Department</span>
                    <select value={empForm.departmentId} onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      {(masters?.departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Designation</span>
                    <select value={empForm.designationId} onChange={(e) => setEmpForm({ ...empForm, designationId: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      {(masters?.designations || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Worker Category</span>
                    <select value={empForm.categoryId} onChange={(e) => setEmpForm({ ...empForm, categoryId: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      {(masters?.categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Wage Basis</span>
                    <select value={empForm.wageBasis} onChange={(e) => setEmpForm({ ...empForm, wageBasis: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      <option value="MONTHLY">MONTHLY SALARY</option>
                      <option value="DAILY">DAILY WAGE</option>
                      <option value="PIECE_RATE">PIECE RATE</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Pay Cycle</span>
                    <select value={empForm.payCycle} onChange={(e) => setEmpForm({ ...empForm, payCycle: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      <option value="MONTHLY">MONTHLY</option>
                      <option value="FORTNIGHTLY">FORTNIGHTLY</option>
                      <option value="WEEKLY">WEEKLY</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Daily Wage Rate (₹/day)</span>
                    <input type="number" value={empForm.dailyWageRate} onChange={(e) => setEmpForm({ ...empForm, dailyWageRate: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                </div>
              </div>

              {/* Section 2: Full Monthly Salary & All Breakups */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#C82333] dark:text-[#F45B4B] mb-2.5">
                  2. Monthly Salary &amp; All Component Breakups (INR)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Full Monthly Gross (₹)</span>
                    <input
                      type="number"
                      value={empForm.monthlyGrossSalary}
                      onChange={(e) => {
                        const gross = Number(e.target.value) || 0;
                        const b = Math.round(gross * 0.5);
                        const da = Math.round(gross * 0.2);
                        const hra = Math.round(gross * 0.15);
                        const conv = Math.round(gross * 0.05);
                        const med = Math.round(gross * 0.05);
                        const spec = Math.max(0, Math.round(gross - (b + da + hra + conv + med)));
                        setEmpForm({
                          ...empForm,
                          monthlyGrossSalary: e.target.value,
                          dailyWageRate: String(Math.round(gross / 26)),
                          basicPay: String(b),
                          daAllowance: String(da),
                          hraAllowance: String(hra),
                          conveyanceAllowance: String(conv),
                          medicalAllowance: String(med),
                          specialAllowance: String(spec),
                        });
                      }}
                      className="w-full px-2.5 py-2 rounded-md border border-[#C82333]/50 bg-rose-50/40 dark:bg-[#0D070C] font-mono font-bold"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Basic Pay (₹)</span>
                    <input type="number" value={empForm.basicPay} onChange={(e) => setEmpForm({ ...empForm, basicPay: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">DA (₹)</span>
                    <input type="number" value={empForm.daAllowance} onChange={(e) => setEmpForm({ ...empForm, daAllowance: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">HRA (₹)</span>
                    <input type="number" value={empForm.hraAllowance} onChange={(e) => setEmpForm({ ...empForm, hraAllowance: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Conveyance (₹)</span>
                    <input type="number" value={empForm.conveyanceAllowance} onChange={(e) => setEmpForm({ ...empForm, conveyanceAllowance: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Medical (₹)</span>
                    <input type="number" value={empForm.medicalAllowance} onChange={(e) => setEmpForm({ ...empForm, medicalAllowance: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Special Allow. (₹)</span>
                    <input type="number" value={empForm.specialAllowance} onChange={(e) => setEmpForm({ ...empForm, specialAllowance: e.target.value })} className="w-full px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                </div>
              </div>

              {/* Section 3: Bank RTGS/NEFT & Statutory Numbers */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  3. Bank Account (for RTGS / NEFT Salary Transfer) &amp; Statutory IDs
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Bank Name</span>
                    <input placeholder="State Bank of India" value={empForm.bankName} onChange={(e) => setEmpForm({ ...empForm, bankName: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Bank Account No</span>
                    <input placeholder="Account Number" value={empForm.bankAccountMasked} onChange={(e) => setEmpForm({ ...empForm, bankAccountMasked: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">IFSC Code</span>
                    <input placeholder="SBIN0001234" value={empForm.ifscCode} onChange={(e) => setEmpForm({ ...empForm, ifscCode: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">UAN Number (EPF)</span>
                    <input placeholder="12-digit UAN" value={empForm.uanNumber} onChange={(e) => setEmpForm({ ...empForm, uanNumber: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">ESIC IP Number</span>
                    <input placeholder="ESIC IP No" value={empForm.esicNumber} onChange={(e) => setEmpForm({ ...empForm, esicNumber: e.target.value })} className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
                  </label>
                  <button type="submit" className="px-4 py-2 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white font-semibold cursor-pointer">
                    Save Employee &amp; Salary
                  </button>
                </div>
              </div>
            </form>
          )}

          {editingSalary && (
            <SalaryBreakupEditor
              key={editingSalary.employeeId}
              structure={editingSalary}
              statutoryConfig={statutoryConfig}
              onSaved={async (message) => {
                setEditingSalary(null);
                notify('ok', message);
                await loadAll();
              }}
              onClose={() => setEditingSalary(null)}
            />
          )}

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Emp Code / Ticket</th>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Department &amp; Role</th>
                    <th className="px-4 py-3 font-medium">Category &amp; Basis</th>
                    <th className="px-4 py-3 font-medium text-right">Monthly Gross / Breakup</th>
                    <th className="px-4 py-3 font-medium">Statutory &amp; Card</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Salary Breakup</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEmployees.map((e) => {
                    const st = salaryMap.get(e.id);
                    return (
                      <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{e.employeeCode}</div>
                          <div className="text-[11px] text-slate-500">{e.ticketNo} · Card {e.cardNo || '-'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{e.displayName}</div>
                          <div className="text-[11px] text-slate-500">{e.mobileNo || e.email || '-'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{e.departmentName}</div>
                          <div className="text-[11px] text-slate-500">{e.designationName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{e.categoryName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {e.wageBasis} · {e.payCycle}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="font-semibold">
                            {formatINR(st?.monthlyGross ?? e.monthlyGrossSalary)}/mo
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {st ? `Basic ${formatINR(st.basicPay)} · DA ${formatINR(st.daAllowance)}` : `${formatINR(e.dailyWageRate)}/day`}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <div>UAN: {e.uanNumber || '-'}</div>
                          <div>ESI: {e.esicNumber || '-'}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] font-semibold">
                          <span className={e.employmentStatus === 'ACTIVE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                            {e.employmentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {st && (
                            <button
                              type="button"
                              onClick={() => setEditingSalary(st)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#C82333] hover:bg-[#A31927] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Calculator className="w-3 h-3" />
                              Salary Breakup
                            </button>
                          )}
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

      {/* TAB 2: ORGANISATION MASTERS */}
      {tab === 'masters' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Departments */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Mill Departments &amp; Sanctioned Strength</h3>
            <form onSubmit={handleCreateDept} className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <input required placeholder="Code" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required placeholder="Department Name" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2" />
              <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Add</button>
            </form>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                  <th className="py-2">Code</th>
                  <th className="py-2">Department</th>
                  <th className="py-2 text-right">Sanctioned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(masters?.departments || []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="py-2 font-mono font-semibold">{d.code}</td>
                    <td className="py-2">{d.name}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{d.sanctionedStrength}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Shifts */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Mill Shift Master (Including Cross-Midnight)</h3>
            <form onSubmit={handleCreateShift} className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <input required placeholder="Code" value={shiftForm.code} onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })} className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required placeholder="Shift Name" value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required type="time" value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <input required type="time" value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Add</button>
            </form>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                  <th className="py-2">Code</th>
                  <th className="py-2">Shift</th>
                  <th className="py-2">Hours</th>
                  <th className="py-2 text-right">Allowance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(masters?.shifts || []).map((sh: any) => (
                  <tr key={sh.id}>
                    <td className="py-2 font-mono font-semibold">{sh.code}</td>
                    <td className="py-2">{sh.name} {sh.crossMidnight ? '(Overnight)' : ''}</td>
                    <td className="py-2 font-mono tabular-nums">{sh.startTime} - {sh.endTime}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{formatINR(sh.shiftAllowance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Holidays */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Paid Mill Holidays Calendar (West Bengal)</h3>
            <form onSubmit={handleCreateHoliday} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input required type="date" value={holidayForm.holidayDate} onChange={(e) => setHolidayForm({ ...holidayForm, holidayDate: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <input required placeholder="Holiday Name" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 sm:col-span-2" />
              <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Add</button>
            </form>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                  <th className="py-2">Date</th>
                  <th className="py-2">Holiday</th>
                  <th className="py-2 text-right">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(masters?.holidays || []).map((h: any) => (
                  <tr key={h.id}>
                    <td className="py-2 font-mono">{h.holidayDate}</td>
                    <td className="py-2 font-medium">{h.name}</td>
                    <td className="py-2 text-right font-mono text-slate-500">{h.holidayType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Workstations & Cost Centers */}
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold">Shopfloor Workstations &amp; Cost Centers</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                  <th className="py-2">Machine Code</th>
                  <th className="py-2">Workstation</th>
                  <th className="py-2 text-right">Shift Capacity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(masters?.workstations || []).map((w: any) => (
                  <tr key={w.id}>
                    <td className="py-2 font-mono font-semibold">{w.machineCode}</td>
                    <td className="py-2">{w.workstationName}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{w.capacityPerShift} operators</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RECRUITMENT & MANPOWER PLANNING */}
      {tab === 'recruitment' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Manpower Requisitions</h3>
            <form onSubmit={handleCreateReq} className="grid grid-cols-2 gap-2 text-xs">
              <select value={reqForm.departmentId} onChange={(e) => setReqForm({ ...reqForm, departmentId: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {(masters?.departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={reqForm.designationId} onChange={(e) => setReqForm({ ...reqForm, designationId: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                {(masters?.designations || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input required placeholder="Reason (e.g. Shift C expansion)" value={reqForm.reason} onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 col-span-2" />
              <input type="number" placeholder="Count" value={reqForm.requiredCount} onChange={(e) => setReqForm({ ...reqForm, requiredCount: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono" />
              <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Raise Requisition</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(recruitment?.requisitions || []).map((r: any) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{r.documentNo} · {r.designationName}</div>
                    <div className="text-slate-500">{r.departmentName} — {r.reason}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-semibold">{r.filledCount}/{r.requiredCount} filled</div>
                    <div className="text-[11px] text-teal-700 dark:text-teal-400">{r.status}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold">Candidate Pipeline &amp; One-Click Employee Conversion</h3>
            <form onSubmit={handleCreateCand} className="grid grid-cols-2 gap-2 text-xs">
              <input required placeholder="Candidate Full Name" value={candForm.fullName} onChange={(e) => setCandForm({ ...candForm, fullName: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input required placeholder="Mobile" value={candForm.mobile} onChange={(e) => setCandForm({ ...candForm, mobile: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <input placeholder="Skills / Trade Test" value={candForm.skillSummary} onChange={(e) => setCandForm({ ...candForm, skillSummary: e.target.value })} className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900" />
              <button type="submit" className="px-3 py-1.5 rounded-md bg-teal-700 text-white font-semibold cursor-pointer">Add Candidate</button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {(recruitment?.candidates || []).map((c: any) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">{c.fullName} · {c.mobile}</div>
                    <div className="text-slate-500">
                      {c.skillSummary || c.qualification} · Wage {formatINR(c.proposedDailyOrMonthlyWage)} · Stage: {c.stage}
                    </div>
                  </div>
                  {c.convertedEmployeeId ? (
                    <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      CONVERTED (#{c.convertedEmployeeId})
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleConvertCandidate(c.id, c.fullName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Convert to Employee
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ONBOARDING CHECKLISTS */}
      {tab === 'onboarding' && (
        <div className="bg-white dark:bg-[#170E15] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-semibold mb-4">Pre-Joining &amp; Shopfloor Safety Onboarding Tasks</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {(recruitment?.onboardingTasks || []).map((task: any) => (
              <div key={task.id} className="py-3 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => handleToggleOnboarding(task.id)}
                  className="flex items-center gap-3 text-left cursor-pointer"
                >
                  {task.isCompleted ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <div>
                    <div className={`font-medium ${task.isCompleted ? 'line-through text-slate-400' : ''}`}>
                      {task.checklistName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {task.employeeLabel} · {task.category} · Owner: {task.responsibleRole}
                    </div>
                  </div>
                </button>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">Due {task.dueDate}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
