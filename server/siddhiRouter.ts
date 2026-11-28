import crypto from 'crypto';
import express, { Request, Response } from 'express';
import { and, desc, eq, gte, lte, asc } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import * as s from '../src/db/schema.ts';
import { ensureSeeded } from '../src/db/seed.ts';
import { requireAuth, AuthRequest, verifyAdminCredentials, hashPassword } from '../src/middleware/auth.ts';

export const siddhiRouter = express.Router();

// ============================================================================
// HELPERS: Formatting, Audit Trail, Time Parsing & Statutory Calculation
// ============================================================================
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

function parseTimeToMinutes(hhmm: string): number {
  const parts = String(hhmm || '00:00').split(':');
  return (parseInt(parts[0] || '0', 10) || 0) * 60 + (parseInt(parts[1] || '0', 10) || 0);
}

function parseFlexiblePunchTime(raw: string): Date {
  if (!raw) return new Date();
  const trimmed = String(raw).trim();
  // Support Realtime Biometrics format: "Jul 30 2026 10:53:52:000AM"
  const rtMatch = trimmed.match(
    /^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})(?::\d{3})?(AM|PM)$/i
  );
  if (rtMatch) {
    const months: Record<string, number> = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
    };
    const m = months[rtMatch[1].toLowerCase()] ?? 0;
    const d = parseInt(rtMatch[2], 10);
    const y = parseInt(rtMatch[3], 10);
    let h = parseInt(rtMatch[4], 10);
    const min = parseInt(rtMatch[5], 10);
    const sec = parseInt(rtMatch[6], 10);
    const ampm = rtMatch[7].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return new Date(Date.UTC(y, m, d, h - 5, min - 30, sec));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function toIstDateAndTime(d: Date): { date: string; hhmm: string } {
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const iso = ist.toISOString();
  return { date: iso.slice(0, 10), hhmm: iso.slice(11, 16) };
}

async function writeAudit(
  req: AuthRequest,
  moduleCode: string,
  tableName: string,
  recordId: string | number,
  action: string,
  summary: string,
  oldValues?: unknown,
  newValues?: unknown
) {
  try {
    await db.insert(s.auditLogs).values({
      actorUid: req.dbUser?.uid || 'SYSTEM',
      actorName: req.dbUser?.displayName || 'System Engine',
      actorRole: req.dbUser?.role || 'ADMIN',
      moduleCode,
      tableName,
      recordId: String(recordId),
      action,
      summary,
      oldValues: oldValues ? (oldValues as Record<string, unknown>) : null,
      newValues: newValues ? (newValues as Record<string, unknown>) : null,
    });
  } catch (err) {
    console.error('Audit log write skipped:', err);
  }
}

async function recomputeAttendanceForPunch(
  employeeId: number,
  workDate: string,
  punchHHMM: string,
  source = 'BIOMETRIC'
) {
  const allShifts = await db.select().from(s.shifts);
  const rosterRows = await db
    .select()
    .from(s.dutyRosters)
    .where(and(eq(s.dutyRosters.employeeId, employeeId), eq(s.dutyRosters.dutyDate, workDate)));

  const shift =
    allShifts.find((sh) => sh.id === rosterRows[0]?.shiftId) ||
    allShifts.find((sh) => sh.code === 'GEN') ||
    allShifts[0];

  if (!shift) return;

  const existingRows = await db
    .select()
    .from(s.dailyAttendance)
    .where(and(eq(s.dailyAttendance.employeeId, employeeId), eq(s.dailyAttendance.workDate, workDate)));

  const existing = existingRows[0];
  if (existing?.isLocked) return;

  let actualIn = existing?.actualIn || punchHHMM;
  let actualOut = existing?.actualOut || null;
  let punchCount = (existing?.punchCount || 0) + 1;

  if (existing) {
    if (punchHHMM < actualIn && !shift.crossMidnight) {
      actualOut = actualOut || actualIn;
      actualIn = punchHHMM;
    } else if (punchHHMM !== actualIn) {
      actualOut = punchHHMM;
    }
  }

  let grossMinutes = 0;
  let netWorkingMinutes = 0;
  let lateMinutes = 0;
  let earlyGoingMinutes = 0;
  let eligibleOtMinutes = 0;
  let statusCode = 'MP';
  let payableDayFraction = '0.00';

  const schedInMin = parseTimeToMinutes(shift.startTime);
  const schedOutMin = parseTimeToMinutes(shift.endTime);
  const inMin = parseTimeToMinutes(actualIn);

  if (inMin > schedInMin + shift.lateGraceMinutes) {
    lateMinutes = inMin - schedInMin;
  }

  if (actualOut) {
    let outMin = parseTimeToMinutes(actualOut);
    if (shift.crossMidnight || outMin < inMin) {
      outMin += 24 * 60;
    }
    grossMinutes = Math.max(0, outMin - inMin);
    netWorkingMinutes = Math.max(0, grossMinutes - shift.breakMinutes);

    let effectiveSchedOut = schedOutMin;
    if (shift.crossMidnight && effectiveSchedOut <= schedInMin) {
      effectiveSchedOut += 24 * 60;
    }
    if (outMin < effectiveSchedOut - shift.earlyGraceMinutes) {
      earlyGoingMinutes = effectiveSchedOut - outMin;
    }
    if (netWorkingMinutes > shift.standardWorkingMinutes) {
      eligibleOtMinutes = netWorkingMinutes - shift.standardWorkingMinutes;
    }

    if (netWorkingMinutes >= shift.fullDayMinMinutes) {
      statusCode = 'P';
      payableDayFraction = '1.00';
    } else if (netWorkingMinutes >= shift.halfDayMinMinutes) {
      statusCode = 'HD';
      payableDayFraction = '0.50';
    } else {
      statusCode = 'A';
      payableDayFraction = '0.00';
    }
  }

  if (existing) {
    await db
      .update(s.dailyAttendance)
      .set({
        actualIn,
        actualOut,
        punchCount,
        grossMinutes,
        breakMinutes: shift.breakMinutes,
        netWorkingMinutes,
        lateMinutes,
        earlyGoingMinutes,
        shortfallMinutes: Math.max(0, shift.standardWorkingMinutes - netWorkingMinutes),
        eligibleOtMinutes,
        statusCode,
        payableDayFraction,
        source,
        updatedAt: new Date(),
      })
      .where(eq(s.dailyAttendance.id, existing.id));
  } else {
    await db.insert(s.dailyAttendance).values({
      employeeId,
      workDate,
      shiftId: shift.id,
      scheduledIn: shift.startTime,
      scheduledOut: shift.endTime,
      actualIn,
      actualOut,
      punchCount,
      grossMinutes,
      breakMinutes: shift.breakMinutes,
      netWorkingMinutes,
      lateMinutes,
      earlyGoingMinutes,
      shortfallMinutes: Math.max(0, shift.standardWorkingMinutes - netWorkingMinutes),
      eligibleOtMinutes,
      statusCode,
      payableDayFraction,
      isLocked: false,
      source,
    });
  }
}

// ============================================================================
// PUBLIC HARDWARE WEBHOOK (Realtime / ADMS Biometric Terminals)
// ============================================================================
export async function biometricPublicWebhookHandler(req: Request, res: Response) {
  try {
    await ensureSeeded();
    const rawItems: Array<{ cardNo: string; punchTime: string; deviceSerial: string; direction?: string }> = [];

    if (Array.isArray(req.body)) {
      for (const row of req.body) {
        const cardNo = String(row.cardNo || row.CardNo || row['Card No.'] || row.EmpCode || row.userId || '').trim();
        const punchTime = String(row.punchTime || row.PunchDateTime || row['Punch Date-Time'] || row.timestamp || '').trim();
        const deviceSerial = String(row.deviceSerial || row.DeviceSrNo || row['Device Sr. No.'] || row.SN || 'RSS202508123408').trim();
        if (cardNo && punchTime) rawItems.push({ cardNo, punchTime, deviceSerial, direction: row.direction });
      }
    } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
      const records = Array.isArray(req.body.punches) ? req.body.punches : [req.body];
      for (const row of records) {
        const cardNo = String(row.cardNo || row.CardNo || row['Card No.'] || row.EmpCode || row.userId || req.query.pin || '').trim();
        const punchTime = String(row.punchTime || row.PunchDateTime || row['Punch Date-Time'] || row.timestamp || req.query.time || '').trim();
        const deviceSerial = String(row.deviceSerial || row.DeviceSrNo || row['Device Sr. No.'] || row.SN || req.query.SN || 'RSS202508123408').trim();
        if (cardNo && punchTime) rawItems.push({ cardNo, punchTime, deviceSerial, direction: row.direction });
      }
    } else if (req.query.pin) {
      rawItems.push({
        cardNo: String(req.query.pin),
        punchTime: String(req.query.time || new Date().toISOString()),
        deviceSerial: String(req.query.SN || 'RSS202508123408'),
      });
    }

    if (rawItems.length === 0) {
      return res.json({ status: 'OK', message: 'SIDDHI HRMS ADMS Biometric Webhook Ready', accepted: 0 });
    }

    const allEmployees = await db.select().from(s.employees);
    const allDevices = await db.select().from(s.biometricDevices);
    let inserted = 0;
    let duplicates = 0;

    for (const item of rawItems) {
      const punchDt = parseFlexiblePunchTime(item.punchTime);
      const hash = crypto
        .createHash('sha256')
        .update(`${item.deviceSerial}|${item.cardNo}|${punchDt.toISOString()}`)
        .digest('hex');

      const emp = allEmployees.find(
        (e) =>
          String(e.cardNo || '') === item.cardNo ||
          e.employeeCode.toLowerCase() === item.cardNo.toLowerCase() ||
          e.ticketNo.toLowerCase() === item.cardNo.toLowerCase()
      );
      const dev = allDevices.find((d) => d.serialNumber === item.deviceSerial);

      const resInsert = await db
        .insert(s.biometricRawPunches)
        .values({
          deviceId: dev?.id || null,
          deviceSerial: item.deviceSerial,
          deviceUserCode: item.cardNo,
          employeeId: emp?.id || null,
          punchDateTime: punchDt,
          punchDirection: item.direction || 'AUTO',
          verificationMode: 'BIOMETRIC',
          rawPayloadHash: hash,
          status: emp ? 'PROCESSED' : 'UNKNOWN_EMPLOYEE',
        })
        .onConflictDoNothing()
        .returning();

      if (resInsert.length === 0) {
        duplicates++;
      } else {
        inserted++;
        if (dev) {
          await db
            .update(s.biometricDevices)
            .set({ lastHeartbeatAt: new Date(), lastSyncAt: new Date(), deviceStatus: 'ONLINE' })
            .where(eq(s.biometricDevices.id, dev.id));
        }
        if (emp) {
          const ist = toIstDateAndTime(punchDt);
          await recomputeAttendanceForPunch(emp.id, ist.date, ist.hhmm, 'BIOMETRIC');
        }
      }
    }

    return res.json({ status: 'OK', inserted, duplicates, totalReceived: rawItems.length });
  } catch (error) {
    console.error('Biometric webhook error:', error);
    return res.status(500).json({ error: 'Failed to ingest biometric punch payload' });
  }
}

// ============================================================================
// ALL ROUTES BELOW REQUIRE FIREBASE AUTHENTICATION + LAZY SEEDING
// ============================================================================
siddhiRouter.use(requireAuth);

siddhiRouter.use(async (_req, res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (error) {
    console.error('Database initialization error:', error);
    res.status(500).json({ error: 'Unable to initialize HRMS workspace data. Please retry.' });
  }
});

// ============================================================================
// AUTH PROFILE & USER PREFERENCES (Role Persona & Language Switcher)
// ============================================================================
siddhiRouter.get('/auth/me', async (req: AuthRequest, res: Response) => {
  try {
    const [u] = await db.select().from(s.users).where(eq(s.users.uid, req.dbUser!.uid));
    return res.json({ user: u });
  } catch (error) {
    console.error('GET /auth/me failed:', error);
    return res.status(500).json({ error: 'Could not load authenticated profile.' });
  }
});

siddhiRouter.put('/auth/preferences', async (req: AuthRequest, res: Response) => {
  try {
    const { role, preferredLang } = req.body;
    const validRoles = ['ADMIN', 'HR_MANAGER', 'TIME_OFFICE', 'PAYROLL_OFFICER', 'ACCOUNTS', 'DEPT_HEAD', 'EMPLOYEE', 'AUDITOR'];
    const validLangs = ['en', 'bn', 'hi'];
    const updates: Partial<typeof s.users.$inferInsert> = { updatedAt: new Date() };
    if (role && validRoles.includes(role)) updates.role = role;
    if (preferredLang && validLangs.includes(preferredLang)) updates.preferredLang = preferredLang;

    const [updated] = await db
      .update(s.users)
      .set(updates)
      .where(eq(s.users.uid, req.dbUser!.uid))
      .returning();

    return res.json({ user: updated });
  } catch (error) {
    console.error('PUT /auth/preferences failed:', error);
    return res.status(500).json({ error: 'Failed to update user preferences.' });
  }
});

