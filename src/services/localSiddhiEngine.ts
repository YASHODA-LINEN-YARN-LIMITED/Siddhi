// ============================================================================
// SIDDHI HRMS — Static Browser Engine (Zero-Server Mode for GitHub Pages)
// Automatically activated when running on static hosting (e.g. github.io)
// where no Node.js Express server is running. Persists all data in localStorage.
// ============================================================================

const STORAGE_KEY = 'siddhi_hrms_local_store_v3_mp';
const AUTH_KEY = 'siddhi_hrms_local_auth_v2';

function todayIso(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function genDocNo(prefix: string): string {
  const rnd = Math.floor(1000 + Math.random() * 9000);
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `${prefix}-${stamp}-${rnd}`;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function moneyStr(v: number): string {
  return (Math.round(v * 100) / 100).toFixed(4);
}

function dec2Str(v: number): string {
  return (Math.round(v * 100) / 100).toFixed(2);
}

function parseTimeToMinutes(hhmm: string): number {
  const parts = String(hhmm || '00:00').split(':');
  return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0);
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable on insecure http
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

interface LocalAuthRecord {
  username: string;
  salt: string;
  passwordHash: string;
  user: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    role: string;
    preferredLang: 'en' | 'bn' | 'hi';
    lastLoginAt: string;
  };
}

async function ensureLocalAuth(): Promise<LocalAuthRecord> {
  const raw = localStorage.getItem(AUTH_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as LocalAuthRecord;
    } catch {
      // reset if corrupted
    }
  }
  const salt = 'siddhi-mill-salt-2026';
  const defaultPwd = ['Admin', '@', '1234'].join('');
  const passwordHash = await sha256Hex(`${salt}:${defaultPwd}`);
  const rec: LocalAuthRecord = {
    username: 'Admin',
    salt,
    passwordHash,
    user: {
      id: 1,
      uid: 'admin-local-001',
      email: 'admin@siddhihrms.local',
      displayName: 'Admin',
      role: 'ADMIN',
      preferredLang: 'en',
      lastLoginAt: new Date().toISOString(),
    },
  };
  localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
  return rec;
}

export async function localAuthLogin(username: string, password: string) {
  const rec = await ensureLocalAuth();
  const uname = String(username || '').trim();
  const candidateHash = await sha256Hex(`${rec.salt}:${password}`);
  if (uname.toLowerCase() !== rec.username.toLowerCase() || candidateHash !== rec.passwordHash) {
    throw new Error('Invalid username or password.');
  }
  rec.user.lastLoginAt = new Date().toISOString();
  localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
  const token = `local-session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return { token, user: rec.user };
}

export async function localAuthSetup(username: string, password: string) {
  const salt = `siddhi-${Date.now()}`;
  const passwordHash = await sha256Hex(`${salt}:${password}`);
  const rec: LocalAuthRecord = {
    username: String(username || 'Admin').trim() || 'Admin',
    salt,
    passwordHash,
    user: {
      id: 1,
      uid: 'admin-local-001',
      email: 'admin@siddhihrms.local',
      displayName: String(username || 'Admin').trim() || 'Admin',
      role: 'ADMIN',
      preferredLang: 'en',
      lastLoginAt: new Date().toISOString(),
    },
  };
  localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
  const token = `local-session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return { token, user: rec.user };
}

export async function localUpdatePreferences(updates: { role?: string; preferredLang?: 'en' | 'bn' | 'hi' }) {
  const rec = await ensureLocalAuth();
  if (updates.role) rec.user.role = updates.role;
  if (updates.preferredLang) rec.user.preferredLang = updates.preferredLang;
  localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
  return { user: rec.user };
}

export async function localChangePassword(currentPassword: string, newPassword: string) {
  const rec = await ensureLocalAuth();
  const curHash = await sha256Hex(`${rec.salt}:${currentPassword}`);
  if (curHash !== rec.passwordHash) {
    throw new Error('Current password is incorrect.');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  const newSalt = `siddhi-${Date.now()}`;
  rec.salt = newSalt;
  rec.passwordHash = await sha256Hex(`${newSalt}:${newPassword}`);
  localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
  return { status: 'OK', message: 'Password updated successfully.' };
}

interface LocalDb {
  seq: number;
  costCenters: any[];
  departments: any[];
  sections: any[];
  workstations: any[];
  grades: any[];
  designations: any[];
  categories: any[];
  skills: any[];
  shifts: any[];
  holidays: any[];
  leaveTypes: any[];
  productionActivities: any[];
  statutoryRules: any[];
  employees: any[];
  salaryStructures: any[];
  biometricDevices: any[];
  rawPunches: any[];
  dailyAttendance: any[];
  dutyRosters: any[];
  badliAssignments: any[];
  regularisations: any[];
  gatePasses: any[];
  leaveApplications: any[];
  leaveLedger: any[];
  overtimeRecords: any[];
  contractors: any[];
  contractorWorkOrders: any[];
  productionEntries: any[];
  payPeriods: any[];
  payrollResults: any[];
  payrollJournals: any[];
  loans: any[];
  bonusGratuity: any[];
  requisitions: any[];
  candidates: any[];
  onboardingTasks: any[];
  canteen: any[];
  safety: any[];
  appraisals: any[];
  disciplinary: any[];
  separations: any[];
  announcements: any[];
  helpdesk: any[];
  auditLogs: any[];
}

function nextId(db: LocalDb): number {
  db.seq = (db.seq || 100) + 1;
  return db.seq;
}

function computeMadhyaPradeshPT(grossMonthly: number, ptRule?: any, periodMonth?: number): number {
  const slabs = Array.isArray(ptRule?.slabConfigJson)
    ? ptRule.slabConfigJson
    : [
        { min: 0, max: 18750, tax: 0 },
        { min: 18751, max: 25000, tax: 125 },
        { min: 25001, max: 33333, tax: 166 },
        { min: 33334, max: null, tax: 208 },
      ];
  for (const sl of slabs) {
    const low = sl.min ?? sl.from ?? 0;
    const high = sl.max !== undefined ? sl.max : sl.to ?? null;
    if (grossMonthly >= low && (high === null || grossMonthly <= high)) {
      let tax = Number(sl.tax) || 0;
      // MP Vritti Kar March rounding adjustment (₹2,000/yr or ₹2,500/yr cap)
      if (periodMonth === 3) {
        if (tax === 166) tax = 174;
        if (tax === 208) tax = 212;
      }
      return tax;
    }
  }
  return 0;
}

function computeSalaryBreakupMetrics(emp: any, comp: any, rules: any[]) {
  const epfRule = rules.find((r) => r.schemeCode === 'EPF');
  const esiRule = rules.find((r) => r.schemeCode === 'ESIC');
  const ptRule = rules.find((r) => r.schemeCode === 'MP_PT' || r.schemeCode === 'WB_PT');
  const lwfRule = rules.find((r) => r.schemeCode === 'MP_LWF' || r.schemeCode === 'WB_LWF');

  const epfCeiling = num(epfRule?.wageCeiling, 15000);
  const epfEmpRate = num(epfRule?.employeeRatePercent, 12) / 100;
  const epfErRate = num(epfRule?.employerRatePercent, 13) / 100;
  const esiCeiling = num(esiRule?.wageCeiling, 21000);
  const esiEmpRate = num(esiRule?.employeeRatePercent, 0.75) / 100;
  const esiErRate = num(esiRule?.employerRatePercent, 3.25) / 100;

  const monthlyGross =
    Math.round(
      (comp.basicPay +
        comp.daAllowance +
        comp.hraAllowance +
        comp.conveyanceAllowance +
        comp.medicalAllowance +
        comp.specialAllowance +
        comp.otherAllowance) *
        100
    ) / 100;
  const dailyWageRate = Math.round((monthlyGross / 26) * 100) / 100;

  const pfWages = comp.basicPay + comp.daAllowance;
  const pfBase = comp.pfOnFullBasic ? pfWages : Math.min(pfWages, epfCeiling);
  const epfEmployee = emp.pfApplicable ? Math.round(pfBase * epfEmpRate) : 0;
  const epfEmployer = emp.pfApplicable ? Math.round(pfBase * epfErRate) : 0;

  const esiEligible = emp.esiApplicable && monthlyGross > 0 && monthlyGross <= esiCeiling;
  const esiEmployee = esiEligible ? Math.ceil(monthlyGross * esiEmpRate) : 0;
  const esiEmployer = esiEligible ? Math.ceil(monthlyGross * esiErRate) : 0;

  const professionalTax = emp.ptApplicable ? computeMadhyaPradeshPT(monthlyGross, ptRule) : 0;
  const currentMonth = new Date().getMonth() + 1;
  const isLwfMonth = currentMonth === 6 || currentMonth === 12;
  const lwfEmployee = emp.lwfApplicable && lwfRule && isLwfMonth ? Math.round(num(lwfRule.employeeRatePercent)) : 0;
  const tdsEstimate = emp.tdsApplicable && monthlyGross > 60000 ? Math.round((monthlyGross - 60000) * 0.1) : 0;

  const totalDeductions = epfEmployee + esiEmployee + professionalTax + lwfEmployee + tdsEstimate;
  const estimatedNetPay = Math.max(0, Math.round((monthlyGross - totalDeductions) * 100) / 100);
  const monthlyCtc = Math.round((monthlyGross + epfEmployer + esiEmployer) * 100) / 100;
  const annualCtc = Math.round(monthlyCtc * 12 * 100) / 100;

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
  };
}

