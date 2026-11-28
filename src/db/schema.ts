import { relations } from 'drizzle-orm';
import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  numeric,
  date,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. SECURITY, USERS, RBAC & AUDIT (Module 32)
// ============================================================================
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('ADMIN'), // ADMIN | HR_MANAGER | TIME_OFFICE | PAYROLL_OFFICER | ACCOUNTS | DEPT_HEAD | EMPLOYEE | AUDITOR
  employeeId: integer('employee_id'),
  preferredLang: text('preferred_lang').notNull().default('en'), // en | bn | hi
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: text('setting_value').notNull(),
  dataType: text('data_type').notNull().default('STRING'),
  description: text('description'),
  isEncrypted: boolean('is_encrypted').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    moduleCode: text('module_code').notNull(),
    tableName: text('table_name').notNull(),
    recordId: text('record_id').notNull(),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    oldValues: jsonb('old_values'),
    newValues: jsonb('new_values'),
    eventAt: timestamp('event_at').defaultNow().notNull(),
  },
  (t) => [index('idx_audit_module_time').on(t.moduleCode, t.eventAt)]
);

// ============================================================================
// 2. ORGANISATION & GENERAL MASTERS (Module 02 - Single Mill Architecture)
// ============================================================================
export const costCenters = pgTable('cost_centers', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  accountsCode: text('accounts_code').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  costCenterId: integer('cost_center_id').references(() => costCenters.id),
  sanctionedStrength: integer('sanctioned_strength').notNull().default(0),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sections = pgTable('sections', {
  id: serial('id').primaryKey(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const grades = pgTable('grades', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  gradeLevel: integer('grade_level').notNull().default(1),
  minSalary: numeric('min_salary', { precision: 19, scale: 4 }).notNull().default('0'),
  maxSalary: numeric('max_salary', { precision: 19, scale: 4 }).notNull().default('0'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const designations = pgTable('designations', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  gradeId: integer('grade_id').references(() => grades.id),
  skillCategory: text('skill_category').notNull().default('SKILLED'), // UNSKILLED | SEMI_SKILLED | SKILLED | HIGHLY_SKILLED | STAFF
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employeeCategories = pgTable('employee_categories', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(), // Permanent Mill Worker, Badli Worker, Casual Worker, Contract Labour, Mill Staff, Officers & Management
  wageBasis: text('wage_basis').notNull().default('MONTHLY'), // MONTHLY | DAILY | PIECE_RATE | HOURLY
  payFrequency: text('pay_frequency').notNull().default('MONTHLY'), // DAILY | WEEKLY | FORTNIGHTLY | MONTHLY
  isContractual: boolean('is_contractual').notNull().default(false),
  isBadli: boolean('is_badli').notNull().default(false),
  retirementAge: integer('retirement_age').notNull().default(58),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workstations = pgTable('workstations', {
  id: serial('id').primaryKey(),
  sectionId: integer('section_id')
    .references(() => sections.id)
    .notNull(),
  machineCode: text('machine_code').notNull().unique(),
  workstationName: text('workstation_name').notNull(),
  capacityPerShift: integer('capacity_per_shift').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const skills = pgTable('skills', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('MILL_OPERATIONS'),
  isActive: boolean('is_active').notNull().default(true),
});

// ============================================================================
// 3. CONTRACTORS & LABOUR LICENCE (Module 15)
// ============================================================================
export const contractors = pgTable('contractors', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  address: text('address'),
  pan: text('pan'),
  gstin: text('gstin'),
  licenceNumber: text('licence_number'),
  licenceExpiryDate: date('licence_expiry_date'),
  permittedWorkerCount: integer('permitted_worker_count').notNull().default(0),
  serviceChargePercent: numeric('service_charge_percent', { precision: 7, scale: 4 }).notNull().default('10.0000'),
  complianceScore: integer('compliance_score').notNull().default(100),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contractorWorkOrders = pgTable('contractor_work_orders', {
  id: serial('id').primaryKey(),
  contractorId: integer('contractor_id')
    .references(() => contractors.id)
    .notNull(),
  workOrderNo: text('work_order_no').notNull().unique(),
  departmentId: integer('department_id').references(() => departments.id),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date').notNull(),
  approvedManpower: integer('approved_manpower').notNull().default(10),
  dailyRate: numeric('daily_rate', { precision: 19, scale: 4 }).notNull().default('450.0000'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 4. EMPLOYEE MASTER & LIFECYCLE (Module 03)
// ============================================================================
export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    employeeCode: text('employee_code').notNull().unique(),
    ticketNo: text('ticket_no').notNull().unique(),
    cardNo: text('card_no'),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    displayName: text('display_name').notNull(),
    fatherOrSpouseName: text('father_or_spouse_name'),
    gender: text('gender').notNull().default('MALE'),
    dateOfBirth: date('date_of_birth').notNull(),
    bloodGroup: text('blood_group'),
    mobileNo: text('mobile_no'),
    email: text('email'),
    address: text('address'),
    emergencyContactName: text('emergency_contact_name'),
    emergencyContactPhone: text('emergency_contact_phone'),
    dateOfJoining: date('date_of_joining').notNull(),
    confirmationDate: date('confirmation_date'),
    retirementDate: date('retirement_date'),
    lastWorkingDate: date('last_working_date'),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    designationId: integer('designation_id')
      .references(() => designations.id)
      .notNull(),
    gradeId: integer('grade_id').references(() => grades.id),
    categoryId: integer('category_id')
      .references(() => employeeCategories.id)
      .notNull(),
    costCenterId: integer('cost_center_id').references(() => costCenters.id),
    contractorId: integer('contractor_id').references(() => contractors.id),
    reportingManagerId: integer('reporting_manager_id'),
    wageBasis: text('wage_basis').notNull().default('DAILY'), // DAILY | PIECE_RATE | MONTHLY | HOURLY
    payCycle: text('pay_cycle').notNull().default('MONTHLY'), // DAILY | WEEKLY | FORTNIGHTLY | MONTHLY
    dailyWageRate: numeric('daily_wage_rate', { precision: 19, scale: 4 }).notNull().default('550.0000'),
    monthlyGrossSalary: numeric('monthly_gross_salary', { precision: 19, scale: 4 }).notNull().default('18000.0000'),
    // Statutory & Bank
    uanNumber: text('uan_number'),
    pfNumber: text('pf_number'),
    esicNumber: text('esic_number'),
    panMasked: text('pan_masked'),
    aadhaarMasked: text('aadhaar_masked'),
    bankName: text('bank_name'),
    bankAccountMasked: text('bank_account_masked'),
    ifscCode: text('ifsc_code'),
    nomineeName: text('nominee_name'),
    nomineeRelation: text('nominee_relation'),
    nomineeSharePercent: numeric('nominee_share_percent', { precision: 5, scale: 2 }).default('100.00'),
    pfApplicable: boolean('pf_applicable').notNull().default(true),
    pfTrustApplicable: boolean('pf_trust_applicable').notNull().default(false),
    esiApplicable: boolean('esi_applicable').notNull().default(true),
    ptApplicable: boolean('pt_applicable').notNull().default(true),
    lwfApplicable: boolean('lwf_applicable').notNull().default(true),
    tdsApplicable: boolean('tds_applicable').notNull().default(false),
    taxRegime: text('tax_regime').notNull().default('NEW'),
    employmentStatus: text('employment_status').notNull().default('ACTIVE'), // ACTIVE | PROBATION | NOTICE | SUSPENDED | SEPARATED | RETIRED
    documentExpiryDate: date('document_expiry_date'),
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_emp_dept_status').on(t.departmentId, t.employmentStatus),
    index('idx_emp_category').on(t.categoryId),
  ]
);

// ============================================================================
// 5. RECRUITMENT, MANPOWER PLANNING & ONBOARDING (Modules 04, 05, 14)
// ============================================================================
export const manpowerRequisitions = pgTable('manpower_requisitions', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  sectionId: integer('section_id').references(() => sections.id),
  designationId: integer('designation_id')
    .references(() => designations.id)
    .notNull(),
  categoryId: integer('category_id').references(() => employeeCategories.id),
  requiredCount: integer('required_count').notNull().default(1),
  filledCount: integer('filled_count').notNull().default(0),
  requiredDate: date('required_date').notNull(),
  budgetMonthly: numeric('budget_monthly', { precision: 19, scale: 4 }).notNull().default('0'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('APPROVED'), // DRAFT | PENDING | APPROVED | CLOSED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candidates = pgTable('candidates', {
  id: serial('id').primaryKey(),
  requisitionId: integer('requisition_id').references(() => manpowerRequisitions.id),
  fullName: text('full_name').notNull(),
  mobile: text('mobile').notNull(),
  email: text('email'),
  qualification: text('qualification'),
  experienceYears: numeric('experience_years', { precision: 5, scale: 2 }).default('0'),
  skillSummary: text('skill_summary'),
  proposedDailyOrMonthlyWage: numeric('proposed_wage', { precision: 19, scale: 4 }).notNull().default('0'),
  interviewScore: integer('interview_score').default(0),
  stage: text('stage').notNull().default('APPLIED'), // APPLIED | SCREENING | TRADE_TEST | INTERVIEW | OFFERED | HIRED | REJECTED
  convertedEmployeeId: integer('converted_employee_id').references(() => employees.id),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const onboardingTasks = pgTable('onboarding_tasks', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  checklistName: text('checklist_name').notNull(),
  category: text('category').notNull().default('DOCUMENTATION'), // DOCUMENTATION | MEDICAL | SAFETY_INDUCTION | STATUTORY | ID_CARD | PPE_UNIFORM
  responsibleRole: text('responsible_role').notNull().default('HR_MANAGER'),
  dueDate: date('due_date').notNull(),
  isCompleted: boolean('is_completed').notNull().default(false),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 6. BIOMETRIC DEVICES, GATE & TIME OFFICE (Modules 06, 07)
// ============================================================================
export const biometricDevices = pgTable('biometric_devices', {
  id: serial('id').primaryKey(),
  deviceCode: text('device_code').notNull().unique(),
  deviceName: text('device_name').notNull(),
  serialNumber: text('serial_number').notNull().unique(),
  manufacturer: text('manufacturer').notNull().default('Realtime Biometrics'),
  model: text('model').notNull().default('T502 / ADMS'),
  ipAddress: text('ip_address'),
  port: integer('port').default(4370),
  connectionType: text('connection_type').notNull().default('ADMS_WEBHOOK'), // ADMS_WEBHOOK | TCP_IP | REST_API | GOOGLE_SHEET | FILE_IMPORT
  gateLocation: text('gate_location').notNull().default('Main Mill Gate'),
  googleWebAppUrl: text('google_web_app_url'),
  deviceStatus: text('device_status').notNull().default('ONLINE'), // ONLINE | OFFLINE | CLOCK_DRIFT
  lastHeartbeatAt: timestamp('last_heartbeat_at').defaultNow(),
  lastSyncAt: timestamp('last_sync_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const biometricRawPunches = pgTable(
  'biometric_raw_punches',
  {
    id: serial('id').primaryKey(),
    deviceId: integer('device_id').references(() => biometricDevices.id),
    deviceSerial: text('device_serial').notNull(),
    deviceUserCode: text('device_user_code').notNull(),
    employeeId: integer('employee_id').references(() => employees.id),
    punchDateTime: timestamp('punch_datetime').notNull(),
    punchDirection: text('punch_direction').notNull().default('AUTO'), // IN | OUT | AUTO
    verificationMode: text('verification_mode').notNull().default('BIOMETRIC'), // BIOMETRIC | CARD | WEB | MANUAL
    rawPayloadHash: text('raw_payload_hash').notNull().unique(),
    status: text('status').notNull().default('PROCESSED'), // PROCESSED | UNKNOWN_EMPLOYEE | DUPLICATE
    receivedAt: timestamp('received_at').defaultNow().notNull(),
  },
  (t) => [index('idx_raw_punch_emp_time').on(t.employeeId, t.punchDateTime)]
);

export const gatePasses = pgTable('gate_passes', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id').references(() => employees.id),
  visitorName: text('visitor_name'),
  passCategory: text('pass_category').notNull().default('OFFICIAL_DUTY'), // OFFICIAL_DUTY | PERSONAL_EXIT | MEDICAL | VISITOR
  gateName: text('gate_name').notNull().default('Main Mill Gate #1'),
  passDate: date('pass_date').notNull(),
  outTime: text('out_time').notNull(),
  expectedReturnTime: text('expected_return_time'),
  actualReturnTime: text('actual_return_time'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('APPROVED'), // PENDING | APPROVED | CLOSED | REJECTED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 7. SHIFTS, ROSTERS & BADLI DEPLOYMENT (Module 08)
// ============================================================================
export const shifts = pgTable('shifts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // GEN, A, B, C, NIGHT
  name: text('name').notNull(),
  startTime: text('start_time').notNull(), // HH:mm
  endTime: text('end_time').notNull(), // HH:mm
  crossMidnight: boolean('cross_midnight').notNull().default(false),
  standardWorkingMinutes: integer('standard_working_minutes').notNull().default(480),
  breakMinutes: integer('break_minutes').notNull().default(30),
  lateGraceMinutes: integer('late_grace_minutes').notNull().default(15),
  earlyGraceMinutes: integer('early_grace_minutes').notNull().default(10),
  halfDayMinMinutes: integer('half_day_min_minutes').notNull().default(240),
  fullDayMinMinutes: integer('full_day_min_minutes').notNull().default(450),
  shiftAllowance: numeric('shift_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dutyRosters = pgTable(
  'duty_rosters',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .references(() => employees.id)
      .notNull(),
    dutyDate: date('duty_date').notNull(),
    shiftId: integer('shift_id')
      .references(() => shifts.id)
      .notNull(),
    sectionId: integer('section_id').references(() => sections.id),
    workstationId: integer('workstation_id').references(() => workstations.id),
    isWeeklyOff: boolean('is_weekly_off').notNull().default(false),
    isBadliReplacement: boolean('is_badli_replacement').notNull().default(false),
    replacedEmployeeId: integer('replaced_employee_id').references(() => employees.id),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_roster_emp_date').on(t.employeeId, t.dutyDate)]
);

// ============================================================================
// 8. ATTENDANCE, REGULARISATION, HOLIDAYS & LOCKS (Modules 09, 10, 12)
// ============================================================================
export const holidays = pgTable('holidays', {
  id: serial('id').primaryKey(),
  holidayDate: date('holiday_date').notNull().unique(),
  name: text('name').notNull(),
  holidayType: text('holiday_type').notNull().default('NATIONAL'), // NATIONAL | FESTIVAL | MILL_HOLIDAY | RESTRICTED
  isPaid: boolean('is_paid').notNull().default(true),
  financialYear: text('financial_year').notNull().default('2026-27'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dailyAttendance = pgTable(
  'daily_attendance',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .references(() => employees.id)
      .notNull(),
    workDate: date('work_date').notNull(),
    shiftId: integer('shift_id')
      .references(() => shifts.id)
      .notNull(),
    scheduledIn: text('scheduled_in').notNull(),
    scheduledOut: text('scheduled_out').notNull(),
    actualIn: text('actual_in'),
    actualOut: text('actual_out'),
    punchCount: integer('punch_count').notNull().default(0),
    grossMinutes: integer('gross_minutes').notNull().default(0),
    breakMinutes: integer('break_minutes').notNull().default(0),
    netWorkingMinutes: integer('net_working_minutes').notNull().default(0),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyGoingMinutes: integer('early_going_minutes').notNull().default(0),
    shortfallMinutes: integer('shortfall_minutes').notNull().default(0),
    eligibleOtMinutes: integer('eligible_ot_minutes').notNull().default(0),
    statusCode: text('status_code').notNull().default('P'), // P | A | HD | WO | H | PL | CL | SL | LWP | OD | CO | MP | ML | INJ | SUS | LO
    payableDayFraction: numeric('payable_day_fraction', { precision: 5, scale: 2 }).notNull().default('1.00'),
    isLocked: boolean('is_locked').notNull().default(false),
    source: text('source').notNull().default('BIOMETRIC'), // BIOMETRIC | MANUAL | REGULARISATION | LEAVE | GATE
    remarks: text('remarks'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_attendance_emp_date').on(t.employeeId, t.workDate),
    index('idx_attendance_date_status').on(t.workDate, t.statusCode),
  ]
);

export const attendanceRegularisations = pgTable('attendance_regularisations', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  workDate: date('work_date').notNull(),
  requestType: text('request_type').notNull().default('MISSING_PUNCH'), // MISSING_PUNCH | SHIFT_CORRECTION | OFFICIAL_DUTY | LATE_WAIVER
  requestedIn: text('requested_in'),
  requestedOut: text('requested_out'),
  requestedStatusCode: text('requested_status_code').notNull().default('P'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at'),
  approverRemarks: text('approver_remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 9. LEAVE MANAGEMENT WITH TRANSACTIONAL LEDGER (Module 11)
// ============================================================================
export const leaveTypes = pgTable('leave_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // PL, CL, SL, LWP, CO, ML, INJ
  name: text('name').notNull(),
  annualEntitlement: numeric('annual_entitlement', { precision: 6, scale: 2 }).notNull().default('12.00'),
  maxCarryForward: numeric('max_carry_forward', { precision: 6, scale: 2 }).notNull().default('0.00'),
  isPaid: boolean('is_paid').notNull().default(true),
  isEncashable: boolean('is_encashable').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const leaveApplications = pgTable('leave_applications', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id)
    .notNull(),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date').notNull(),
  appliedDays: numeric('applied_days', { precision: 6, scale: 2 }).notNull(),
  isHalfDay: boolean('is_half_day').notNull().default(false),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED | CANCELLED
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at'),
  approverRemarks: text('approver_remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const leaveLedger = pgTable(
  'leave_ledger',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .references(() => employees.id)
      .notNull(),
    leaveTypeId: integer('leave_type_id')
      .references(() => leaveTypes.id)
      .notNull(),
    transactionDate: date('transaction_date').notNull(),
    creditDays: numeric('credit_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    debitDays: numeric('debit_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    sourceType: text('source_type').notNull(), // OPENING | ACCRUAL | LEAVE_APPROVAL | CANCELLATION | ADJUSTMENT | ENCASHMENT | COMP_OFF
    sourceRef: text('source_ref'),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_leave_ledger_emp_type').on(t.employeeId, t.leaveTypeId)]
);

// ============================================================================
// 10. OVERTIME MANAGEMENT (Module 13)
// ============================================================================
export const overtimeRecords = pgTable('overtime_records', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  attendanceId: integer('attendance_id').references(() => dailyAttendance.id),
  workDate: date('work_date').notNull(),
  dayType: text('day_type').notNull().default('NORMAL'), // NORMAL | WEEKLY_OFF | HOLIDAY
  actualExtraMinutes: integer('actual_extra_minutes').notNull().default(0),
  eligibleMinutes: integer('eligible_minutes').notNull().default(0),
  approvedMinutes: integer('approved_minutes').notNull().default(0),
  rateMultiplier: numeric('rate_multiplier', { precision: 5, scale: 2 }).notNull().default('2.00'),
  hourlyWageBasis: numeric('hourly_wage_basis', { precision: 19, scale: 4 }).notNull().default('0'),
  computedOtAmount: numeric('computed_ot_amount', { precision: 19, scale: 4 }).notNull().default('0'),
  complianceFlag: text('compliance_flag').notNull().default('NORMAL'), // NORMAL | EXCEEDS_DAILY_LIMIT | UNAPPROVED_LEGAL_REVIEW
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | COMPLIANCE_REVIEW | PAID | REJECTED
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at'),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 11. PIECE-RATE WAGES & PRODUCTION INCENTIVES (Modules 16, 17)
// ============================================================================
export const productionActivities = pgTable('production_activities', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(), // Batching, Drawing, Spinning, Winding, Weaving, Finishing, Sewing, Baling, Packing
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  sectionId: integer('section_id').references(() => sections.id),
  unitName: text('unit_name').notNull().default('Bales'), // Bales | Cuts | Kg | Meters | Spools
  ratePerUnit: numeric('rate_per_unit', { precision: 19, scale: 4 }).notNull().default('25.0000'),
  minDailyWageGuarantee: numeric('min_daily_wage_guarantee', { precision: 19, scale: 4 }).notNull().default('485.0000'),
  dailyTargetQty: numeric('daily_target_qty', { precision: 12, scale: 2 }).notNull().default('20.00'),
  incentivePerExcessUnit: numeric('incentive_per_excess_unit', { precision: 19, scale: 4 }).notNull().default('12.0000'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workerProductionEntries = pgTable('worker_production_entries', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  activityId: integer('activity_id')
    .references(() => productionActivities.id)
    .notNull(),
  workDate: date('work_date').notNull(),
  shiftId: integer('shift_id').references(() => shifts.id),
  machineCode: text('machine_code'),
  isTeamProduction: boolean('is_team_production').notNull().default(false),
  shareWeightPercent: numeric('share_weight_percent', { precision: 5, scale: 2 }).notNull().default('100.00'),
  producedQty: numeric('produced_qty', { precision: 12, scale: 2 }).notNull(),
  acceptedQty: numeric('accepted_qty', { precision: 12, scale: 2 }).notNull(),
  rejectedQty: numeric('rejected_qty', { precision: 12, scale: 2 }).notNull().default('0.00'),
  ratePerUnit: numeric('rate_per_unit', { precision: 19, scale: 4 }).notNull(),
  pieceWageAmount: numeric('piece_wage_amount', { precision: 19, scale: 4 }).notNull(),
  minWageAdjustment: numeric('min_wage_adjustment', { precision: 19, scale: 4 }).notNull().default('0'),
  incentiveAmount: numeric('incentive_amount', { precision: 19, scale: 4 }).notNull().default('0'),
  totalDayWage: numeric('total_day_wage', { precision: 19, scale: 4 }).notNull(),
  verificationStatus: text('verification_status').notNull().default('VERIFIED'), // PENDING | VERIFIED | DISPUTED
  verifiedBy: text('verified_by'),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 12. SALARY STRUCTURE, LOANS, PAYROLL & STATUTORY (Modules 18-24)
// ============================================================================
export const employeeSalaryStructures = pgTable('employee_salary_structures', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull()
    .unique(),
  effectiveFrom: date('effective_from').notNull(),
  basicPay: numeric('basic_pay', { precision: 19, scale: 4 }).notNull().default('0'),
  daAllowance: numeric('da_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  hraAllowance: numeric('hra_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  conveyanceAllowance: numeric('conveyance_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  medicalAllowance: numeric('medical_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  specialAllowance: numeric('special_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  otherAllowance: numeric('other_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
  monthlyGross: numeric('monthly_gross', { precision: 19, scale: 4 }).notNull().default('0'),
  dailyWageRate: numeric('daily_wage_rate', { precision: 19, scale: 4 }).notNull().default('0'),
  employerEpfMonthly: numeric('employer_epf_monthly', { precision: 19, scale: 4 }).notNull().default('0'),
  employerEsiMonthly: numeric('employer_esi_monthly', { precision: 19, scale: 4 }).notNull().default('0'),
  monthlyCtc: numeric('monthly_ctc', { precision: 19, scale: 4 }).notNull().default('0'),
  annualCtc: numeric('annual_ctc', { precision: 19, scale: 4 }).notNull().default('0'),
  pfOnFullBasic: boolean('pf_on_full_basic').notNull().default(false),
  remarks: text('remarks'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const statutoryRules = pgTable('statutory_rules', {
  id: serial('id').primaryKey(),
  schemeCode: text('scheme_code').notNull().unique(), // EPF | ESIC | WB_PT | WB_LWF | TDS_NEW | MIN_WAGE_WB
  schemeName: text('scheme_name').notNull(),
  stateOrAuthority: text('state_or_authority').notNull().default('West Bengal / Central'),
  effectiveFrom: date('effective_from').notNull(),
  wageCeiling: numeric('wage_ceiling', { precision: 19, scale: 4 }).notNull().default('0'),
  employeeRatePercent: numeric('employee_rate_percent', { precision: 7, scale: 4 }).notNull().default('0'),
  employerRatePercent: numeric('employer_rate_percent', { precision: 7, scale: 4 }).notNull().default('0'),
  slabConfigJson: jsonb('slab_config_json'),
  legalReference: text('legal_reference'),
  isVerified: boolean('is_verified').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const employeeLoans = pgTable('employee_loans', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  loanType: text('loan_type').notNull().default('SALARY_ADVANCE'), // SALARY_ADVANCE | FESTIVAL_ADVANCE | PERSONAL_LOAN | EMERGENCY_LOAN
  principalAmount: numeric('principal_amount', { precision: 19, scale: 4 }).notNull(),
  interestRatePercent: numeric('interest_rate_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
  installmentCount: integer('installment_count').notNull().default(6),
  monthlyEmi: numeric('monthly_emi', { precision: 19, scale: 4 }).notNull(),
  disbursedDate: date('disbursed_date').notNull(),
  totalRecovered: numeric('total_recovered', { precision: 19, scale: 4 }).notNull().default('0'),
  balanceRemaining: numeric('balance_remaining', { precision: 19, scale: 4 }).notNull(),
  deductFromPayroll: boolean('deduct_from_payroll').notNull().default(true),
  status: text('status').notNull().default('ACTIVE'), // PENDING | ACTIVE | CLOSED | REJECTED
  purpose: text('purpose'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payPeriods = pgTable(
  'pay_periods',
  {
    id: serial('id').primaryKey(),
    periodCode: text('period_code').notNull().unique(), // e.g. 2026-11-MONTHLY
    periodName: text('period_name').notNull(), // e.g. November 2026
    payCycle: text('pay_cycle').notNull().default('MONTHLY'), // DAILY | WEEKLY | FORTNIGHTLY | MONTHLY
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    calendarDays: integer('calendar_days').notNull().default(30),
    status: text('status').notNull().default('OPEN'), // OPEN | ATTENDANCE_LOCKED | CALCULATED | APPROVED | LOCKED_PAID | REVERSED
    totalEmployees: integer('total_employees').notNull().default(0),
    totalGrossEarnings: numeric('total_gross_earnings', { precision: 19, scale: 4 }).notNull().default('0'),
    totalDeductions: numeric('total_deductions', { precision: 19, scale: 4 }).notNull().default('0'),
    totalNetPay: numeric('total_net_pay', { precision: 19, scale: 4 }).notNull().default('0'),
    totalEmployerCost: numeric('total_employer_cost', { precision: 19, scale: 4 }).notNull().default('0'),
    lockedBy: text('locked_by'),
    lockedAt: timestamp('locked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_pay_period_status').on(t.status)]
);

export const payrollResults = pgTable(
  'payroll_results',
  {
    id: serial('id').primaryKey(),
    payPeriodId: integer('pay_period_id')
      .references(() => payPeriods.id)
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id)
      .notNull(),
    runType: text('run_type').notNull().default('REGULAR'), // REGULAR | ARREAR | SUPPLEMENTARY | BONUS | FINAL_SETTLEMENT
    payslipNo: text('payslip_no').notNull().unique(),
    calendarDays: integer('calendar_days').notNull().default(30),
    payableDays: numeric('payable_days', { precision: 6, scale: 2 }).notNull().default('26.00'),
    lopDays: numeric('lop_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    approvedOtHours: numeric('approved_ot_hours', { precision: 8, scale: 2 }).notNull().default('0.00'),
    // Earnings
    basicWage: numeric('basic_wage', { precision: 19, scale: 4 }).notNull().default('0'),
    daAllowance: numeric('da_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
    hraAllowance: numeric('hra_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
    shiftAllowance: numeric('shift_allowance', { precision: 19, scale: 4 }).notNull().default('0'),
    pieceRateWages: numeric('piece_rate_wages', { precision: 19, scale: 4 }).notNull().default('0'),
    minWageAdjustment: numeric('min_wage_adjustment', { precision: 19, scale: 4 }).notNull().default('0'),
    overtimeWages: numeric('overtime_wages', { precision: 19, scale: 4 }).notNull().default('0'),
    productionIncentive: numeric('production_incentive', { precision: 19, scale: 4 }).notNull().default('0'),
    arrearAndBonus: numeric('arrear_and_bonus', { precision: 19, scale: 4 }).notNull().default('0'),
    grossEarnings: numeric('gross_earnings', { precision: 19, scale: 4 }).notNull().default('0'),
    // Deductions
    epfEmployee: numeric('epf_employee', { precision: 19, scale: 4 }).notNull().default('0'),
    esiEmployee: numeric('esi_employee', { precision: 19, scale: 4 }).notNull().default('0'),
    professionalTax: numeric('professional_tax', { precision: 19, scale: 4 }).notNull().default('0'),
    lwfEmployee: numeric('lwf_employee', { precision: 19, scale: 4 }).notNull().default('0'),
    tdsTax: numeric('tds_tax', { precision: 19, scale: 4 }).notNull().default('0'),
    loanRecovery: numeric('loan_recovery', { precision: 19, scale: 4 }).notNull().default('0'),
    canteenRecovery: numeric('canteen_recovery', { precision: 19, scale: 4 }).notNull().default('0'),
    otherDeductions: numeric('other_deductions', { precision: 19, scale: 4 }).notNull().default('0'),
    totalDeductions: numeric('total_deductions', { precision: 19, scale: 4 }).notNull().default('0'),
    netPay: numeric('net_pay', { precision: 19, scale: 4 }).notNull().default('0'),
    // Employer share (never reduces Net Pay)
    epfEmployer: numeric('epf_employer', { precision: 19, scale: 4 }).notNull().default('0'),
    esiEmployer: numeric('esi_employer', { precision: 19, scale: 4 }).notNull().default('0'),
    totalEmployerCost: numeric('total_employer_cost', { precision: 19, scale: 4 }).notNull().default('0'),
    // Status & Audit Trace
    paymentStatus: text('payment_status').notNull().default('PROCESSED'), // PROCESSED | APPROVED | HOLD | INITIATED | PAID | RECONCILED
    bankReference: text('bank_reference'),
    calculationTrace: jsonb('calculation_trace'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_payroll_period_emp_type').on(t.payPeriodId, t.employeeId, t.runType)]
);

export const bonusGratuityRecords = pgTable('bonus_gratuity_records', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  benefitType: text('benefit_type').notNull(), // STATUTORY_BONUS | PUJA_EXGRATIA | GRATUITY | SUPERANNUATION
  financialYear: text('financial_year').notNull().default('2026-27'),
  qualifyingServiceYears: numeric('qualifying_service_years', { precision: 6, scale: 2 }).default('0'),
  eligibleWageBase: numeric('eligible_wage_base', { precision: 19, scale: 4 }).notNull(),
  ratePercent: numeric('rate_percent', { precision: 6, scale: 2 }).default('8.33'),
  computedAmount: numeric('computed_amount', { precision: 19, scale: 4 }).notNull(),
  status: text('status').notNull().default('CALCULATED'), // CALCULATED | APPROVED | PAID
  paymentReference: text('payment_reference'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payrollJournals = pgTable('payroll_journals', {
  id: serial('id').primaryKey(),
  payPeriodId: integer('pay_period_id')
    .references(() => payPeriods.id)
    .notNull(),
  journalRef: text('journal_ref').notNull(),
  postingDate: date('posting_date').notNull(),
  accountCode: text('account_code').notNull(),
  accountName: text('account_name').notNull(),
  costCenterCode: text('cost_center_code').notNull(),
  debitAmount: numeric('debit_amount', { precision: 19, scale: 4 }).notNull().default('0'),
  creditAmount: numeric('credit_amount', { precision: 19, scale: 4 }).notNull().default('0'),
  postingStatus: text('posting_status').notNull().default('POSTED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 13. CANTEEN, WELFARE, TRAINING, SAFETY, PERFORMANCE, DISCIPLINARY & EXIT (Modules 25-30)
// ============================================================================
export const canteenTransactions = pgTable('canteen_transactions', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  transactionDate: date('transaction_date').notNull(),
  mealSlot: text('meal_slot').notNull().default('LUNCH'), // BREAKFAST | LUNCH | DINNER | TEA_SNACKS
  itemName: text('item_name').notNull(),
  quantity: integer('quantity').notNull().default(1),
  employeeAmount: numeric('employee_amount', { precision: 19, scale: 4 }).notNull(),
  companySubsidy: numeric('company_subsidy', { precision: 19, scale: 4 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const safetyTrainingRecords = pgTable('safety_training_records', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  recordType: text('record_type').notNull(), // TRAINING | PPE_ISSUE | SAFETY_INCIDENT | MEDICAL_FITNESS
  employeeId: integer('employee_id').references(() => employees.id),
  departmentId: integer('department_id').references(() => departments.id),
  title: text('title').notNull(),
  eventDate: date('event_date').notNull(),
  expiryOrReviewDate: date('expiry_or_review_date'),
  severityOrScore: text('severity_or_score'),
  lostWorkDays: integer('lost_work_days').default(0),
  details: text('details'),
  status: text('status').notNull().default('COMPLETED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const performanceAppraisals = pgTable('performance_appraisals', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  appraisalCycle: text('appraisal_cycle').notNull().default('FY 2026-27'),
  kpiTitle: text('kpi_title').notNull(),
  targetValue: text('target_value').notNull(),
  achievedValue: text('achieved_value').notNull(),
  weightage: integer('weightage').notNull().default(25),
  rating: numeric('rating', { precision: 4, scale: 2 }).notNull().default('4.00'),
  reviewerComments: text('reviewer_comments'),
  status: text('status').notNull().default('REVIEWED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const disciplinaryCases = pgTable('disciplinary_cases', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  caseCategory: text('case_category').notNull(), // GRIEVANCE | SHOW_CAUSE | MISCONDUCT | SAFETY_VIOLATION | ABSENTEEISM
  incidentDate: date('incident_date').notNull(),
  allegationOrSummary: text('allegation_or_summary').notNull(),
  hearingDate: date('hearing_date'),
  actionTaken: text('action_taken'),
  status: text('status').notNull().default('UNDER_REVIEW'), // OPEN | SHOW_CAUSE_ISSUED | HEARING_SCHEDULED | UNDER_REVIEW | CLOSED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employeeSeparations = pgTable('employee_separations', {
  id: serial('id').primaryKey(),
  documentNo: text('document_no').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id)
    .notNull(),
  separationType: text('separation_type').notNull(), // RESIGNATION | RETIREMENT | TERMINATION | SUPERANNUATION
  resignationDate: date('resignation_date').notNull(),
  lastWorkingDate: date('last_working_date').notNull(),
  requiredNoticeDays: integer('required_notice_days').notNull().default(30),
  servedNoticeDays: integer('served_notice_days').notNull().default(30),
  hrClearance: boolean('hr_clearance').notNull().default(false),
  timeOfficeClearance: boolean('time_office_clearance').notNull().default(false),
  storesClearance: boolean('stores_clearance').notNull().default(false),
  accountsClearance: boolean('accounts_clearance').notNull().default(false),
  unpaidWages: numeric('unpaid_wages', { precision: 19, scale: 4 }).notNull().default('0'),
  leaveEncashment: numeric('leave_encashment', { precision: 19, scale: 4 }).notNull().default('0'),
  gratuityPayable: numeric('gratuity_payable', { precision: 19, scale: 4 }).notNull().default('0'),
  loanAndNoticeRecovery: numeric('loan_and_notice_recovery', { precision: 19, scale: 4 }).notNull().default('0'),
  netSettlementAmount: numeric('net_settlement_amount', { precision: 19, scale: 4 }).notNull().default('0'),
  status: text('status').notNull().default('IN_CLEARANCE'), // INITIATED | IN_CLEARANCE | APPROVED | SETTLED
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  audience: text('audience').notNull().default('ALL_MILL'),
  priority: text('priority').notNull().default('NORMAL'),
  publishedBy: text('published_by').notNull(),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
});

export const helpdeskTickets = pgTable('helpdesk_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: text('ticket_number').notNull().unique(),
  employeeId: integer('employee_id').references(() => employees.id),
  category: text('category').notNull().default('PAYROLL'), // PAYROLL | ATTENDANCE | PF_ESI | LEAVE | CANTEEN | SAFETY
  priority: text('priority').notNull().default('MEDIUM'),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | RESOLVED | CLOSED
  resolutionNotes: text('resolution_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// DRIZZLE RELATIONS
// ============================================================================
export const departmentsRelations = relations(departments, ({ one, many }) => ({
  costCenter: one(costCenters, { fields: [departments.costCenterId], references: [costCenters.id] }),
  sections: many(sections),
  employees: many(employees),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, { fields: [employees.departmentId], references: [departments.id] }),
  section: one(sections, { fields: [employees.sectionId], references: [sections.id] }),
  designation: one(designations, { fields: [employees.designationId], references: [designations.id] }),
  grade: one(grades, { fields: [employees.gradeId], references: [grades.id] }),
  category: one(employeeCategories, { fields: [employees.categoryId], references: [employeeCategories.id] }),
  contractor: one(contractors, { fields: [employees.contractorId], references: [contractors.id] }),
  attendance: many(dailyAttendance),
  leaves: many(leaveApplications),
  overtime: many(overtimeRecords),
  production: many(workerProductionEntries),
  loans: many(employeeLoans),
  payroll: many(payrollResults),
}));