siddhiRouter.post('/auth/change-password', async (req: AuthRequest, res: Response) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!currentPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Current password and a new password (min 8 characters) are required.' });
    }
    const valid = await verifyAdminCredentials(req.dbUser?.displayName || 'Admin', currentPassword);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const newHash = hashPassword(newPassword);
    await db
      .insert(s.systemSettings)
      .values({
        settingKey: 'auth_admin_password_hash',
        settingValue: newHash,
        dataType: 'SECRET',
        description: 'Salted scrypt password hash for primary administrator',
        isEncrypted: true,
      })
      .onConflictDoUpdate({
        target: s.systemSettings.settingKey,
        set: { settingValue: newHash, updatedAt: new Date() },
      });

    await writeAudit(req, 'SECURITY', 'system_settings', 'auth_admin_password_hash', 'PASSWORD_CHANGE', 'Administrator updated sign-in password');
    return res.json({ status: 'OK', message: 'Password updated successfully.' });
  } catch (error) {
    console.error('POST /auth/change-password failed:', error);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

// ============================================================================
// MODULE 01: MULTI-PERSONA ENTERPRISE DASHBOARD
// ============================================================================
siddhiRouter.get('/dashboard', async (_req: AuthRequest, res: Response) => {
  try {
    const [
      allDepts,
      allCats,
      allShifts,
      allEmployees,
      allAttendance,
      allDevices,
      allLeaves,
      allRegs,
      allOt,
      allProd,
      allPeriods,
      allPayroll,
      allContractors,
      allReqs,
      allAnnouncements,
      allSafety,
      allSeparations,
      allTickets,
    ] = await Promise.all([
      db.select().from(s.departments),
      db.select().from(s.employeeCategories),
      db.select().from(s.shifts),
      db.select().from(s.employees),
      db.select().from(s.dailyAttendance).orderBy(desc(s.dailyAttendance.workDate)),
      db.select().from(s.biometricDevices),
      db.select().from(s.leaveApplications),
      db.select().from(s.attendanceRegularisations),
      db.select().from(s.overtimeRecords),
      db.select().from(s.workerProductionEntries),
      db.select().from(s.payPeriods).orderBy(desc(s.payPeriods.periodStart)),
      db.select().from(s.payrollResults),
      db.select().from(s.contractors),
      db.select().from(s.manpowerRequisitions),
      db.select().from(s.announcements).orderBy(desc(s.announcements.publishedAt)),
      db.select().from(s.safetyTrainingRecords),
      db.select().from(s.employeeSeparations),
      db.select().from(s.helpdeskTickets),
    ]);

    const activeEmps = allEmployees.filter((e) => e.employmentStatus === 'ACTIVE' || e.employmentStatus === 'PROBATION');
    const latestAttDate = allAttendance[0]?.workDate || todayIso();
    const todayAtt = allAttendance.filter((a) => a.workDate === latestAttDate);

    const presentCount = todayAtt.filter((a) => ['P', 'HD', 'OD', 'CO'].includes(a.statusCode)).length;
    const absentCount = todayAtt.filter((a) => a.statusCode === 'A').length;
    const missingPunchCount = todayAtt.filter((a) => a.statusCode === 'MP').length;
    const lateCount = todayAtt.filter((a) => a.lateMinutes > 0).length;

    const categoryBreakdown = allCats.map((cat) => ({
      code: cat.code,
      name: cat.name,
      wageBasis: cat.wageBasis,
      count: activeEmps.filter((e) => e.categoryId === cat.id).length,
    }));

    const deptStrength = allDepts.map((d) => {
      const actual = activeEmps.filter((e) => e.departmentId === d.id).length;
      const present = todayAtt.filter((a) => {
        const emp = activeEmps.find((e) => e.id === a.employeeId);
        return emp?.departmentId === d.id && ['P', 'HD', 'OD'].includes(a.statusCode);
      }).length;
      return {
        id: d.id,
        code: d.code,
        name: d.name,
        sanctioned: d.sanctionedStrength,
        actual,
        present,
        variance: actual - d.sanctionedStrength,
      };
    });

    const shiftCoverage = allShifts.map((sh) => ({
      code: sh.code,
      name: sh.name,
      timing: `${sh.startTime} - ${sh.endTime}`,
      crossMidnight: sh.crossMidnight,
      present: todayAtt.filter((a) => a.shiftId === sh.id && ['P', 'HD', 'OD'].includes(a.statusCode)).length,
      missingPunch: todayAtt.filter((a) => a.shiftId === sh.id && a.statusCode === 'MP').length,
      late: todayAtt.filter((a) => a.shiftId === sh.id && a.lateMinutes > 0).length,
    }));

    const pendingLeaves = allLeaves.filter((l) => l.status === 'PENDING').length;
    const pendingRegs = allRegs.filter((r) => r.status === 'PENDING').length;
    const pendingOt = allOt.filter((o) => o.status === 'PENDING' || o.status === 'COMPLIANCE_REVIEW').length;
    const complianceOtCount = allOt.filter((o) => o.status === 'COMPLIANCE_REVIEW' || o.complianceFlag !== 'NORMAL').length;

    const totalPieceRateWages = allProd.reduce((acc, p) => acc + num(p.totalDayWage), 0);
    const totalMinWageTopUp = allProd.reduce((acc, p) => acc + num(p.minWageAdjustment), 0);
    const totalIncentives = allProd.reduce((acc, p) => acc + num(p.incentiveAmount), 0);

    const latestPeriod = allPeriods[0] || null;
    const latestResults = latestPeriod ? allPayroll.filter((r) => r.payPeriodId === latestPeriod.id) : [];

    const nowDate = new Date();
    const in90Days = new Date(nowDate.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const in365Days = new Date(nowDate.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const upcomingRetirements = activeEmps
      .filter((e) => e.retirementDate && e.retirementDate <= in365Days)
      .map((e) => ({
        id: e.id,
        employeeCode: e.employeeCode,
        ticketNo: e.ticketNo,
        displayName: e.displayName,
        retirementDate: e.retirementDate,
      }));

    const expiringLicences = allContractors
      .filter((c) => c.licenceExpiryDate && c.licenceExpiryDate <= in90Days)
      .map((c) => ({
        id: c.id,
        name: c.name,
        licenceNumber: c.licenceNumber,
        licenceExpiryDate: c.licenceExpiryDate,
        complianceScore: c.complianceScore,
      }));

    return res.json({
      summary: {
        activeHeadcount: activeEmps.length,
        sanctionedTotal: allDepts.reduce((sum, d) => sum + d.sanctionedStrength, 0),
        attendanceDate: latestAttDate,
        presentCount,
        absentCount,
        missingPunchCount,
        lateCount,
        onlineDevices: allDevices.filter((d) => d.deviceStatus === 'ONLINE').length,
        totalDevices: allDevices.length,
        pendingApprovals: pendingLeaves + pendingRegs + pendingOt,
        pendingLeaves,
        pendingRegs,
        pendingOt,
        complianceOtCount,
        totalOtHours: allOt.reduce((sum, o) => sum + o.eligibleMinutes / 60, 0),
        totalOtAmount: allOt.reduce((sum, o) => sum + num(o.computedOtAmount), 0),
        totalPieceRateWages,
        totalMinWageTopUp,
        totalIncentives,
        openRequisitions: allReqs.filter((r) => r.status !== 'CLOSED').length,
        openSeparations: allSeparations.filter((x) => x.status !== 'SETTLED').length,
        openHelpdesk: allTickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
        safetyIncidents: allSafety.filter((x) => x.recordType === 'SAFETY_INCIDENT').length,
      },
      latestPeriod,
      latestPayrollTotals: {
        processedCount: latestResults.length,
        gross: latestResults.reduce((s1, r) => s1 + num(r.grossEarnings), 0),
        deductions: latestResults.reduce((s1, r) => s1 + num(r.totalDeductions), 0),
        netPay: latestResults.reduce((s1, r) => s1 + num(r.netPay), 0),
        employerCost: latestResults.reduce((s1, r) => s1 + num(r.totalEmployerCost), 0),
      },
      categoryBreakdown,
      deptStrength,
      shiftCoverage,
      devices: allDevices,
      upcomingRetirements,
      expiringLicences,
      announcements: allAnnouncements.slice(0, 6),
    });
  } catch (error) {
    console.error('GET /dashboard failed:', error);
    return res.status(500).json({ error: 'Unable to load enterprise dashboard metrics.' });
  }
});

// ============================================================================
// MODULE 02 & 12: ORGANISATION MASTERS, SHIFTS, HOLIDAYS & STATUTORY RULES
// ============================================================================
siddhiRouter.get('/masters', async (_req: AuthRequest, res: Response) => {
  try {
    const [
      costCenters,
      departments,
      sections,
      workstations,
      grades,
      designations,
      categories,
      skills,
      shifts,
      holidays,
      leaveTypes,
      productionActivities,
      statutoryRules,
    ] = await Promise.all([
      db.select().from(s.costCenters).orderBy(asc(s.costCenters.code)),
      db.select().from(s.departments).orderBy(asc(s.departments.code)),
      db.select().from(s.sections).orderBy(asc(s.sections.code)),
      db.select().from(s.workstations).orderBy(asc(s.workstations.machineCode)),
      db.select().from(s.grades).orderBy(asc(s.grades.gradeLevel)),
      db.select().from(s.designations).orderBy(asc(s.designations.name)),
      db.select().from(s.employeeCategories).orderBy(asc(s.employeeCategories.code)),
      db.select().from(s.skills).orderBy(asc(s.skills.code)),
      db.select().from(s.shifts).orderBy(asc(s.shifts.code)),
      db.select().from(s.holidays).orderBy(asc(s.holidays.holidayDate)),
      db.select().from(s.leaveTypes).orderBy(asc(s.leaveTypes.code)),
      db.select().from(s.productionActivities).orderBy(asc(s.productionActivities.code)),
      db.select().from(s.statutoryRules).orderBy(asc(s.statutoryRules.schemeCode)),
    ]);

    return res.json({
      costCenters,
      departments,
      sections,
      workstations,
      grades,
      designations,
      categories,
      skills,
      shifts,
      holidays,
      leaveTypes,
      productionActivities,
      statutoryRules,
    });
  } catch (error) {
    console.error('GET /masters failed:', error);
    return res.status(500).json({ error: 'Failed to load organisation masters.' });
  }
});

siddhiRouter.post('/masters/departments', async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, costCenterId, sanctionedStrength, description } = req.body;
    if (!code || !name) return res.status(400).json({ error: 'Department code and name are required.' });
    const [created] = await db
      .insert(s.departments)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        costCenterId: costCenterId ? Number(costCenterId) : null,
        sanctionedStrength: Number(sanctionedStrength) || 0,
        description: description || null,
      })
      .returning();
    await writeAudit(req, 'MASTERS', 'departments', created.id, 'CREATE', `Created department ${created.code} - ${created.name}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/departments failed:', error);
    return res.status(400).json({ error: 'Could not create department (check for duplicate code).' });
  }
});

siddhiRouter.post('/masters/sections', async (req: AuthRequest, res: Response) => {
  try {
    const { departmentId, code, name, description } = req.body;
    if (!departmentId || !code || !name) return res.status(400).json({ error: 'Department, code and name are required.' });
    const [created] = await db
      .insert(s.sections)
      .values({
        departmentId: Number(departmentId),
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        description: description || null,
      })
      .returning();
    await writeAudit(req, 'MASTERS', 'sections', created.id, 'CREATE', `Created section ${created.code}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/sections failed:', error);
    return res.status(400).json({ error: 'Could not create section.' });
  }
});

siddhiRouter.post('/masters/designations', async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, gradeId, skillCategory } = req.body;
    if (!code || !name) return res.status(400).json({ error: 'Designation code and name are required.' });
    const [created] = await db
      .insert(s.designations)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        gradeId: gradeId ? Number(gradeId) : null,
        skillCategory: skillCategory || 'SKILLED',
      })
      .returning();
    await writeAudit(req, 'MASTERS', 'designations', created.id, 'CREATE', `Created designation ${created.name}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/designations failed:', error);
    return res.status(400).json({ error: 'Could not create designation.' });
  }
});

siddhiRouter.post('/masters/shifts', async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, startTime, endTime, crossMidnight, standardWorkingMinutes, breakMinutes, lateGraceMinutes, shiftAllowance } = req.body;
    if (!code || !name || !startTime || !endTime) return res.status(400).json({ error: 'Shift code, name, startTime and endTime are required.' });
    const [created] = await db
      .insert(s.shifts)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        startTime,
        endTime,
        crossMidnight: Boolean(crossMidnight),
        standardWorkingMinutes: Number(standardWorkingMinutes) || 480,
        breakMinutes: Number(breakMinutes) || 30,
        lateGraceMinutes: Number(lateGraceMinutes) || 15,
        shiftAllowance: moneyStr(num(shiftAllowance)),
      })
      .returning();
    await writeAudit(req, 'SHIFTS', 'shifts', created.id, 'CREATE', `Created shift ${created.code} (${created.startTime}-${created.endTime})`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/shifts failed:', error);
    return res.status(400).json({ error: 'Could not create shift.' });
  }
});

siddhiRouter.post('/masters/holidays', async (req: AuthRequest, res: Response) => {
  try {
    const { holidayDate, name, holidayType, isPaid, financialYear } = req.body;
    if (!holidayDate || !name) return res.status(400).json({ error: 'Holiday date and name are required.' });
    const [created] = await db
      .insert(s.holidays)
      .values({
        holidayDate,
        name: String(name).trim(),
        holidayType: holidayType || 'FESTIVAL',
        isPaid: isPaid !== false,
        financialYear: financialYear || '2026-27',
      })
      .returning();
    await writeAudit(req, 'HOLIDAYS', 'holidays', created.id, 'CREATE', `Added holiday ${created.name} (${created.holidayDate})`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/holidays failed:', error);
    return res.status(400).json({ error: 'Could not add holiday (date may already exist).' });
  }
});

siddhiRouter.post('/masters/production-activities', async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, departmentId, unitName, ratePerUnit, minDailyWageGuarantee, dailyTargetQty, incentivePerExcessUnit } = req.body;
    if (!code || !name || !departmentId) return res.status(400).json({ error: 'Code, name, and department are required.' });
    const [created] = await db
      .insert(s.productionActivities)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        departmentId: Number(departmentId),
        unitName: unitName || 'Bales',
        ratePerUnit: moneyStr(num(ratePerUnit, 25)),
        minDailyWageGuarantee: moneyStr(num(minDailyWageGuarantee, 485)),
        dailyTargetQty: dec2Str(num(dailyTargetQty, 20)),
        incentivePerExcessUnit: moneyStr(num(incentivePerExcessUnit, 12)),
      })
      .returning();
    await writeAudit(req, 'PIECE_RATE', 'production_activities', created.id, 'CREATE', `Created piece-rate activity ${created.name}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /masters/production-activities failed:', error);
    return res.status(400).json({ error: 'Could not create production activity.' });
  }
});

siddhiRouter.put('/masters/statutory-rules/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { wageCeiling, employeeRatePercent, employerRatePercent, effectiveFrom, legalReference, isVerified, slabConfigJson } = req.body;
    const [existing] = await db.select().from(s.statutoryRules).where(eq(s.statutoryRules.id, id));
    if (!existing) return res.status(404).json({ error: 'Statutory rule not found.' });

    const [updated] = await db
      .update(s.statutoryRules)
      .set({
        wageCeiling: wageCeiling !== undefined ? moneyStr(num(wageCeiling)) : existing.wageCeiling,
        employeeRatePercent: employeeRatePercent !== undefined ? moneyStr(num(employeeRatePercent)) : existing.employeeRatePercent,
        employerRatePercent: employerRatePercent !== undefined ? moneyStr(num(employerRatePercent)) : existing.employerRatePercent,
        effectiveFrom: effectiveFrom || existing.effectiveFrom,
        legalReference: legalReference ?? existing.legalReference,
        isVerified: isVerified !== undefined ? Boolean(isVerified) : existing.isVerified,
        slabConfigJson: slabConfigJson !== undefined ? slabConfigJson : existing.slabConfigJson,
        updatedAt: new Date(),
      })
      .where(eq(s.statutoryRules.id, id))
      .returning();

    await writeAudit(req, 'STATUTORY', 'statutory_rules', id, 'UPDATE', `Updated statutory rule ${updated.schemeCode}`, existing, updated);
    return res.json(updated);
  } catch (error) {
    console.error('PUT /masters/statutory-rules/:id failed:', error);
    return res.status(400).json({ error: 'Failed to update statutory configuration.' });
  }
});

// ============================================================================
// MODULE 03: EMPLOYEE MASTER & LIFECYCLE
// ============================================================================
siddhiRouter.get('/employees', async (_req: AuthRequest, res: Response) => {
  try {
    const [emps, depts, secs, desigs, cats, contractors] = await Promise.all([
      db.select().from(s.employees).orderBy(asc(s.employees.employeeCode)),
      db.select().from(s.departments),
      db.select().from(s.sections),
      db.select().from(s.designations),
      db.select().from(s.employeeCategories),
      db.select().from(s.contractors),
    ]);

    const deptMap = new Map(depts.map((d) => [d.id, d.name]));
    const secMap = new Map(secs.map((x) => [x.id, x.name]));
    const desigMap = new Map(desigs.map((d) => [d.id, d.name]));
    const catMap = new Map(cats.map((c) => [c.id, c]));
    const conMap = new Map(contractors.map((c) => [c.id, c.name]));

    const enriched = emps.map((e) => ({
      ...e,
      departmentName: deptMap.get(e.departmentId) || 'Unassigned',
      sectionName: e.sectionId ? secMap.get(e.sectionId) || '' : '',
      designationName: desigMap.get(e.designationId) || '',
      categoryName: catMap.get(e.categoryId)?.name || '',
      categoryCode: catMap.get(e.categoryId)?.code || '',
      contractorName: e.contractorId ? conMap.get(e.contractorId) || '' : null,
    }));

    return res.json({ employees: enriched });
  } catch (error) {
    console.error('GET /employees failed:', error);
    return res.status(500).json({ error: 'Failed to load employee directory.' });
  }
});