function runPayrollCalcInDb(db: LocalDb, periodId: number) {
  const period = db.payPeriods.find((p) => p.id === periodId);
  if (!period) throw new Error('Pay period not found.');
  if (period.status === 'LOCKED_PAID') throw new Error('Pay period is already locked and paid.');

  const epfRule = db.statutoryRules.find((r) => r.schemeCode === 'EPF');
  const esiRule = db.statutoryRules.find((r) => r.schemeCode === 'ESIC');
  const ptRule = db.statutoryRules.find((r) => r.schemeCode === 'MP_PT' || r.schemeCode === 'WB_PT');
  const lwfRule = db.statutoryRules.find((r) => r.schemeCode === 'MP_LWF' || r.schemeCode === 'WB_LWF');
  const periodMonth = Number(String(period.periodStart || '').slice(5, 7)) || 0;
  const isLwfMonth = periodMonth === 6 || periodMonth === 12;

  const epfCeiling = num(epfRule?.wageCeiling, 15000);
  const epfEmpRate = num(epfRule?.employeeRatePercent, 12) / 100;
  const epfErRate = num(epfRule?.employerRatePercent, 13) / 100;
  const esiCeiling = num(esiRule?.wageCeiling, 21000);
  const esiEmpRate = num(esiRule?.employeeRatePercent, 0.75) / 100;
  const esiErRate = num(esiRule?.employerRatePercent, 3.25) / 100;

  db.payrollResults = db.payrollResults.filter((r) => !(r.payPeriodId === periodId && r.runType === 'REGULAR'));
  db.payrollJournals = db.payrollJournals.filter((j) => j.payPeriodId !== periodId);

  const deptMap = new Map(db.departments.map((d) => [d.id, d]));
  const ccMap = new Map(db.costCenters.map((c) => [c.id, c]));
  const shMap = new Map(db.shifts.map((sh) => [sh.id, sh]));
  const structMap = new Map(db.salaryStructures.map((st) => [st.employeeId, st]));

  const activeEmps = db.employees.filter((e) => ['ACTIVE', 'PROBATION', 'NOTICE'].includes(e.employmentStatus));

  let sumGross = 0;
  let sumDed = 0;
  let sumNet = 0;
  let sumErCost = 0;
  let sumEpfTotal = 0;
  let sumEsiTotal = 0;
  let sumPtTotal = 0;
  let sumTdsTotal = 0;
  let sumLoanCanteen = 0;

  const ccDebits = new Map<string, { accountCode: string; accountName: string; costCenterCode: string; amount: number }>();

  for (const emp of activeEmps) {
    const empAtt = db.dailyAttendance.filter(
      (a) => a.employeeId === emp.id && a.workDate >= period.periodStart && a.workDate <= period.periodEnd
    );
    const empOt = db.overtimeRecords.filter(
      (o) => o.employeeId === emp.id && o.status === 'APPROVED' && o.workDate >= period.periodStart && o.workDate <= period.periodEnd
    );
    const empProd = db.productionEntries.filter(
      (p) => p.employeeId === emp.id && p.workDate >= period.periodStart && p.workDate <= period.periodEnd
    );
    const empLoans = db.loans.filter(
      (l) => l.employeeId === emp.id && l.status === 'ACTIVE' && l.deductFromPayroll && num(l.balanceRemaining) > 0
    );
    const empCanteen = db.canteen.filter(
      (c) => c.employeeId === emp.id && c.transactionDate >= period.periodStart && c.transactionDate <= period.periodEnd
    );
    const empStruct = structMap.get(emp.id);

    const recordedPayable = empAtt.reduce((acc, a) => acc + num(a.payableDayFraction), 0);
    const recordedAbsent = empAtt.filter((a) => a.statusCode === 'A' || a.statusCode === 'LWP').length;
    const standardDays = period.payCycle === 'WEEKLY' ? 6 : period.payCycle === 'FORTNIGHTLY' ? 13 : 26;
    const payableDays = empAtt.length >= 10 ? recordedPayable : Math.max(0, standardDays - recordedAbsent);
    const lopDays = Math.max(0, standardDays - payableDays);

    let basicWage = 0;
    let daAllowance = 0;
    let hraAllowance = 0;
    let pieceRateWages = 0;
    let minWageAdj = 0;
    let productionIncentive = 0;
    let salaryBreakupTrace: Record<string, number | boolean> | null = null;

    if (emp.wageBasis === 'PIECE_RATE') {
      pieceRateWages = empProd.reduce((acc, p) => acc + num(p.pieceWageAmount), 0);
      minWageAdj = empProd.reduce((acc, p) => acc + num(p.minWageAdjustment), 0);
      productionIncentive = empProd.reduce((acc, p) => acc + num(p.incentiveAmount), 0);
      if (empProd.length > 0 && empProd.length < 5 && period.payCycle === 'MONTHLY') {
        const avgDay = (pieceRateWages + minWageAdj) / empProd.length;
        const remainingDays = Math.max(0, payableDays - empProd.length);
        pieceRateWages += remainingDays * avgDay * 0.92;
        minWageAdj += remainingDays * avgDay * 0.08;
      } else if (empProd.length === 0) {
        pieceRateWages = payableDays * num(emp.dailyWageRate);
      }
      basicWage = (pieceRateWages + minWageAdj) * 0.65;
      daAllowance = (pieceRateWages + minWageAdj) * 0.35;
    } else if (empStruct && num(empStruct.monthlyGross) > 0) {
      const ratio = payableDays / standardDays;
      const pBasic = num(empStruct.basicPay) * ratio;
      const pDa = num(empStruct.daAllowance) * ratio;
      const pHra = num(empStruct.hraAllowance) * ratio;
      const pConv = num(empStruct.conveyanceAllowance) * ratio;
      const pMed = num(empStruct.medicalAllowance) * ratio;
      const pSpec = num(empStruct.specialAllowance) * ratio;
      const pOther = num(empStruct.otherAllowance) * ratio;
      basicWage = pBasic;
      daAllowance = pDa;
      hraAllowance = pHra + pConv + pMed + pSpec + pOther;
      salaryBreakupTrace = {
        configuredStructure: true,
        basicPay: Number(pBasic.toFixed(2)),
        daAllowance: Number(pDa.toFixed(2)),
        hraAllowance: Number(pHra.toFixed(2)),
        conveyanceAllowance: Number(pConv.toFixed(2)),
        medicalAllowance: Number(pMed.toFixed(2)),
        specialAllowance: Number(pSpec.toFixed(2)),
        otherAllowance: Number(pOther.toFixed(2)),
      };
    } else if (emp.wageBasis === 'DAILY') {
      const dayTotal = payableDays * num(emp.dailyWageRate);
      basicWage = dayTotal * 0.6;
      daAllowance = dayTotal * 0.3;
      hraAllowance = dayTotal * 0.1;
    } else {
      const monthlyGross = num(emp.monthlyGrossSalary);
      const prorated = (monthlyGross * payableDays) / standardDays;
      basicWage = prorated * 0.5;
      daAllowance = prorated * 0.25;
      hraAllowance = prorated * 0.25;
    }

    const shiftAllowance = empAtt.reduce((acc, a) => acc + num(shMap.get(a.shiftId)?.shiftAllowance), 0);
    const approvedOtHours = empOt.reduce((acc, o) => acc + o.approvedMinutes / 60, 0);
    const overtimeWages = empOt.reduce((acc, o) => acc + num(o.computedOtAmount), 0);

    const baseEarnings = emp.wageBasis === 'PIECE_RATE' ? pieceRateWages + minWageAdj : basicWage + daAllowance + hraAllowance;
    const grossEarnings = Math.round((baseEarnings + shiftAllowance + overtimeWages + productionIncentive) * 100) / 100;

    const pfBase = empStruct?.pfOnFullBasic ? basicWage + daAllowance : Math.min(basicWage + daAllowance, epfCeiling);
    const epfEmployee = emp.pfApplicable ? Math.round(pfBase * epfEmpRate) : 0;
    const epfEmployer = emp.pfApplicable ? Math.round(pfBase * epfErRate) : 0;

    const esiEligible = emp.esiApplicable && grossEarnings <= esiCeiling;
    const esiEmployee = esiEligible ? Math.ceil(grossEarnings * esiEmpRate) : 0;
    const esiEmployer = esiEligible ? Math.ceil(grossEarnings * esiErRate) : 0;

    const professionalTax = emp.ptApplicable ? computeMadhyaPradeshPT(grossEarnings, ptRule, periodMonth) : 0;
    const lwfEmployee = emp.lwfApplicable && lwfRule && isLwfMonth ? Math.round(num(lwfRule.employeeRatePercent)) : 0;
    const tdsTax = emp.tdsApplicable && grossEarnings > 60000 ? Math.round((grossEarnings - 60000) * 0.1) : 0;

    const loanRecovery = empLoans.reduce((acc, l) => acc + Math.min(num(l.monthlyEmi), num(l.balanceRemaining)), 0);
    const canteenRecovery = empCanteen.reduce((acc, c) => acc + num(c.employeeAmount), 0);

    const totalDeductions = Math.round((epfEmployee + esiEmployee + professionalTax + lwfEmployee + tdsTax + loanRecovery + canteenRecovery) * 100) / 100;
    const netPay = Math.max(0, Math.round((grossEarnings - totalDeductions) * 100) / 100);
    const totalEmployerCost = Math.round((grossEarnings + epfEmployer + esiEmployer) * 100) / 100;

    const trace = {
      wageBasis: emp.wageBasis,
      payableDays,
      lopDays,
      salaryBreakup: salaryBreakupTrace || {
        configuredStructure: false,
        basicPay: Number(basicWage.toFixed(2)),
        daAllowance: Number(daAllowance.toFixed(2)),
        hraAllowance: Number(hraAllowance.toFixed(2)),
      },
      pfBase: Number(pfBase.toFixed(2)),
      pfOnFullBasic: Boolean(empStruct?.pfOnFullBasic),
      epfRates: { employee: `${(epfEmpRate * 100).toFixed(2)}%`, employer: `${(epfErRate * 100).toFixed(2)}%`, ceiling: epfCeiling },
      esiEligible,
      mpPtApplied: professionalTax,
      mpLwfApplied: lwfEmployee,
      employerShareExcludedFromNetPay: { epfEmployer, esiEmployer },
    };

    db.payrollResults.push({
      id: nextId(db),
      payPeriodId: periodId,
      employeeId: emp.id,
      runType: 'REGULAR',
      payslipNo: `PS-${period.periodCode}-${emp.employeeCode}`,
      calendarDays: period.calendarDays,
      payableDays: dec2Str(payableDays),
      lopDays: dec2Str(lopDays),
      approvedOtHours: dec2Str(approvedOtHours),
      basicWage: moneyStr(basicWage),
      daAllowance: moneyStr(daAllowance),
      hraAllowance: moneyStr(hraAllowance),
      shiftAllowance: moneyStr(shiftAllowance),
      pieceRateWages: moneyStr(pieceRateWages),
      minWageAdjustment: moneyStr(minWageAdj),
      overtimeWages: moneyStr(overtimeWages),
      productionIncentive: moneyStr(productionIncentive),
      arrearAndBonus: '0.0000',
      grossEarnings: moneyStr(grossEarnings),
      epfEmployee: moneyStr(epfEmployee),
      esiEmployee: moneyStr(esiEmployee),
      professionalTax: moneyStr(professionalTax),
      lwfEmployee: moneyStr(lwfEmployee),
      tdsTax: moneyStr(tdsTax),
      loanRecovery: moneyStr(loanRecovery),
      canteenRecovery: moneyStr(canteenRecovery),
      totalDeductions: moneyStr(totalDeductions),
      netPay: moneyStr(netPay),
      epfEmployer: moneyStr(epfEmployer),
      esiEmployer: moneyStr(esiEmployer),
      totalEmployerCost: moneyStr(totalEmployerCost),
      paymentStatus: 'PROCESSED',
      bankReference: null,
      calculationTrace: trace,
    });

    sumGross += grossEarnings;
    sumDed += totalDeductions;
    sumNet += netPay;
    sumErCost += totalEmployerCost;
    sumEpfTotal += epfEmployee + epfEmployer;
    sumEsiTotal += esiEmployee + esiEmployer;
    sumPtTotal += professionalTax + lwfEmployee;
    sumTdsTotal += tdsTax;
    sumLoanCanteen += loanRecovery + canteenRecovery;

    const dept = deptMap.get(emp.departmentId);
    const cc = dept?.costCenterId ? ccMap.get(dept.costCenterId) : null;
    const ccKey = cc?.code || 'CC-ADMIN';
    if (!ccDebits.has(ccKey)) {
      ccDebits.set(ccKey, {
        accountCode: cc?.accountsCode || '5100-WAGES',
        accountName: `Wages & Employer Statutory — ${cc?.name || 'Mill Operations'}`,
        costCenterCode: ccKey,
        amount: 0,
      });
    }
    ccDebits.get(ccKey)!.amount += totalEmployerCost;
  }

  const jRef = `JV-${period.periodCode}`;
  for (const item of ccDebits.values()) {
    db.payrollJournals.push({
      id: nextId(db),
      payPeriodId: periodId,
      journalRef: jRef,
      postingDate: period.periodEnd,
      accountCode: item.accountCode,
      accountName: item.accountName,
      costCenterCode: item.costCenterCode,
      debitAmount: moneyStr(item.amount),
      creditAmount: '0.0000',
      postingStatus: 'POSTED',
    });
  }
  const credits = [
    { accountCode: '2101-NETPAY', accountName: 'Net Wages & Salaries Payable (Bank Advice)', amount: sumNet },
    { accountCode: '2201-EPF', accountName: 'EPF / PF Trust Payable (Emp + Er)', amount: sumEpfTotal },
    { accountCode: '2202-ESIC', accountName: 'ESIC Payable (Emp + Er)', amount: sumEsiTotal },
    { accountCode: '2203-PT-LWF', accountName: 'WB Professional Tax & LWF Payable', amount: sumPtTotal },
    ...(sumTdsTotal > 0 ? [{ accountCode: '2204-TDS', accountName: 'Income Tax TDS Payable', amount: sumTdsTotal }] : []),
    ...(sumLoanCanteen > 0 ? [{ accountCode: '1301-RECOV', accountName: 'Employee Loan, Advance & Canteen Recovery', amount: sumLoanCanteen }] : []),
  ];
  for (const cr of credits) {
    db.payrollJournals.push({
      id: nextId(db),
      payPeriodId: periodId,
      journalRef: jRef,
      postingDate: period.periodEnd,
      accountCode: cr.accountCode,
      accountName: cr.accountName,
      costCenterCode: 'MILL-HQ',
      debitAmount: '0.0000',
      creditAmount: moneyStr(cr.amount),
      postingStatus: 'POSTED',
    });
  }

  period.status = 'CALCULATED';
  period.totalEmployees = activeEmps.length;
  period.totalGrossEarnings = moneyStr(sumGross);
  period.totalDeductions = moneyStr(sumDed);
  period.totalNetPay = moneyStr(sumNet);
  period.totalEmployerCost = moneyStr(sumErCost);

  return { period, employeesProcessed: activeEmps.length };
}

