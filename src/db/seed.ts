import { count } from 'drizzle-orm';
import { db } from './index.ts';
import * as s from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeedIfEmpty().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function runSeedIfEmpty(): Promise<void> {
  const [{ value: deptCount }] = await db.select({ value: count() }).from(s.departments);
  if (Number(deptCount) > 0) return;

  // 1. Cost Centers
  const ccRows = await db
    .insert(s.costCenters)
    .values([
      { code: 'CC-BATCH', name: 'Batching & Preparing Cost Center', accountsCode: '5101-WAGE-BP' },
      { code: 'CC-SPIN', name: 'Spinning & Winding Cost Center', accountsCode: '5102-WAGE-SW' },
      { code: 'CC-WEAVE', name: 'Weaving & Loom Shed Cost Center', accountsCode: '5103-WAGE-WV' },
      { code: 'CC-FIN', name: 'Finishing, Sewing & Baling', accountsCode: '5104-WAGE-FN' },
      { code: 'CC-MAINT', name: 'Mill Engineering & Maintenance', accountsCode: '5201-MAINT' },
      { code: 'CC-ADMIN', name: 'Time Office, HR & Mill Admin', accountsCode: '5301-ADMIN' },
    ])
    .onConflictDoNothing()
    .returning();

  const ccMap = new Map(ccRows.map((c) => [c.code, c.id]));

  // 2. Departments (Single-Mill Industrial Plant)
  const deptRows = await db
    .insert(s.departments)
    .values([
      { code: 'BATCH', name: 'Batching & Preparing', costCenterId: ccMap.get('CC-BATCH'), sanctionedStrength: 85, description: 'Raw jute selection, softening, breaker & finisher carding' },
      { code: 'SPIN', name: 'Spinning & Winding', costCenterId: ccMap.get('CC-SPIN'), sanctionedStrength: 140, description: 'Drawing, warp/weft spinning frames, cop & spool winding' },
      { code: 'WEAVE', name: 'Weaving (Loom Shed)', costCenterId: ccMap.get('CC-WEAVE'), sanctionedStrength: 180, description: 'Hessian, Sacking & CBC loom sheds' },
      { code: 'FINISH', name: 'Finishing & Baling', costCenterId: ccMap.get('CC-FIN'), sanctionedStrength: 90, description: 'Damping, calendering, lapping, cutting, hemming & hydraulic baling' },
      { code: 'MAINT', name: 'Mechanical & Electrical', costCenterId: ccMap.get('CC-MAINT'), sanctionedStrength: 45, description: 'Boiler, workshop, civil & electrical maintenance' },
      { code: 'HR_TO', name: 'Time Office & HR Admin', costCenterId: ccMap.get('CC-ADMIN'), sanctionedStrength: 18, description: 'Mill time office, statutory compliance, payroll & welfare' },
    ])
    .onConflictDoNothing()
    .returning();

  const dMap = new Map(deptRows.map((d) => [d.code, d.id]));

  // 3. Sections
  const secRows = await db
    .insert(s.sections)
    .values([
      { departmentId: dMap.get('BATCH')!, code: 'SEC-SOFT', name: 'Softening & Carding' },
      { departmentId: dMap.get('SPIN')!, code: 'SEC-SPIN-A', name: 'Spinning Frame Bay A' },
      { departmentId: dMap.get('WEAVE')!, code: 'SEC-LOOM-1', name: 'Sacking Loom Shed #1' },
      { departmentId: dMap.get('WEAVE')!, code: 'SEC-LOOM-2', name: 'Hessian Loom Shed #2' },
      { departmentId: dMap.get('FINISH')!, code: 'SEC-BALE', name: 'Sewing & Hydraulic Baling' },
      { departmentId: dMap.get('MAINT')!, code: 'SEC-ELEC', name: 'Power House & Electrical' },
      { departmentId: dMap.get('HR_TO')!, code: 'SEC-TIMEOFF', name: 'Central Time Office & Payroll' },
    ])
    .onConflictDoNothing()
    .returning();
  const sMap = new Map(secRows.map((x) => [x.code, x.id]));

  // 4. Workstations / Machines
  await db
    .insert(s.workstations)
    .values([
      { sectionId: sMap.get('SEC-SPIN-A')!, machineCode: 'SF-101', workstationName: 'Apron Draft Spinning Frame #101', capacityPerShift: 2 },
      { sectionId: sMap.get('SEC-LOOM-1')!, machineCode: 'LM-204', workstationName: 'Sacking Loom Pair #204-205', capacityPerShift: 1 },
      { sectionId: sMap.get('SEC-LOOM-2')!, machineCode: 'LM-310', workstationName: 'Hessian Loom Pair #310-311', capacityPerShift: 1 },
      { sectionId: sMap.get('SEC-BALE')!, machineCode: 'HB-02', workstationName: 'Hydraulic Baling Press #02', capacityPerShift: 3 },
      { sectionId: sMap.get('SEC-ELEC')!, machineCode: 'PH-01', workstationName: 'Main HT Substation Panel', capacityPerShift: 2 },
    ])
    .onConflictDoNothing();

  // 5. Grades
  const gradeRows = await db
    .insert(s.grades)
    .values([
      { code: 'W1', name: 'Worker Grade I (Unskilled / Helper)', gradeLevel: 1, minSalary: '12610.0000', maxSalary: '16500.0000' },
      { code: 'W2', name: 'Worker Grade II (Semi-Skilled / Badli)', gradeLevel: 2, minSalary: '14000.0000', maxSalary: '19500.0000' },
      { code: 'W3', name: 'Worker Grade III (Skilled Weaver / Spinner)', gradeLevel: 3, minSalary: '16200.0000', maxSalary: '26000.0000' },
      { code: 'S1', name: 'Mill Clerical & Time Office Staff', gradeLevel: 4, minSalary: '22000.0000', maxSalary: '42000.0000' },
      { code: 'M1', name: 'Officers & Departmental Heads', gradeLevel: 5, minSalary: '45000.0000', maxSalary: '125000.0000' },
    ])
    .onConflictDoNothing()
    .returning();
  const gMap = new Map(gradeRows.map((g) => [g.code, g.id]));

  // 6. Designations
  const desigRows = await db
    .insert(s.designations)
    .values([
      { code: 'WEAVER', name: 'Senior Loom Weaver', gradeId: gMap.get('W3'), skillCategory: 'SKILLED' },
      { code: 'SPINNER', name: 'Spinning Frame Operator', gradeId: gMap.get('W3'), skillCategory: 'SKILLED' },
      { code: 'BADLI_OP', name: 'Badli Mill Operative', gradeId: gMap.get('W2'), skillCategory: 'SEMI_SKILLED' },
      { code: 'BALER', name: 'Hydraulic Baling Operator', gradeId: gMap.get('W2'), skillCategory: 'SEMI_SKILLED' },
      { code: 'HELPER', name: 'Mill Helper & Material Handler', gradeId: gMap.get('W1'), skillCategory: 'UNSKILLED' },
      { code: 'ELEC_ENG', name: 'Electrical Maintenance Engineer', gradeId: gMap.get('S1'), skillCategory: 'HIGHLY_SKILLED' },
      { code: 'TO_CLERK', name: 'Time Office & Payroll Officer', gradeId: gMap.get('S1'), skillCategory: 'STAFF' },
      { code: 'MILL_MGR', name: 'HR & Industrial Relations Manager', gradeId: gMap.get('M1'), skillCategory: 'STAFF' },
    ])
    .onConflictDoNothing()
    .returning();
  const desMap = new Map(desigRows.map((d) => [d.code, d.id]));

  // 7. Employee Categories
  const catRows = await db
    .insert(s.employeeCategories)
    .values([
      { code: 'PERM_W', name: 'Permanent Mill Worker', wageBasis: 'PIECE_RATE', payFrequency: 'FORTNIGHTLY', isContractual: false, isBadli: false, retirementAge: 58 },
      { code: 'BADLI_W', name: 'Badli Worker', wageBasis: 'DAILY', payFrequency: 'WEEKLY', isContractual: false, isBadli: true, retirementAge: 58 },
      { code: 'CASUAL_W', name: 'Casual / Temporary Worker', wageBasis: 'DAILY', payFrequency: 'WEEKLY', isContractual: false, isBadli: false, retirementAge: 58 },
      { code: 'CONTRACT_W', name: 'Contract Labour', wageBasis: 'DAILY', payFrequency: 'MONTHLY', isContractual: true, isBadli: false, retirementAge: 58 },
      { code: 'STAFF', name: 'Mill Office & Technical Staff', wageBasis: 'MONTHLY', payFrequency: 'MONTHLY', isContractual: false, isBadli: false, retirementAge: 60 },
      { code: 'OFFICER', name: 'Officers & Management', wageBasis: 'MONTHLY', payFrequency: 'MONTHLY', isContractual: false, isBadli: false, retirementAge: 60 },
    ])
    .onConflictDoNothing()
    .returning();
  const catMap = new Map(catRows.map((c) => [c.code, c.id]));

  // 8. Shifts (General, A, B, C Cross-Midnight Night Shift)
  const shiftRows = await db
    .insert(s.shifts)
    .values([
      { code: 'GEN', name: 'General Mill Shift (08:30 – 17:00)', startTime: '08:30', endTime: '17:00', crossMidnight: false, standardWorkingMinutes: 480, breakMinutes: 30, lateGraceMinutes: 15, earlyGraceMinutes: 10, halfDayMinMinutes: 240, fullDayMinMinutes: 450, shiftAllowance: '0.0000' },
      { code: 'SHIFT_A', name: 'Shift A – Morning (06:00 – 14:00)', startTime: '06:00', endTime: '14:00', crossMidnight: false, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '25.0000' },
      { code: 'SHIFT_B', name: 'Shift B – Afternoon (14:00 – 22:00)', startTime: '14:00', endTime: '22:00', crossMidnight: false, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '40.0000' },
      { code: 'SHIFT_C', name: 'Shift C – Night Cross-Midnight (22:00 – 06:00)', startTime: '22:00', endTime: '06:00', crossMidnight: true, standardWorkingMinutes: 450, breakMinutes: 30, lateGraceMinutes: 10, earlyGraceMinutes: 10, halfDayMinMinutes: 225, fullDayMinMinutes: 420, shiftAllowance: '85.0000' },
    ])
    .onConflictDoNothing()
    .returning();
  const shMap = new Map(shiftRows.map((sh) => [sh.code, sh.id]));

  // 9. Contractors
  const ctrRows = await db
    .insert(s.contractors)
    .values([
      {
        code: 'CTR-001',
        name: 'Howrah Industrial Manpower Services',
        contactPerson: 'Subhashis Chatterjee',
        phone: '+91 98301 44120',
        address: 'G.T. Road, Bally, Howrah, West Bengal 711201',
        pan: 'AABCH8812K',
        gstin: '23AABCM8812K1Z4',
        licenceNumber: 'MP/CLRA/2025/04192',
        licenceExpiryDate: '2027-03-31',
        permittedWorkerCount: 60,
        serviceChargePercent: '9.5000',
        complianceScore: 96,
      },
      {
        code: 'CTR-002',
        name: 'Pithampur Baling & Material Handling Co.',
        contactPerson: 'Pradip Sharma',
        phone: '+91 98262 77019',
        address: 'Sector 3 Industrial Area, Pithampur, Madhya Pradesh 454775',
        pan: 'AACFP3390D',
        gstin: '23AACFP3390D1Z8',
        licenceNumber: 'MP/CLRA/2025/05881',
        licenceExpiryDate: '2026-12-31',
        permittedWorkerCount: 40,
        serviceChargePercent: '10.0000',
        complianceScore: 89,
      },
    ])
    .onConflictDoNothing()
    .returning();

  if (ctrRows[0]) {
    await db
      .insert(s.contractorWorkOrders)
      .values([
        {
          contractorId: ctrRows[0].id,
          workOrderNo: 'WO-2026-001',
          departmentId: dMap.get('FINISH'),
          fromDate: '2026-04-01',
          toDate: '2027-03-31',
          approvedManpower: 35,
          dailyRate: '495.0000',
          status: 'ACTIVE',
        },
        {
          contractorId: ctrRows[1]?.id || ctrRows[0].id,
          workOrderNo: 'WO-2026-002',
          departmentId: dMap.get('BATCH'),
          fromDate: '2026-04-01',
          toDate: '2027-03-31',
          approvedManpower: 25,
          dailyRate: '470.0000',
          status: 'ACTIVE',
        },
      ])
      .onConflictDoNothing();
  }

  // 10. Statutory Rules (Configurable Indian & Madhya Pradesh rules)
  await db
    .insert(s.statutoryRules)
    .values([
      {
        schemeCode: 'EPF',
        schemeName: 'Employees Provident Fund (EPFO)',
        stateOrAuthority: 'EPFO Central',
        effectiveFrom: '2026-04-01',
        wageCeiling: '15000.0000',
        employeeRatePercent: '12.0000',
        employerRatePercent: '12.0000',
        legalReference: 'EPF & MP Act 1952 (8.33% EPS + 3.67% EPF Employer)',
        isVerified: true,
      },
      {
        schemeCode: 'ESIC',
        schemeName: 'Employees State Insurance Corporation (ESIC)',
        stateOrAuthority: 'ESIC India',
        effectiveFrom: '2026-04-01',
        wageCeiling: '21000.0000',
        employeeRatePercent: '0.7500',
        employerRatePercent: '3.2500',
        legalReference: 'ESI Act 1948 – Contribution Period Apr–Sep / Oct–Mar',
        isVerified: true,
      },
      {
        schemeCode: 'MP_PT',
        schemeName: 'Madhya Pradesh Professional Tax',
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
        legalReference: 'MP Vritti Kar Adhiniyam, 1995 (Max ₹2,500/year)',
        isVerified: true,
      },
      {
        schemeCode: 'MP_LWF',
        schemeName: 'Madhya Pradesh Labour Welfare Fund (Jun & Dec)',
        stateOrAuthority: 'MP Labour Welfare Board, Bhopal',
        effectiveFrom: '2026-04-01',
        wageCeiling: '0.0000',
        employeeRatePercent: '10.0000',
        employerRatePercent: '30.0000',
        legalReference: 'MP Shram Kalyan Nidhi Adhiniyam, 1982 (Half-yearly ₹10 Emp / ₹30 Er)',
        isVerified: true,
      },
      {
        schemeCode: 'MIN_WAGE_MP',
        schemeName: 'Madhya Pradesh Textile Mill Minimum Wage Floor',
        stateOrAuthority: 'Labour Dept., Govt. of Madhya Pradesh',
        effectiveFrom: '2026-04-01',
        wageCeiling: '485.0000',
        employeeRatePercent: '0.0000',
        employerRatePercent: '0.0000',
        legalReference: 'MP Minimum Wages Notification – Textile & Spinning Industry',
        isVerified: true,
      },
    ])
    .onConflictDoNothing();

  // 11. Leave Types & Holidays
  const ltRows = await db
    .insert(s.leaveTypes)
    .values([
      { code: 'PL', name: 'Privilege / Earned Leave (Factories Act)', annualEntitlement: '15.00', maxCarryForward: '30.00', isPaid: true, isEncashable: true },
      { code: 'CL', name: 'Casual Leave', annualEntitlement: '10.00', maxCarryForward: '0.00', isPaid: true, isEncashable: false },
      { code: 'SL', name: 'Sick / ESI Certified Leave', annualEntitlement: '12.00', maxCarryForward: '6.00', isPaid: true, isEncashable: false },
      { code: 'CO', name: 'Compensatory Off', annualEntitlement: '0.00', maxCarryForward: '0.00', isPaid: true, isEncashable: false },
      { code: 'LWP', name: 'Leave Without Pay', annualEntitlement: '365.00', maxCarryForward: '0.00', isPaid: false, isEncashable: false },
    ])
    .onConflictDoNothing()
    .returning();
  const ltMap = new Map(ltRows.map((l) => [l.code, l.id]));

  await db
    .insert(s.holidays)
    .values([
      { holidayDate: '2026-01-26', name: 'Republic Day', holidayType: 'NATIONAL', isPaid: true, financialYear: '2025-26' },
      { holidayDate: '2026-03-04', name: 'Holi', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2025-26' },
      { holidayDate: '2026-08-15', name: 'Independence Day', holidayType: 'NATIONAL', isPaid: true, financialYear: '2026-27' },
      { holidayDate: '2026-10-02', name: 'Gandhi Jayanti', holidayType: 'NATIONAL', isPaid: true, financialYear: '2026-27' },
      { holidayDate: '2026-10-20', name: 'Dussehra (Vijayadashami)', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2026-27' },
      { holidayDate: '2026-11-01', name: 'Madhya Pradesh Foundation Day', holidayType: 'STATE', isPaid: true, financialYear: '2026-27' },
      { holidayDate: '2026-11-08', name: 'Diwali (Deepavali)', holidayType: 'FESTIVAL', isPaid: true, financialYear: '2026-27' },
    ])
    .onConflictDoNothing();

  // 12. Employees (Permanent, Badli, Casual, Contract, Staff, Officer)
  const empRows = await db
    .insert(s.employees)
    .values([
      {
        employeeCode: 'SDH-1001',
        ticketNo: 'TKT-W001',
        cardNo: '1',
        firstName: 'Subrata',
        lastName: 'Chakraborty',
        displayName: 'Subrata Chakraborty',
        fatherOrSpouseName: 'Late Haradhan Chakraborty',
        gender: 'MALE',
        dateOfBirth: '1978-05-14',
        bloodGroup: 'B+',
        mobileNo: '+91 98300 11201',
        email: 'subrata.c@siddhi-hrms.local',
        address: '14 Station Road, Bally, Howrah, WB 711201',
        emergencyContactName: 'Mita Chakraborty',
        emergencyContactPhone: '+91 98300 11202',
        dateOfJoining: '2008-04-01',
        confirmationDate: '2008-10-01',
        retirementDate: '2036-05-31',
        departmentId: dMap.get('WEAVE')!,
        sectionId: sMap.get('SEC-LOOM-1'),
        designationId: desMap.get('WEAVER')!,
        gradeId: gMap.get('W3'),
        categoryId: catMap.get('PERM_W')!,
        costCenterId: ccMap.get('CC-WEAVE'),
        wageBasis: 'PIECE_RATE',
        payCycle: 'FORTNIGHTLY',
        dailyWageRate: '565.0000',
        monthlyGrossSalary: '16950.0000',
        uanNumber: '100948210011',
        pfNumber: 'WB/CAL/00451/1001',
        esicNumber: '4100829101',
        panMasked: 'ABCDE****F',
        aadhaarMasked: 'XXXX-XXXX-4821',
        bankName: 'State Bank of India',
        bankAccountMasked: 'XXXXXX8821',
        ifscCode: 'SBIN0001824',
        nomineeName: 'Mita Chakraborty',
        nomineeRelation: 'Spouse',
        pfApplicable: true,
        pfTrustApplicable: true,
        esiApplicable: true,
        ptApplicable: true,
        lwfApplicable: true,
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1002',
        ticketNo: 'TKT-S002',
        cardNo: '2',
        firstName: 'Ramesh',
        lastName: 'Mahato',
        displayName: 'Ramesh Mahato',
        fatherOrSpouseName: 'Bhola Mahato',
        gender: 'MALE',
        dateOfBirth: '1984-09-22',
        bloodGroup: 'O+',
        mobileNo: '+91 98301 22410',
        email: 'ramesh.m@siddhi-hrms.local',
        address: 'Bally Khal Colony, Howrah, WB',
        dateOfJoining: '2014-07-10',
        confirmationDate: '2015-01-10',
        retirementDate: '2042-09-30',
        departmentId: dMap.get('SPIN')!,
        sectionId: sMap.get('SEC-SPIN-A'),
        designationId: desMap.get('SPINNER')!,
        gradeId: gMap.get('W3'),
        categoryId: catMap.get('PERM_W')!,
        costCenterId: ccMap.get('CC-SPIN'),
        wageBasis: 'PIECE_RATE',
        payCycle: 'FORTNIGHTLY',
        dailyWageRate: '550.0000',
        monthlyGrossSalary: '16500.0000',
        uanNumber: '100948210022',
        pfNumber: 'WB/CAL/00451/1002',
        esicNumber: '4100829102',
        bankName: 'Punjab National Bank',
        bankAccountMasked: 'XXXXXX1920',
        ifscCode: 'PUNB0014200',
        nomineeName: 'Sunita Mahato',
        nomineeRelation: 'Spouse',
        pfApplicable: true,
        pfTrustApplicable: true,
        esiApplicable: true,
        ptApplicable: true,
        lwfApplicable: true,
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1003',
        ticketNo: 'TKT-B003',
        cardNo: '3',
        firstName: 'Bikash',
        lastName: 'Das',
        displayName: 'Bikash Das',
        gender: 'MALE',
        dateOfBirth: '1992-03-11',
        bloodGroup: 'A+',
        mobileNo: '+91 98304 55103',
        dateOfJoining: '2021-02-15',
        retirementDate: '2050-03-31',
        departmentId: dMap.get('WEAVE')!,
        sectionId: sMap.get('SEC-LOOM-2'),
        designationId: desMap.get('BADLI_OP')!,
        gradeId: gMap.get('W2'),
        categoryId: catMap.get('BADLI_W')!,
        costCenterId: ccMap.get('CC-WEAVE'),
        wageBasis: 'DAILY',
        payCycle: 'WEEKLY',
        dailyWageRate: '510.0000',
        monthlyGrossSalary: '13260.0000',
        uanNumber: '100948210033',
        esicNumber: '4100829103',
        bankName: 'UCO Bank',
        bankAccountMasked: 'XXXXXX3319',
        ifscCode: 'UCBA0000412',
        pfApplicable: true,
        esiApplicable: true,
        ptApplicable: true,
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1004',
        ticketNo: 'TKT-C004',
        cardNo: '4',
        firstName: 'Arjun',
        lastName: 'Paswan',
        displayName: 'Arjun Paswan',
        gender: 'MALE',
        dateOfBirth: '1995-11-04',
        mobileNo: '+91 97482 11904',
        dateOfJoining: '2024-06-01',
        departmentId: dMap.get('FINISH')!,
        sectionId: sMap.get('SEC-BALE'),
        designationId: desMap.get('BALER')!,
        gradeId: gMap.get('W2'),
        categoryId: catMap.get('CONTRACT_W')!,
        costCenterId: ccMap.get('CC-FIN'),
        contractorId: ctrRows[0]?.id,
        wageBasis: 'DAILY',
        payCycle: 'MONTHLY',
        dailyWageRate: '495.0000',
        monthlyGrossSalary: '12870.0000',
        esicNumber: '4100829104',
        bankName: 'Bank of Baroda',
        bankAccountMasked: 'XXXXXX6104',
        ifscCode: 'BARB0BALLYX',
        pfApplicable: true,
        esiApplicable: true,
        ptApplicable: true,
        documentExpiryDate: '2026-12-15',
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1005',
        ticketNo: 'TKT-E005',
        cardNo: '5',
        firstName: 'Sourav',
        lastName: 'Joardar',
        displayName: 'Sourav Joardar',
        gender: 'MALE',
        dateOfBirth: '1989-07-19',
        bloodGroup: 'AB+',
        mobileNo: '+91 98308 99405',
        email: 'sourav.j@siddhi-hrms.local',
        dateOfJoining: '2018-03-01',
        confirmationDate: '2018-09-01',
        retirementDate: '2049-07-31',
        departmentId: dMap.get('MAINT')!,
        sectionId: sMap.get('SEC-ELEC'),
        designationId: desMap.get('ELEC_ENG')!,
        gradeId: gMap.get('S1'),
        categoryId: catMap.get('STAFF')!,
        costCenterId: ccMap.get('CC-MAINT'),
        wageBasis: 'MONTHLY',
        payCycle: 'MONTHLY',
        dailyWageRate: '1280.0000',
        monthlyGrossSalary: '38400.0000',
        uanNumber: '100948210055',
        pfNumber: 'WB/CAL/00451/1005',
        bankName: 'HDFC Bank',
        bankAccountMasked: 'XXXXXX9042',
        ifscCode: 'HDFC0000812',
        pfApplicable: true,
        esiApplicable: false,
        ptApplicable: true,
        tdsApplicable: true,
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1006',
        ticketNo: 'TKT-M006',
        cardNo: '6',
        firstName: 'Ananya',
        lastName: 'Mukherjee',
        displayName: 'Ananya Mukherjee',
        gender: 'FEMALE',
        dateOfBirth: '1982-12-03',
        bloodGroup: 'O-',
        mobileNo: '+91 98300 77806',
        email: 'ananya.m@siddhi-hrms.local',
        dateOfJoining: '2012-01-16',
        confirmationDate: '2012-07-16',
        retirementDate: '2042-12-31',
        departmentId: dMap.get('HR_TO')!,
        sectionId: sMap.get('SEC-TIMEOFF'),
        designationId: desMap.get('MILL_MGR')!,
        gradeId: gMap.get('M1'),
        categoryId: catMap.get('OFFICER')!,
        costCenterId: ccMap.get('CC-ADMIN'),
        wageBasis: 'MONTHLY',
        payCycle: 'MONTHLY',
        dailyWageRate: '2400.0000',
        monthlyGrossSalary: '72000.0000',
        uanNumber: '100948210066',
        pfNumber: 'WB/CAL/00451/1006',
        bankName: 'State Bank of India',
        bankAccountMasked: 'XXXXXX4501',
        ifscCode: 'SBIN0001824',
        pfApplicable: true,
        esiApplicable: false,
        ptApplicable: true,
        tdsApplicable: true,
        employmentStatus: 'ACTIVE',
      },
      {
        employeeCode: 'SDH-1007',
        ticketNo: 'TKT-W007',
        cardNo: '7',
        firstName: 'Kalyan',
        lastName: 'Bera',
        displayName: 'Kalyan Bera',
        gender: 'MALE',
        dateOfBirth: '1969-01-20',
        mobileNo: '+91 98315 66007',
        dateOfJoining: '1996-05-01',
        retirementDate: '2027-01-31',
        departmentId: dMap.get('BATCH')!,
        sectionId: sMap.get('SEC-SOFT'),
        designationId: desMap.get('HELPER')!,
        gradeId: gMap.get('W1'),
        categoryId: catMap.get('PERM_W')!,
        costCenterId: ccMap.get('CC-BATCH'),
        wageBasis: 'DAILY',
        payCycle: 'FORTNIGHTLY',
        dailyWageRate: '530.0000',
        monthlyGrossSalary: '13780.0000',
        uanNumber: '100948210077',
        esicNumber: '4100829107',
        bankName: 'State Bank of India',
        bankAccountMasked: 'XXXXXX7011',
        ifscCode: 'SBIN0001824',
        pfApplicable: true,
        pfTrustApplicable: true,
        esiApplicable: true,
        ptApplicable: true,
        employmentStatus: 'ACTIVE',
      },
    ])
    .onConflictDoNothing()
    .returning();

  const today = new Date().toISOString().substring(0, 10);

  // 13. Biometric Devices
  const devRows = await db
    .insert(s.biometricDevices)
    .values([
      {
        deviceCode: 'DEV-GATE-01',
        deviceName: 'Main Mill Gate #1 – Entry ADMS',
        serialNumber: 'RSS202508123408',
        manufacturer: 'Realtime Biometrics',
        model: 'T502 Pro ADMS',
        ipAddress: '192.168.10.21',
        port: 4370,
        connectionType: 'ADMS_WEBHOOK',
        gateLocation: 'Main Mill Gate #1',
        deviceStatus: 'ONLINE',
      },
      {
        deviceCode: 'DEV-LOOM-02',
        deviceName: 'Weaving Loom Shed Terminal',
        serialNumber: 'RSS202508123409',
        manufacturer: 'Realtime Biometrics',
        model: 'T502 Pro ADMS',
        ipAddress: '192.168.10.22',
        port: 4370,
        connectionType: 'ADMS_WEBHOOK',
        gateLocation: 'Sacking & Hessian Loom Shed',
        deviceStatus: 'ONLINE',
      },
      {
        deviceCode: 'DEV-TIME-03',
        deviceName: 'Time Office & Staff Gate',
        serialNumber: 'RSS202508123415',
        manufacturer: 'eSSL / Realtime',
        model: 'K90 Pro',
        ipAddress: '192.168.10.25',
        port: 4370,
        connectionType: 'TCP_IP',
        gateLocation: 'Administrative Block',
        deviceStatus: 'ONLINE',
      },
    ])
    .onConflictDoNothing()
    .returning();

  // 14. Production Activities (Jute Mill Piece-Rate)
  const actRows = await db
    .insert(s.productionActivities)
    .values([
      {
        code: 'ACT-WEAVE-SACK',
        name: 'Sacking Loom Weaving (Cuts)',
        departmentId: dMap.get('WEAVE')!,
        sectionId: sMap.get('SEC-LOOM-1'),
        unitName: 'Cuts',
        ratePerUnit: '34.5000',
        minDailyWageGuarantee: '520.0000',
        dailyTargetQty: '16.00',
        incentivePerExcessUnit: '14.0000',
      },
      {
        code: 'ACT-SPIN-WARP',
        name: 'Warp Yarn Spinning (Spools)',
        departmentId: dMap.get('SPIN')!,
        sectionId: sMap.get('SEC-SPIN-A'),
        unitName: 'Spools',
        ratePerUnit: '18.0000',
        minDailyWageGuarantee: '500.0000',
        dailyTargetQty: '30.00',
        incentivePerExcessUnit: '8.5000',
      },
      {
        code: 'ACT-BALE-HYD',
        name: 'Hydraulic Press Baling (Bales)',
        departmentId: dMap.get('FINISH')!,
        sectionId: sMap.get('SEC-BALE'),
        unitName: 'Bales',
        ratePerUnit: '42.0000',
        minDailyWageGuarantee: '495.0000',
        dailyTargetQty: '14.00',
        incentivePerExcessUnit: '16.0000',
      },
    ])
    .onConflictDoNothing()
    .returning();

  // 15. Operational Seed Records (Attendance, Leave Ledger, OT, Piece-Rate, Loans, Gate Pass, Canteen, Safety)
  if (empRows.length >= 6) {
    // Opening Leave Ledger Credits
    const ledgerRows: any[] = [];
    for (const emp of empRows) {
      if (ltMap.get('PL')) {
        ledgerRows.push({
          employeeId: emp.id,
          leaveTypeId: ltMap.get('PL')!,
          transactionDate: '2026-04-01',
          creditDays: '15.00',
          debitDays: '0.00',
          sourceType: 'OPENING',
          sourceRef: 'FY2026-27',
          remarks: 'FY 2026-27 Privilege Leave Opening Credit',
        });
      }
      if (ltMap.get('CL')) {
        ledgerRows.push({
          employeeId: emp.id,
          leaveTypeId: ltMap.get('CL')!,
          transactionDate: '2026-04-01',
          creditDays: '10.00',
          debitDays: '0.00',
          sourceType: 'OPENING',
          sourceRef: 'FY2026-27',
          remarks: 'FY 2026-27 Casual Leave Opening Credit',
        });
      }
    }
    if (ledgerRows.length) {
      await db.insert(s.leaveLedger).values(ledgerRows);
    }

    // Daily Attendance (including Shift C cross-midnight, Late, Missing Punch, Overtime!)
    const attRows = await db
      .insert(s.dailyAttendance)
      .values([
        {
          employeeId: empRows[0].id,
          workDate: today,
          shiftId: shMap.get('SHIFT_A')!,
          scheduledIn: '06:00',
          scheduledOut: '14:00',
          actualIn: '05:56',
          actualOut: '16:15',
          punchCount: 2,
          grossMinutes: 619,
          breakMinutes: 30,
          netWorkingMinutes: 589,
          lateMinutes: 0,
          earlyGoingMinutes: 0,
          shortfallMinutes: 0,
          eligibleOtMinutes: 120,
          statusCode: 'P',
          payableDayFraction: '1.00',
          source: 'BIOMETRIC',
        },
        {
          employeeId: empRows[1].id,
          workDate: today,
          shiftId: shMap.get('SHIFT_C')!,
          scheduledIn: '22:00',
          scheduledOut: '06:00',
          actualIn: '21:58',
          actualOut: '06:05',
          punchCount: 2,
          grossMinutes: 487,
          breakMinutes: 30,
          netWorkingMinutes: 457,
          lateMinutes: 0,
          earlyGoingMinutes: 0,
          shortfallMinutes: 0,
          eligibleOtMinutes: 0,
          statusCode: 'P',
          payableDayFraction: '1.00',
          source: 'BIOMETRIC',
          remarks: 'Cross-midnight Night Shift C resolved to authorized duty date',
        },
        {
          employeeId: empRows[2].id,
          workDate: today,
          shiftId: shMap.get('SHIFT_B')!,
          scheduledIn: '14:00',
          scheduledOut: '22:00',
          actualIn: '14:24',
          actualOut: '22:00',
          punchCount: 2,
          grossMinutes: 456,
          breakMinutes: 30,
          netWorkingMinutes: 426,
          lateMinutes: 24,
          earlyGoingMinutes: 0,
          shortfallMinutes: 0,
          eligibleOtMinutes: 0,
          statusCode: 'P',
          payableDayFraction: '1.00',
          source: 'BIOMETRIC',
          remarks: 'Badli replacement deployment – Loom Shed #2',
        },
        {
          employeeId: empRows[3].id,
          workDate: today,
          shiftId: shMap.get('SHIFT_A')!,
          scheduledIn: '06:00',
          scheduledOut: '14:00',
          actualIn: '06:04',
          actualOut: null,
          punchCount: 1,
          grossMinutes: 0,
          breakMinutes: 0,
          netWorkingMinutes: 0,
          lateMinutes: 0,
          earlyGoingMinutes: 0,
          shortfallMinutes: 450,
          eligibleOtMinutes: 0,
          statusCode: 'MP',
          payableDayFraction: '0.00',
          source: 'BIOMETRIC',
          remarks: 'Missing OUT punch – pending Time Office regularisation',
        },
        {
          employeeId: empRows[4].id,
          workDate: today,
          shiftId: shMap.get('GEN')!,
          scheduledIn: '08:30',
          scheduledOut: '17:00',
          actualIn: '08:28',
          actualOut: '17:12',
          punchCount: 2,
          grossMinutes: 524,
          breakMinutes: 30,
          netWorkingMinutes: 494,
          lateMinutes: 0,
          earlyGoingMinutes: 0,
          shortfallMinutes: 0,
          eligibleOtMinutes: 0,
          statusCode: 'P',
          payableDayFraction: '1.00',
          source: 'BIOMETRIC',
        },
        {
          employeeId: empRows[5].id,
          workDate: today,
          shiftId: shMap.get('GEN')!,
          scheduledIn: '08:30',
          scheduledOut: '17:00',
          actualIn: '08:32',
          actualOut: '17:20',
          punchCount: 2,
          grossMinutes: 528,
          breakMinutes: 30,
          netWorkingMinutes: 498,
          lateMinutes: 0,
          earlyGoingMinutes: 0,
          shortfallMinutes: 0,
          eligibleOtMinutes: 0,
          statusCode: 'P',
          payableDayFraction: '1.00',
          source: 'BIOMETRIC',
        },
      ])
      .onConflictDoNothing()
      .returning();

    // Biometric Raw Punches
    if (devRows[0]) {
      await db
        .insert(s.biometricRawPunches)
        .values([
          {
            deviceId: devRows[0].id,
            deviceSerial: devRows[0].serialNumber,
            deviceUserCode: '1',
            employeeId: empRows[0].id,
            punchDateTime: new Date(`${today}T05:56:12Z`),
            punchDirection: 'IN',
            verificationMode: 'BIOMETRIC',
            rawPayloadHash: `seed-${today}-1-in`,
            status: 'PROCESSED',
          },
          {
            deviceId: devRows[0].id,
            deviceSerial: devRows[0].serialNumber,
            deviceUserCode: '1',
            employeeId: empRows[0].id,
            punchDateTime: new Date(`${today}T16:15:08Z`),
            punchDirection: 'OUT',
            verificationMode: 'BIOMETRIC',
            rawPayloadHash: `seed-${today}-1-out`,
            status: 'PROCESSED',
          },
          {
            deviceId: devRows[1]?.id || devRows[0].id,
            deviceSerial: devRows[1]?.serialNumber || devRows[0].serialNumber,
            deviceUserCode: '4',
            employeeId: empRows[3].id,
            punchDateTime: new Date(`${today}T06:04:41Z`),
            punchDirection: 'IN',
            verificationMode: 'CARD',
            rawPayloadHash: `seed-${today}-4-in`,
            status: 'PROCESSED',
          },
        ])
        .onConflictDoNothing();
    }

    // Overtime record
    await db
      .insert(s.overtimeRecords)
      .values([
        {
          documentNo: `OT-${today.replace(/-/g, '')}-001`,
          employeeId: empRows[0].id,
          attendanceId: attRows[0]?.id,
          workDate: today,
          dayType: 'NORMAL',
          actualExtraMinutes: 135,
          eligibleMinutes: 120,
          approvedMinutes: 120,
          rateMultiplier: '2.00',
          hourlyWageBasis: '70.6250',
          computedOtAmount: '282.5000',
          complianceFlag: 'NORMAL',
          status: 'APPROVED',
          approvedBy: 'Ananya Mukherjee',
          remarks: 'Urgent export sacking loom batch completion',
        },
        {
          documentNo: `OT-${today.replace(/-/g, '')}-002`,
          employeeId: empRows[1].id,
          workDate: today,
          dayType: 'NORMAL',
          actualExtraMinutes: 180,
          eligibleMinutes: 180,
          approvedMinutes: 0,
          rateMultiplier: '2.00',
          hourlyWageBasis: '68.7500',
          computedOtAmount: '412.5000',
          complianceFlag: 'UNAPPROVED_LEGAL_REVIEW',
          status: 'COMPLIANCE_REVIEW',
          remarks: 'Actual extra minutes exceeded shift window without pre-requisition – routed for statutory review',
        },
      ])
      .onConflictDoNothing();

    // Piece-Rate Production Entries (one above target with incentive, one below min-wage showing safeguard adjustment!)
    if (actRows.length >= 2) {
      await db
        .insert(s.workerProductionEntries)
        .values([
          {
            documentNo: `PRD-${today.replace(/-/g, '')}-001`,
            employeeId: empRows[0].id,
            activityId: actRows[0].id,
            workDate: today,
            shiftId: shMap.get('SHIFT_A'),
            machineCode: 'LM-204',
            producedQty: '20.00',
            acceptedQty: '19.00',
            rejectedQty: '1.00',
            ratePerUnit: '34.5000',
            pieceWageAmount: '655.5000',
            minWageAdjustment: '0.0000',
            incentiveAmount: '42.0000',
            totalDayWage: '697.5000',
            verificationStatus: 'VERIFIED',
            verifiedBy: 'Loom Supervisor',
          },
          {
            documentNo: `PRD-${today.replace(/-/g, '')}-002`,
            employeeId: empRows[1].id,
            activityId: actRows[1].id,
            workDate: today,
            shiftId: shMap.get('SHIFT_C'),
            machineCode: 'SF-101',
            producedQty: '24.00',
            acceptedQty: '24.00',
            rejectedQty: '0.00',
            ratePerUnit: '18.0000',
            pieceWageAmount: '432.0000',
            minWageAdjustment: '68.0000',
            incentiveAmount: '0.0000',
            totalDayWage: '500.0000',
            verificationStatus: 'VERIFIED',
            verifiedBy: 'Spinning Overseer',
            remarks: 'Yarn breakage downtime – West Bengal minimum wage floor ₹500 protected automatically',
          },
        ])
        .onConflictDoNothing();
    }

    // Employee Loan
    await db
      .insert(s.employeeLoans)
      .values([
        {
          documentNo: 'LN-2026-001',
          employeeId: empRows[0].id,
          loanType: 'FESTIVAL_ADVANCE',
          principalAmount: '12000.0000',
          interestRatePercent: '0.00',
          installmentCount: 6,
          monthlyEmi: '2000.0000',
          disbursedDate: '2026-10-05',
          totalRecovered: '2000.0000',
          balanceRemaining: '10000.0000',
          deductFromPayroll: true,
          status: 'ACTIVE',
          purpose: 'Durga Puja Festival Advance',
        },
      ])
      .onConflictDoNothing();

    // Pending Regularisation & Leave Application
    await db
      .insert(s.attendanceRegularisations)
      .values([
        {
          documentNo: `REG-${today.replace(/-/g, '')}-001`,
          employeeId: empRows[3].id,
          workDate: today,
          requestType: 'MISSING_PUNCH',
          requestedIn: '06:04',
          requestedOut: '14:05',
          requestedStatusCode: 'P',
          reason: 'Gate #1 biometric scanner power switchover at shift exit',
          status: 'PENDING',
        },
      ])
      .onConflictDoNothing();

    if (ltMap.get('CL')) {
      await db
        .insert(s.leaveApplications)
        .values([
          {
            documentNo: `LV-${today.replace(/-/g, '')}-001`,
            employeeId: empRows[4].id,
            leaveTypeId: ltMap.get('CL')!,
            fromDate: today,
            toDate: today,
            appliedDays: '1.00',
            isHalfDay: false,
            reason: 'Family medical check-up in Kolkata',
            status: 'PENDING',
          },
        ])
        .onConflictDoNothing();
    }

    // Gate Pass, Canteen, Safety, Recruitment, Appraisal, Announcement
    await db
      .insert(s.gatePasses)
      .values([
        {
          documentNo: `GP-${today.replace(/-/g, '')}-001`,
          employeeId: empRows[4].id,
          passCategory: 'OFFICIAL_DUTY',
          gateName: 'Main Mill Gate #1',
          passDate: today,
          outTime: '11:15',
          expectedReturnTime: '13:00',
          reason: 'Procurement of HT switchgear fuses from Howrah Maidan',
          status: 'APPROVED',
        },
      ])
      .onConflictDoNothing();

    await db.insert(s.canteenTransactions).values([
      { employeeId: empRows[0].id, transactionDate: today, mealSlot: 'LUNCH', itemName: 'Mill Thali (Rice, Dal, Sabji)', quantity: 1, employeeAmount: '18.0000', companySubsidy: '32.0000' },
      { employeeId: empRows[2].id, transactionDate: today, mealSlot: 'LUNCH', itemName: 'Mill Thali (Rice, Dal, Sabji)', quantity: 1, employeeAmount: '18.0000', companySubsidy: '32.0000' },
    ]);

    await db
      .insert(s.safetyTrainingRecords)
      .values([
        {
          documentNo: 'SAF-2026-001',
          recordType: 'PPE_ISSUE',
          employeeId: empRows[0].id,
          departmentId: dMap.get('WEAVE'),
          title: 'Ear Defenders, Cotton Respirator Mask & Safety Shoes',
          eventDate: today,
          expiryOrReviewDate: '2027-05-01',
          severityOrScore: 'ISSUED',
          details: 'Annual statutory PPE issue under Factories Act',
          status: 'COMPLETED',
        },
        {
          documentNo: 'TRN-2026-002',
          recordType: 'TRAINING',
          employeeId: empRows[1].id,
          departmentId: dMap.get('SPIN'),
          title: 'Fire Extinguisher & Jute Dust Hazard Prevention Drill',
          eventDate: today,
          expiryOrReviewDate: '2027-11-01',
          severityOrScore: '92%',
          details: 'Safety Officer certified practical fire drill',
          status: 'COMPLETED',
        },
      ])
      .onConflictDoNothing();

    const reqRows = await db
      .insert(s.manpowerRequisitions)
      .values([
        {
          documentNo: 'MR-2026-014',
          departmentId: dMap.get('WEAVE')!,
          sectionId: sMap.get('SEC-LOOM-1'),
          designationId: desMap.get('WEAVER')!,
          categoryId: catMap.get('PERM_W'),
          requiredCount: 4,
          filledCount: 1,
          requiredDate: '2026-12-15',
          budgetMonthly: '68000.0000',
          reason: 'Second shift sacking export order expansion',
          status: 'APPROVED',
        },
      ])
      .onConflictDoNothing()
      .returning();

    if (reqRows[0]) {
      await db.insert(s.candidates).values([
        {
          requisitionId: reqRows[0].id,
          fullName: 'Dipankar Mondal',
          mobile: '+91 98310 55412',
          email: 'dipankar.m@example.com',
          qualification: 'ITI Textile Weaving',
          experienceYears: '5.00',
          skillSummary: 'Sacking & Hessian double-loom operation, warp tying',
          proposedDailyOrMonthlyWage: '560.0000',
          interviewScore: 88,
          stage: 'OFFERED',
          remarks: 'Cleared loom shed trade test with 96% quality score',
        },
      ]);
    }

    await db.insert(s.announcements).values([
      {
        title: 'November 2026 Fortnightly & Monthly Payroll Cut-off Notice',
        message: 'All departmental supervisors must verify missing biometric punches, Badli deployments, and piece-rate production entries before 28th November 5:00 PM for timely salary disbursement.',
        audience: 'ALL_MILL',
        priority: 'HIGH',
        publishedBy: 'Central Time Office & HR',
      },
    ]);

    await db
      .insert(s.payPeriods)
      .values([
        {
          periodCode: '2026-11-MONTHLY',
          periodName: 'November 2026 (Mill Monthly & Consolidated Cycle)',
          payCycle: 'MONTHLY',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          calendarDays: 30,
          status: 'OPEN',
        },
      ])
      .onConflictDoNothing();

    await db.insert(s.auditLogs).values([
      {
        actorUid: 'system-seed',
        actorName: 'SIDDHI HRMS System',
        actorRole: 'ADMIN',
        moduleCode: 'SYSTEM',
        tableName: 'departments',
        recordId: 'INITIAL',
        action: 'INITIALIZE_MILL_DB',
        summary: 'Initialized single-mill SIDDHI HRMS PostgreSQL database with West Bengal statutory rules, shifts, piece-rate activities, and workforce master.',
      },
    ]);
  }
}