siddhiRouter.post('/employees', async (req: AuthRequest, res: Response) => {
  try {
    const b = req.body;
    if (!b.employeeCode || !b.ticketNo || !b.firstName || !b.departmentId || !b.designationId || !b.categoryId) {
      return res.status(400).json({ error: 'Employee Code, Ticket No, First Name, Department, Designation and Category are required.' });
    }

    const dob = b.dateOfBirth || '1992-01-01';
    const [cat] = await db.select().from(s.employeeCategories).where(eq(s.employeeCategories.id, Number(b.categoryId)));
    const retAge = cat?.retirementAge || 58;
    const retYear = parseInt(dob.slice(0, 4), 10) + retAge;
    const retirementDate = b.retirementDate || `${retYear}${dob.slice(4)}`;

    const displayName = `${String(b.firstName).trim()} ${String(b.lastName || '').trim()}`.trim();

    const [created] = await db
      .insert(s.employees)
      .values({
        employeeCode: String(b.employeeCode).trim().toUpperCase(),
        ticketNo: String(b.ticketNo).trim().toUpperCase(),
        cardNo: b.cardNo ? String(b.cardNo).trim() : null,
        firstName: String(b.firstName).trim(),
        lastName: String(b.lastName || '').trim(),
        displayName,
        fatherOrSpouseName: b.fatherOrSpouseName || null,
        gender: b.gender || 'MALE',
        dateOfBirth: dob,
        bloodGroup: b.bloodGroup || null,
        mobileNo: b.mobileNo || null,
        email: b.email || null,
        address: b.address || null,
        emergencyContactName: b.emergencyContactName || null,
        emergencyContactPhone: b.emergencyContactPhone || null,
        dateOfJoining: b.dateOfJoining || todayIso(),
        retirementDate,
        departmentId: Number(b.departmentId),
        sectionId: b.sectionId ? Number(b.sectionId) : null,
        designationId: Number(b.designationId),
        gradeId: b.gradeId ? Number(b.gradeId) : null,
        categoryId: Number(b.categoryId),
        contractorId: b.contractorId ? Number(b.contractorId) : null,
        wageBasis: b.wageBasis || cat?.wageBasis || 'DAILY',
        payCycle: b.payCycle || cat?.payFrequency || 'MONTHLY',
        dailyWageRate: moneyStr(num(b.dailyWageRate, 550)),
        monthlyGrossSalary: moneyStr(num(b.monthlyGrossSalary, num(b.dailyWageRate, 550) * 26)),
        uanNumber: b.uanNumber || null,
        pfNumber: b.pfNumber || null,
        esicNumber: b.esicNumber || null,
        panMasked: b.panMasked || null,
        aadhaarMasked: b.aadhaarMasked || null,
        bankName: b.bankName || null,
        bankAccountMasked: b.bankAccountMasked || null,
        ifscCode: b.ifscCode || null,
        nomineeName: b.nomineeName || null,
        nomineeRelation: b.nomineeRelation || null,
        pfApplicable: b.pfApplicable !== false,
        pfTrustApplicable: Boolean(b.pfTrustApplicable),
        esiApplicable: b.esiApplicable !== false,
        ptApplicable: b.ptApplicable !== false,
        lwfApplicable: b.lwfApplicable !== false,
        tdsApplicable: Boolean(b.tdsApplicable),
        employmentStatus: b.employmentStatus || 'ACTIVE',
      })
      .returning();

    // Auto-credit opening leave ledger for PL/CL/SL
    const lTypes = await db.select().from(s.leaveTypes);
    for (const lt of lTypes.filter((x) => ['PL', 'CL', 'SL'].includes(x.code))) {
      await db.insert(s.leaveLedger).values({
        employeeId: created.id,
        leaveTypeId: lt.id,
        transactionDate: todayIso(),
        creditDays: lt.annualEntitlement,
        debitDays: '0.00',
        sourceType: 'OPENING',
        sourceRef: `JOIN-${created.employeeCode}`,
        remarks: 'Auto opening credit on employee onboarding',
      });
    }

    // Auto-generate Mill Onboarding Checklist
    const due = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await db.insert(s.onboardingTasks).values([
      { employeeId: created.id, checklistName: 'Aadhaar, PAN & Bank KYC Verification', category: 'DOCUMENTATION', responsibleRole: 'HR_MANAGER', dueDate: due },
      { employeeId: created.id, checklistName: 'Mill Factory Medical & Eye Fitness Test', category: 'MEDICAL', responsibleRole: 'HR_MANAGER', dueDate: due },
      { employeeId: created.id, checklistName: 'Shopfloor Machine & Fire Safety Induction', category: 'SAFETY_INDUCTION', responsibleRole: 'DEPT_HEAD', dueDate: due },
      { employeeId: created.id, checklistName: 'Biometric Enrolment & Gate Ticket Card Issue', category: 'ID_CARD', responsibleRole: 'TIME_OFFICE', dueDate: due },
      { employeeId: created.id, checklistName: 'UAN / EPF / ESIC Statutory Registration', category: 'STATUTORY', responsibleRole: 'PAYROLL_OFFICER', dueDate: due },
      { employeeId: created.id, checklistName: 'Safety Shoes, Ear Plugs & PPE Uniform Issue', category: 'PPE_UNIFORM', responsibleRole: 'DEPT_HEAD', dueDate: due },
    ]);

    // Auto-save Salary Structure if breakup fields were provided on creation
    if (b.basicPay !== undefined || b.daAllowance !== undefined || b.hraAllowance !== undefined) {
      const basicPay = Math.max(0, num(b.basicPay));
      const daAllowance = Math.max(0, num(b.daAllowance));
      const hraAllowance = Math.max(0, num(b.hraAllowance));
      const conveyanceAllowance = Math.max(0, num(b.conveyanceAllowance));
      const medicalAllowance = Math.max(0, num(b.medicalAllowance));
      const specialAllowance = Math.max(0, num(b.specialAllowance));
      const otherAllowance = Math.max(0, num(b.otherAllowance));
      const grossSum = basicPay + daAllowance + hraAllowance + conveyanceAllowance + medicalAllowance + specialAllowance + otherAllowance;
      if (grossSum > 0) {
        const rules = await db.select().from(s.statutoryRules);
        const calc = computeSalaryBreakupMetrics(created, {
          basicPay,
          daAllowance,
          hraAllowance,
          conveyanceAllowance,
          medicalAllowance,
          specialAllowance,
          otherAllowance,
          pfOnFullBasic: Boolean(b.pfOnFullBasic),
        }, rules);

        await db.insert(s.employeeSalaryStructures).values({
          employeeId: created.id,
          effectiveFrom: b.effectiveFrom || created.dateOfJoining || todayIso(),
          basicPay: moneyStr(basicPay),
          daAllowance: moneyStr(daAllowance),
          hraAllowance: moneyStr(hraAllowance),
          conveyanceAllowance: moneyStr(conveyanceAllowance),
          medicalAllowance: moneyStr(medicalAllowance),
          specialAllowance: moneyStr(specialAllowance),
          otherAllowance: moneyStr(otherAllowance),
          monthlyGross: moneyStr(calc.monthlyGross),
          dailyWageRate: moneyStr(calc.dailyWageRate),
          employerEpfMonthly: moneyStr(calc.epfEmployer),
          employerEsiMonthly: moneyStr(calc.esiEmployer),
          monthlyCtc: moneyStr(calc.monthlyCtc),
          annualCtc: moneyStr(calc.annualCtc),
          pfOnFullBasic: Boolean(b.pfOnFullBasic),
          remarks: b.salaryRemarks || 'Initial salary structure on onboarding',
        });

        await db
          .update(s.employees)
          .set({
            monthlyGrossSalary: moneyStr(calc.monthlyGross),
            dailyWageRate: moneyStr(calc.dailyWageRate),
          })
          .where(eq(s.employees.id, created.id));
      }
    }

    await writeAudit(req, 'EMPLOYEES', 'employees', created.id, 'CREATE', `Added employee ${created.employeeCode} (${created.displayName})`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /employees failed:', error);
    return res.status(400).json({ error: 'Could not create employee. Verify unique Employee Code and Ticket No.' });
  }
});

siddhiRouter.put('/employees/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(s.employees).where(eq(s.employees.id, id));
    if (!existing) return res.status(404).json({ error: 'Employee not found.' });

    const b = req.body;
    const [updated] = await db
      .update(s.employees)
      .set({
        cardNo: b.cardNo !== undefined ? b.cardNo : existing.cardNo,
        mobileNo: b.mobileNo !== undefined ? b.mobileNo : existing.mobileNo,
        departmentId: b.departmentId ? Number(b.departmentId) : existing.departmentId,
        designationId: b.designationId ? Number(b.designationId) : existing.designationId,
        categoryId: b.categoryId ? Number(b.categoryId) : existing.categoryId,
        wageBasis: b.wageBasis || existing.wageBasis,
        payCycle: b.payCycle || existing.payCycle,
        dailyWageRate: b.dailyWageRate !== undefined ? moneyStr(num(b.dailyWageRate)) : existing.dailyWageRate,
        monthlyGrossSalary: b.monthlyGrossSalary !== undefined ? moneyStr(num(b.monthlyGrossSalary)) : existing.monthlyGrossSalary,
        uanNumber: b.uanNumber !== undefined ? b.uanNumber : existing.uanNumber,
        esicNumber: b.esicNumber !== undefined ? b.esicNumber : existing.esicNumber,
        bankName: b.bankName !== undefined ? b.bankName : existing.bankName,
        bankAccountMasked: b.bankAccountMasked !== undefined ? b.bankAccountMasked : existing.bankAccountMasked,
        ifscCode: b.ifscCode !== undefined ? b.ifscCode : existing.ifscCode,
        pfApplicable: b.pfApplicable !== undefined ? Boolean(b.pfApplicable) : existing.pfApplicable,
        esiApplicable: b.esiApplicable !== undefined ? Boolean(b.esiApplicable) : existing.esiApplicable,
        ptApplicable: b.ptApplicable !== undefined ? Boolean(b.ptApplicable) : existing.ptApplicable,
        employmentStatus: b.employmentStatus || existing.employmentStatus,
        rowVersion: existing.rowVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(s.employees.id, id))
      .returning();

    await writeAudit(req, 'EMPLOYEES', 'employees', id, 'UPDATE', `Updated employee ${updated.employeeCode}`, existing, updated);
    return res.json(updated);
  } catch (error) {
    console.error('PUT /employees/:id failed:', error);
    return res.status(400).json({ error: 'Could not update employee profile.' });
  }
});

// ============================================================================
// MODULES 04, 05, 14: RECRUITMENT, MANPOWER PLANNING & ONBOARDING
// ============================================================================
siddhiRouter.get('/recruitment', async (_req: AuthRequest, res: Response) => {
  try {
    const [requisitions, candidates, onboardingTasks, depts, desigs, cats, emps] = await Promise.all([
      db.select().from(s.manpowerRequisitions).orderBy(desc(s.manpowerRequisitions.createdAt)),
      db.select().from(s.candidates).orderBy(desc(s.candidates.createdAt)),
      db.select().from(s.onboardingTasks).orderBy(asc(s.onboardingTasks.dueDate)),
      db.select().from(s.departments),
      db.select().from(s.designations),
      db.select().from(s.employeeCategories),
      db.select().from(s.employees),
    ]);

    const dMap = new Map(depts.map((d) => [d.id, d.name]));
    const dgMap = new Map(desigs.map((d) => [d.id, d.name]));
    const cMap = new Map(cats.map((c) => [c.id, c.name]));
    const eMap = new Map(emps.map((e) => [e.id, `${e.employeeCode} · ${e.displayName}`]));

    return res.json({
      requisitions: requisitions.map((r) => ({
        ...r,
        departmentName: dMap.get(r.departmentId) || '',
        designationName: dgMap.get(r.designationId) || '',
        categoryName: r.categoryId ? cMap.get(r.categoryId) || '' : '',
      })),
      candidates,
      onboardingTasks: onboardingTasks.map((t) => ({
        ...t,
        employeeLabel: eMap.get(t.employeeId) || `Emp #${t.employeeId}`,
      })),
    });
  } catch (error) {
    console.error('GET /recruitment failed:', error);
    return res.status(500).json({ error: 'Failed to load recruitment & onboarding data.' });
  }
});