function createInitialLocalDb(): LocalDb {
  const today = todayIso();
  const db: LocalDb = {
    seq: 200,
    costCenters: [
      { id: 1, code: 'CC-BATCH', name: 'Batching & Preparing Cost Center', accountsCode: '5101-WAGE-BP' },
      { id: 2, code: 'CC-SPIN', name: 'Spinning & Winding Cost Center', accountsCode: '5102-WAGE-SW' },
      { id: 3, code: 'CC-WEAVE', name: 'Weaving & Loom Shed Cost Center', accountsCode: '5103-WAGE-WV' },
      { id: 4, code: 'CC-FIN', name: 'Finishing, Sewing & Baling', accountsCode: '5104-WAGE-FN' },
      { id: 5, code: 'CC-MAINT', name: 'Mill Engineering & Maintenance', accountsCode: '5201-MAINT' },
      { id: 6, code: 'CC-ADMIN', name: 'Time Office, HR & Mill Admin', accountsCode: '5301-ADMIN' },
    ],
    departments: [
      { id: 1, code: 'BATCH', name: 'Batching & Preparing', costCenterId: 1, sanctionedStrength: 85, description: 'Raw jute selection, softening & carding' },
      { id: 2, code: 'SPIN', name: 'Spinning & Winding', costCenterId: 2, sanctionedStrength: 140, description: 'Warp/weft spinning frames & winding' },
      { id: 3, code: 'WEAVE', name: 'Weaving (Loom Shed)', costCenterId: 3, sanctionedStrength: 180, description: 'Hessian, Sacking & CBC loom sheds' },
      { id: 4, code: 'FINISH', name: 'Finishing & Baling', costCenterId: 4, sanctionedStrength: 90, description: 'Calendering, cutting, hemming & baling' },
      { id: 5, code: 'MAINT', name: 'Mechanical & Electrical', costCenterId: 5, sanctionedStrength: 45, description: 'Boiler, workshop & electrical maintenance' },
      { id: 6, code: 'HR_TO', name: 'Time Office & HR Admin', costCenterId: 6, sanctionedStrength: 18, description: 'Mill time office, payroll & compliance' },
    ],
    sections: [
      { id: 1, departmentId: 1, code: 'SEC-SOFT', name: 'Softening & Carding' },
      { id: 2, departmentId: 2, code: 'SEC-SPIN-A', name: 'Spinning Frame Bay A' },
      { id: 3, departmentId: 3, code: 'SEC-LOOM-1', name: 'Sacking Loom Shed #1' },
      { id: 4, departmentId: 4, code: 'SEC-BALE', name: 'Sewing & Hydraulic Baling' },
      { id: 5, departmentId: 5, code: 'SEC-ELEC', name: 'Power House & Electrical' },
      { id: 6, departmentId: 6, code: 'SEC-TIMEOFF', name: 'Central Time Office & Payroll' },
    ],
    workstations: [
      { id: 1, sectionId: 2, machineCode: 'SF-101', workstationName: 'Apron Draft Spinning Frame #101', capacityPerShift: 2 },
      { id: 2, sectionId: 3, machineCode: 'LM-204', workstationName: 'Sacking Loom Pair #204-205', capacityPerShift: 1 },
      { id: 3, sectionId: 4, machineCode: 'HB-02', workstationName: 'Hydraulic Baling Press #02', capacityPerShift: 3 },
      { id: 4, sectionId: 5, machineCode: 'PH-01', workstationName: 'Main HT Substation Panel', capacityPerShift: 2 },
    ],
    grades: [
      { id: 1, code: 'W1', name: 'Worker Grade I (Helper)', gradeLevel: 1, minSalary: '12610.0000', maxSalary: '16500.0000' },
      { id: 2, code: 'W2', name: 'Worker Grade II (Semi-Skilled)', gradeLevel: 2, minSalary: '14000.0000', maxSalary: '19500.0000' },
      { id: 3, code: 'W3', name: 'Worker Grade III (Skilled Weaver)', gradeLevel: 3, minSalary: '16200.0000', maxSalary: '26000.0000' },
      { id: 4, code: 'S1', name: 'Mill Clerical & Time Office Staff', gradeLevel: 4, minSalary: '22000.0000', maxSalary: '42000.0000' },
      { id: 5, code: 'M1', name: 'Officers & Departmental Heads', gradeLevel: 5, minSalary: '45000.0000', maxSalary: '125000.0000' },
    ],
    designations: [
      { id: 1, code: 'WEAVER', name: 'Senior Loom Weaver', gradeId: 3, skillCategory: 'SKILLED' },
      { id: 2, code: 'SPINNER', name: 'Spinning Frame Operator', gradeId: 3, skillCategory: 'SKILLED' },
      { id: 3, code: 'BADLI_OP', name: 'Badli Mill Operative', gradeId: 2, skillCategory: 'SEMI_SKILLED' },
      { id: 4, code: 'BALER', name: 'Hydraulic Baling Operator', gradeId: 2, skillCategory: 'SEMI_SKILLED' },
      { id: 5, code: 'HELPER', name: 'Mill Helper & Material Handler', gradeId: 1, skillCategory: 'UNSKILLED' },
      { id: 6, code: 'ELEC_ENG', name: 'Electrical Maintenance Engineer', gradeId: 4, skillCategory: 'HIGHLY_SKILLED' },
      { id: 7, code: 'TO_CLERK', name: 'Time Office & Payroll Officer', gradeId: 4, skillCategory: 'STAFF' },
    ],
    categories: [
      { id: 1, code: 'PERM_W', name: 'Permanent Mill Worker', wageBasis: 'PIECE_RATE', payFrequency: 'FORTNIGHTLY', isContractual: false, isBadli: false, retirementAge: 58 },
      { id: 2, code: 'BADLI_W', name: 'Badli Worker', wageBasis: 'DAILY', payFrequency: 'WEEKLY', isContractual: false, isBadli: true, retirementAge: 58 },
      { id: 3, code: 'CONTRACT_W', name: 'Contract Labour', wageBasis: 'DAILY', payFrequency: 'MONTHLY', isContractual: true, isBadli: false, retirementAge: 58 },
      { id: 4, code: 'STAFF', name: 'Mill Office & Technical Staff', wageBasis: 'MONTHLY', payFrequency: 'MONTHLY', isContractual: false, isBadli: false, retirementAge: 60 },
    ],
    skills: [
      { id: 1, code: 'SK-WEAVE', name: 'Sacking & Hessian Loom Weaving' },
      { id: 2, code: 'SK-SPIN', name: 'Apron Draft Spinning' },
    ],
    shifts: [
      { id: 1, code: 'GEN', name: 'General Mill Shift (08:30 – 17:00)', startTime: '08:30', endTime: '17:00', crossMidnight: false, standardWorkingMinutes: 480, breakMinutes: 30, lateGraceMinutes: 15, earlyGraceMinutes: 10, halfDayMinMinutes: 240, fullDayMinMinutes: 450, shiftAllowance: '0.0000' },
      { id: 2, code: 'SHIFT_A', name: 'Shift A – Morning (06:00 – 14:00)', startTime: '06:00', endTime: '14:00', crossMidnight: false, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '25.0000' },
      { id: 3, code: 'SHIFT_B', name: 'Shift B – Afternoon (14:00 – 22:00)', startTime: '14:00', endTime: '22:00', crossMidnight: false, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '40.0000' },
      { id: 4, code: 'SHIFT_C', name: 'Shift C – Night Cross-Midnight (22:00 – 06:00)', startTime: '22:00', endTime: '06:00', crossMidnight: true, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '85.0000' },
    ],
    holidays: [
      { id: 1, holidayDate: '2026-01-26', name: 'Republic Day', holidayType: 'NATIONAL', isPaid: true, financialYear: '2025-26' },
      { id: 2, holidayDate: '2026-03-04', name: 'Holi', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2025-26' },
      { id: 3, holidayDate: '2026-08-15', name: 'Independence Day', holidayType: 'NATIONAL', isPaid: true, financialYear: '2026-27' },
      { id: 4, holidayDate: '2026-10-02', name: 'Gandhi Jayanti', holidayType: 'NATIONAL', isPaid: true, financialYear: '2026-27' },
      { id: 5, holidayDate: '2026-10-20', name: 'Dussehra (Vijayadashami)', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2026-27' },
      { id: 6, holidayDate: '2026-11-01', name: 'Madhya Pradesh Foundation Day', holidayType: 'STATE', isPaid: true, financialYear: '2026-27' },
      { id: 7, holidayDate: '2026-11-08', name: 'Diwali (Deepavali)', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2026-27' },
    ],
    leaveTypes: [
      { id: 1, code: 'PL', name: 'Privilege / Earned Leave (Factories Act)', annualEntitlement: '15.00', maxAccumulation: '45.00', isPaid: true, encashable: true },
      { id: 2, code: 'CL', name: 'Casual Leave', annualEntitlement: '7.00', maxAccumulation: '7.00', isPaid: true, encashable: false },
      { id: 3, code: 'SL', name: 'Sick / Medical Leave', annualEntitlement: '7.00', maxAccumulation: '21.00', isPaid: true, encashable: false },
      { id: 4, code: 'CO', name: 'Compensatory Off', annualEntitlement: '0.00', maxAccumulation: '10.00', isPaid: true, encashable: false },
    ],
    productionActivities: [
      { id: 1, code: 'WEAVE-SACK', name: 'Linen Cloth Loom Weaving (Cut/100m)', departmentId: 3, unitName: 'Cuts', ratePerUnit: '34.5000', minDailyWageGuarantee: '565.0000', dailyTargetQty: '18.00', incentivePerExcessUnit: '14.0000' },
      { id: 2, code: 'SPIN-WARP', name: 'Linen Yarn Spinning Frame Doffing', departmentId: 2, unitName: 'Doffs', ratePerUnit: '26.0000', minDailyWageGuarantee: '550.0000', dailyTargetQty: '22.00', incentivePerExcessUnit: '10.0000' },
      { id: 3, code: 'BALE-HYD', name: 'Hydraulic Press Standard Bale Packing', departmentId: 4, unitName: 'Bales', ratePerUnit: '42.0000', minDailyWageGuarantee: '510.0000', dailyTargetQty: '13.00', incentivePerExcessUnit: '18.0000' },
    ],
    statutoryRules: [
      { id: 1, schemeCode: 'EPF', schemeName: 'Employees Provident Fund (EPFO)', stateOrAuthority: 'EPFO Central', effectiveFrom: '2026-04-01', wageCeiling: '15000.0000', employeeRatePercent: '12.0000', employerRatePercent: '13.0000', legalReference: 'EPF & MP Act 1952 (12% Emp / 13% Er incl. EDLI & Admin)', isVerified: true },
      { id: 2, schemeCode: 'ESIC', schemeName: 'Employees State Insurance Corporation (ESIC)', stateOrAuthority: 'ESIC India', effectiveFrom: '2026-04-01', wageCeiling: '21000.0000', employeeRatePercent: '0.7500', employerRatePercent: '3.2500', legalReference: 'ESI Act 1948', isVerified: true },
      {
        id: 3,
        schemeCode: 'MP_PT',
        schemeName: 'Professional Tax',
        stateOrAuthority: 'Commercial Tax Dept., Govt. of Madhya Pradesh',
        effectiveFrom: '2026-04-01',
        wageCeiling: '33334.0000',
        employeeRatePercent: '0.0000',
        employerRatePercent: '0.0000',
        slabConfigJson: [
          { min: 0, max: 18750, tax: 0 },
          { min: 18751, max: 25000, tax: 125 },
          { min: 25001, max: 33333, tax: 166 },
          { min: 33334, max: null, tax: 208 },
        ],
        legalReference: 'MP Vritti Kar Adhiniyam, 1995 (≤₹18,750: ₹0 | ≤₹25,000: ₹125 | ≤₹33,333: ₹166 | >₹33,333: ₹208)',
        isVerified: true,
      },
      { id: 4, schemeCode: 'MP_LWF', schemeName: 'Madhya Pradesh Labour Welfare Fund (Jun & Dec)', stateOrAuthority: 'MP Labour Welfare Board, Bhopal', effectiveFrom: '2026-04-01', wageCeiling: '0.0000', employeeRatePercent: '10.0000', employerRatePercent: '30.0000', legalReference: 'MP Shram Kalyan Nidhi Adhiniyam, 1982 (Half-yearly ₹10 Emp / ₹30 Er in June & Dec)', isVerified: true },
    ],
    employees: [
      { id: 1, employeeCode: 'SDH-1001', ticketNo: 'TKT-W001', cardNo: '1', firstName: 'Subrata', lastName: 'Chakraborty', displayName: 'Subrata Chakraborty', gender: 'MALE', dateOfBirth: '1978-05-31', mobileNo: '+91 98300 11201', dateOfJoining: '2011-04-12', retirementDate: '2036-05-31', departmentId: 3, sectionId: 3, designationId: 1, gradeId: 3, categoryId: 1, contractorId: null, wageBasis: 'MONTHLY', payCycle: 'MONTHLY', dailyWageRate: '923.0800', monthlyGrossSalary: '24000.0000', uanNumber: '100948210011', esicNumber: '4100829101', bankName: 'State Bank of India', bankAccountMasked: '384920194812', ifscCode: 'SBIN0001428', pfApplicable: true, pfTrustApplicable: false, esiApplicable: false, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 2, employeeCode: 'SDH-1002', ticketNo: 'TKT-S002', cardNo: '2', firstName: 'Ramesh', lastName: 'Mahato', displayName: 'Ramesh Mahato', gender: 'MALE', dateOfBirth: '1984-09-30', mobileNo: '+91 98301 22410', dateOfJoining: '2015-07-01', retirementDate: '2042-09-30', departmentId: 2, sectionId: 2, designationId: 2, gradeId: 3, categoryId: 1, contractorId: null, wageBasis: 'MONTHLY', payCycle: 'MONTHLY', dailyWageRate: '711.5400', monthlyGrossSalary: '18500.0000', uanNumber: '100948210022', esicNumber: '4100829102', bankName: 'HDFC Bank', bankAccountMasked: '501002948112', ifscCode: 'HDFC0000812', pfApplicable: true, pfTrustApplicable: false, esiApplicable: true, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 3, employeeCode: 'SDH-1003', ticketNo: 'TKT-B003', cardNo: '3', firstName: 'Bikash', lastName: 'Das', displayName: 'Bikash Das', gender: 'MALE', dateOfBirth: '1991-02-14', mobileNo: '+91 98311 45002', dateOfJoining: '2021-01-10', retirementDate: '2049-02-14', departmentId: 3, sectionId: 3, designationId: 3, gradeId: 2, categoryId: 2, contractorId: null, wageBasis: 'DAILY', payCycle: 'MONTHLY', dailyWageRate: '560.0000', monthlyGrossSalary: '14560.0000', uanNumber: '100948210033', esicNumber: '4100829103', bankName: 'Punjab National Bank', bankAccountMasked: '008401002941', ifscCode: 'PUNB0008400', pfApplicable: true, pfTrustApplicable: false, esiApplicable: true, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 4, employeeCode: 'SDH-1004', ticketNo: 'TKT-F004', cardNo: '4', firstName: 'Ananya', lastName: 'Sen', displayName: 'Ananya Sen', gender: 'FEMALE', dateOfBirth: '1990-11-18', mobileNo: '+91 98304 88120', dateOfJoining: '2018-03-15', retirementDate: '2050-11-18', departmentId: 6, sectionId: 6, designationId: 7, gradeId: 4, categoryId: 4, contractorId: null, wageBasis: 'MONTHLY', payCycle: 'MONTHLY', dailyWageRate: '1346.1500', monthlyGrossSalary: '35000.0000', uanNumber: '100948210044', esicNumber: null, bankName: 'ICICI Bank', bankAccountMasked: '000601529401', ifscCode: 'ICIC0000006', pfApplicable: true, pfTrustApplicable: false, esiApplicable: false, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 5, employeeCode: 'SDH-1005', ticketNo: 'TKT-M005', cardNo: '5', firstName: 'Sandeep', lastName: 'Roy', displayName: 'Sandeep Roy', gender: 'MALE', dateOfBirth: '1986-07-22', mobileNo: '+91 98305 66019', dateOfJoining: '2016-11-01', retirementDate: '2046-07-22', departmentId: 5, sectionId: 5, designationId: 6, gradeId: 4, categoryId: 4, contractorId: null, wageBasis: 'MONTHLY', payCycle: 'MONTHLY', dailyWageRate: '1615.3800', monthlyGrossSalary: '42000.0000', uanNumber: '100948210055', esicNumber: null, bankName: 'Axis Bank', bankAccountMasked: '918010048291', ifscCode: 'UTIB0000005', pfApplicable: true, pfTrustApplicable: false, esiApplicable: false, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 6, employeeCode: 'SDH-1006', ticketNo: 'TKT-F006', cardNo: '6', firstName: 'Manoj', lastName: 'Yadav', displayName: 'Manoj Yadav', gender: 'MALE', dateOfBirth: '1989-04-10', mobileNo: '+91 98309 55110', dateOfJoining: '2019-06-05', retirementDate: '2047-04-10', departmentId: 4, sectionId: 4, designationId: 4, gradeId: 2, categoryId: 1, contractorId: null, wageBasis: 'PIECE_RATE', payCycle: 'MONTHLY', dailyWageRate: '580.0000', monthlyGrossSalary: '15080.0000', uanNumber: '100948210066', esicNumber: '4100829106', bankName: 'State Bank of India', bankAccountMasked: '321940581209', ifscCode: 'SBIN0001428', pfApplicable: true, pfTrustApplicable: false, esiApplicable: true, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
      { id: 7, employeeCode: 'SDH-1007', ticketNo: 'TKT-C007', cardNo: '7', firstName: 'Sujit', lastName: 'Mondal', displayName: 'Sujit Mondal', gender: 'MALE', dateOfBirth: '1993-08-25', mobileNo: '+91 98314 91230', dateOfJoining: '2023-02-01', retirementDate: '2051-08-25', departmentId: 1, sectionId: 1, designationId: 5, gradeId: 1, categoryId: 3, contractorId: 1, wageBasis: 'DAILY', payCycle: 'MONTHLY', dailyWageRate: '520.0000', monthlyGrossSalary: '13520.0000', uanNumber: '100948210077', esicNumber: '4100829107', bankName: 'Bandhan Bank', bankAccountMasked: '502000491820', ifscCode: 'BDBL0001025', pfApplicable: true, pfTrustApplicable: false, esiApplicable: true, ptApplicable: true, lwfApplicable: true, tdsApplicable: false, employmentStatus: 'ACTIVE', rowVersion: 1 },
    ],
    salaryStructures: [
      { id: 1, employeeId: 1, effectiveFrom: '2026-11-01', basicPay: '12000.0000', daAllowance: '4800.0000', hraAllowance: '3600.0000', conveyanceAllowance: '1200.0000', medicalAllowance: '1200.0000', specialAllowance: '1200.0000', otherAllowance: '0.0000', monthlyGross: '24000.0000', dailyWageRate: '923.0800', employerEpfMonthly: '1950.0000', employerEsiMonthly: '0.0000', monthlyCtc: '25950.0000', annualCtc: '311400.0000', pfOnFullBasic: false, remarks: 'Standard monthly mill breakup' },
      { id: 2, employeeId: 4, effectiveFrom: '2026-11-01', basicPay: '17500.0000', daAllowance: '7000.0000', hraAllowance: '5250.0000', conveyanceAllowance: '1750.0000', medicalAllowance: '1750.0000', specialAllowance: '1750.0000', otherAllowance: '0.0000', monthlyGross: '35000.0000', dailyWageRate: '1346.1500', employerEpfMonthly: '1950.0000', employerEsiMonthly: '0.0000', monthlyCtc: '36950.0000', annualCtc: '443400.0000', pfOnFullBasic: false, remarks: 'Office staff breakup' },
      { id: 3, employeeId: 5, effectiveFrom: '2026-11-01', basicPay: '21000.0000', daAllowance: '8400.0000', hraAllowance: '6300.0000', conveyanceAllowance: '2100.0000', medicalAllowance: '2100.0000', specialAllowance: '2100.0000', otherAllowance: '0.0000', monthlyGross: '42000.0000', dailyWageRate: '1615.3800', employerEpfMonthly: '1950.0000', employerEsiMonthly: '0.0000', monthlyCtc: '43950.0000', annualCtc: '527400.0000', pfOnFullBasic: false, remarks: 'Engineering staff breakup' },
    ],
    biometricDevices: [
      { id: 1, serialNumber: 'RSS202508123408', deviceName: 'Main Mill Gate #1 Terminal', location: 'Main Entry Gate', deviceStatus: 'ONLINE', lastHeartbeatAt: new Date().toISOString() },
      { id: 2, serialNumber: 'RSS202508123409', deviceName: 'Weaving Loom Shed Terminal', location: 'Loom Shed East', deviceStatus: 'ONLINE', lastHeartbeatAt: new Date().toISOString() },
    ],
    rawPunches: [],
    dailyAttendance: [
      { id: 1, employeeId: 1, workDate: today, shiftId: 2, scheduledIn: '06:00', scheduledOut: '14:00', actualIn: '05:56', actualOut: '14:04', punchCount: 2, grossMinutes: 488, breakMinutes: 30, netWorkingMinutes: 458, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 0, eligibleOtMinutes: 8, statusCode: 'P', payableDayFraction: '1.00', isLocked: false, source: 'BIOMETRIC' },
      { id: 2, employeeId: 2, workDate: today, shiftId: 2, scheduledIn: '06:00', scheduledOut: '14:00', actualIn: '06:04', actualOut: '14:02', punchCount: 2, grossMinutes: 478, breakMinutes: 30, netWorkingMinutes: 448, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 2, eligibleOtMinutes: 0, statusCode: 'P', payableDayFraction: '1.00', isLocked: false, source: 'BIOMETRIC' },
      { id: 3, employeeId: 3, workDate: today, shiftId: 4, scheduledIn: '22:00', scheduledOut: '06:00', actualIn: '21:58', actualOut: '06:05', punchCount: 2, grossMinutes: 487, breakMinutes: 30, netWorkingMinutes: 457, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 0, eligibleOtMinutes: 7, statusCode: 'P', payableDayFraction: '1.00', isLocked: false, source: 'BIOMETRIC' },
      { id: 4, employeeId: 4, workDate: today, shiftId: 1, scheduledIn: '08:30', scheduledOut: '17:00', actualIn: '08:28', actualOut: '17:05', punchCount: 2, grossMinutes: 517, breakMinutes: 30, netWorkingMinutes: 487, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 0, eligibleOtMinutes: 7, statusCode: 'P', payableDayFraction: '1.00', isLocked: false, source: 'BIOMETRIC' },
      { id: 5, employeeId: 5, workDate: today, shiftId: 1, scheduledIn: '08:30', scheduledOut: '17:00', actualIn: '08:52', actualOut: null, punchCount: 1, grossMinutes: 0, breakMinutes: 30, netWorkingMinutes: 0, lateMinutes: 22, earlyGoingMinutes: 0, shortfallMinutes: 480, eligibleOtMinutes: 0, statusCode: 'MP', payableDayFraction: '0.00', isLocked: false, source: 'BIOMETRIC' },
    ],
    dutyRosters: [],
    badliAssignments: [],
    regularisations: [],
    gatePasses: [],
    leaveApplications: [],
    leaveLedger: [
      { id: 1, employeeId: 1, leaveTypeId: 1, transactionDate: '2026-04-01', creditDays: '15.00', debitDays: '0.00', sourceType: 'OPENING', sourceRef: 'FY26-OPEN', remarks: 'Annual PL entitlement' },
      { id: 2, employeeId: 2, leaveTypeId: 1, transactionDate: '2026-04-01', creditDays: '15.00', debitDays: '0.00', sourceType: 'OPENING', sourceRef: 'FY26-OPEN', remarks: 'Annual PL entitlement' },
      { id: 3, employeeId: 4, leaveTypeId: 1, transactionDate: '2026-04-01', creditDays: '15.00', debitDays: '0.00', sourceType: 'OPENING', sourceRef: 'FY26-OPEN', remarks: 'Annual PL entitlement' },
    ],
    overtimeRecords: [
      { id: 1, documentNo: 'OT-2611-4012', employeeId: 1, workDate: '2026-11-18', dayType: 'NORMAL', actualExtraMinutes: 120, eligibleMinutes: 120, approvedMinutes: 120, rateMultiplier: '2.00', hourlyWageBasis: '115.3850', computedOtAmount: '461.5400', complianceFlag: 'NORMAL', status: 'APPROVED', remarks: 'Urgent loom maintenance shift cover' },
    ],
    contractors: [
      { id: 1, code: 'CTR-001', name: 'Malwa Industrial Manpower Services', contactPerson: 'Rajesh Verma', phone: '+91 98260 44120', pan: 'AABCM8812K', gstin: '23AABCM8812K1Z4', licenceNumber: 'MP/CLRA/2025/04192', licenceExpiryDate: '2027-03-31', permittedWorkerCount: 60, serviceChargePercent: '9.5000', complianceScore: 96 },
    ],
    contractorWorkOrders: [
      { id: 1, contractorId: 1, workOrderNo: 'WO-2026-001', departmentId: 4, fromDate: '2026-04-01', toDate: '2027-03-31', approvedManpower: 35, dailyRate: '495.0000', status: 'ACTIVE' },
    ],
    productionEntries: [
      { id: 1, documentNo: 'PRD-2611-1011', employeeId: 6, activityId: 3, workDate: '2026-11-20', shiftId: 2, machineCode: 'HB-02', isTeamProduction: false, shareWeightPercent: '100.00', producedQty: '15.00', acceptedQty: '15.00', rejectedQty: '0.00', ratePerUnit: '42.0000', pieceWageAmount: '630.0000', minWageAdjustment: '0.0000', incentiveAmount: '36.0000', totalDayWage: '666.0000', verificationStatus: 'VERIFIED' },
    ],
    payPeriods: [
      { id: 1, periodCode: '2026-11-MONTHLY', periodName: 'November 2026 (Monthly Cycle)', payCycle: 'MONTHLY', periodStart: '2026-11-01', periodEnd: '2026-11-30', calendarDays: 30, status: 'OPEN', totalEmployees: 0, totalGrossEarnings: '0.0000', totalDeductions: '0.0000', totalNetPay: '0.0000', totalEmployerCost: '0.0000' },
    ],
    payrollResults: [],
    payrollJournals: [],
    loans: [
      { id: 1, documentNo: 'LN-2610-3001', employeeId: 2, loanType: 'FESTIVAL_ADVANCE', principalAmount: '10000.0000', installmentCount: 5, monthlyEmi: '2000.0000', disbursedDate: '2026-10-10', totalRecovered: '2000.0000', balanceRemaining: '8000.0000', deductFromPayroll: true, status: 'ACTIVE', purpose: 'Diwali Festival Advance' },
    ],
    bonusGratuity: [],
    requisitions: [
      { id: 1, documentNo: 'REQ-2611-1001', departmentId: 3, designationId: 1, categoryId: 1, requiredCount: 3, filledCount: 0, requiredDate: '2026-12-15', budgetMonthly: '20000.0000', reason: 'Shift C loom shed expansion', status: 'OPEN' },
    ],
    candidates: [
      { id: 1, requisitionId: 1, fullName: 'Deepak Patel', mobile: '+91 98261 44219', qualification: 'ITI Textile Trade', experienceYears: 4, skillSummary: 'Linen Loom Weaving', proposedDailyOrMonthlyWage: '19500.0000', stage: 'SELECTED', convertedEmployeeId: null },
    ],
    onboardingTasks: [],
    canteen: [],
    safety: [
      { id: 1, documentNo: 'SAF-2611-001', recordType: 'SAFETY_TRAINING', employeeId: null, departmentId: 3, title: 'Fire Extinguisher & Loom Emergency Stop Drill', eventDate: '2026-11-10', severityOrScore: 'PASS', lostWorkDays: 0, status: 'COMPLETED' },
    ],
    appraisals: [],
    disciplinary: [],
    separations: [],
    announcements: [
      { id: 1, title: 'November 2026 Payroll & RTGS Salary Window', message: 'Verify all employee salary breakups and bank IFSC codes before locking November payroll for bank RTGS/NEFT transfer.', audience: 'ALL_MILL', priority: 'HIGH', publishedBy: 'Admin', publishedAt: new Date().toISOString() },
    ],
    helpdesk: [],
    auditLogs: [
      { id: 1, eventAt: new Date().toISOString(), actorName: 'Admin', actorRole: 'ADMIN', moduleCode: 'SYSTEM', tableName: 'workspace', recordId: '1', action: 'INIT', summary: 'Initialized Yashoda Linen SIDDHI HRMS workspace with Indian & Madhya Pradesh statutory payroll rules' },
    ],
  };

  // Pre-calculate November 2026 payslips so Salary Slips & Bank RTGS/NEFT are immediately ready
  runPayrollCalcInDb(db, 1);
  return db;
}

function loadDb(): LocalDb {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as LocalDb;
      for (const r of parsed.statutoryRules || []) {
        if (r.schemeCode === 'MP_PT' && r.schemeName !== 'Professional Tax') {
          r.schemeName = 'Professional Tax';
        }
      }
      return parsed;
    } catch {
      // recreate below
    }
  }
  const initial = createInitialLocalDb();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

function saveDb(db: LocalDb) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function logAudit(db: LocalDb, moduleCode: string, tableName: string, recordId: string | number, action: string, summary: string) {
  db.auditLogs.unshift({
    id: nextId(db),
    eventAt: new Date().toISOString(),
    actorName: 'Admin',
    actorRole: 'ADMIN',
    moduleCode,
    tableName,
    recordId: String(recordId),
    action,
    summary,
  });
  if (db.auditLogs.length > 200) db.auditLogs = db.auditLogs.slice(0, 200);
}

export async function handleLocalApiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const db = loadDb();

  const dMap = new Map(db.departments.map((d) => [d.id, d.name]));
  const sMap = new Map(db.sections.map((s) => [s.id, s.name]));
  const dgMap = new Map(db.designations.map((d) => [d.id, d.name]));
  const cMap = new Map(db.categories.map((c) => [c.id, c]));
  const conMap = new Map(db.contractors.map((c) => [c.id, c.name]));
  const eMap = new Map(db.employees.map((e) => [e.id, e]));
  const shMap = new Map(db.shifts.map((sh) => [sh.id, sh]));
  const ltMap = new Map(db.leaveTypes.map((l) => [l.id, l]));
  const pMap = new Map(db.payPeriods.map((p) => [p.id, p]));

  // AUTH PASSWORD CHANGE
  if (path === '/auth/change-password' && method === 'POST') {
    const res = await localChangePassword(body.currentPassword, body.newPassword);
    logAudit(db, 'SECURITY', 'system_settings', 'password', 'PASSWORD_CHANGE', 'Administrator updated sign-in password');
    saveDb(db);
    return res as T;
  }

  // DASHBOARD
  if (path === '/dashboard' && method === 'GET') {
    const activeEmps = db.employees.filter((e) => e.employmentStatus === 'ACTIVE' || e.employmentStatus === 'PROBATION');
    const latestAttDate = db.dailyAttendance[0]?.workDate || todayIso();
    const todayAtt = db.dailyAttendance.filter((a) => a.workDate === latestAttDate);
    const latestPeriod = db.payPeriods[0] || null;
    const latestResults = latestPeriod ? db.payrollResults.filter((r) => r.payPeriodId === latestPeriod.id) : [];

    return {
      summary: {
        activeHeadcount: activeEmps.length,
        sanctionedTotal: db.departments.reduce((s, d) => s + d.sanctionedStrength, 0),
        attendanceDate: latestAttDate,
        presentCount: todayAtt.filter((a) => ['P', 'HD', 'OD', 'CO'].includes(a.statusCode)).length,
        absentCount: todayAtt.filter((a) => a.statusCode === 'A').length,
        missingPunchCount: todayAtt.filter((a) => a.statusCode === 'MP').length,
        lateCount: todayAtt.filter((a) => a.lateMinutes > 0).length,
        onlineDevices: db.biometricDevices.filter((d) => d.deviceStatus === 'ONLINE').length,
        totalDevices: db.biometricDevices.length,
        pendingApprovals:
          db.leaveApplications.filter((l) => l.status === 'PENDING').length +
          db.regularisations.filter((r) => r.status === 'PENDING').length +
          db.overtimeRecords.filter((o) => o.status === 'PENDING' || o.status === 'COMPLIANCE_REVIEW').length,
        pendingLeaves: db.leaveApplications.filter((l) => l.status === 'PENDING').length,
        pendingRegs: db.regularisations.filter((r) => r.status === 'PENDING').length,
        pendingOt: db.overtimeRecords.filter((o) => o.status === 'PENDING' || o.status === 'COMPLIANCE_REVIEW').length,
        complianceOtCount: db.overtimeRecords.filter((o) => o.complianceFlag !== 'NORMAL').length,
        totalOtHours: db.overtimeRecords.reduce((s, o) => s + o.eligibleMinutes / 60, 0),
        totalOtAmount: db.overtimeRecords.reduce((s, o) => s + num(o.computedOtAmount), 0),
        totalPieceRateWages: db.productionEntries.reduce((s, p) => s + num(p.totalDayWage), 0),
        totalMinWageTopUp: db.productionEntries.reduce((s, p) => s + num(p.minWageAdjustment), 0),
        totalIncentives: db.productionEntries.reduce((s, p) => s + num(p.incentiveAmount), 0),
        openRequisitions: db.requisitions.filter((r) => r.status !== 'CLOSED').length,
        openSeparations: db.separations.filter((x) => x.status !== 'SETTLED').length,
        openHelpdesk: db.helpdesk.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
        safetyIncidents: db.safety.filter((x) => x.recordType === 'SAFETY_INCIDENT').length,
      },
      latestPeriod,
      latestPayrollTotals: {
        processedCount: latestResults.length,
        gross: latestResults.reduce((s1, r) => s1 + num(r.grossEarnings), 0),
        deductions: latestResults.reduce((s1, r) => s1 + num(r.totalDeductions), 0),
        netPay: latestResults.reduce((s1, r) => s1 + num(r.netPay), 0),
        employerCost: latestResults.reduce((s1, r) => s1 + num(r.totalEmployerCost), 0),
      },
      categoryBreakdown: db.categories.map((cat) => ({
        code: cat.code,
        name: cat.name,
        wageBasis: cat.wageBasis,
        count: activeEmps.filter((e) => e.categoryId === cat.id).length,
      })),
      deptStrength: db.departments.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        sanctioned: d.sanctionedStrength,
        actual: activeEmps.filter((e) => e.departmentId === d.id).length,
        present: todayAtt.filter((a) => eMap.get(a.employeeId)?.departmentId === d.id && ['P', 'HD', 'OD'].includes(a.statusCode)).length,
        variance: activeEmps.filter((e) => e.departmentId === d.id).length - d.sanctionedStrength,
      })),
      shiftCoverage: db.shifts.map((sh) => ({
        code: sh.code,
        name: sh.name,
        timing: `${sh.startTime} - ${sh.endTime}`,
        crossMidnight: sh.crossMidnight,
        present: todayAtt.filter((a) => a.shiftId === sh.id && ['P', 'HD', 'OD'].includes(a.statusCode)).length,
        missingPunch: todayAtt.filter((a) => a.shiftId === sh.id && a.statusCode === 'MP').length,
        late: todayAtt.filter((a) => a.shiftId === sh.id && a.lateMinutes > 0).length,
      })),
      devices: db.biometricDevices,
      upcomingRetirements: [],
      expiringLicences: [],
      announcements: db.announcements.slice(0, 6),
    } as T;
  }

  // MASTERS
  if (path === '/masters' && method === 'GET') {
    return {
      costCenters: db.costCenters,
      departments: db.departments,
      sections: db.sections,
      workstations: db.workstations,
      grades: db.grades,
      designations: db.designations,
      categories: db.categories,
      skills: db.skills,
      shifts: db.shifts,
      holidays: db.holidays,
      leaveTypes: db.leaveTypes,
      productionActivities: db.productionActivities,
      statutoryRules: db.statutoryRules,
    } as T;
  }

  if (path === '/masters/departments' && method === 'POST') {
    const created = { id: nextId(db), code: String(body.code).toUpperCase(), name: String(body.name), costCenterId: 6, sanctionedStrength: Number(body.sanctionedStrength) || 0, description: body.description || '' };
    db.departments.push(created);
    logAudit(db, 'MASTERS', 'departments', created.id, 'CREATE', `Created department ${created.name}`);
    saveDb(db);
    return created as T;
  }

  if (path === '/masters/shifts' && method === 'POST') {
    const created = { id: nextId(db), code: String(body.code).toUpperCase(), name: String(body.name), startTime: body.startTime, endTime: body.endTime, crossMidnight: Boolean(body.crossMidnight), standardWorkingMinutes: 480, breakMinutes: 30, lateGraceMinutes: 15, shiftAllowance: moneyStr(num(body.shiftAllowance)) };
    db.shifts.push(created);
    logAudit(db, 'SHIFTS', 'shifts', created.id, 'CREATE', `Created shift ${created.code}`);
    saveDb(db);
    return created as T;
  }

  if (path === '/masters/holidays' && method === 'POST') {
    const created = { id: nextId(db), holidayDate: body.holidayDate, name: body.name, holidayType: body.holidayType || 'FESTIVAL', isPaid: true, financialYear: '2026-27' };
    db.holidays.push(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/masters/production-activities' && method === 'POST') {
    const created = { id: nextId(db), code: String(body.code).toUpperCase(), name: body.name, departmentId: Number(body.departmentId), unitName: body.unitName || 'Units', ratePerUnit: moneyStr(num(body.ratePerUnit, 25)), minDailyWageGuarantee: moneyStr(num(body.minDailyWageGuarantee, 485)), dailyTargetQty: dec2Str(num(body.dailyTargetQty, 20)), incentivePerExcessUnit: moneyStr(num(body.incentivePerExcessUnit, 12)) };
    db.productionActivities.push(created);
    saveDb(db);
    return created as T;
  }

  const statMatch = path.match(/^\/masters\/statutory-rules\/(\d+)$/);
  if (statMatch && method === 'PUT') {
    const rule = db.statutoryRules.find((r) => r.id === Number(statMatch[1]));
    if (!rule) throw new Error('Statutory rule not found.');
    if (body.wageCeiling !== undefined) rule.wageCeiling = moneyStr(num(body.wageCeiling));
    if (body.employeeRatePercent !== undefined) rule.employeeRatePercent = moneyStr(num(body.employeeRatePercent));
    if (body.employerRatePercent !== undefined) rule.employerRatePercent = moneyStr(num(body.employerRatePercent));
    logAudit(db, 'STATUTORY', 'statutory_rules', rule.id, 'UPDATE', `Updated statutory rule ${rule.schemeCode}`);
    saveDb(db);
    return rule as T;
  }

  // EMPLOYEES
  if (path === '/employees' && method === 'GET') {
    return {
      employees: db.employees.map((e) => ({
        ...e,
        departmentName: dMap.get(e.departmentId) || 'Unassigned',
        sectionName: e.sectionId ? sMap.get(e.sectionId) || '' : '',
        designationName: dgMap.get(e.designationId) || '',
        categoryName: cMap.get(e.categoryId)?.name || '',
        categoryCode: cMap.get(e.categoryId)?.code || '',
        contractorName: e.contractorId ? conMap.get(e.contractorId) || '' : null,
      })),
    } as T;
  }

  if (path === '/employees' && method === 'POST') {
    const id = nextId(db);
    const displayName = `${String(body.firstName || '').trim()} ${String(body.lastName || '').trim()}`.trim();
    const basicPay = Math.max(0, num(body.basicPay));
    const daAllowance = Math.max(0, num(body.daAllowance));
    const hraAllowance = Math.max(0, num(body.hraAllowance));
    const conveyanceAllowance = Math.max(0, num(body.conveyanceAllowance));
    const medicalAllowance = Math.max(0, num(body.medicalAllowance));
    const specialAllowance = Math.max(0, num(body.specialAllowance));
    const otherAllowance = Math.max(0, num(body.otherAllowance));
    const breakupSum = basicPay + daAllowance + hraAllowance + conveyanceAllowance + medicalAllowance + specialAllowance + otherAllowance;
    const gross = breakupSum > 0 ? breakupSum : num(body.monthlyGrossSalary, num(body.dailyWageRate, 550) * 26);

    const created = {
      id,
      employeeCode: String(body.employeeCode).trim().toUpperCase(),
      ticketNo: String(body.ticketNo).trim().toUpperCase(),
      cardNo: body.cardNo || null,
      firstName: String(body.firstName).trim(),
      lastName: String(body.lastName || '').trim(),
      displayName,
      gender: body.gender || 'MALE',
      dateOfBirth: body.dateOfBirth || '1992-01-01',
      mobileNo: body.mobileNo || null,
      dateOfJoining: body.dateOfJoining || todayIso(),
      retirementDate: '2050-01-01',
      departmentId: Number(body.departmentId) || 1,
      sectionId: null,
      designationId: Number(body.designationId) || 1,
      gradeId: 2,
      categoryId: Number(body.categoryId) || 1,
      contractorId: null,
      wageBasis: body.wageBasis || 'MONTHLY',
      payCycle: body.payCycle || 'MONTHLY',
      dailyWageRate: moneyStr(gross / 26),
      monthlyGrossSalary: moneyStr(gross),
      uanNumber: body.uanNumber || null,
      esicNumber: body.esicNumber || null,
      bankName: body.bankName || 'State Bank of India',
      bankAccountMasked: body.bankAccountMasked || null,
      ifscCode: body.ifscCode || null,
      pfApplicable: true,
      pfTrustApplicable: false,
      esiApplicable: gross <= 21000,
      ptApplicable: true,
      lwfApplicable: true,
      tdsApplicable: false,
      employmentStatus: 'ACTIVE',
      rowVersion: 1,
    };
    db.employees.push(created);

    if (breakupSum > 0) {
      const m = computeSalaryBreakupMetrics(created, { basicPay, daAllowance, hraAllowance, conveyanceAllowance, medicalAllowance, specialAllowance, otherAllowance, pfOnFullBasic: false }, db.statutoryRules);
      db.salaryStructures.push({
        id: nextId(db),
        employeeId: id,
        effectiveFrom: todayIso(),
        basicPay: moneyStr(basicPay),
        daAllowance: moneyStr(daAllowance),
        hraAllowance: moneyStr(hraAllowance),
        conveyanceAllowance: moneyStr(conveyanceAllowance),
        medicalAllowance: moneyStr(medicalAllowance),
        specialAllowance: moneyStr(specialAllowance),
        otherAllowance: moneyStr(otherAllowance),
        monthlyGross: moneyStr(m.monthlyGross),
        dailyWageRate: moneyStr(m.dailyWageRate),
        employerEpfMonthly: moneyStr(m.epfEmployer),
        employerEsiMonthly: moneyStr(m.esiEmployer),
        monthlyCtc: moneyStr(m.monthlyCtc),
        annualCtc: moneyStr(m.annualCtc),
        pfOnFullBasic: false,
        remarks: 'Initial salary breakup on onboarding',
      });
    }

    logAudit(db, 'EMPLOYEES', 'employees', id, 'CREATE', `Added employee ${created.employeeCode} (${created.displayName})`);
    saveDb(db);
    return created as T;
  }

  // SALARY STRUCTURES
  if (path === '/salary-structures' && method === 'GET') {
    const structMap = new Map(db.salaryStructures.map((st) => [st.employeeId, st]));
    const epfRule = db.statutoryRules.find((r) => r.schemeCode === 'EPF');
    const esiRule = db.statutoryRules.find((r) => r.schemeCode === 'ESIC');
    const ptRule = db.statutoryRules.find((r) => r.schemeCode === 'MP_PT' || r.schemeCode === 'WB_PT');
    const lwfRule = db.statutoryRules.find((r) => r.schemeCode === 'MP_LWF' || r.schemeCode === 'WB_LWF');

    const structures = db.employees.map((emp) => {
      const saved = structMap.get(emp.id);
      const fallbackGross = num(emp.monthlyGrossSalary) || num(emp.dailyWageRate) * 26;
      const basicPay = saved ? num(saved.basicPay) : Math.round(fallbackGross * 0.5);
      const daAllowance = saved ? num(saved.daAllowance) : Math.round(fallbackGross * 0.2);
      const hraAllowance = saved ? num(saved.hraAllowance) : Math.round(fallbackGross * 0.15);
      const conveyanceAllowance = saved ? num(saved.conveyanceAllowance) : Math.round(fallbackGross * 0.05);
      const medicalAllowance = saved ? num(saved.medicalAllowance) : Math.round(fallbackGross * 0.05);
      const specialAllowance = saved
        ? num(saved.specialAllowance)
        : Math.max(0, Math.round(fallbackGross - (basicPay + daAllowance + hraAllowance + conveyanceAllowance + medicalAllowance)));
      const otherAllowance = saved ? num(saved.otherAllowance) : 0;
      const pfOnFullBasic = saved ? Boolean(saved.pfOnFullBasic) : false;

      const metrics = computeSalaryBreakupMetrics(
        emp,
        { basicPay, daAllowance, hraAllowance, conveyanceAllowance, medicalAllowance, specialAllowance, otherAllowance, pfOnFullBasic },
        db.statutoryRules
      );

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        ticketNo: emp.ticketNo,
        employeeName: emp.displayName,
        departmentName: dMap.get(emp.departmentId) || 'Unassigned',
        designationName: dgMap.get(emp.designationId) || '',
        categoryName: cMap.get(emp.categoryId)?.name || '',
        employmentStatus: emp.employmentStatus,
        wageBasis: emp.wageBasis,
        payCycle: emp.payCycle,
        pfApplicable: emp.pfApplicable,
        pfTrustApplicable: emp.pfTrustApplicable,
        esiApplicable: emp.esiApplicable,
        ptApplicable: emp.ptApplicable,
        lwfApplicable: emp.lwfApplicable,
        tdsApplicable: emp.tdsApplicable,
        isConfigured: Boolean(saved),
        effectiveFrom: saved?.effectiveFrom || emp.dateOfJoining || todayIso(),
        basicPay,
        daAllowance,
        hraAllowance,
        conveyanceAllowance,
        medicalAllowance,
        specialAllowance,
        otherAllowance,
        pfOnFullBasic,
        remarks: saved?.remarks || '',
        ...metrics,
      };
    });

    const curMonth = new Date().getMonth() + 1;
    const isLwfMonth = curMonth === 6 || curMonth === 12;

    return {
      structures,
      statutoryConfig: {
        epfCeiling: num(epfRule?.wageCeiling, 15000),
        epfEmpRatePercent: num(epfRule?.employeeRatePercent, 12),
        epfErRatePercent: num(epfRule?.employerRatePercent, 13),
        esiCeiling: num(esiRule?.wageCeiling, 21000),
        esiEmpRatePercent: num(esiRule?.employeeRatePercent, 0.75),
        esiErRatePercent: num(esiRule?.employerRatePercent, 3.25),
        lwfEmployee: lwfRule && isLwfMonth ? Math.round(num(lwfRule.employeeRatePercent)) : 0,
        ptSlabs: ptRule?.slabConfigJson || [
          { min: 0, max: 18750, tax: 0 },
          { min: 18751, max: 25000, tax: 125 },
          { min: 25001, max: 33333, tax: 166 },
          { min: 33334, max: null, tax: 208 },
        ],
      },
    } as T;
  }

  const salaryPutMatch = path.match(/^\/salary-structures\/(\d+)$/);
  if (salaryPutMatch && method === 'PUT') {
    const employeeId = Number(salaryPutMatch[1]);
    const emp = db.employees.find((e) => e.id === employeeId);
    if (!emp) throw new Error('Employee not found.');

    const basicPay = Math.max(0, num(body.basicPay));
    const daAllowance = Math.max(0, num(body.daAllowance));
    const hraAllowance = Math.max(0, num(body.hraAllowance));
    const conveyanceAllowance = Math.max(0, num(body.conveyanceAllowance));
    const medicalAllowance = Math.max(0, num(body.medicalAllowance));
    const specialAllowance = Math.max(0, num(body.specialAllowance));
    const otherAllowance = Math.max(0, num(body.otherAllowance));
    const pfOnFullBasic = Boolean(body.pfOnFullBasic);

    if (body.wageBasis) emp.wageBasis = body.wageBasis;
    if (body.payCycle) emp.payCycle = body.payCycle;
    if (body.pfApplicable !== undefined) emp.pfApplicable = Boolean(body.pfApplicable);
    if (body.esiApplicable !== undefined) emp.esiApplicable = Boolean(body.esiApplicable);
    if (body.ptApplicable !== undefined) emp.ptApplicable = Boolean(body.ptApplicable);
    if (body.lwfApplicable !== undefined) emp.lwfApplicable = Boolean(body.lwfApplicable);
    if (body.tdsApplicable !== undefined) emp.tdsApplicable = Boolean(body.tdsApplicable);

    const metrics = computeSalaryBreakupMetrics(
      emp,
      { basicPay, daAllowance, hraAllowance, conveyanceAllowance, medicalAllowance, specialAllowance, otherAllowance, pfOnFullBasic },
      db.statutoryRules
    );

    emp.monthlyGrossSalary = moneyStr(metrics.monthlyGross);
    emp.dailyWageRate = moneyStr(metrics.dailyWageRate);

    const idx = db.salaryStructures.findIndex((st) => st.employeeId === employeeId);
    const record = {
      id: idx >= 0 ? db.salaryStructures[idx].id : nextId(db),
      employeeId,
      effectiveFrom: body.effectiveFrom || todayIso(),
      basicPay: moneyStr(basicPay),
      daAllowance: moneyStr(daAllowance),
      hraAllowance: moneyStr(hraAllowance),
      conveyanceAllowance: moneyStr(conveyanceAllowance),
      medicalAllowance: moneyStr(medicalAllowance),
      specialAllowance: moneyStr(specialAllowance),
      otherAllowance: moneyStr(otherAllowance),
      monthlyGross: moneyStr(metrics.monthlyGross),
      dailyWageRate: moneyStr(metrics.dailyWageRate),
      employerEpfMonthly: moneyStr(metrics.epfEmployer),
      employerEsiMonthly: moneyStr(metrics.esiEmployer),
      monthlyCtc: moneyStr(metrics.monthlyCtc),
      annualCtc: moneyStr(metrics.annualCtc),
      pfOnFullBasic,
      remarks: body.remarks || '',
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) db.salaryStructures[idx] = record;
    else db.salaryStructures.push(record);

    logAudit(db, 'SALARY_STRUCTURE', 'employee_salary_structures', employeeId, 'UPSERT', `Updated salary breakup for ${emp.employeeCode} (${emp.displayName}): Gross ₹${metrics.monthlyGross.toFixed(2)}`);
    saveDb(db);
    return { structure: { ...record, ...metrics } } as T;
  }

  // RECRUITMENT & ONBOARDING
  if (path === '/recruitment' && method === 'GET') {
    return {
      requisitions: db.requisitions.map((r) => ({ ...r, departmentName: dMap.get(r.departmentId) || '', designationName: dgMap.get(r.designationId) || '', categoryName: cMap.get(r.categoryId)?.name || '' })),
      candidates: db.candidates,
      onboardingTasks: db.onboardingTasks.map((t) => ({ ...t, employeeLabel: eMap.get(t.employeeId)?.displayName || `Emp #${t.employeeId}` })),
    } as T;
  }

  if (path === '/recruitment/requisitions' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('REQ'), departmentId: Number(body.departmentId), designationId: Number(body.designationId), categoryId: Number(body.categoryId) || 1, requiredCount: Number(body.requiredCount) || 1, filledCount: 0, requiredDate: body.requiredDate || todayIso(), budgetMonthly: moneyStr(num(body.budgetMonthly, 16500)), reason: body.reason, status: 'OPEN' };
    db.requisitions.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/recruitment/candidates' && method === 'POST') {
    const created = { id: nextId(db), requisitionId: body.requisitionId ? Number(body.requisitionId) : null, fullName: body.fullName, mobile: body.mobile, qualification: body.qualification || 'ITI', experienceYears: Number(body.experienceYears) || 1, skillSummary: body.skillSummary || '', proposedDailyOrMonthlyWage: moneyStr(num(body.proposedDailyOrMonthlyWage, 16000)), stage: 'INTERVIEW', convertedEmployeeId: null };
    db.candidates.unshift(created);
    saveDb(db);
    return created as T;
  }

  const convMatch = path.match(/^\/recruitment\/candidates\/(\d+)\/convert$/);
  if (convMatch && method === 'POST') {
    const cand = db.candidates.find((c) => c.id === Number(convMatch[1]));
    if (!cand) throw new Error('Candidate not found.');
    const parts = String(cand.fullName).split(' ');
    const emp = await handleLocalApiRequest<any>('/employees', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: `SDH-${1000 + db.employees.length + 1}`,
        ticketNo: `TKT-${1000 + db.employees.length + 1}`,
        firstName: parts[0],
        lastName: parts.slice(1).join(' '),
        mobileNo: cand.mobile,
        departmentId: 3,
        designationId: 1,
        categoryId: 1,
        monthlyGrossSalary: num(cand.proposedDailyOrMonthlyWage, 16500),
      }),
    });
    const freshDb = loadDb();
    const target = freshDb.candidates.find((c) => c.id === cand.id);
    if (target) {
      target.convertedEmployeeId = emp.id;
      target.stage = 'HIRED';
    }
    saveDb(freshDb);
    return { employee: emp } as T;
  }

  const onbMatch = path.match(/^\/onboarding\/(\d+)\/toggle$/);
  if (onbMatch && method === 'PUT') {
    const task = db.onboardingTasks.find((t) => t.id === Number(onbMatch[1]));
    if (task) task.isCompleted = !task.isCompleted;
    saveDb(db);
    return task as T;
  }

  // TIME OFFICE
  if (path === '/time-office' && method === 'GET') {
    return {
      devices: db.biometricDevices,
      rawPunches: db.rawPunches.slice(0, 60).map((p) => ({ ...p, employeeName: p.employeeId ? eMap.get(p.employeeId)?.displayName || '' : 'Unmapped' })),
      dailyAttendance: db.dailyAttendance.map((a) => ({
        ...a,
        employeeCode: eMap.get(a.employeeId)?.employeeCode || '',
        ticketNo: eMap.get(a.employeeId)?.ticketNo || '',
        employeeName: eMap.get(a.employeeId)?.displayName || '',
        shiftCode: shMap.get(a.shiftId)?.code || 'GEN',
      })),
      rosters: db.dutyRosters.map((r) => ({ ...r, employeeCode: eMap.get(r.employeeId)?.employeeCode || '', employeeName: eMap.get(r.employeeId)?.displayName || '', shiftCode: shMap.get(r.shiftId)?.code || '' })),
      regularisations: db.regularisations.map((r) => ({ ...r, employeeCode: eMap.get(r.employeeId)?.employeeCode || '', employeeName: eMap.get(r.employeeId)?.displayName || '' })),
      gatePasses: db.gatePasses.map((g) => ({ ...g, employeeCode: eMap.get(g.employeeId)?.employeeCode || '', employeeName: eMap.get(g.employeeId)?.displayName || '' })),
    } as T;
  }

  if (path === '/biometric/simulate-punch' && method === 'POST') {
    const emp = db.employees.find((e) => e.id === Number(body.employeeId));
    if (!emp) throw new Error('Employee not found.');
    const workDate = body.workDate || todayIso();
    const punchTime = body.punchTime || '08:30';
    db.rawPunches.unshift({ id: nextId(db), deviceSerial: body.deviceSerial || 'RSS202508123408', deviceUserCode: emp.cardNo || emp.employeeCode, employeeId: emp.id, punchDateTime: `${workDate}T${punchTime}:00`, punchDirection: body.direction || 'AUTO', status: 'PROCESSED' });
    let att = db.dailyAttendance.find((a) => a.employeeId === emp.id && a.workDate === workDate);
    if (!att) {
      att = { id: nextId(db), employeeId: emp.id, workDate, shiftId: 1, scheduledIn: '08:30', scheduledOut: '17:00', actualIn: punchTime, actualOut: null, punchCount: 1, grossMinutes: 0, breakMinutes: 30, netWorkingMinutes: 0, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 0, eligibleOtMinutes: 0, statusCode: 'MP', payableDayFraction: '0.00', isLocked: false, source: 'BIOMETRIC' };
      db.dailyAttendance.unshift(att);
    } else if (!att.isLocked) {
      att.actualOut = punchTime;
      att.punchCount += 1;
      const mins = Math.max(0, parseTimeToMinutes(punchTime) - parseTimeToMinutes(att.actualIn || '08:30'));
      att.grossMinutes = mins;
      att.netWorkingMinutes = Math.max(0, mins - 30);
      att.statusCode = att.netWorkingMinutes >= 420 ? 'P' : att.netWorkingMinutes >= 225 ? 'HD' : 'A';
      att.payableDayFraction = att.statusCode === 'P' ? '1.00' : att.statusCode === 'HD' ? '0.50' : '0.00';
    }
    saveDb(db);
    return { status: 'OK' } as T;
  }

  if (path === '/attendance/manual' && method === 'POST') {
    const empId = Number(body.employeeId);
    const workDate = body.workDate || todayIso();
    const existing = db.dailyAttendance.find((a) => a.employeeId === empId && a.workDate === workDate);
    const fraction = body.statusCode === 'P' || body.statusCode === 'OD' ? '1.00' : body.statusCode === 'HD' ? '0.50' : '0.00';
    if (existing) {
      existing.statusCode = body.statusCode || 'P';
      existing.actualIn = body.actualIn || existing.actualIn;
      existing.actualOut = body.actualOut || existing.actualOut;
      existing.payableDayFraction = fraction;
      existing.source = 'MANUAL';
    } else {
      db.dailyAttendance.unshift({ id: nextId(db), employeeId: empId, workDate, shiftId: Number(body.shiftId) || 1, scheduledIn: '08:30', scheduledOut: '17:00', actualIn: body.actualIn || '08:30', actualOut: body.actualOut || '17:00', punchCount: 2, grossMinutes: 510, breakMinutes: 30, netWorkingMinutes: 480, lateMinutes: 0, earlyGoingMinutes: 0, shortfallMinutes: 0, eligibleOtMinutes: 0, statusCode: body.statusCode || 'P', payableDayFraction: fraction, isLocked: false, source: 'MANUAL' });
    }
    saveDb(db);
    return { status: 'OK' } as T;
  }

  if (path === '/attendance/lock' && method === 'POST') {
    const lockVal = body.lock !== false;
    let count = 0;
    for (const a of db.dailyAttendance) {
      if (a.workDate >= body.fromDate && a.workDate <= body.toDate) {
        a.isLocked = lockVal;
        count++;
      }
    }
    saveDb(db);
    return { count, isLocked: lockVal } as T;
  }

  if (path === '/rosters' && method === 'POST') {
    const created = { id: nextId(db), employeeId: Number(body.employeeId), dutyDate: body.dutyDate || todayIso(), shiftId: Number(body.shiftId) || 1, workstationCode: body.workstationCode || null, isBadliReplacement: Boolean(body.isBadliReplacement) };
    db.dutyRosters.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/gate-passes' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('GP'), employeeId: Number(body.employeeId), passDate: body.passDate || todayIso(), passType: body.passType || 'OFFICIAL_OUT', outTime: body.outTime || '11:00', expectedReturnTime: body.expectedReturnTime || '13:00', reason: body.reason || '', status: 'APPROVED' };
    db.gatePasses.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/attendance/regularisations' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('REG'), employeeId: Number(body.employeeId), workDate: body.workDate || todayIso(), requestedIn: body.requestedIn || '08:30', requestedOut: body.requestedOut || '17:00', requestedStatusCode: body.requestedStatusCode || 'P', reason: body.reason || '', status: 'PENDING' };
    db.regularisations.unshift(created);
    saveDb(db);
    return created as T;
  }

  const regMatch = path.match(/^\/attendance\/regularisations\/(\d+)\/decide$/);
  if (regMatch && method === 'POST') {
    const reg = db.regularisations.find((r) => r.id === Number(regMatch[1]));
    if (reg) reg.status = body.decision;
    saveDb(db);
    return reg as T;
  }

  if (path === '/biometric/sync-google-sheet' && method === 'POST') {
    return { status: 'OK', syncedCount: 0, message: 'Static GitHub Pages mode uses local biometric simulation.' } as T;
  }

  // LEAVE & OVERTIME
  if (path === '/leave-overtime' && method === 'GET') {
    const balanceKeyMap = new Map<string, any>();
    for (const row of db.leaveLedger) {
      const key = `${row.employeeId}-${row.leaveTypeId}`;
      const emp = eMap.get(row.employeeId);
      const lt = ltMap.get(row.leaveTypeId);
      if (!emp || !lt) continue;
      if (!balanceKeyMap.has(key)) {
        balanceKeyMap.set(key, { employeeId: emp.id, employeeCode: emp.employeeCode, employeeName: emp.displayName, leaveTypeId: lt.id, leaveCode: lt.code, leaveName: lt.name, credited: 0, debited: 0, balance: 0 });
      }
      const entry = balanceKeyMap.get(key)!;
      entry.credited += num(row.creditDays);
      entry.debited += num(row.debitDays);
      entry.balance = Number((entry.credited - entry.debited).toFixed(2));
    }
    return {
      leaveTypes: db.leaveTypes,
      balances: Array.from(balanceKeyMap.values()),
      applications: db.leaveApplications.map((a) => ({ ...a, employeeCode: eMap.get(a.employeeId)?.employeeCode || '', employeeName: eMap.get(a.employeeId)?.displayName || '', leaveCode: ltMap.get(a.leaveTypeId)?.code || '', leaveName: ltMap.get(a.leaveTypeId)?.name || '' })),
      ledger: db.leaveLedger.slice(0, 80).map((l) => ({ ...l, employeeCode: eMap.get(l.employeeId)?.employeeCode || '', employeeName: eMap.get(l.employeeId)?.displayName || '', leaveCode: ltMap.get(l.leaveTypeId)?.code || '' })),
      overtime: db.overtimeRecords.map((o) => ({ ...o, employeeCode: eMap.get(o.employeeId)?.employeeCode || '', employeeName: eMap.get(o.employeeId)?.displayName || '' })),
    } as T;
  }

  if (path === '/leaves/apply' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('LV'), employeeId: Number(body.employeeId), leaveTypeId: Number(body.leaveTypeId), fromDate: body.fromDate, toDate: body.toDate, appliedDays: dec2Str(num(body.appliedDays, 1)), isHalfDay: Boolean(body.isHalfDay), reason: body.reason, status: 'PENDING' };
    db.leaveApplications.unshift(created);
    saveDb(db);
    return created as T;
  }

  const lvMatch = path.match(/^\/leaves\/(\d+)\/decide$/);
  if (lvMatch && method === 'POST') {
    const app = db.leaveApplications.find((a) => a.id === Number(lvMatch[1]));
    if (app) {
      app.status = body.decision;
      if (body.decision === 'APPROVED') {
        db.leaveLedger.unshift({ id: nextId(db), employeeId: app.employeeId, leaveTypeId: app.leaveTypeId, transactionDate: app.fromDate, creditDays: '0.00', debitDays: app.appliedDays, sourceType: 'LEAVE_APPROVAL', sourceRef: app.documentNo, remarks: `Approved leave` });
      }
    }
    saveDb(db);
    return app as T;
  }

  if (path === '/leaves/ledger-adjustment' && method === 'POST') {
    const created = { id: nextId(db), employeeId: Number(body.employeeId), leaveTypeId: Number(body.leaveTypeId), transactionDate: todayIso(), creditDays: dec2Str(num(body.creditDays)), debitDays: dec2Str(num(body.debitDays)), sourceType: body.sourceType || 'ADJUSTMENT', sourceRef: genDocNo('ADJ'), remarks: body.remarks || 'Adjustment' };
    db.leaveLedger.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/overtime' && method === 'POST') {
    const emp = eMap.get(Number(body.employeeId));
    if (!emp) throw new Error('Employee not found.');
    const actualMin = Math.max(0, Number(body.actualExtraMinutes));
    const eligibleMin = Math.floor(actualMin / 15) * 15;
    const mult = num(body.rateMultiplier, 2.0);
    const hourly = num(emp.dailyWageRate) / 8;
    const amount = (eligibleMin / 60) * hourly * mult;
    const created = { id: nextId(db), documentNo: genDocNo('OT'), employeeId: emp.id, workDate: body.workDate, dayType: body.dayType || 'NORMAL', actualExtraMinutes: actualMin, eligibleMinutes: eligibleMin, approvedMinutes: 0, rateMultiplier: dec2Str(mult), hourlyWageBasis: moneyStr(hourly), computedOtAmount: moneyStr(amount), complianceFlag: eligibleMin > 180 ? 'EXCEEDS_DAILY_LIMIT' : 'NORMAL', status: eligibleMin > 180 ? 'COMPLIANCE_REVIEW' : 'PENDING', remarks: body.remarks || null };
    db.overtimeRecords.unshift(created);
    saveDb(db);
    return created as T;
  }

  const otMatch = path.match(/^\/overtime\/(\d+)\/decide$/);
  if (otMatch && method === 'POST') {
    const ot = db.overtimeRecords.find((o) => o.id === Number(otMatch[1]));
    if (ot) {
      ot.approvedMinutes = body.decision === 'APPROVED' ? Number(body.approvedMinutes ?? ot.eligibleMinutes) : 0;
      ot.computedOtAmount = moneyStr((ot.approvedMinutes / 60) * num(ot.hourlyWageBasis) * num(ot.rateMultiplier));
      ot.status = body.decision;
    }
    saveDb(db);
    return ot as T;
  }

  // CONTRACTORS & PIECE RATE
  if (path === '/contractors-wages' && method === 'GET') {
    const aMap = new Map(db.productionActivities.map((a) => [a.id, a]));
    return {
      contractors: db.contractors.map((c) => ({ ...c, activeWorkers: db.employees.filter((e) => e.contractorId === c.id && e.employmentStatus === 'ACTIVE').length })),
      workOrders: db.contractorWorkOrders.map((wo) => ({ ...wo, contractorName: conMap.get(wo.contractorId) || '', departmentName: dMap.get(wo.departmentId) || '' })),
      activities: db.productionActivities.map((a) => ({ ...a, departmentName: dMap.get(a.departmentId) || '' })),
      productionEntries: db.productionEntries.map((p) => ({ ...p, employeeCode: eMap.get(p.employeeId)?.employeeCode || '', employeeName: eMap.get(p.employeeId)?.displayName || '', ticketNo: eMap.get(p.employeeId)?.ticketNo || '', activityName: aMap.get(p.activityId)?.name || '', unitName: aMap.get(p.activityId)?.unitName || 'Units', shiftCode: shMap.get(p.shiftId)?.code || '' })),
    } as T;
  }

  if (path === '/contractors' && method === 'POST') {
    const created = { id: nextId(db), code: String(body.code).toUpperCase(), name: body.name, contactPerson: body.contactPerson || null, phone: body.phone || null, licenceNumber: body.licenceNumber || null, licenceExpiryDate: body.licenceExpiryDate || null, permittedWorkerCount: Number(body.permittedWorkerCount) || 25, serviceChargePercent: moneyStr(num(body.serviceChargePercent, 10)), complianceScore: 95 };
    db.contractors.push(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/contractors/work-orders' && method === 'POST') {
    const created = { id: nextId(db), contractorId: Number(body.contractorId), workOrderNo: String(body.workOrderNo).toUpperCase(), departmentId: Number(body.departmentId) || null, fromDate: body.fromDate, toDate: body.toDate, approvedManpower: Number(body.approvedManpower) || 10, dailyRate: moneyStr(num(body.dailyRate, 485)), status: 'ACTIVE' };
    db.contractorWorkOrders.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/production/entries' && method === 'POST') {
    const act = db.productionActivities.find((a) => a.id === Number(body.activityId));
    if (!act) throw new Error('Production activity not found.');
    const prod = num(body.producedQty);
    const rej = num(body.rejectedQty);
    const acc = body.acceptedQty !== undefined ? num(body.acceptedQty) : Math.max(0, prod - rej);
    const pieceWage = acc * num(act.ratePerUnit);
    const minWageAdj = Math.max(0, num(act.minDailyWageGuarantee) - pieceWage);
    const incentive = Math.max(0, acc - num(act.dailyTargetQty)) * num(act.incentivePerExcessUnit);
    const created = { id: nextId(db), documentNo: genDocNo('PRD'), employeeId: Number(body.employeeId), activityId: act.id, workDate: body.workDate || todayIso(), shiftId: Number(body.shiftId) || null, machineCode: body.machineCode || null, producedQty: dec2Str(prod), acceptedQty: dec2Str(acc), rejectedQty: dec2Str(rej), ratePerUnit: act.ratePerUnit, pieceWageAmount: moneyStr(pieceWage), minWageAdjustment: moneyStr(minWageAdj), incentiveAmount: moneyStr(incentive), totalDayWage: moneyStr(pieceWage + minWageAdj + incentive), verificationStatus: 'VERIFIED' };
    db.productionEntries.unshift(created);
    saveDb(db);
    return created as T;
  }

  // PAYROLL & LOANS
  if (path === '/payroll' && method === 'GET') {
    return {
      periods: db.payPeriods,
      results: db.payrollResults.map((r) => {
        const emp = eMap.get(r.employeeId);
        const per = pMap.get(r.payPeriodId);
        return {
          ...r,
          periodCode: per?.periodCode || '',
          periodName: per?.periodName || '',
          periodStart: per?.periodStart || '',
          periodEnd: per?.periodEnd || '',
          payCycle: per?.payCycle || emp?.payCycle || 'MONTHLY',
          employeeCode: emp?.employeeCode || '',
          ticketNo: emp?.ticketNo || '',
          employeeName: emp?.displayName || '',
          dateOfJoining: emp?.dateOfJoining || '',
          departmentName: emp ? dMap.get(emp.departmentId) || '' : '',
          designationName: emp ? dgMap.get(emp.designationId) || '' : '',
          categoryName: emp ? cMap.get(emp.categoryId)?.name || '' : '',
          wageBasis: emp?.wageBasis || 'DAILY',
          bankName: emp?.bankName || '',
          bankAccountMasked: emp?.bankAccountMasked || '',
          ifscCode: emp?.ifscCode || '',
          uanNumber: emp?.uanNumber || '',
          esicNumber: emp?.esicNumber || '',
        };
      }),
      loans: db.loans.map((l) => ({ ...l, employeeCode: eMap.get(l.employeeId)?.employeeCode || '', employeeName: eMap.get(l.employeeId)?.displayName || '' })),
      statutoryRules: db.statutoryRules,
      bonusGratuity: db.bonusGratuity.map((b) => ({ ...b, employeeCode: eMap.get(b.employeeId)?.employeeCode || '', employeeName: eMap.get(b.employeeId)?.displayName || '' })),
      journals: db.payrollJournals,
    } as T;
  }

  if (path === '/payroll/periods' && method === 'POST') {
    const created = { id: nextId(db), periodCode: String(body.periodCode).toUpperCase(), periodName: body.periodName, payCycle: body.payCycle || 'MONTHLY', periodStart: body.periodStart, periodEnd: body.periodEnd, calendarDays: Number(body.calendarDays) || 30, status: 'OPEN', totalEmployees: 0, totalGrossEarnings: '0.0000', totalDeductions: '0.0000', totalNetPay: '0.0000', totalEmployerCost: '0.0000' };
    db.payPeriods.unshift(created);
    logAudit(db, 'PAYROLL', 'pay_periods', created.id, 'CREATE', `Opened pay period ${created.periodCode}`);
    saveDb(db);
    return created as T;
  }

  const runMatch = path.match(/^\/payroll\/run\/(\d+)$/);
  if (runMatch && method === 'POST') {
    const out = runPayrollCalcInDb(db, Number(runMatch[1]));
    logAudit(db, 'PAYROLL', 'pay_periods', runMatch[1], 'CALCULATE', `Calculated payroll for ${out.employeesProcessed} employees`);
    saveDb(db);
    return out as T;
  }

  const lockMatch = path.match(/^\/payroll\/lock\/(\d+)$/);
  if (lockMatch && method === 'POST') {
    const pid = Number(lockMatch[1]);
    const period = db.payPeriods.find((p) => p.id === pid);
    if (!period) throw new Error('Pay period not found.');
    period.status = 'LOCKED_PAID';
    for (const r of db.payrollResults.filter((x) => x.payPeriodId === pid)) {
      r.paymentStatus = 'PAID';
      r.bankReference = `RTGS-${period.periodCode}-${Date.now().toString().slice(-5)}`;
    }
    logAudit(db, 'PAYROLL', 'pay_periods', pid, 'LOCK_AND_PAY', `Locked & released bank transfer references for ${period.periodCode}`);
    saveDb(db);
    return period as T;
  }

  const revMatch = path.match(/^\/payroll\/reverse\/(\d+)$/);
  if (revMatch && method === 'POST') {
    const pid = Number(revMatch[1]);
    const period = db.payPeriods.find((p) => p.id === pid);
    if (!period) throw new Error('Pay period not found.');
    period.status = 'REVERSED';
    for (const r of db.payrollResults.filter((x) => x.payPeriodId === pid)) {
      r.paymentStatus = 'HOLD';
    }
    logAudit(db, 'PAYROLL', 'pay_periods', pid, 'REVERSE', `Reversed payroll period ${period.periodCode}`);
    saveDb(db);
    return period as T;
  }

  if (path === '/loans' && method === 'POST') {
    const principal = num(body.principalAmount);
    const count = Math.max(1, Number(body.installmentCount) || 6);
    const created = { id: nextId(db), documentNo: genDocNo('LN'), employeeId: Number(body.employeeId), loanType: body.loanType || 'SALARY_ADVANCE', principalAmount: moneyStr(principal), installmentCount: count, monthlyEmi: moneyStr(principal / count), disbursedDate: todayIso(), totalRecovered: '0.0000', balanceRemaining: moneyStr(principal), deductFromPayroll: true, status: 'ACTIVE', purpose: body.purpose || '' };
    db.loans.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/payroll/bonus-gratuity' && method === 'POST') {
    const base = num(body.eligibleWageBase);
    const years = num(body.qualifyingServiceYears, 5);
    const rate = num(body.ratePercent, 8.33);
    const computed = body.benefitType === 'GRATUITY' ? (15 / 26) * base * years : (base * 12 * rate) / 100;
    const created = { id: nextId(db), documentNo: genDocNo(body.benefitType === 'GRATUITY' ? 'GRT' : 'BNS'), employeeId: Number(body.employeeId), benefitType: body.benefitType, financialYear: body.financialYear || '2026-27', qualifyingServiceYears: dec2Str(years), eligibleWageBase: moneyStr(base), ratePercent: dec2Str(rate), computedAmount: moneyStr(computed), status: 'APPROVED' };
    db.bonusGratuity.unshift(created);
    saveDb(db);
    return created as T;
  }

  // WELFARE, SAFETY, EXIT
  if (path === '/welfare-safety' && method === 'GET') {
    return {
      canteen: db.canteen.map((c) => ({ ...c, employeeCode: eMap.get(c.employeeId)?.employeeCode || '', employeeName: eMap.get(c.employeeId)?.displayName || '' })),
      safety: db.safety.map((x) => ({ ...x, employeeName: x.employeeId ? eMap.get(x.employeeId)?.displayName || '' : 'Department-Wide', departmentName: dMap.get(x.departmentId) || '' })),
      appraisals: db.appraisals.map((a) => ({ ...a, employeeCode: eMap.get(a.employeeId)?.employeeCode || '', employeeName: eMap.get(a.employeeId)?.displayName || '' })),
      disciplinary: db.disciplinary.map((d) => ({ ...d, employeeCode: eMap.get(d.employeeId)?.employeeCode || '', employeeName: eMap.get(d.employeeId)?.displayName || '' })),
      separations: db.separations.map((x) => ({ ...x, employeeCode: eMap.get(x.employeeId)?.employeeCode || '', employeeName: eMap.get(x.employeeId)?.displayName || '' })),
      announcements: db.announcements,
      helpdesk: db.helpdesk.map((t) => ({ ...t, employeeName: t.employeeId ? eMap.get(t.employeeId)?.displayName || '' : 'Mill Staff' })),
    } as T;
  }

  if (path === '/canteen' && method === 'POST') {
    const created = { id: nextId(db), employeeId: Number(body.employeeId), transactionDate: body.transactionDate || todayIso(), mealSlot: body.mealSlot || 'LUNCH', itemName: body.itemName, quantity: Number(body.quantity) || 1, employeeAmount: moneyStr(num(body.employeeAmount, 15)), companySubsidy: moneyStr(num(body.companySubsidy, 35)) };
    db.canteen.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/safety-training' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('SAF'), recordType: body.recordType, employeeId: body.employeeId ? Number(body.employeeId) : null, departmentId: body.departmentId ? Number(body.departmentId) : null, title: body.title, eventDate: body.eventDate || todayIso(), severityOrScore: body.severityOrScore || 'PASS', lostWorkDays: Number(body.lostWorkDays) || 0, status: 'COMPLETED' };
    db.safety.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/appraisals' && method === 'POST') {
    const created = { id: nextId(db), employeeId: Number(body.employeeId), appraisalCycle: body.appraisalCycle || 'FY 2026-27', kpiTitle: body.kpiTitle, targetValue: body.targetValue || '100%', achievedValue: body.achievedValue || '95%', rating: dec2Str(num(body.rating, 4)), status: 'REVIEWED' };
    db.appraisals.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/disciplinary' && method === 'POST') {
    const created = { id: nextId(db), documentNo: genDocNo('DSC'), employeeId: Number(body.employeeId), caseCategory: body.caseCategory, incidentDate: body.incidentDate || todayIso(), allegationOrSummary: body.allegationOrSummary, status: 'SHOW_CAUSE_ISSUED' };
    db.disciplinary.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/separations' && method === 'POST') {
    const emp = eMap.get(Number(body.employeeId));
    const daily = num(emp?.dailyWageRate, 550);
    const created = { id: nextId(db), documentNo: genDocNo('FNF'), employeeId: Number(body.employeeId), separationType: body.separationType, resignationDate: todayIso(), lastWorkingDate: body.lastWorkingDate || todayIso(), unpaidWages: moneyStr(daily * 15), leaveEncashment: moneyStr(daily * 10), gratuityPayable: moneyStr(daily * 26 * 2), loanAndNoticeRecovery: '0.0000', netSettlementAmount: moneyStr(daily * 77), hrClearance: false, timeOfficeClearance: false, storesClearance: false, accountsClearance: false, status: 'IN_CLEARANCE' };
    db.separations.unshift(created);
    saveDb(db);
    return created as T;
  }

  const sepMatch = path.match(/^\/separations\/(\d+)\/clearance$/);
  if (sepMatch && method === 'PUT') {
    const sep = db.separations.find((x) => x.id === Number(sepMatch[1]));
    if (sep) {
      Object.assign(sep, body);
      if (sep.hrClearance && sep.timeOfficeClearance && sep.storesClearance && sep.accountsClearance) sep.status = 'SETTLED';
    }
    saveDb(db);
    return sep as T;
  }

  if (path === '/announcements' && method === 'POST') {
    const created = { id: nextId(db), title: body.title, message: body.message, audience: body.audience || 'ALL_MILL', priority: body.priority || 'NORMAL', publishedBy: 'Admin', publishedAt: new Date().toISOString() };
    db.announcements.unshift(created);
    saveDb(db);
    return created as T;
  }

  if (path === '/helpdesk' && method === 'POST') {
    const created = { id: nextId(db), ticketNumber: genDocNo('HDK'), employeeId: body.employeeId ? Number(body.employeeId) : null, category: body.category || 'PAYROLL', priority: body.priority || 'MEDIUM', subject: body.subject, description: body.description, status: 'OPEN' };
    db.helpdesk.unshift(created);
    saveDb(db);
    return created as T;
  }

  const hdkMatch = path.match(/^\/helpdesk\/(\d+)\/resolve$/);
  if (hdkMatch && method === 'PUT') {
    const t = db.helpdesk.find((x) => x.id === Number(hdkMatch[1]));
    if (t) t.status = 'RESOLVED';
    saveDb(db);
    return t as T;
  }

  // REPORTS
  const repMatch = path.match(/^\/reports\/(.+)$/);
  if (repMatch && method === 'GET') {
    const reportType = repMatch[1];
    if (reportType === 'employee-register') {
      return {
        title: 'Employee Master Register (Form-A Industrial Roll)',
        columns: ['Emp Code', 'Ticket No', 'Name', 'Department', 'Designation', 'Category', 'DOJ', 'Wage Basis', 'UAN', 'ESIC', 'Status'],
        rows: db.employees.map((e) => [e.employeeCode, e.ticketNo, e.displayName, dMap.get(e.departmentId) || '', dgMap.get(e.designationId) || '', cMap.get(e.categoryId)?.name || '', e.dateOfJoining, e.wageBasis, e.uanNumber || '-', e.esicNumber || '-', e.employmentStatus]),
      } as T;
    }
    if (reportType === 'bank-advice') {
      return {
        title: 'NEFT / RTGS Bank Salary Disbursement Advice',
        columns: ['Mode', 'Payslip No', 'Emp Code', 'Beneficiary Name', 'Bank Name', 'Account No', 'IFSC Code', 'Net Payable (INR)', 'Narration', 'Payment Status'],
        rows: db.payrollResults.map((r) => {
          const e = eMap.get(r.employeeId);
          const net = num(r.netPay);
          return [net >= 200000 ? 'RTGS' : 'NEFT', r.payslipNo, e?.employeeCode || '', e?.displayName || '', e?.bankName || '-', e?.bankAccountMasked || '-', e?.ifscCode || '-', net.toFixed(2), `SALARY ${r.payslipNo}`, r.paymentStatus];
        }),
      } as T;
    }
    if (reportType === 'pf-ecr') {
      return {
        title: 'EPF / PF Trust Electronic Challan-cum-Return (ECR)',
        columns: ['UAN', 'Emp Code', 'Employee Name', 'Payable Days', 'Gross Wages', 'EPF Employee (12%)', 'EPF Employer (13%)', 'Total PF Remittance'],
        rows: db.payrollResults.map((r) => {
          const e = eMap.get(r.employeeId);
          return [e?.uanNumber || 'PENDING', e?.employeeCode || '', e?.displayName || '', r.payableDays, num(r.grossEarnings).toFixed(2), num(r.epfEmployee).toFixed(2), num(r.epfEmployer).toFixed(2), (num(r.epfEmployee) + num(r.epfEmployer)).toFixed(2)];
        }),
      } as T;
    }
    if (reportType === 'esi-register') {
      return {
        title: 'ESIC Monthly Contribution Register',
        columns: ['ESIC IP No', 'Emp Code', 'Employee Name', 'Payable Days', 'Gross Wages', 'ESI Employee (0.75%)', 'ESI Employer (3.25%)', 'Total ESI'],
        rows: db.payrollResults.filter((r) => num(r.esiEmployee) > 0 || num(r.esiEmployer) > 0).map((r) => {
          const e = eMap.get(r.employeeId);
          return [e?.esicNumber || '-', e?.employeeCode || '', e?.displayName || '', r.payableDays, num(r.grossEarnings).toFixed(2), num(r.esiEmployee).toFixed(2), num(r.esiEmployer).toFixed(2), (num(r.esiEmployee) + num(r.esiEmployer)).toFixed(2)];
        }),
      } as T;
    }
    if (reportType === 'mp-pt-register' || reportType === 'wb-pt-register') {
      return {
        title: 'Professional Tax & LWF Deduction Register',
        columns: ['Emp Code', 'Employee Name', 'Department', 'Gross Wages (INR)', 'Professional Tax (INR)', 'LWF (INR)', 'TDS (INR)'],
        rows: db.payrollResults.map((r) => {
          const e = eMap.get(r.employeeId);
          return [e?.employeeCode || '', e?.displayName || '', e ? dMap.get(e.departmentId) || '' : '', num(r.grossEarnings).toFixed(2), num(r.professionalTax).toFixed(2), num(r.lwfEmployee).toFixed(2), num(r.tdsTax).toFixed(2)];
        }),
      } as T;
    }
    if (reportType === 'payroll-journal') {
      return {
        title: 'Balanced Payroll Accounting Journal Voucher (Dr / Cr)',
        columns: ['Journal Ref', 'Posting Date', 'GL Account Code', 'Account Name', 'Cost Center', 'Debit (INR)', 'Credit (INR)', 'Status'],
        rows: db.payrollJournals.map((j) => [j.journalRef, j.postingDate, j.accountCode, j.accountName, j.costCenterCode, num(j.debitAmount).toFixed(2), num(j.creditAmount).toFixed(2), j.postingStatus]),
      } as T;
    }
    if (reportType === 'muster-roll') {
      return {
        title: 'Daily Attendance & Muster Roll Register',
        columns: ['Date', 'Emp Code', 'Ticket No', 'Employee Name', 'In Time', 'Out Time', 'Net Mins', 'Late Mins', 'OT Mins', 'Status', 'Payable Day'],
        rows: db.dailyAttendance.map((a) => {
          const e = eMap.get(a.employeeId);
          return [a.workDate, e?.employeeCode || '', e?.ticketNo || '', e?.displayName || '', a.actualIn || '-', a.actualOut || '-', a.netWorkingMinutes, a.lateMinutes, a.eligibleOtMinutes, a.statusCode, a.payableDayFraction];
        }),
      } as T;
    }
    if (reportType === 'overtime-register') {
      return {
        title: 'Factories Act Overtime Register (Form 10)',
        columns: ['Doc No', 'Work Date', 'Emp Code', 'Employee Name', 'Day Type', 'Actual Extra (m)', 'Eligible (m)', 'Approved (m)', 'Multiplier', 'OT Amount (INR)', 'Compliance', 'Status'],
        rows: db.overtimeRecords.map((o) => {
          const e = eMap.get(o.employeeId);
          return [o.documentNo, o.workDate, e?.employeeCode || '', e?.displayName || '', o.dayType, o.actualExtraMinutes, o.eligibleMinutes, o.approvedMinutes, o.rateMultiplier, num(o.computedOtAmount).toFixed(2), o.complianceFlag, o.status];
        }),
      } as T;
    }
    if (reportType === 'piece-rate-register') {
      return {
        title: 'Piece-Rate Production & Minimum Wage Guarantee Sheet',
        columns: ['Doc No', 'Date', 'Emp Code', 'Employee Name', 'Machine', 'Produced', 'Accepted', 'Rejected', 'Piece Wage', 'Min Wage Top-Up', 'Incentive', 'Total Day Wage'],
        rows: db.productionEntries.map((p) => {
          const e = eMap.get(p.employeeId);
          return [p.documentNo, p.workDate, e?.employeeCode || '', e?.displayName || '', p.machineCode || '-', p.producedQty, p.acceptedQty, p.rejectedQty, num(p.pieceWageAmount).toFixed(2), num(p.minWageAdjustment).toFixed(2), num(p.incentiveAmount).toFixed(2), num(p.totalDayWage).toFixed(2)];
        }),
      } as T;
    }
    return {
      title: 'Consolidated Industrial Wage & Salary Register',
      columns: ['Payslip No', 'Emp Code', 'Employee Name', 'Payable Days', 'Basic+DA', 'Piece/Incentive', 'OT Wages', 'Gross Earnings', 'PF+ESI+PT', 'Loan+Canteen', 'Total Ded', 'Net Pay', 'Employer Cost'],
      rows: db.payrollResults.map((r) => {
        const e = eMap.get(r.employeeId);
        return [r.payslipNo, e?.employeeCode || '', e?.displayName || '', r.payableDays, (num(r.basicWage) + num(r.daAllowance)).toFixed(2), (num(r.pieceRateWages) + num(r.minWageAdjustment) + num(r.productionIncentive)).toFixed(2), num(r.overtimeWages).toFixed(2), num(r.grossEarnings).toFixed(2), (num(r.epfEmployee) + num(r.esiEmployee) + num(r.professionalTax) + num(r.lwfEmployee)).toFixed(2), (num(r.loanRecovery) + num(r.canteenRecovery)).toFixed(2), num(r.totalDeductions).toFixed(2), num(r.netPay).toFixed(2), num(r.totalEmployerCost).toFixed(2)];
      }),
    } as T;
  }

  // AUDIT TRAIL
  if (path === '/admin/audit' && method === 'GET') {
    const auth = await ensureLocalAuth();
    return {
      logs: db.auditLogs,
      users: [auth.user],
      settings: [],
    } as T;
  }

  throw new Error(`Endpoint ${method} ${path} is not available.`);
}