siddhiRouter.post('/recruitment/requisitions', async (req: AuthRequest, res: Response) => {
  try {
    const { departmentId, designationId, categoryId, requiredCount, requiredDate, budgetMonthly, reason } = req.body;
    if (!departmentId || !designationId || !reason) return res.status(400).json({ error: 'Department, designation and reason are required.' });
    const [created] = await db
      .insert(s.manpowerRequisitions)
      .values({
        documentNo: genDocNo('MPR'),
        departmentId: Number(departmentId),
        designationId: Number(designationId),
        categoryId: categoryId ? Number(categoryId) : null,
        requiredCount: Number(requiredCount) || 1,
        requiredDate: requiredDate || todayIso(),
        budgetMonthly: moneyStr(num(budgetMonthly, 18000)),
        reason,
        status: 'APPROVED',
      })
      .returning();
    await writeAudit(req, 'RECRUITMENT', 'manpower_requisitions', created.id, 'CREATE', `Created manpower requisition ${created.documentNo}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /recruitment/requisitions failed:', error);
    return res.status(400).json({ error: 'Failed to create manpower requisition.' });
  }
});

siddhiRouter.post('/recruitment/candidates', async (req: AuthRequest, res: Response) => {
  try {
    const { requisitionId, fullName, mobile, email, qualification, experienceYears, skillSummary, proposedDailyOrMonthlyWage } = req.body;
    if (!fullName || !mobile) return res.status(400).json({ error: 'Candidate name and mobile are required.' });
    const [created] = await db
      .insert(s.candidates)
      .values({
        requisitionId: requisitionId ? Number(requisitionId) : null,
        fullName: String(fullName).trim(),
        mobile: String(mobile).trim(),
        email: email || null,
        qualification: qualification || null,
        experienceYears: dec2Str(num(experienceYears)),
        skillSummary: skillSummary || null,
        proposedDailyOrMonthlyWage: moneyStr(num(proposedDailyOrMonthlyWage, 550)),
        stage: 'APPLIED',
      })
      .returning();
    await writeAudit(req, 'RECRUITMENT', 'candidates', created.id, 'CREATE', `Added candidate ${created.fullName}`, null, created);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /recruitment/candidates failed:', error);
    return res.status(400).json({ error: 'Failed to create candidate.' });
  }
});

siddhiRouter.put('/recruitment/candidates/:id/stage', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { stage, interviewScore, remarks } = req.body;
    const [updated] = await db
      .update(s.candidates)
      .set({
        stage: stage || 'INTERVIEW',
        interviewScore: interviewScore !== undefined ? Number(interviewScore) : undefined,
        remarks: remarks ?? undefined,
      })
      .where(eq(s.candidates.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Candidate not found.' });
    await writeAudit(req, 'RECRUITMENT', 'candidates', id, 'STAGE_UPDATE', `Moved candidate ${updated.fullName} to ${updated.stage}`);
    return res.json(updated);
  } catch (error) {
    console.error('PUT /recruitment/candidates/:id/stage failed:', error);
    return res.status(400).json({ error: 'Failed to update candidate stage.' });
  }
});

siddhiRouter.post('/recruitment/candidates/:id/convert', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [cand] = await db.select().from(s.candidates).where(eq(s.candidates.id, id));
    if (!cand) return res.status(404).json({ error: 'Candidate not found.' });
    if (cand.convertedEmployeeId) return res.status(400).json({ error: 'Candidate has already been converted to an employee.' });

    const [reqRow] = cand.requisitionId
      ? await db.select().from(s.manpowerRequisitions).where(eq(s.manpowerRequisitions.id, cand.requisitionId))
      : [];
    const depts = await db.select().from(s.departments);
    const desigs = await db.select().from(s.designations);
    const cats = await db.select().from(s.employeeCategories);

    const names = cand.fullName.trim().split(/\s+/);
    const firstName = names[0] || cand.fullName;
    const lastName = names.slice(1).join(' ') || '-';
    const codeSuffix = String(Math.floor(100 + Math.random() * 899));
    const employeeCode = req.body.employeeCode || `MILL-${codeSuffix}`;
    const ticketNo = req.body.ticketNo || `TKT-${codeSuffix}`;

    const wage = num(cand.proposedDailyOrMonthlyWage, 550);
    const isMonthly = wage > 3000;

    const [emp] = await db
      .insert(s.employees)
      .values({
        employeeCode,
        ticketNo,
        cardNo: codeSuffix,
        firstName,
        lastName,
        displayName: cand.fullName.trim(),
        dateOfBirth: '1994-05-15',
        mobileNo: cand.mobile,
        email: cand.email,
        dateOfJoining: todayIso(),
        retirementDate: '2052-05-15',
        departmentId: reqRow?.departmentId || depts[0].id,
        designationId: reqRow?.designationId || desigs[0].id,
        categoryId: reqRow?.categoryId || cats[0].id,
        wageBasis: isMonthly ? 'MONTHLY' : 'DAILY',
        payCycle: 'MONTHLY',
        dailyWageRate: moneyStr(isMonthly ? wage / 26 : wage),
        monthlyGrossSalary: moneyStr(isMonthly ? wage : wage * 26),
        employmentStatus: 'PROBATION',
      })
      .returning();

    await db
      .update(s.candidates)
      .set({ stage: 'HIRED', convertedEmployeeId: emp.id })
      .where(eq(s.candidates.id, id));

    if (reqRow) {
      await db
        .update(s.manpowerRequisitions)
        .set({
          filledCount: reqRow.filledCount + 1,
          status: reqRow.filledCount + 1 >= reqRow.requiredCount ? 'CLOSED' : reqRow.status,
        })
        .where(eq(s.manpowerRequisitions.id, reqRow.id));
    }

    const due = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await db.insert(s.onboardingTasks).values([
      { employeeId: emp.id, checklistName: 'Aadhaar, PAN & Bank Passbook KYC Verification', category: 'DOCUMENTATION', responsibleRole: 'HR_MANAGER', dueDate: due },
      { employeeId: emp.id, checklistName: 'Pre-Employment Mill Medical Checkup', category: 'MEDICAL', responsibleRole: 'HR_MANAGER', dueDate: due },
      { employeeId: emp.id, checklistName: 'Loom & Shopfloor Safety Induction', category: 'SAFETY_INDUCTION', responsibleRole: 'DEPT_HEAD', dueDate: due },
      { employeeId: emp.id, checklistName: 'Biometric Enrolment & Gate Pass Issue', category: 'ID_CARD', responsibleRole: 'TIME_OFFICE', dueDate: due },
    ]);

    await writeAudit(req, 'RECRUITMENT', 'candidates', id, 'CONVERT_TO_EMPLOYEE', `Converted candidate ${cand.fullName} to employee ${emp.employeeCode}`, cand, emp);
    return res.status(201).json({ employee: emp });
  } catch (error) {
    console.error('POST /recruitment/candidates/:id/convert failed:', error);
    return res.status(400).json({ error: 'Failed to convert candidate to employee.' });
  }
});

siddhiRouter.put('/onboarding/:id/toggle', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [task] = await db.select().from(s.onboardingTasks).where(eq(s.onboardingTasks.id, id));
    if (!task) return res.status(404).json({ error: 'Onboarding task not found.' });
    const nextState = !task.isCompleted;
    const [updated] = await db
      .update(s.onboardingTasks)
      .set({ isCompleted: nextState, completedAt: nextState ? new Date() : null })
      .where(eq(s.onboardingTasks.id, id))
      .returning();
    await writeAudit(req, 'ONBOARDING', 'onboarding_tasks', id, 'TOGGLE', `Marked "${task.checklistName}" as ${nextState ? 'COMPLETED' : 'PENDING'}`);
    return res.json(updated);
  } catch (error) {
    console.error('PUT /onboarding/:id/toggle failed:', error);
    return res.status(400).json({ error: 'Failed to update onboarding checklist item.' });
  }
});

// ============================================================================
// MODULES 06, 07, 08, 09, 10: TIME OFFICE, BIOMETRIC, GATE, ROSTER & ATTENDANCE
// ============================================================================
siddhiRouter.get('/time-office', async (_req: AuthRequest, res: Response) => {
  try {
    const [devices, rawPunches, gatePasses, rosters, attendance, regularisations, emps, shifts, secs, workstations] =
      await Promise.all([
        db.select().from(s.biometricDevices).orderBy(asc(s.biometricDevices.deviceCode)),
        db.select().from(s.biometricRawPunches).orderBy(desc(s.biometricRawPunches.punchDateTime)).limit(100),
        db.select().from(s.gatePasses).orderBy(desc(s.gatePasses.createdAt)).limit(60),
        db.select().from(s.dutyRosters).orderBy(desc(s.dutyRosters.dutyDate)).limit(100),
        db.select().from(s.dailyAttendance).orderBy(desc(s.dailyAttendance.workDate)).limit(150),
        db.select().from(s.attendanceRegularisations).orderBy(desc(s.attendanceRegularisations.createdAt)),
        db.select().from(s.employees),
        db.select().from(s.shifts),
        db.select().from(s.sections),
        db.select().from(s.workstations),
      ]);

    const eMap = new Map(emps.map((e) => [e.id, e]));
    const shMap = new Map(shifts.map((sh) => [sh.id, sh]));
    const secMap = new Map(secs.map((x) => [x.id, x.name]));
    const wsMap = new Map(workstations.map((w) => [w.id, `${w.machineCode} · ${w.workstationName}`]));

    return res.json({
      devices,
      rawPunches: rawPunches.map((p) => {
        const emp = p.employeeId ? eMap.get(p.employeeId) : null;
        return {
          ...p,
          employeeName: emp ? emp.displayName : 'Unmapped Card',
          employeeCode: emp ? emp.employeeCode : p.deviceUserCode,
        };
      }),
      gatePasses: gatePasses.map((g) => ({
        ...g,
        employeeName: g.employeeId ? eMap.get(g.employeeId)?.displayName || '' : g.visitorName || 'Visitor',
        employeeCode: g.employeeId ? eMap.get(g.employeeId)?.employeeCode || '' : 'VISITOR',
      })),
      rosters: rosters.map((r) => ({
        ...r,
        employeeName: eMap.get(r.employeeId)?.displayName || '',
        employeeCode: eMap.get(r.employeeId)?.employeeCode || '',
        shiftCode: shMap.get(r.shiftId)?.code || '',
        shiftName: shMap.get(r.shiftId)?.name || '',
        crossMidnight: shMap.get(r.shiftId)?.crossMidnight || false,
        sectionName: r.sectionId ? secMap.get(r.sectionId) || '' : '',
        workstationLabel: r.workstationId ? wsMap.get(r.workstationId) || '' : '',
        replacedEmployeeName: r.replacedEmployeeId ? eMap.get(r.replacedEmployeeId)?.displayName || '' : null,
      })),
      attendance: attendance.map((a) => {
        const emp = eMap.get(a.employeeId);
        const sh = shMap.get(a.shiftId);
        return {
          ...a,
          employeeName: emp?.displayName || '',
          employeeCode: emp?.employeeCode || '',
          ticketNo: emp?.ticketNo || '',
          shiftCode: sh?.code || '',
          shiftName: sh?.name || '',
          crossMidnight: sh?.crossMidnight || false,
        };
      }),
      regularisations: regularisations.map((r) => ({
        ...r,
        employeeName: eMap.get(r.employeeId)?.displayName || '',
        employeeCode: eMap.get(r.employeeId)?.employeeCode || '',
      })),
    });
  } catch (error) {
    console.error('GET /time-office failed:', error);
    return res.status(500).json({ error: 'Failed to load Time Office workspace.' });
  }
});

siddhiRouter.post('/biometric/devices', async (req: AuthRequest, res: Response) => {
  try {
    const { deviceCode, deviceName, serialNumber, manufacturer, model, ipAddress, connectionType, gateLocation, googleWebAppUrl } = req.body;
    if (!deviceCode || !deviceName || !serialNumber) return res.status(400).json({ error: 'Device code, name, and serial number are required.' });
    const [created] = await db
      .insert(s.biometricDevices)
      .values({
        deviceCode: String(deviceCode).trim().toUpperCase(),
        deviceName: String(deviceName).trim(),
        serialNumber: String(serialNumber).trim(),
        manufacturer: manufacturer || 'Realtime Biometrics',
        model: model || 'T502 / ADMS',
        ipAddress: ipAddress || null,
        connectionType: connectionType || 'ADMS_WEBHOOK',
        gateLocation: gateLocation || 'Main Mill Gate',
        googleWebAppUrl: googleWebAppUrl || null,
        deviceStatus: 'ONLINE',
      })
      .returning();
    await writeAudit(req, 'BIOMETRIC', 'biometric_devices', created.id, 'CREATE', `Registered biometric device ${created.deviceCode} (${created.serialNumber})`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /biometric/devices failed:', error);
    return res.status(400).json({ error: 'Could not register biometric terminal (duplicate code or serial).' });
  }
});

siddhiRouter.post('/biometric/simulate-punch', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, deviceSerial, punchDate, punchTime, direction } = req.body;
    if (!employeeId || !punchTime) return res.status(400).json({ error: 'Employee and punch time are required.' });

    const [emp] = await db.select().from(s.employees).where(eq(s.employees.id, Number(employeeId)));
    if (!emp) return res.status(404).json({ error: 'Employee not found.' });

    const dateStr = punchDate || todayIso();
    const dtIso = `${dateStr}T${punchTime.length === 5 ? `${punchTime}:00` : punchTime}+05:30`;
    const punchDt = new Date(dtIso);
    const serial = deviceSerial || 'RSS202508123408';
    const [dev] = await db.select().from(s.biometricDevices).where(eq(s.biometricDevices.serialNumber, serial));

    const hash = crypto.createHash('sha256').update(`${serial}|${emp.cardNo || emp.employeeCode}|${dtIso}|${Date.now()}`).digest('hex');

    const [punch] = await db
      .insert(s.biometricRawPunches)
      .values({
        deviceId: dev?.id || null,
        deviceSerial: serial,
        deviceUserCode: emp.cardNo || emp.employeeCode,
        employeeId: emp.id,
        punchDateTime: punchDt,
        punchDirection: direction || 'AUTO',
        verificationMode: 'BIOMETRIC',
        rawPayloadHash: hash,
        status: 'PROCESSED',
      })
      .returning();

    await recomputeAttendanceForPunch(emp.id, dateStr, punchTime.slice(0, 5), 'BIOMETRIC');
    await writeAudit(req, 'BIOMETRIC', 'biometric_raw_punches', punch.id, 'PUNCH', `Recorded biometric punch for ${emp.employeeCode} at ${dateStr} ${punchTime}`);
    return res.status(201).json(punch);
  } catch (error) {
    console.error('POST /biometric/simulate-punch failed:', error);
    return res.status(400).json({ error: 'Failed to record biometric punch.' });
  }
});

siddhiRouter.post('/biometric/sync-google-sheet', async (req: AuthRequest, res: Response) => {
  try {
    const { webAppUrl } = req.body;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(String(webAppUrl || ''));
    } catch {
      return res.status(400).json({ error: 'A valid Google Apps Script Web App URL is required.' });
    }
    const allowedHosts = ['script.google.com', 'script.googleusercontent.com'];
    if (parsedUrl.protocol !== 'https:' || !allowedHosts.includes(parsedUrl.hostname)) {
      return res.status(400).json({ error: 'Only official https://script.google.com Web App URLs are permitted.' });
    }
    parsedUrl.searchParams.set('action', 'pull_raw_punches');
    const resp = await fetch(parsedUrl.toString());
    if (!resp.ok) return res.status(502).json({ error: 'Google Apps Script returned an error.' });
    const data = await resp.json();
    const rows = Array.isArray(data) ? data : Array.isArray(data?.punches) ? data.punches : [];

    const allEmps = await db.select().from(s.employees);
    let synced = 0;
    for (const r of rows) {
      const cardNo = String(r['Card No.'] || r.cardNo || r.CardNo || '').trim();
      const punchStr = String(r['Punch Date-Time'] || r.punchTime || '').trim();
      const serial = String(r['Device Sr. No.'] || r.deviceSerial || 'RSS202508123408').trim();
      if (!cardNo || !punchStr) continue;

      const punchDt = parseFlexiblePunchTime(punchStr);
      const hash = crypto.createHash('sha256').update(`${serial}|${cardNo}|${punchDt.toISOString()}`).digest('hex');
      const emp = allEmps.find((e) => String(e.cardNo || '') === cardNo || e.employeeCode === cardNo);

      const inserted = await db
        .insert(s.biometricRawPunches)
        .values({
          deviceSerial: serial,
          deviceUserCode: cardNo,
          employeeId: emp?.id || null,
          punchDateTime: punchDt,
          punchDirection: 'AUTO',
          verificationMode: 'BIOMETRIC',
          rawPayloadHash: hash,
          status: emp ? 'PROCESSED' : 'UNKNOWN_EMPLOYEE',
        })
        .onConflictDoNothing()
        .returning();

      if (inserted.length > 0) {
        synced++;
        if (emp) {
          const ist = toIstDateAndTime(punchDt);
          await recomputeAttendanceForPunch(emp.id, ist.date, ist.hhmm, 'BIOMETRIC');
        }
      }
    }

    await writeAudit(req, 'BIOMETRIC', 'biometric_raw_punches', 'SHEET_SYNC', 'SYNC', `Synced ${synced} punches from Google Sheet bridge`);
    return res.json({ synced, totalRowsRead: rows.length });
  } catch (error) {
    console.error('POST /biometric/sync-google-sheet failed:', error);
    return res.status(500).json({ error: 'Failed to pull punches from Google Sheet bridge.' });
  }
});

siddhiRouter.post('/gate-passes', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, visitorName, passCategory, gateName, passDate, outTime, expectedReturnTime, reason } = req.body;
    if (!reason || !outTime) return res.status(400).json({ error: 'Out time and reason are required.' });
    const [created] = await db
      .insert(s.gatePasses)
      .values({
        documentNo: genDocNo('GP'),
        employeeId: employeeId ? Number(employeeId) : null,
        visitorName: visitorName || null,
        passCategory: passCategory || 'OFFICIAL_DUTY',
        gateName: gateName || 'Main Mill Gate #1',
        passDate: passDate || todayIso(),
        outTime,
        expectedReturnTime: expectedReturnTime || null,
        reason,
        status: 'APPROVED',
      })
      .returning();
    await writeAudit(req, 'GATE', 'gate_passes', created.id, 'CREATE', `Issued gate pass ${created.documentNo} (${created.passCategory})`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /gate-passes failed:', error);
    return res.status(400).json({ error: 'Failed to issue gate pass.' });
  }
});

siddhiRouter.post('/rosters', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, dutyDate, shiftId, sectionId, workstationId, isWeeklyOff, isBadliReplacement, replacedEmployeeId, remarks } = req.body;
    if (!employeeId || !dutyDate || !shiftId) return res.status(400).json({ error: 'Employee, duty date, and shift are required.' });

    const [existing] = await db
      .select()
      .from(s.dutyRosters)
      .where(and(eq(s.dutyRosters.employeeId, Number(employeeId)), eq(s.dutyRosters.dutyDate, dutyDate)));

    if (existing) {
      return res.status(409).json({ error: 'Overlapping duty assignment blocked: Employee already has a roster entry on this date.' });
    }

    const [created] = await db
      .insert(s.dutyRosters)
      .values({
        employeeId: Number(employeeId),
        dutyDate,
        shiftId: Number(shiftId),
        sectionId: sectionId ? Number(sectionId) : null,
        workstationId: workstationId ? Number(workstationId) : null,
        isWeeklyOff: Boolean(isWeeklyOff),
        isBadliReplacement: Boolean(isBadliReplacement),
        replacedEmployeeId: replacedEmployeeId ? Number(replacedEmployeeId) : null,
        remarks: remarks || null,
      })
      .returning();

    await writeAudit(req, 'ROSTER', 'duty_rosters', created.id, 'ASSIGN', `Assigned shift roster for employee #${employeeId} on ${dutyDate}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /rosters failed:', error);
    return res.status(400).json({ error: 'Failed to assign shift roster.' });
  }
});

siddhiRouter.post('/attendance/manual', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, workDate, shiftId, actualIn, actualOut, statusCode, remarks } = req.body;
    if (!employeeId || !workDate || !shiftId) return res.status(400).json({ error: 'Employee, work date, and shift are required.' });
    const [sh] = await db.select().from(s.shifts).where(eq(s.shifts.id, Number(shiftId)));
    if (!sh) return res.status(404).json({ error: 'Shift not found.' });

    const [existing] = await db
      .select()
      .from(s.dailyAttendance)
      .where(and(eq(s.dailyAttendance.employeeId, Number(employeeId)), eq(s.dailyAttendance.workDate, workDate)));

    if (existing?.isLocked) return res.status(409).json({ error: 'Attendance record is locked for payroll and cannot be modified.' });

    let grossMin = 0;
    let netMin = 0;
    let otMin = 0;
    if (actualIn && actualOut) {
      const inM = parseTimeToMinutes(actualIn);
      let outM = parseTimeToMinutes(actualOut);
      if (sh.crossMidnight || outM < inM) outM += 24 * 60;
      grossMin = Math.max(0, outM - inM);
      netMin = Math.max(0, grossMin - sh.breakMinutes);
      otMin = Math.max(0, netMin - sh.standardWorkingMinutes);
    }

    const st = statusCode || 'P';
    const frac = st === 'HD' ? '0.50' : ['A', 'LWP', 'MP', 'SUS', 'LO'].includes(st) ? '0.00' : '1.00';

    if (existing) {
      const [updated] = await db
        .update(s.dailyAttendance)
        .set({
          shiftId: sh.id,
          actualIn: actualIn || null,
          actualOut: actualOut || null,
          grossMinutes: grossMin,
          netWorkingMinutes: netMin,
          eligibleOtMinutes: otMin,
          statusCode: st,
          payableDayFraction: frac,
          source: 'MANUAL',
          remarks: remarks || null,
          updatedAt: new Date(),
        })
        .where(eq(s.dailyAttendance.id, existing.id))
        .returning();
      await writeAudit(req, 'ATTENDANCE', 'daily_attendance', updated.id, 'MANUAL_UPDATE', `Updated attendance for emp #${employeeId} on ${workDate} to ${st}`);
      return res.json(updated);
    }

    const [created] = await db
      .insert(s.dailyAttendance)
      .values({
        employeeId: Number(employeeId),
        workDate,
        shiftId: sh.id,
        scheduledIn: sh.startTime,
        scheduledOut: sh.endTime,
        actualIn: actualIn || null,
        actualOut: actualOut || null,
        punchCount: actualIn && actualOut ? 2 : actualIn ? 1 : 0,
        grossMinutes: grossMin,
        breakMinutes: sh.breakMinutes,
        netWorkingMinutes: netMin,
        eligibleOtMinutes: otMin,
        statusCode: st,
        payableDayFraction: frac,
        source: 'MANUAL',
        remarks: remarks || null,
      })
      .returning();

    await writeAudit(req, 'ATTENDANCE', 'daily_attendance', created.id, 'MANUAL_CREATE', `Recorded manual attendance for emp #${employeeId} on ${workDate} (${st})`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /attendance/manual failed:', error);
    return res.status(400).json({ error: 'Failed to save attendance entry.' });
  }
});

siddhiRouter.post('/attendance/regularisations', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, workDate, requestType, requestedIn, requestedOut, requestedStatusCode, reason } = req.body;
    if (!employeeId || !workDate || !reason) return res.status(400).json({ error: 'Employee, work date, and reason are required.' });
    const [created] = await db
      .insert(s.attendanceRegularisations)
      .values({
        documentNo: genDocNo('REG'),
        employeeId: Number(employeeId),
        workDate,
        requestType: requestType || 'MISSING_PUNCH',
        requestedIn: requestedIn || null,
        requestedOut: requestedOut || null,
        requestedStatusCode: requestedStatusCode || 'P',
        reason,
        status: 'PENDING',
      })
      .returning();
    await writeAudit(req, 'ATTENDANCE', 'attendance_regularisations', created.id, 'CREATE', `Submitted regularisation ${created.documentNo}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /attendance/regularisations failed:', error);
    return res.status(400).json({ error: 'Failed to submit regularisation request.' });
  }
});

siddhiRouter.post('/attendance/regularisations/:id/decide', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { decision, approverRemarks } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(decision)) return res.status(400).json({ error: 'Invalid decision.' });

    const [reg] = await db.select().from(s.attendanceRegularisations).where(eq(s.attendanceRegularisations.id, id));
    if (!reg) return res.status(404).json({ error: 'Regularisation request not found.' });

    const [updated] = await db
      .update(s.attendanceRegularisations)
      .set({
        status: decision,
        approvedBy: req.dbUser?.displayName || 'Time Office',
        approvedAt: new Date(),
        approverRemarks: approverRemarks || null,
      })
      .where(eq(s.attendanceRegularisations.id, id))
      .returning();

    if (decision === 'APPROVED') {
      const [att] = await db
        .select()
        .from(s.dailyAttendance)
        .where(and(eq(s.dailyAttendance.employeeId, reg.employeeId), eq(s.dailyAttendance.workDate, reg.workDate)));

      if (att && !att.isLocked) {
        const inM = parseTimeToMinutes(reg.requestedIn || att.actualIn || att.scheduledIn);
        let outM = parseTimeToMinutes(reg.requestedOut || att.actualOut || att.scheduledOut);
        if (outM < inM) outM += 24 * 60;
        const gross = Math.max(0, outM - inM);
        const net = Math.max(0, gross - att.breakMinutes);
        await db
          .update(s.dailyAttendance)
          .set({
            actualIn: reg.requestedIn || att.actualIn,
            actualOut: reg.requestedOut || att.actualOut,
            grossMinutes: gross,
            netWorkingMinutes: net,
            statusCode: reg.requestedStatusCode || 'P',
            payableDayFraction: reg.requestedStatusCode === 'HD' ? '0.50' : '1.00',
            source: 'REGULARISATION',
            remarks: `Regularised via ${reg.documentNo}`,
            updatedAt: new Date(),
          })
          .where(eq(s.dailyAttendance.id, att.id));
      }
    }

    await writeAudit(req, 'ATTENDANCE', 'attendance_regularisations', id, decision, `${decision} regularisation ${reg.documentNo}`);
    return res.json(updated);
  } catch (error) {
    console.error('POST /attendance/regularisations/:id/decide failed:', error);
    return res.status(400).json({ error: 'Failed to process regularisation decision.' });
  }
});

siddhiRouter.post('/attendance/lock', async (req: AuthRequest, res: Response) => {
  try {
    const { fromDate, toDate, lock } = req.body;
    if (!fromDate || !toDate) return res.status(400).json({ error: 'From Date and To Date are required.' });
    const lockVal = lock !== false;
    const updated = await db
      .update(s.dailyAttendance)
      .set({ isLocked: lockVal, updatedAt: new Date() })
      .where(and(gte(s.dailyAttendance.workDate, fromDate), lte(s.dailyAttendance.workDate, toDate)))
      .returning();
    await writeAudit(req, 'ATTENDANCE', 'daily_attendance', `${fromDate}..${toDate}`, lockVal ? 'LOCK' : 'UNLOCK', `${lockVal ? 'Locked' : 'Unlocked'} ${updated.length} attendance records`);
    return res.json({ count: updated.length, isLocked: lockVal });
  } catch (error) {
    console.error('POST /attendance/lock failed:', error);
    return res.status(400).json({ error: 'Failed to lock attendance period.' });
  }
});

// ============================================================================
// MODULES 11 & 13: TRANSACTIONAL LEAVE LEDGER & OVERTIME COMPLIANCE
// ============================================================================
siddhiRouter.get('/leave-overtime', async (_req: AuthRequest, res: Response) => {
  try {
    const [leaveTypes, applications, ledger, overtime, emps] = await Promise.all([
      db.select().from(s.leaveTypes).orderBy(asc(s.leaveTypes.code)),
      db.select().from(s.leaveApplications).orderBy(desc(s.leaveApplications.createdAt)),
      db.select().from(s.leaveLedger).orderBy(desc(s.leaveLedger.transactionDate), desc(s.leaveLedger.id)),
      db.select().from(s.overtimeRecords).orderBy(desc(s.overtimeRecords.workDate)),
      db.select().from(s.employees),
    ]);

    const eMap = new Map(emps.map((e) => [e.id, e]));
    const ltMap = new Map(leaveTypes.map((l) => [l.id, l]));

    // Compute live transactional balances per employee & leave type from leave_ledger
    const balanceKeyMap = new Map<string, { employeeId: number; employeeCode: string; employeeName: string; leaveTypeId: number; leaveCode: string; leaveName: string; credited: number; debited: number; balance: number }>();

    for (const row of ledger) {
      const key = `${row.employeeId}-${row.leaveTypeId}`;
      const emp = eMap.get(row.employeeId);
      const lt = ltMap.get(row.leaveTypeId);
      if (!emp || !lt) continue;
      if (!balanceKeyMap.has(key)) {
        balanceKeyMap.set(key, {
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          employeeName: emp.displayName,
          leaveTypeId: lt.id,
          leaveCode: lt.code,
          leaveName: lt.name,
          credited: 0,
          debited: 0,
          balance: 0,
        });
      }
      const entry = balanceKeyMap.get(key)!;
      entry.credited += num(row.creditDays);
      entry.debited += num(row.debitDays);
      entry.balance = Number((entry.credited - entry.debited).toFixed(2));
    }

    return res.json({
      leaveTypes,
      balances: Array.from(balanceKeyMap.values()),
      applications: applications.map((a) => ({
        ...a,
        employeeCode: eMap.get(a.employeeId)?.employeeCode || '',
        employeeName: eMap.get(a.employeeId)?.displayName || '',
        leaveCode: ltMap.get(a.leaveTypeId)?.code || '',
        leaveName: ltMap.get(a.leaveTypeId)?.name || '',
      })),
      ledger: ledger.slice(0, 80).map((l) => ({
        ...l,
        employeeCode: eMap.get(l.employeeId)?.employeeCode || '',
        employeeName: eMap.get(l.employeeId)?.displayName || '',
        leaveCode: ltMap.get(l.leaveTypeId)?.code || '',
      })),
      overtime: overtime.map((o) => ({
        ...o,
        employeeCode: eMap.get(o.employeeId)?.employeeCode || '',
        employeeName: eMap.get(o.employeeId)?.displayName || '',
      })),
    });
  } catch (error) {
    console.error('GET /leave-overtime failed:', error);
    return res.status(500).json({ error: 'Failed to load leave and overtime registers.' });
  }
});

siddhiRouter.post('/leaves/apply', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, leaveTypeId, fromDate, toDate, appliedDays, isHalfDay, reason } = req.body;
    if (!employeeId || !leaveTypeId || !fromDate || !toDate || !reason) {
      return res.status(400).json({ error: 'Employee, leave type, dates, and reason are required.' });
    }
    const [created] = await db
      .insert(s.leaveApplications)
      .values({
        documentNo: genDocNo('LV'),
        employeeId: Number(employeeId),
        leaveTypeId: Number(leaveTypeId),
        fromDate,
        toDate,
        appliedDays: dec2Str(num(appliedDays, isHalfDay ? 0.5 : 1)),
        isHalfDay: Boolean(isHalfDay),
        reason,
        status: 'PENDING',
      })
      .returning();
    await writeAudit(req, 'LEAVE', 'leave_applications', created.id, 'APPLY', `Submitted leave ${created.documentNo} (${created.appliedDays} days)`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /leaves/apply failed:', error);
    return res.status(400).json({ error: 'Failed to submit leave application.' });
  }
});

siddhiRouter.post('/leaves/:id/decide', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { decision, approverRemarks } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(decision)) return res.status(400).json({ error: 'Invalid decision.' });

    const [appRow] = await db.select().from(s.leaveApplications).where(eq(s.leaveApplications.id, id));
    if (!appRow) return res.status(404).json({ error: 'Leave application not found.' });
    if (appRow.status !== 'PENDING') return res.status(400).json({ error: 'Leave application already processed.' });

    const [updated] = await db
      .update(s.leaveApplications)
      .set({
        status: decision,
        approvedBy: req.dbUser?.displayName || 'HR Manager',
        approvedAt: new Date(),
        approverRemarks: approverRemarks || null,
      })
      .where(eq(s.leaveApplications.id, id))
      .returning();

    // Transactional debit entry on approval (never silently overwrite balances!)
    if (decision === 'APPROVED') {
      await db.insert(s.leaveLedger).values({
        employeeId: appRow.employeeId,
        leaveTypeId: appRow.leaveTypeId,
        transactionDate: appRow.fromDate,
        creditDays: '0.00',
        debitDays: appRow.appliedDays,
        sourceType: 'LEAVE_APPROVAL',
        sourceRef: appRow.documentNo,
        remarks: `Approved leave (${appRow.fromDate} to ${appRow.toDate})`,
      });
    }

    await writeAudit(req, 'LEAVE', 'leave_applications', id, decision, `${decision} leave ${appRow.documentNo}`);
    return res.json(updated);
  } catch (error) {
    console.error('POST /leaves/:id/decide failed:', error);
    return res.status(400).json({ error: 'Failed to process leave decision.' });
  }
});

siddhiRouter.post('/leaves/ledger-adjustment', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, leaveTypeId, creditDays, debitDays, sourceType, remarks } = req.body;
    if (!employeeId || !leaveTypeId) return res.status(400).json({ error: 'Employee and leave type are required.' });
    const [created] = await db
      .insert(s.leaveLedger)
      .values({
        employeeId: Number(employeeId),
        leaveTypeId: Number(leaveTypeId),
        transactionDate: todayIso(),
        creditDays: dec2Str(num(creditDays)),
        debitDays: dec2Str(num(debitDays)),
        sourceType: sourceType || 'ADJUSTMENT',
        sourceRef: genDocNo('ADJ'),
        remarks: remarks || 'Manual HR ledger adjustment',
      })
      .returning();
    await writeAudit(req, 'LEAVE', 'leave_ledger', created.id, 'LEDGER_ADJUST', `Leave ledger adjustment +${created.creditDays}/-${created.debitDays} days`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /leaves/ledger-adjustment failed:', error);
    return res.status(400).json({ error: 'Failed to post leave ledger adjustment.' });
  }
});

siddhiRouter.post('/overtime', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, workDate, dayType, actualExtraMinutes, rateMultiplier, remarks } = req.body;
    if (!employeeId || !workDate || !actualExtraMinutes) return res.status(400).json({ error: 'Employee, work date, and extra minutes are required.' });

    const [emp] = await db.select().from(s.employees).where(eq(s.employees.id, Number(employeeId)));
    if (!emp) return res.status(404).json({ error: 'Employee not found.' });

    const actualMin = Math.max(0, Number(actualExtraMinutes));
    // Factories Act OT rounding & daily cap check (flag > 180 mins for compliance review)
    const eligibleMin = Math.floor(actualMin / 15) * 15;
    const mult = num(rateMultiplier, dayType === 'HOLIDAY' ? 2.0 : 2.0);
    const hourlyBasis = num(emp.dailyWageRate) / 8;
    const amount = (eligibleMin / 60) * hourlyBasis * mult;
    const exceedsCap = eligibleMin > 180;

    const [created] = await db
      .insert(s.overtimeRecords)
      .values({
        documentNo: genDocNo('OT'),
        employeeId: emp.id,
        workDate,
        dayType: dayType || 'NORMAL',
        actualExtraMinutes: actualMin,
        eligibleMinutes: eligibleMin,
        approvedMinutes: 0,
        rateMultiplier: dec2Str(mult),
        hourlyWageBasis: moneyStr(hourlyBasis),
        computedOtAmount: moneyStr(amount),
        complianceFlag: exceedsCap ? 'EXCEEDS_DAILY_LIMIT' : 'NORMAL',
        status: exceedsCap ? 'COMPLIANCE_REVIEW' : 'PENDING',
        remarks: remarks || null,
      })
      .returning();

    await writeAudit(req, 'OVERTIME', 'overtime_records', created.id, 'CREATE', `Logged OT ${created.documentNo} (${eligibleMin} mins)`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /overtime failed:', error);
    return res.status(400).json({ error: 'Failed to record overtime.' });
  }
});

siddhiRouter.post('/overtime/:id/decide', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { decision, approvedMinutes, remarks } = req.body;
    const [ot] = await db.select().from(s.overtimeRecords).where(eq(s.overtimeRecords.id, id));
    if (!ot) return res.status(404).json({ error: 'Overtime record not found.' });

    const appMin = decision === 'APPROVED' ? Number(approvedMinutes ?? ot.eligibleMinutes) : 0;
    const amount = (appMin / 60) * num(ot.hourlyWageBasis) * num(ot.rateMultiplier);
    // Unapproved legally worked OT is routed to COMPLIANCE_REVIEW rather than silently discarded
    const finalStatus = decision === 'REJECTED' && ot.eligibleMinutes > 0 ? 'COMPLIANCE_REVIEW' : decision;

    const [updated] = await db
      .update(s.overtimeRecords)
      .set({
        approvedMinutes: appMin,
        computedOtAmount: moneyStr(amount),
        status: finalStatus,
        complianceFlag: decision === 'REJECTED' ? 'UNAPPROVED_LEGAL_REVIEW' : ot.complianceFlag,
        approvedBy: req.dbUser?.displayName || 'Dept Head',
        approvedAt: new Date(),
        remarks: remarks || ot.remarks,
      })
      .where(eq(s.overtimeRecords.id, id))
      .returning();

    await writeAudit(req, 'OVERTIME', 'overtime_records', id, finalStatus, `Processed OT ${ot.documentNo}: ${finalStatus} (${appMin} mins)`);
    return res.json(updated);
  } catch (error) {
    console.error('POST /overtime/:id/decide failed:', error);
    return res.status(400).json({ error: 'Failed to update overtime decision.' });
  }
});

// ============================================================================
// MODULES 15, 16, 17: CONTRACTORS, PIECE-RATE WAGES & PRODUCTION INCENTIVES
// ============================================================================
siddhiRouter.get('/contractors-wages', async (_req: AuthRequest, res: Response) => {
  try {
    const [contractors, workOrders, activities, entries, emps, depts, shifts] = await Promise.all([
      db.select().from(s.contractors).orderBy(asc(s.contractors.code)),
      db.select().from(s.contractorWorkOrders).orderBy(desc(s.contractorWorkOrders.createdAt)),
      db.select().from(s.productionActivities).orderBy(asc(s.productionActivities.code)),
      db.select().from(s.workerProductionEntries).orderBy(desc(s.workerProductionEntries.workDate), desc(s.workerProductionEntries.id)),
      db.select().from(s.employees),
      db.select().from(s.departments),
      db.select().from(s.shifts),
    ]);

    const cMap = new Map(contractors.map((c) => [c.id, c.name]));
    const dMap = new Map(depts.map((d) => [d.id, d.name]));
    const eMap = new Map(emps.map((e) => [e.id, e]));
    const aMap = new Map(activities.map((a) => [a.id, a]));
    const shMap = new Map(shifts.map((sh) => [sh.id, sh.code]));

    return res.json({
      contractors: contractors.map((c) => ({
        ...c,
        activeWorkers: emps.filter((e) => e.contractorId === c.id && e.employmentStatus === 'ACTIVE').length,
      })),
      workOrders: workOrders.map((wo) => ({
        ...wo,
        contractorName: cMap.get(wo.contractorId) || '',
        departmentName: wo.departmentId ? dMap.get(wo.departmentId) || '' : '',
      })),
      activities: activities.map((a) => ({
        ...a,
        departmentName: dMap.get(a.departmentId) || '',
      })),
      productionEntries: entries.map((p) => {
        const emp = eMap.get(p.employeeId);
        const act = aMap.get(p.activityId);
        return {
          ...p,
          employeeCode: emp?.employeeCode || '',
          employeeName: emp?.displayName || '',
          ticketNo: emp?.ticketNo || '',
          activityName: act?.name || '',
          unitName: act?.unitName || 'Units',
          shiftCode: p.shiftId ? shMap.get(p.shiftId) || '' : '',
        };
      }),
    });
  } catch (error) {
    console.error('GET /contractors-wages failed:', error);
    return res.status(500).json({ error: 'Failed to load contractor and piece-rate wage records.' });
  }
});

siddhiRouter.post('/contractors', async (req: AuthRequest, res: Response) => {
  try {
    const { code, name, contactPerson, phone, pan, gstin, licenceNumber, licenceExpiryDate, permittedWorkerCount, serviceChargePercent } = req.body;
    if (!code || !name) return res.status(400).json({ error: 'Contractor code and name are required.' });
    const [created] = await db
      .insert(s.contractors)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        contactPerson: contactPerson || null,
        phone: phone || null,
        pan: pan || null,
        gstin: gstin || null,
        licenceNumber: licenceNumber || null,
        licenceExpiryDate: licenceExpiryDate || null,
        permittedWorkerCount: Number(permittedWorkerCount) || 25,
        serviceChargePercent: moneyStr(num(serviceChargePercent, 10)),
        complianceScore: 95,
      })
      .returning();
    await writeAudit(req, 'CONTRACTORS', 'contractors', created.id, 'CREATE', `Added contractor ${created.name}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /contractors failed:', error);
    return res.status(400).json({ error: 'Failed to create contractor.' });
  }
});

siddhiRouter.post('/contractors/work-orders', async (req: AuthRequest, res: Response) => {
  try {
    const { contractorId, workOrderNo, departmentId, fromDate, toDate, approvedManpower, dailyRate } = req.body;
    if (!contractorId || !workOrderNo || !fromDate || !toDate) return res.status(400).json({ error: 'Contractor, WO number, and dates are required.' });
    const [created] = await db
      .insert(s.contractorWorkOrders)
      .values({
        contractorId: Number(contractorId),
        workOrderNo: String(workOrderNo).trim().toUpperCase(),
        departmentId: departmentId ? Number(departmentId) : null,
        fromDate,
        toDate,
        approvedManpower: Number(approvedManpower) || 10,
        dailyRate: moneyStr(num(dailyRate, 485)),
      })
      .returning();
    await writeAudit(req, 'CONTRACTORS', 'contractor_work_orders', created.id, 'CREATE', `Issued Work Order ${created.workOrderNo}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /contractors/work-orders failed:', error);
    return res.status(400).json({ error: 'Failed to create contractor work order.' });
  }
});

siddhiRouter.post('/production/entries', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, activityId, workDate, shiftId, machineCode, isTeamProduction, shareWeightPercent, producedQty, acceptedQty, rejectedQty, remarks } = req.body;
    if (!employeeId || !activityId || !producedQty) return res.status(400).json({ error: 'Employee, activity, and produced quantity are required.' });

    const [act] = await db.select().from(s.productionActivities).where(eq(s.productionActivities.id, Number(activityId)));
    if (!act) return res.status(404).json({ error: 'Production activity not found.' });

    const prod = num(producedQty);
    const rej = num(rejectedQty);
    const acc = acceptedQty !== undefined ? num(acceptedQty) : Math.max(0, prod - rej);
    const share = Math.min(100, Math.max(1, num(shareWeightPercent, 100))) / 100;
    const rate = num(act.ratePerUnit);
    const minFloor = num(act.minDailyWageGuarantee);
    const target = num(act.dailyTargetQty);
    const incRate = num(act.incentivePerExcessUnit);

    const pieceWage = acc * rate * share;
    const minWageAdj = Math.max(0, minFloor - pieceWage);
    const excessUnits = Math.max(0, acc * share - target);
    const incentive = excessUnits * incRate;
    const totalDayWage = pieceWage + minWageAdj + incentive;

    const [created] = await db
      .insert(s.workerProductionEntries)
      .values({
        documentNo: genDocNo('PRD'),
        employeeId: Number(employeeId),
        activityId: act.id,
        workDate: workDate || todayIso(),
        shiftId: shiftId ? Number(shiftId) : null,
        machineCode: machineCode || null,
        isTeamProduction: Boolean(isTeamProduction),
        shareWeightPercent: dec2Str(share * 100),
        producedQty: dec2Str(prod),
        acceptedQty: dec2Str(acc),
        rejectedQty: dec2Str(rej),
        ratePerUnit: moneyStr(rate),
        pieceWageAmount: moneyStr(pieceWage),
        minWageAdjustment: moneyStr(minWageAdj),
        incentiveAmount: moneyStr(incentive),
        totalDayWage: moneyStr(totalDayWage),
        verificationStatus: 'VERIFIED',
        verifiedBy: req.dbUser?.displayName || 'Shopfloor Supervisor',
        remarks: remarks || null,
      })
      .returning();

    await writeAudit(req, 'PIECE_RATE', 'worker_production_entries', created.id, 'CREATE', `Logged piece-rate entry ${created.documentNo}: ₹${totalDayWage.toFixed(2)} (Floor top-up ₹${minWageAdj.toFixed(2)})`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /production/entries failed:', error);
    return res.status(400).json({ error: 'Failed to record piece-rate production.' });
  }
});

// ============================================================================
// MODULE 18: EMPLOYEE FULL SALARY & COMPONENT BREAKUP (CTC & NET ENGINE)
// ============================================================================
function computeSalaryBreakupMetrics(
  emp: {
    pfApplicable: boolean;
    esiApplicable: boolean;
    ptApplicable: boolean;
    lwfApplicable: boolean;
    tdsApplicable: boolean;
  },
  components: {
    basicPay: number;
    daAllowance: number;
    hraAllowance: number;
    conveyanceAllowance: number;
    medicalAllowance: number;
    specialAllowance: number;
    otherAllowance: number;
    pfOnFullBasic?: boolean;
  },
  rules: Array<typeof s.statutoryRules.$inferSelect>
) {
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
      (components.basicPay +
        components.daAllowance +
        components.hraAllowance +
        components.conveyanceAllowance +
        components.medicalAllowance +
        components.specialAllowance +
        components.otherAllowance) *
        100
    ) / 100;
  const dailyWageRate = Math.round((monthlyGross / 26) * 100) / 100;

  const pfWages = components.basicPay + components.daAllowance;
  const pfBase = components.pfOnFullBasic ? pfWages : Math.min(pfWages, epfCeiling);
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

siddhiRouter.get('/salary-structures', async (_req: AuthRequest, res: Response) => {
  try {
    const [emps, savedStructures, depts, desigs, cats, rules] = await Promise.all([
      db.select().from(s.employees).orderBy(asc(s.employees.employeeCode)),
      db.select().from(s.employeeSalaryStructures),
      db.select().from(s.departments),
      db.select().from(s.designations),
      db.select().from(s.employeeCategories),
      db.select().from(s.statutoryRules),
    ]);

    const structMap = new Map(savedStructures.map((st) => [st.employeeId, st]));
    const dMap = new Map(depts.map((d) => [d.id, d.name]));
    const dgMap = new Map(desigs.map((d) => [d.id, d.name]));
    const cMap = new Map(cats.map((c) => [c.id, c.name]));

    const epfRule = rules.find((r) => r.schemeCode === 'EPF');
    const esiRule = rules.find((r) => r.schemeCode === 'ESIC');
    const ptRule = rules.find((r) => r.schemeCode === 'MP_PT' || r.schemeCode === 'WB_PT');
    const lwfRule = rules.find((r) => r.schemeCode === 'MP_LWF' || r.schemeCode === 'WB_LWF');

    const structures = emps.map((emp) => {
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
        {
          basicPay,
          daAllowance,
          hraAllowance,
          conveyanceAllowance,
          medicalAllowance,
          specialAllowance,
          otherAllowance,
          pfOnFullBasic,
        },
        rules
      );

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        ticketNo: emp.ticketNo,
        employeeName: emp.displayName,
        departmentName: dMap.get(emp.departmentId) || 'Unassigned',
        designationName: dgMap.get(emp.designationId) || '',
        categoryName: cMap.get(emp.categoryId) || '',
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
        updatedAt: saved?.updatedAt || emp.updatedAt,
        ...metrics,
      };
    });

    const curMonth = new Date().getMonth() + 1;
    const isLwfMonth = curMonth === 6 || curMonth === 12;

    return res.json({
      structures,
      statutoryConfig: {
        epfCeiling: num(epfRule?.wageCeiling, 15000),
        epfEmpRatePercent: num(epfRule?.employeeRatePercent, 12),
        epfErRatePercent: num(epfRule?.employerRatePercent, 13),
        esiCeiling: num(esiRule?.wageCeiling, 21000),
        esiEmpRatePercent: num(esiRule?.employeeRatePercent, 0.75),
        esiErRatePercent: num(esiRule?.employerRatePercent, 3.25),
        lwfEmployee: lwfRule && isLwfMonth ? Math.round(num(lwfRule.employeeRatePercent)) : 0,
        ptSlabs: Array.isArray(ptRule?.slabConfigJson)
          ? ptRule!.slabConfigJson
          : [
              { min: 0, max: 18750, tax: 0 },
              { min: 18751, max: 25000, tax: 125 },
              { min: 25001, max: 33333, tax: 166 },
              { min: 33334, max: null, tax: 208 },
            ],
      },
    });
  } catch (error) {
    console.error('GET /salary-structures failed:', error);
    return res.status(500).json({ error: 'Failed to load employee salary structures.' });
  }
});

siddhiRouter.put('/salary-structures/:employeeId', async (req: AuthRequest, res: Response) => {
  try {
    const employeeId = Number(req.params.employeeId);
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({ error: 'Invalid employee ID.' });
    }

    const [emp] = await db.select().from(s.employees).where(eq(s.employees.id, employeeId));
    if (!emp) return res.status(404).json({ error: 'Employee not found.' });

    const b = req.body || {};
    const basicPay = Math.max(0, num(b.basicPay));
    const daAllowance = Math.max(0, num(b.daAllowance));
    const hraAllowance = Math.max(0, num(b.hraAllowance));
    const conveyanceAllowance = Math.max(0, num(b.conveyanceAllowance));
    const medicalAllowance = Math.max(0, num(b.medicalAllowance));
    const specialAllowance = Math.max(0, num(b.specialAllowance));
    const otherAllowance = Math.max(0, num(b.otherAllowance));
    const pfOnFullBasic = Boolean(b.pfOnFullBasic);

    const grossTotal = basicPay + daAllowance + hraAllowance + conveyanceAllowance + medicalAllowance + specialAllowance + otherAllowance;
    if (grossTotal <= 0) {
      return res.status(400).json({ error: 'Total monthly gross salary must be greater than ₹0.' });
    }

    const validWageBases = ['MONTHLY', 'DAILY', 'PIECE_RATE'];
    const validPayCycles = ['MONTHLY', 'FORTNIGHTLY', 'WEEKLY'];
    const nextWageBasis = validWageBases.includes(b.wageBasis) ? b.wageBasis : emp.wageBasis;
    const nextPayCycle = validPayCycles.includes(b.payCycle) ? b.payCycle : emp.payCycle;
    const nextFlags = {
      pfApplicable: b.pfApplicable !== undefined ? Boolean(b.pfApplicable) : emp.pfApplicable,
      pfTrustApplicable: b.pfTrustApplicable !== undefined ? Boolean(b.pfTrustApplicable) : emp.pfTrustApplicable,
      esiApplicable: b.esiApplicable !== undefined ? Boolean(b.esiApplicable) : emp.esiApplicable,
      ptApplicable: b.ptApplicable !== undefined ? Boolean(b.ptApplicable) : emp.ptApplicable,
      lwfApplicable: b.lwfApplicable !== undefined ? Boolean(b.lwfApplicable) : emp.lwfApplicable,
      tdsApplicable: b.tdsApplicable !== undefined ? Boolean(b.tdsApplicable) : emp.tdsApplicable,
    };

    const rules = await db.select().from(s.statutoryRules);
    const metrics = computeSalaryBreakupMetrics(
      nextFlags,
      {
        basicPay,
        daAllowance,
        hraAllowance,
        conveyanceAllowance,
        medicalAllowance,
        specialAllowance,
        otherAllowance,
        pfOnFullBasic,
      },
      rules
    );

    const effectiveFrom = typeof b.effectiveFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.effectiveFrom)
      ? b.effectiveFrom
      : todayIso();
    const remarks = typeof b.remarks === 'string' ? b.remarks.trim().slice(0, 500) : null;

    const [existingStruct] = await db
      .select()
      .from(s.employeeSalaryStructures)
      .where(eq(s.employeeSalaryStructures.employeeId, employeeId));

    const [saved] = await db
      .insert(s.employeeSalaryStructures)
      .values({
        employeeId,
        effectiveFrom,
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
        remarks,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: s.employeeSalaryStructures.employeeId,
        set: {
          effectiveFrom,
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
          remarks,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .update(s.employees)
      .set({
        wageBasis: nextWageBasis,
        payCycle: nextPayCycle,
        monthlyGrossSalary: moneyStr(metrics.monthlyGross),
        dailyWageRate: moneyStr(metrics.dailyWageRate),
        ...nextFlags,
        rowVersion: emp.rowVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(s.employees.id, employeeId));

    await writeAudit(
      req,
      'SALARY_STRUCTURE',
      'employee_salary_structures',
      employeeId,
      'UPSERT',
      `Saved salary breakup for ${emp.employeeCode} (${emp.displayName}): Monthly Gross ₹${metrics.monthlyGross.toFixed(2)}, Annual CTC ₹${metrics.annualCtc.toFixed(2)}`,
      existingStruct || null,
      saved
    );

    return res.json({
      structure: {
        ...saved,
        employeeCode: emp.employeeCode,
        employeeName: emp.displayName,
        wageBasis: nextWageBasis,
        payCycle: nextPayCycle,
        ...nextFlags,
        basicPay,
        daAllowance,
        hraAllowance,
        conveyanceAllowance,
        medicalAllowance,
        specialAllowance,
        otherAllowance,
        pfOnFullBasic,
        ...metrics,
      },
    });
  } catch (error) {
    console.error('PUT /salary-structures/:employeeId failed:', error);
    return res.status(400).json({ error: 'Failed to save employee salary structure.' });
  }
});

// ============================================================================
// MODULES 18-24: PAYROLL ENGINE, LOANS, STATUTORY, BONUS/GRATUITY & JOURNALS
// ============================================================================
siddhiRouter.get('/payroll', async (_req: AuthRequest, res: Response) => {
  try {
    const [periods, results, loans, statutoryRules, bonusGratuity, journals, emps, depts, desigs, cats] = await Promise.all([
      db.select().from(s.payPeriods).orderBy(desc(s.payPeriods.periodStart)),
      db.select().from(s.payrollResults).orderBy(desc(s.payrollResults.id)),
      db.select().from(s.employeeLoans).orderBy(desc(s.employeeLoans.createdAt)),
      db.select().from(s.statutoryRules).orderBy(asc(s.statutoryRules.schemeCode)),
      db.select().from(s.bonusGratuityRecords).orderBy(desc(s.bonusGratuityRecords.createdAt)),
      db.select().from(s.payrollJournals).orderBy(asc(s.payrollJournals.id)),
      db.select().from(s.employees),
      db.select().from(s.departments),
      db.select().from(s.designations),
      db.select().from(s.employeeCategories),
    ]);

    const eMap = new Map(emps.map((e) => [e.id, e]));
    const dMap = new Map(depts.map((d) => [d.id, d.name]));
    const dgMap = new Map(desigs.map((d) => [d.id, d.name]));
    const cMap = new Map(cats.map((c) => [c.id, c.name]));
    const pMap = new Map(periods.map((p) => [p.id, p]));

    return res.json({
      periods,
      results: results.map((r) => {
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
          categoryName: emp ? cMap.get(emp.categoryId) || '' : '',
          wageBasis: emp?.wageBasis || 'DAILY',
          bankName: emp?.bankName || '',
          bankAccountMasked: emp?.bankAccountMasked || '',
          ifscCode: emp?.ifscCode || '',
          uanNumber: emp?.uanNumber || '',
          esicNumber: emp?.esicNumber || '',
          panMasked: emp?.panMasked || '',
        };
      }),
      loans: loans.map((l) => ({
        ...l,
        employeeCode: eMap.get(l.employeeId)?.employeeCode || '',
        employeeName: eMap.get(l.employeeId)?.displayName || '',
      })),
      statutoryRules,
      bonusGratuity: bonusGratuity.map((b) => ({
        ...b,
        employeeCode: eMap.get(b.employeeId)?.employeeCode || '',
        employeeName: eMap.get(b.employeeId)?.displayName || '',
      })),
      journals,
    });
  } catch (error) {
    console.error('GET /payroll failed:', error);
    return res.status(500).json({ error: 'Failed to load payroll engine data.' });
  }
});

siddhiRouter.post('/loans', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, loanType, principalAmount, installmentCount, disbursedDate, purpose } = req.body;
    if (!employeeId || !principalAmount) return res.status(400).json({ error: 'Employee and principal amount are required.' });
    const principal = num(principalAmount);
    const count = Math.max(1, Number(installmentCount) || 6);
    const emi = principal / count;

    const [created] = await db
      .insert(s.employeeLoans)
      .values({
        documentNo: genDocNo('LN'),
        employeeId: Number(employeeId),
        loanType: loanType || 'SALARY_ADVANCE',
        principalAmount: moneyStr(principal),
        installmentCount: count,
        monthlyEmi: moneyStr(emi),
        disbursedDate: disbursedDate || todayIso(),
        totalRecovered: '0.0000',
        balanceRemaining: moneyStr(principal),
        deductFromPayroll: true,
        status: 'ACTIVE',
        purpose: purpose || null,
      })
      .returning();

    await writeAudit(req, 'LOANS', 'employee_loans', created.id, 'CREATE', `Sanctioned ${created.loanType} ${created.documentNo} of ₹${principal}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /loans failed:', error);
    return res.status(400).json({ error: 'Failed to create employee loan/advance.' });
  }
});

siddhiRouter.post('/payroll/periods', async (req: AuthRequest, res: Response) => {
  try {
    const { periodCode, periodName, payCycle, periodStart, periodEnd, calendarDays } = req.body;
    if (!periodCode || !periodName || !periodStart || !periodEnd) {
      return res.status(400).json({ error: 'Period code, name, start date, and end date are required.' });
    }
    const [created] = await db
      .insert(s.payPeriods)
      .values({
        periodCode: String(periodCode).trim().toUpperCase(),
        periodName: String(periodName).trim(),
        payCycle: payCycle || 'MONTHLY',
        periodStart,
        periodEnd,
        calendarDays: Number(calendarDays) || 30,
        status: 'OPEN',
      })
      .returning();
    await writeAudit(req, 'PAYROLL', 'pay_periods', created.id, 'CREATE', `Opened pay period ${created.periodCode}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /payroll/periods failed:', error);
    return res.status(400).json({ error: 'Could not create pay period (duplicate code).' });
  }
});

function computeMadhyaPradeshPT(
  grossMonthly: number,
  ptRule?: typeof s.statutoryRules.$inferSelect,
  periodMonth?: number
): number {
  const slabs = Array.isArray(ptRule?.slabConfigJson)
    ? (ptRule!.slabConfigJson as Array<{ min?: number; max?: number | null; from?: number; to?: number | null; tax: number }>)
    : [
        { min: 0, max: 18750, tax: 0 },
        { min: 18751, max: 25000, tax: 125 },
        { min: 25001, max: 33333, tax: 166 },
        { min: 33334, max: null, tax: 208 },
      ];
  for (const sl of slabs) {
    const low = sl.min ?? sl.from ?? 0;
    const high = sl.max !== undefined ? sl.max : (sl.to ?? null);
    if (grossMonthly >= low && (high === null || grossMonthly <= high)) {
      let tax = Number(sl.tax) || 0;
      if (periodMonth === 3) {
        if (tax === 166) tax = 174;
        if (tax === 208) tax = 212;
      }
      return tax;
    }
  }
  return 0;
}

siddhiRouter.post('/payroll/run/:periodId', async (req: AuthRequest, res: Response) => {
  try {
    const periodId = Number(req.params.periodId);
    const [period] = await db.select().from(s.payPeriods).where(eq(s.payPeriods.id, periodId));
    if (!period) return res.status(404).json({ error: 'Pay period not found.' });
    if (period.status === 'LOCKED_PAID') return res.status(409).json({ error: 'Pay period is already locked and paid.' });

    const [emps, salaryStructs, rules, attRows, otRows, prodRows, loanRows, canteenRows, depts, costCenters, shifts] = await Promise.all([
      db.select().from(s.employees),
      db.select().from(s.employeeSalaryStructures),
      db.select().from(s.statutoryRules),
      db.select().from(s.dailyAttendance).where(and(gte(s.dailyAttendance.workDate, period.periodStart), lte(s.dailyAttendance.workDate, period.periodEnd))),
      db.select().from(s.overtimeRecords).where(and(gte(s.overtimeRecords.workDate, period.periodStart), lte(s.overtimeRecords.workDate, period.periodEnd))),
      db.select().from(s.workerProductionEntries).where(and(gte(s.workerProductionEntries.workDate, period.periodStart), lte(s.workerProductionEntries.workDate, period.periodEnd))),
      db.select().from(s.employeeLoans).where(eq(s.employeeLoans.status, 'ACTIVE')),
      db.select().from(s.canteenTransactions).where(and(gte(s.canteenTransactions.transactionDate, period.periodStart), lte(s.canteenTransactions.transactionDate, period.periodEnd))),
      db.select().from(s.departments),
      db.select().from(s.costCenters),
      db.select().from(s.shifts),
    ]);

    const epfRule = rules.find((r) => r.schemeCode === 'EPF');
    const esiRule = rules.find((r) => r.schemeCode === 'ESIC');
    const ptRule = rules.find((r) => r.schemeCode === 'MP_PT' || r.schemeCode === 'WB_PT');
    const lwfRule = rules.find((r) => r.schemeCode === 'MP_LWF' || r.schemeCode === 'WB_LWF');
    const periodMonth = Number(String(period.periodStart || '').slice(5, 7)) || 0;
    const isLwfMonth = periodMonth === 6 || periodMonth === 12;

    const epfCeiling = num(epfRule?.wageCeiling, 15000);
    const epfEmpRate = num(epfRule?.employeeRatePercent, 12) / 100;
    const epfErRate = num(epfRule?.employerRatePercent, 13) / 100;
    const esiCeiling = num(esiRule?.wageCeiling, 21000);
    const esiEmpRate = num(esiRule?.employeeRatePercent, 0.75) / 100;
    const esiErRate = num(esiRule?.employerRatePercent, 3.25) / 100;

    // Clear previous draft results & journals for this period before recalculating
    await db.delete(s.payrollResults).where(and(eq(s.payrollResults.payPeriodId, periodId), eq(s.payrollResults.runType, 'REGULAR')));
    await db.delete(s.payrollJournals).where(eq(s.payrollJournals.payPeriodId, periodId));

    const deptMap = new Map(depts.map((d) => [d.id, d]));
    const ccMap = new Map(costCenters.map((c) => [c.id, c]));
    const shMap = new Map(shifts.map((sh) => [sh.id, sh]));
    const structMap = new Map(salaryStructs.map((st) => [st.employeeId, st]));

    const activeEmps = emps.filter((e) => ['ACTIVE', 'PROBATION', 'NOTICE'].includes(e.employmentStatus));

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
      const empAtt = attRows.filter((a) => a.employeeId === emp.id);
      const empOt = otRows.filter((o) => o.employeeId === emp.id && o.status === 'APPROVED');
      const empProd = prodRows.filter((p) => p.employeeId === emp.id);
      const empLoans = loanRows.filter((l) => l.employeeId === emp.id && l.deductFromPayroll && num(l.balanceRemaining) > 0);
      const empCanteen = canteenRows.filter((c) => c.employeeId === emp.id);
      const empStruct = structMap.get(emp.id);

      // Attendance payable days (fallback to 26 standard mill days if period only has partial sample attendance)
      const recordedPayable = empAtt.reduce((acc, a) => acc + num(a.payableDayFraction), 0);
      const recordedAbsent = empAtt.filter((a) => a.statusCode === 'A' || a.statusCode === 'LWP').length;
      const standardDays = period.payCycle === 'WEEKLY' ? 6 : period.payCycle === 'FORTNIGHTLY' ? 13 : 26;
      const payableDays = empAtt.length >= 10 ? recordedPayable : Math.max(0, standardDays - recordedAbsent);
      const lopDays = Math.max(0, standardDays - payableDays);

      // Earnings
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
        // Scale to full period floor if only sample days entered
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

      // Statutory Deductions (driven purely by configurable statutory_rules & employee salary structure)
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

      await db.insert(s.payrollResults).values({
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

    // Generate Balanced Dr/Cr Accounting Journals
    const jRef = `JV-${period.periodCode}`;
    const journalRows: Array<typeof s.payrollJournals.$inferInsert> = [];
    for (const item of ccDebits.values()) {
      journalRows.push({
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
    journalRows.push(
      { payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '2101-NETPAY', accountName: 'Net Wages & Salaries Payable (Bank Advice)', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumNet), postingStatus: 'POSTED' },
      { payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '2201-EPF', accountName: 'EPF / PF Trust Payable (Emp + Er)', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumEpfTotal), postingStatus: 'POSTED' },
      { payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '2202-ESIC', accountName: 'ESIC Payable (Emp + Er)', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumEsiTotal), postingStatus: 'POSTED' },
      { payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '2203-PT-LWF', accountName: 'WB Professional Tax & LWF Payable', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumPtTotal), postingStatus: 'POSTED' }
    );
    if (sumTdsTotal > 0) {
      journalRows.push({ payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '2204-TDS', accountName: 'Income Tax TDS Payable', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumTdsTotal), postingStatus: 'POSTED' });
    }
    if (sumLoanCanteen > 0) {
      journalRows.push({ payPeriodId: periodId, journalRef: jRef, postingDate: period.periodEnd, accountCode: '1301-RECOV', accountName: 'Employee Loan, Advance & Canteen Recovery', costCenterCode: 'MILL-HQ', debitAmount: '0.0000', creditAmount: moneyStr(sumLoanCanteen), postingStatus: 'POSTED' });
    }

    await db.insert(s.payrollJournals).values(journalRows);

    const [updatedPeriod] = await db
      .update(s.payPeriods)
      .set({
        status: 'CALCULATED',
        totalEmployees: activeEmps.length,
        totalGrossEarnings: moneyStr(sumGross),
        totalDeductions: moneyStr(sumDed),
        totalNetPay: moneyStr(sumNet),
        totalEmployerCost: moneyStr(sumErCost),
      })
      .where(eq(s.payPeriods.id, periodId))
      .returning();

    await writeAudit(req, 'PAYROLL', 'pay_periods', periodId, 'CALCULATE', `Calculated payroll ${period.periodCode} for ${activeEmps.length} employees (Net ₹${sumNet.toFixed(2)})`);
    return res.json({ period: updatedPeriod, employeesProcessed: activeEmps.length });
  } catch (error) {
    console.error('POST /payroll/run/:periodId failed:', error);
    return res.status(500).json({ error: 'Payroll calculation engine encountered an error.' });
  }
});

siddhiRouter.post('/payroll/lock/:periodId', async (req: AuthRequest, res: Response) => {
  try {
    const periodId = Number(req.params.periodId);
    const [period] = await db.select().from(s.payPeriods).where(eq(s.payPeriods.id, periodId));
    if (!period) return res.status(404).json({ error: 'Pay period not found.' });

    const [updated] = await db
      .update(s.payPeriods)
      .set({ status: 'LOCKED_PAID', lockedBy: req.dbUser?.displayName || 'Payroll Officer', lockedAt: new Date() })
      .where(eq(s.payPeriods.id, periodId))
      .returning();

    await db
      .update(s.payrollResults)
      .set({ paymentStatus: 'PAID', bankReference: `NEFT-${period.periodCode}-${Date.now().toString().slice(-5)}` })
      .where(eq(s.payrollResults.payPeriodId, periodId));

    await writeAudit(req, 'PAYROLL', 'pay_periods', periodId, 'LOCK_AND_PAY', `Locked & released bank disbursement for ${period.periodCode}`);
    return res.json(updated);
  } catch (error) {
    console.error('POST /payroll/lock/:periodId failed:', error);
    return res.status(400).json({ error: 'Failed to lock pay period.' });
  }
});

siddhiRouter.post('/payroll/reverse/:periodId', async (req: AuthRequest, res: Response) => {
  try {
    const periodId = Number(req.params.periodId);
    const [period] = await db.select().from(s.payPeriods).where(eq(s.payPeriods.id, periodId));
    if (!period) return res.status(404).json({ error: 'Pay period not found.' });

    const [updated] = await db
      .update(s.payPeriods)
      .set({ status: 'REVERSED', lockedBy: null, lockedAt: null })
      .where(eq(s.payPeriods.id, periodId))
      .returning();

    await db
      .update(s.payrollResults)
      .set({ paymentStatus: 'HOLD' })
      .where(eq(s.payrollResults.payPeriodId, periodId));

    await writeAudit(req, 'PAYROLL', 'pay_periods', periodId, 'REVERSE', `Reversed payroll run ${period.periodCode} for correction`);
    return res.json(updated);
  } catch (error) {
    console.error('POST /payroll/reverse/:periodId failed:', error);
    return res.status(400).json({ error: 'Failed to reverse pay period.' });
  }
});

siddhiRouter.post('/payroll/bonus-gratuity', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, benefitType, financialYear, qualifyingServiceYears, eligibleWageBase, ratePercent } = req.body;
    if (!employeeId || !benefitType || !eligibleWageBase) return res.status(400).json({ error: 'Employee, benefit type, and eligible wage base are required.' });

    const base = num(eligibleWageBase);
    const years = num(qualifyingServiceYears, 5);
    const rate = num(ratePercent, 8.33);
    // Payment of Gratuity Act formula: (15/26) * Last Drawn Wages * Completed Years
    const computed =
      benefitType === 'GRATUITY'
        ? (15 / 26) * base * years
        : (base * 12 * rate) / 100;

    const [created] = await db
      .insert(s.bonusGratuityRecords)
      .values({
        documentNo: genDocNo(benefitType === 'GRATUITY' ? 'GRT' : 'BNS'),
        employeeId: Number(employeeId),
        benefitType,
        financialYear: financialYear || '2026-27',
        qualifyingServiceYears: dec2Str(years),
        eligibleWageBase: moneyStr(base),
        ratePercent: dec2Str(rate),
        computedAmount: moneyStr(computed),
        status: 'APPROVED',
      })
      .returning();

    await writeAudit(req, 'BONUS_GRATUITY', 'bonus_gratuity_records', created.id, 'CREATE', `Computed ${benefitType} ${created.documentNo}: ₹${computed.toFixed(2)}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /payroll/bonus-gratuity failed:', error);
    return res.status(400).json({ error: 'Failed to compute bonus/gratuity.' });
  }
});

// ============================================================================
// MODULES 25-30: CANTEEN, SAFETY, TRAINING, APPRAISALS, DISCIPLINARY, EXIT & ESS
// ============================================================================
siddhiRouter.get('/welfare-safety', async (_req: AuthRequest, res: Response) => {
  try {
    const [canteen, safety, appraisals, disciplinary, separations, announcements, helpdesk, emps, depts] = await Promise.all([
      db.select().from(s.canteenTransactions).orderBy(desc(s.canteenTransactions.transactionDate)).limit(100),
      db.select().from(s.safetyTrainingRecords).orderBy(desc(s.safetyTrainingRecords.eventDate)),
      db.select().from(s.performanceAppraisals).orderBy(desc(s.performanceAppraisals.createdAt)),
      db.select().from(s.disciplinaryCases).orderBy(desc(s.disciplinaryCases.incidentDate)),
      db.select().from(s.employeeSeparations).orderBy(desc(s.employeeSeparations.createdAt)),
      db.select().from(s.announcements).orderBy(desc(s.announcements.publishedAt)),
      db.select().from(s.helpdeskTickets).orderBy(desc(s.helpdeskTickets.createdAt)),
      db.select().from(s.employees),
      db.select().from(s.departments),
    ]);

    const eMap = new Map(emps.map((e) => [e.id, e]));
    const dMap = new Map(depts.map((d) => [d.id, d.name]));

    return res.json({
      canteen: canteen.map((c) => ({
        ...c,
        employeeCode: eMap.get(c.employeeId)?.employeeCode || '',
        employeeName: eMap.get(c.employeeId)?.displayName || '',
      })),
      safety: safety.map((x) => ({
        ...x,
        employeeName: x.employeeId ? eMap.get(x.employeeId)?.displayName || '' : 'Department-Wide',
        departmentName: x.departmentId ? dMap.get(x.departmentId) || '' : '',
      })),
      appraisals: appraisals.map((a) => ({
        ...a,
        employeeCode: eMap.get(a.employeeId)?.employeeCode || '',
        employeeName: eMap.get(a.employeeId)?.displayName || '',
      })),
      disciplinary: disciplinary.map((d) => ({
        ...d,
        employeeCode: eMap.get(d.employeeId)?.employeeCode || '',
        employeeName: eMap.get(d.employeeId)?.displayName || '',
      })),
      separations: separations.map((x) => ({
        ...x,
        employeeCode: eMap.get(x.employeeId)?.employeeCode || '',
        employeeName: eMap.get(x.employeeId)?.displayName || '',
      })),
      announcements,
      helpdesk: helpdesk.map((t) => ({
        ...t,
        employeeName: t.employeeId ? eMap.get(t.employeeId)?.displayName || '' : 'Mill Staff',
      })),
    });
  } catch (error) {
    console.error('GET /welfare-safety failed:', error);
    return res.status(500).json({ error: 'Failed to load welfare, safety, and employee lifecycle records.' });
  }
});

siddhiRouter.post('/canteen', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, transactionDate, mealSlot, itemName, quantity, employeeAmount, companySubsidy } = req.body;
    if (!employeeId || !itemName) return res.status(400).json({ error: 'Employee and meal item are required.' });
    const [created] = await db
      .insert(s.canteenTransactions)
      .values({
        employeeId: Number(employeeId),
        transactionDate: transactionDate || todayIso(),
        mealSlot: mealSlot || 'LUNCH',
        itemName,
        quantity: Number(quantity) || 1,
        employeeAmount: moneyStr(num(employeeAmount, 15)),
        companySubsidy: moneyStr(num(companySubsidy, 35)),
      })
      .returning();
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /canteen failed:', error);
    return res.status(400).json({ error: 'Failed to log canteen transaction.' });
  }
});

siddhiRouter.post('/safety-training', async (req: AuthRequest, res: Response) => {
  try {
    const { recordType, employeeId, departmentId, title, eventDate, expiryOrReviewDate, severityOrScore, lostWorkDays, details } = req.body;
    if (!recordType || !title) return res.status(400).json({ error: 'Record type and title are required.' });
    const [created] = await db
      .insert(s.safetyTrainingRecords)
      .values({
        documentNo: genDocNo('SAF'),
        recordType,
        employeeId: employeeId ? Number(employeeId) : null,
        departmentId: departmentId ? Number(departmentId) : null,
        title,
        eventDate: eventDate || todayIso(),
        expiryOrReviewDate: expiryOrReviewDate || null,
        severityOrScore: severityOrScore || 'PASS',
        lostWorkDays: Number(lostWorkDays) || 0,
        details: details || null,
        status: 'COMPLETED',
      })
      .returning();
    await writeAudit(req, 'SAFETY', 'safety_training_records', created.id, 'CREATE', `Logged ${recordType}: ${title}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /safety-training failed:', error);
    return res.status(400).json({ error: 'Failed to log safety/training record.' });
  }
});

siddhiRouter.post('/appraisals', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, appraisalCycle, kpiTitle, targetValue, achievedValue, weightage, rating, reviewerComments } = req.body;
    if (!employeeId || !kpiTitle) return res.status(400).json({ error: 'Employee and KPI title are required.' });
    const [created] = await db
      .insert(s.performanceAppraisals)
      .values({
        employeeId: Number(employeeId),
        appraisalCycle: appraisalCycle || 'FY 2026-27',
        kpiTitle,
        targetValue: targetValue || '100%',
        achievedValue: achievedValue || '95%',
        weightage: Number(weightage) || 25,
        rating: dec2Str(num(rating, 4)),
        reviewerComments: reviewerComments || null,
        status: 'REVIEWED',
      })
      .returning();
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /appraisals failed:', error);
    return res.status(400).json({ error: 'Failed to record appraisal.' });
  }
});

siddhiRouter.post('/disciplinary', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, caseCategory, incidentDate, allegationOrSummary, hearingDate, actionTaken } = req.body;
    if (!employeeId || !caseCategory || !allegationOrSummary) return res.status(400).json({ error: 'Employee, category, and summary are required.' });
    const [created] = await db
      .insert(s.disciplinaryCases)
      .values({
        documentNo: genDocNo('DSC'),
        employeeId: Number(employeeId),
        caseCategory,
        incidentDate: incidentDate || todayIso(),
        allegationOrSummary,
        hearingDate: hearingDate || null,
        actionTaken: actionTaken || null,
        status: 'SHOW_CAUSE_ISSUED',
      })
      .returning();
    await writeAudit(req, 'DISCIPLINARY', 'disciplinary_cases', created.id, 'CREATE', `Opened disciplinary case ${created.documentNo}`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /disciplinary failed:', error);
    return res.status(400).json({ error: 'Failed to create disciplinary case.' });
  }
});

siddhiRouter.post('/separations', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, separationType, resignationDate, lastWorkingDate, requiredNoticeDays, servedNoticeDays, remarks } = req.body;
    if (!employeeId || !separationType) return res.status(400).json({ error: 'Employee and separation type are required.' });

    const [emp] = await db.select().from(s.employees).where(eq(s.employees.id, Number(employeeId)));
    if (!emp) return res.status(404).json({ error: 'Employee not found.' });

    // Auto-calculate F&F components: Unpaid wages + PL leave encashment + Gratuity - Active Loan & Notice Shortfall
    const dailyRate = num(emp.dailyWageRate, 550);
    const unpaidWages = dailyRate * 15;

    const ledgerRows = await db.select().from(s.leaveLedger).where(eq(s.leaveLedger.employeeId, emp.id));
    const plType = (await db.select().from(s.leaveTypes)).find((l) => l.code === 'PL');
    const plBal = plType
      ? Math.max(
          0,
          ledgerRows
            .filter((r) => r.leaveTypeId === plType.id)
            .reduce((acc, r) => acc + num(r.creditDays) - num(r.debitDays), 0)
        )
      : 0;
    const leaveEncashment = plBal * dailyRate;

    const dojYear = parseInt(emp.dateOfJoining.slice(0, 4), 10) || 2020;
    const serviceYears = Math.max(0, new Date().getFullYear() - dojYear);
    const gratuityPayable = serviceYears >= 5 ? (15 / 26) * (dailyRate * 26) * serviceYears : 0;

    const activeLoans = await db
      .select()
      .from(s.employeeLoans)
      .where(and(eq(s.employeeLoans.employeeId, emp.id), eq(s.employeeLoans.status, 'ACTIVE')));
    const loanBal = activeLoans.reduce((acc, l) => acc + num(l.balanceRemaining), 0);
    const noticeShortfall = Math.max(0, (Number(requiredNoticeDays) || 30) - (Number(servedNoticeDays) || 30)) * dailyRate;
    const recovery = loanBal + noticeShortfall;
    const netSettlement = Math.max(0, unpaidWages + leaveEncashment + gratuityPayable - recovery);

    const [created] = await db
      .insert(s.employeeSeparations)
      .values({
        documentNo: genDocNo('FNF'),
        employeeId: emp.id,
        separationType,
        resignationDate: resignationDate || todayIso(),
        lastWorkingDate: lastWorkingDate || todayIso(),
        requiredNoticeDays: Number(requiredNoticeDays) || 30,
        servedNoticeDays: Number(servedNoticeDays) || 30,
        unpaidWages: moneyStr(unpaidWages),
        leaveEncashment: moneyStr(leaveEncashment),
        gratuityPayable: moneyStr(gratuityPayable),
        loanAndNoticeRecovery: moneyStr(recovery),
        netSettlementAmount: moneyStr(netSettlement),
        status: 'IN_CLEARANCE',
        remarks: remarks || null,
      })
      .returning();

    await writeAudit(req, 'SEPARATION', 'employee_separations', created.id, 'INITIATE', `Initiated F&F ${created.documentNo} for ${emp.employeeCode} (Net ₹${netSettlement.toFixed(2)})`);
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /separations failed:', error);
    return res.status(400).json({ error: 'Failed to initiate separation & F&F settlement.' });
  }
});

siddhiRouter.put('/separations/:id/clearance', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [sep] = await db.select().from(s.employeeSeparations).where(eq(s.employeeSeparations.id, id));
    if (!sep) return res.status(404).json({ error: 'Separation record not found.' });

    const hrClearance = req.body.hrClearance !== undefined ? Boolean(req.body.hrClearance) : sep.hrClearance;
    const timeOfficeClearance = req.body.timeOfficeClearance !== undefined ? Boolean(req.body.timeOfficeClearance) : sep.timeOfficeClearance;
    const storesClearance = req.body.storesClearance !== undefined ? Boolean(req.body.storesClearance) : sep.storesClearance;
    const accountsClearance = req.body.accountsClearance !== undefined ? Boolean(req.body.accountsClearance) : sep.accountsClearance;
    const allDone = hrClearance && timeOfficeClearance && storesClearance && accountsClearance;

    const [updated] = await db
      .update(s.employeeSeparations)
      .set({
        hrClearance,
        timeOfficeClearance,
        storesClearance,
        accountsClearance,
        status: allDone ? 'SETTLED' : 'IN_CLEARANCE',
      })
      .where(eq(s.employeeSeparations.id, id))
      .returning();

    if (allDone) {
      await db
        .update(s.employees)
        .set({ employmentStatus: sep.separationType === 'RETIREMENT' ? 'RETIRED' : 'SEPARATED', lastWorkingDate: sep.lastWorkingDate })
        .where(eq(s.employees.id, sep.employeeId));
    }

    await writeAudit(req, 'SEPARATION', 'employee_separations', id, 'CLEARANCE', `Updated clearance for ${sep.documentNo} (${updated.status})`);
    return res.json(updated);
  } catch (error) {
    console.error('PUT /separations/:id/clearance failed:', error);
    return res.status(400).json({ error: 'Failed to update clearance checklist.' });
  }
});

siddhiRouter.post('/announcements', async (req: AuthRequest, res: Response) => {
  try {
    const { title, message, audience, priority } = req.body;
    if (!title || !message) return res.status(400).json({ error: 'Title and message are required.' });
    const [created] = await db
      .insert(s.announcements)
      .values({
        title,
        message,
        audience: audience || 'ALL_MILL',
        priority: priority || 'NORMAL',
        publishedBy: req.dbUser?.displayName || 'HR Office',
      })
      .returning();
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /announcements failed:', error);
    return res.status(400).json({ error: 'Failed to publish announcement.' });
  }
});

siddhiRouter.post('/helpdesk', async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, category, priority, subject, description } = req.body;
    if (!subject || !description) return res.status(400).json({ error: 'Subject and description are required.' });
    const [created] = await db
      .insert(s.helpdeskTickets)
      .values({
        ticketNumber: genDocNo('HDK'),
        employeeId: employeeId ? Number(employeeId) : null,
        category: category || 'PAYROLL',
        priority: priority || 'MEDIUM',
        subject,
        description,
        status: 'OPEN',
      })
      .returning();
    return res.status(201).json(created);
  } catch (error) {
    console.error('POST /helpdesk failed:', error);
    return res.status(400).json({ error: 'Failed to create helpdesk ticket.' });
  }
});

siddhiRouter.put('/helpdesk/:id/resolve', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { resolutionNotes } = req.body;
    const [updated] = await db
      .update(s.helpdeskTickets)
      .set({ status: 'RESOLVED', resolutionNotes: resolutionNotes || 'Resolved by HR / Time Office' })
      .where(eq(s.helpdeskTickets.id, id))
      .returning();
    return res.json(updated);
  } catch (error) {
    console.error('PUT /helpdesk/:id/resolve failed:', error);
    return res.status(400).json({ error: 'Failed to resolve ticket.' });
  }
});

// ============================================================================
// MODULE 31 & 32: LIVE MIS REPORTS & IMMUTABLE AUDIT TRAIL
// ============================================================================
siddhiRouter.get('/reports/:reportType', async (req: AuthRequest, res: Response) => {
  try {
    const { reportType } = req.params;
    const [emps, depts, desigs, cats, att, ot, prod, payroll, journals] = await Promise.all([
      db.select().from(s.employees).orderBy(asc(s.employees.employeeCode)),
      db.select().from(s.departments),
      db.select().from(s.designations),
      db.select().from(s.employeeCategories),
      db.select().from(s.dailyAttendance).orderBy(desc(s.dailyAttendance.workDate)).limit(200),
      db.select().from(s.overtimeRecords).orderBy(desc(s.overtimeRecords.workDate)),
      db.select().from(s.workerProductionEntries).orderBy(desc(s.workerProductionEntries.workDate)),
      db.select().from(s.payrollResults).orderBy(desc(s.payrollResults.id)),
      db.select().from(s.payrollJournals).orderBy(asc(s.payrollJournals.id)),
    ]);

    const eMap = new Map(emps.map((e) => [e.id, e]));
    const dMap = new Map(depts.map((d) => [d.id, d.name]));
    const dgMap = new Map(desigs.map((d) => [d.id, d.name]));
    const cMap = new Map(cats.map((c) => [c.id, c.name]));

    if (reportType === 'employee-register') {
      return res.json({
        title: 'Employee Master Register (Form-A Industrial Roll)',
        columns: ['Emp Code', 'Ticket No', 'Name', 'Department', 'Designation', 'Category', 'DOJ', 'Wage Basis', 'UAN', 'ESIC', 'Status'],
        rows: emps.map((e) => [
          e.employeeCode, e.ticketNo, e.displayName, dMap.get(e.departmentId) || '', dgMap.get(e.designationId) || '',
          cMap.get(e.categoryId) || '', e.dateOfJoining, e.wageBasis, e.uanNumber || '-', e.esicNumber || '-', e.employmentStatus,
        ]),
      });
    }

    if (reportType === 'muster-roll') {
      return res.json({
        title: 'Daily Attendance & Muster Roll Register',
        columns: ['Date', 'Emp Code', 'Ticket No', 'Employee Name', 'In Time', 'Out Time', 'Net Mins', 'Late Mins', 'OT Mins', 'Status', 'Payable Day'],
        rows: att.map((a) => {
          const e = eMap.get(a.employeeId);
          return [a.workDate, e?.employeeCode || '', e?.ticketNo || '', e?.displayName || '', a.actualIn || '-', a.actualOut || '-', a.netWorkingMinutes, a.lateMinutes, a.eligibleOtMinutes, a.statusCode, a.payableDayFraction];
        }),
      });
    }

    if (reportType === 'overtime-register') {
      return res.json({
        title: 'Factories Act Overtime Register (Form 10)',
        columns: ['Doc No', 'Work Date', 'Emp Code', 'Employee Name', 'Day Type', 'Actual Extra (m)', 'Eligible (m)', 'Approved (m)', 'Multiplier', 'OT Amount (INR)', 'Compliance', 'Status'],
        rows: ot.map((o) => {
          const e = eMap.get(o.employeeId);
          return [o.documentNo, o.workDate, e?.employeeCode || '', e?.displayName || '', o.dayType, o.actualExtraMinutes, o.eligibleMinutes, o.approvedMinutes, o.rateMultiplier, Number(o.computedOtAmount).toFixed(2), o.complianceFlag, o.status];
        }),
      });
    }

    if (reportType === 'piece-rate-register') {
      return res.json({
        title: 'Piece-Rate Production & Minimum Wage Guarantee Sheet',
        columns: ['Doc No', 'Date', 'Emp Code', 'Employee Name', 'Machine', 'Produced', 'Accepted', 'Rejected', 'Piece Wage', 'Min Wage Top-Up', 'Incentive', 'Total Day Wage'],
        rows: prod.map((p) => {
          const e = eMap.get(p.employeeId);
          return [p.documentNo, p.workDate, e?.employeeCode || '', e?.displayName || '', p.machineCode || '-', p.producedQty, p.acceptedQty, p.rejectedQty, Number(p.pieceWageAmount).toFixed(2), Number(p.minWageAdjustment).toFixed(2), Number(p.incentiveAmount).toFixed(2), Number(p.totalDayWage).toFixed(2)];
        }),
      });
    }

    if (reportType === 'pf-ecr') {
      return res.json({
        title: 'EPF / PF Trust Electronic Challan-cum-Return (ECR)',
        columns: ['UAN', 'Emp Code', 'Employee Name', 'Payable Days', 'Gross Wages', 'EPF Employee (12%)', 'EPF Employer (13%)', 'Total PF Remittance'],
        rows: payroll.map((r) => {
          const e = eMap.get(r.employeeId);
          const tot = num(r.epfEmployee) + num(r.epfEmployer);
          return [e?.uanNumber || 'PENDING', e?.employeeCode || '', e?.displayName || '', r.payableDays, Number(r.grossEarnings).toFixed(2), Number(r.epfEmployee).toFixed(2), Number(r.epfEmployer).toFixed(2), tot.toFixed(2)];
        }),
      });
    }

    if (reportType === 'esi-register') {
      return res.json({
        title: 'ESIC Monthly Contribution Register',
        columns: ['ESIC IP No', 'Emp Code', 'Employee Name', 'Payable Days', 'Gross Wages', 'ESI Employee (0.75%)', 'ESI Employer (3.25%)', 'Total ESI'],
        rows: payroll
          .filter((r) => num(r.esiEmployee) > 0 || num(r.esiEmployer) > 0)
          .map((r) => {
            const e = eMap.get(r.employeeId);
            return [e?.esicNumber || '-', e?.employeeCode || '', e?.displayName || '', r.payableDays, Number(r.grossEarnings).toFixed(2), Number(r.esiEmployee).toFixed(2), Number(r.esiEmployer).toFixed(2), (num(r.esiEmployee) + num(r.esiEmployer)).toFixed(2)];
          }),
      });
    }

    if (reportType === 'mp-pt-register' || reportType === 'wb-pt-register') {
      return res.json({
        title: 'Madhya Pradesh Professional Tax & LWF Deduction Register',
        columns: ['Emp Code', 'Employee Name', 'Department', 'Gross Wages (INR)', 'MP Prof Tax (INR)', 'MP LWF (INR)', 'TDS (INR)'],
        rows: payroll.map((r) => {
          const e = eMap.get(r.employeeId);
          return [e?.employeeCode || '', e?.displayName || '', e ? dMap.get(e.departmentId) || '' : '', Number(r.grossEarnings).toFixed(2), Number(r.professionalTax).toFixed(2), Number(r.lwfEmployee).toFixed(2), Number(r.tdsTax).toFixed(2)];
        }),
      });
    }

    if (reportType === 'bank-advice') {
      return res.json({
        title: 'NEFT / RTGS Bank Salary Disbursement Advice',
        columns: ['Mode', 'Payslip No', 'Emp Code', 'Beneficiary Name', 'Bank Name', 'Account No', 'IFSC Code', 'Net Payable (INR)', 'Narration', 'Payment Status'],
        rows: payroll.map((r) => {
          const e = eMap.get(r.employeeId);
          const net = Number(r.netPay || 0);
          const mode = net >= 200000 ? 'RTGS' : 'NEFT';
          return [mode, r.payslipNo, e?.employeeCode || '', e?.displayName || '', e?.bankName || '-', e?.bankAccountMasked || '-', e?.ifscCode || '-', net.toFixed(2), `SALARY ${r.payslipNo}`, r.paymentStatus];
        }),
      });
    }

    if (reportType === 'payroll-journal') {
      return res.json({
        title: 'Balanced Payroll Accounting Journal Voucher (Dr / Cr)',
        columns: ['Journal Ref', 'Posting Date', 'GL Account Code', 'Account Name', 'Cost Center', 'Debit (INR)', 'Credit (INR)', 'Status'],
        rows: journals.map((j) => [j.journalRef, j.postingDate, j.accountCode, j.accountName, j.costCenterCode, Number(j.debitAmount).toFixed(2), Number(j.creditAmount).toFixed(2), j.postingStatus]),
      });
    }

    // Default: Salary Register
    return res.json({
      title: 'Consolidated Industrial Wage & Salary Register',
      columns: ['Payslip No', 'Emp Code', 'Employee Name', 'Payable Days', 'Basic+DA', 'Piece/Incentive', 'OT Wages', 'Gross Earnings', 'PF+ESI+PT', 'Loan+Canteen', 'Total Ded', 'Net Pay', 'Employer Cost'],
      rows: payroll.map((r) => {
        const e = eMap.get(r.employeeId);
        return [
          r.payslipNo,
          e?.employeeCode || '',
          e?.displayName || '',
          r.payableDays,
          (num(r.basicWage) + num(r.daAllowance)).toFixed(2),
          (num(r.pieceRateWages) + num(r.minWageAdjustment) + num(r.productionIncentive)).toFixed(2),
          Number(r.overtimeWages).toFixed(2),
          Number(r.grossEarnings).toFixed(2),
          (num(r.epfEmployee) + num(r.esiEmployee) + num(r.professionalTax) + num(r.lwfEmployee)).toFixed(2),
          (num(r.loanRecovery) + num(r.canteenRecovery)).toFixed(2),
          Number(r.totalDeductions).toFixed(2),
          Number(r.netPay).toFixed(2),
          Number(r.totalEmployerCost).toFixed(2),
        ];
      }),
    });
  } catch (error) {
    console.error('GET /reports/:reportType failed:', error);
    return res.status(500).json({ error: 'Failed to generate MIS report.' });
  }
});

siddhiRouter.get('/admin/audit', async (_req: AuthRequest, res: Response) => {
  try {
    const [logs, appUsers, settings] = await Promise.all([
      db.select().from(s.auditLogs).orderBy(desc(s.auditLogs.eventAt)).limit(120),
      db.select().from(s.users).orderBy(desc(s.users.lastLoginAt)),
      db.select().from(s.systemSettings),
    ]);
    return res.json({ logs, users: appUsers, settings: settings.filter((st) => !st.isEncrypted) });
  } catch (error) {
    console.error('GET /admin/audit failed:', error);
    return res.status(500).json({ error: 'Failed to load audit trail.' });
  }
});
