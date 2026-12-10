import type { Schemas } from "./api";

/** Models come from the API's OpenAPI document; relations loaded by the API are added here. */
type Ref<T extends keyof Schemas, K extends keyof Schemas[T]> = Pick<Schemas[T], K>;

export type Patient = Omit<Schemas["Patient"], "allergies" | "chronic_diseases"> & {
  allergies: string[] | null;
  chronic_diseases: string[] | null; age?: number | null; visits_count?: number; files_count?: number; prescriptions_count?: number };
export type PatientRef = Ref<"Patient", "id" | "file_number" | "full_name" | "phone"> & { allergies?: string[] | null };
export type Person = { id: number; name: string };
export type Clinic = { id: number; name: string; branch_id: number };
export type Branch = { id: number; code: string; name_ar: string; name_en: string; address?: string | null; phone?: string | null; whatsapp?: string | null; clinics: Clinic[] };
/** A doctor on the printed letterhead: the name and the titles under it, one per line. */
export type LetterheadDoctor = Person & { credentials?: string | null };

export type Appointment = Schemas["Appointment"] & {
  patient: PatientRef;
  doctor: Person;
  clinic: Pick<Clinic, "id" | "name">;
  visit?: { id: number; status: VisitStatus } | null;
};

export type VisitStatus = "arrived" | "in_progress" | "checked_out" | "completed" | "needs_follow_up";
export type Visit = Omit<Schemas["Visit"], "status"> & {
  status: VisitStatus;
  wait_seconds: number | null;
  patient: PatientRef;
  doctor: Person;
  clinic: Pick<Clinic, "id" | "name">;
};

export type MedicalFileType = "panorama" | "cbct" | "photo_before" | "photo_after" | "stl" | "dicom" | "other";
export type MedicalFile = Omit<Schemas["MedicalFile"], "type"> & { type: MedicalFileType; uploader?: Person };

export type PrescriptionItem = {
  drug_id?: number | null;
  drug_name: string;
  dose?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
};
export type Prescription = Schemas["Prescription"] & {
  items: PrescriptionItem[];
  doctor: LetterheadDoctor;
  patient?: Patient;
  branch?: Omit<Branch, "clinics">;
};
export type Drug = Schemas["Drug"];
export type PrescriptionTemplate = Omit<Schemas["PrescriptionTemplate"], "items"> & { items: PrescriptionItem[] };
export type Lead = Schemas["Lead"] & { branch?: Pick<Branch, "id" | "name_ar" | "name_en"> | null };

export type Paginated<T> = { data: T[]; current_page: number; last_page: number; total: number };

export type Me = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  locale: "ar" | "en";
  roles: string[];
  permissions: string[];
  two_factor_enabled: boolean;
  two_factor_setup_required: boolean;
  branches: Branch[];
};

export type Role = "owner" | "admin" | "doctor" | "reception" | "assistant";
export type StaffUser = {
  id: number;
  name: string;
  credentials: string | null;
  phone: string | null;
  email: string | null;
  locale: "ar" | "en";
  is_active: boolean;
  role: Role | null;
  two_factor_enabled: boolean;
  branches: Omit<Branch, "clinics">[];
};
export type RolesMatrix = { permissions: string[]; roles: { name: Role; permissions: string[]; locked: boolean }[] };
export type BranchSettings = Omit<Branch, "clinics"> & {
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  maps_url: string | null;
  review_url: string | null;
  clinics: (Clinic & { is_active: boolean })[];
};
export type Shift = {
  id: number;
  user_id: number;
  branch_id: number;
  clinic_id: number | null;
  weekday: number;
  starts_at: string;
  ends_at: string;
  branch: Pick<Branch, "id" | "name_ar" | "name_en">;
  clinic: Pick<Clinic, "id" | "name"> | null;
};
export type Availability = { windows: { starts_at: string; ends_at: string; clinic_id: number | null }[]; slots: { time: string; clinic_ids: number[] }[] };
export type ActivityEntry = {
  id: number;
  log: string | null;
  event: string;
  subject_type: string | null;
  subject_id: number | null;
  causer: { id: number; name: string } | null;
  changes: { attributes?: Record<string, unknown>; old?: Record<string, unknown> } | null;
  properties: Record<string, unknown> | null;
  created_at: string;
};

export type ProcedureScope = "tooth" | "surface" | "arch" | "mouth";
export type Procedure = {
  id: number;
  name_ar: string;
  name_en: string;
  category: string;
  scope: ProcedureScope;
  price: number;
  requires_lab: boolean;
  is_implant: boolean;
  is_active: boolean;
};
export type TreatmentStatus = "diagnosed" | "planned" | "completed" | "cancelled";
export type TreatmentItem = {
  id: number;
  patient_id: number;
  procedure_id: number;
  tooth: number | null;
  surfaces: string | null;
  arch: "upper" | "lower" | null;
  status: TreatmentStatus;
  position: number;
  price: number;
  notes: string | null;
  diagnosed_at: string;
  performed_at: string | null;
  payment_exception_at: string | null;
  payment_exception_reason: string | null;
  procedure: Pick<Procedure, "id" | "name_ar" | "name_en" | "category" | "scope" | "requires_lab">;
  diagnosed_by: Person;
  performed_by: Person | null;
  exception_by: Person | null;
};
export type Account = { charges: number; payments: number; discounts: number; refunds: number; balance: number; credit: number; planned: number };
export type PaymentMethod = "cash" | "card" | "instapay" | "wallet" | "transfer";
export type LedgerEntry = {
  id: number;
  type: "charge" | "payment" | "discount" | "refund";
  amount: number;
  method: PaymentMethod | null;
  reference: string | null;
  notes: string | null;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
  running_balance?: number;
  creator: Person;
  voider: Person | null;
  branch: Pick<Branch, "id" | "name_ar" | "name_en">;
  treatment_item: { id: number; tooth: number | null; procedure: Pick<Procedure, "id" | "name_ar" | "name_en"> } | null;
};
export type Cashbox = {
  date: string;
  entries: (LedgerEntry & { patient: PatientRef })[];
  by_method: Record<PaymentMethod, number>;
  by_user: { name: string; total: number }[];
  payments: number;
  refunds: number;
  net: number;
};
export type OrthoRecord = {
  id: number;
  arch: "upper" | "lower";
  stage: number;
  wire_size: string | null;
  wire_material: "niti" | "ss" | null;
  notes: string | null;
  recorded_on: string;
  recorder: Person;
};
export type OrthoCase = {
  id: number;
  appliance: "fixed_metal" | "fixed_ceramic" | "clear_aligners" | "removable" | "other";
  status: "active" | "retention" | "completed" | "discontinued";
  started_on: string;
  ended_on: string | null;
  notes: string | null;
  doctor: Person;
  branch: Pick<Branch, "id" | "name_ar" | "name_en">;
  records: OrthoRecord[];
  last_contact_on: string;
  days_since_contact: number;
  next_appointment_at: string | null;
  overdue: boolean;
};

export type Lab = {
  id: number;
  name: string;
  phone: string | null;
  contact_person: string | null;
  notes: string | null;
  is_active: boolean;
  prices: { id: number; procedure_id: number; price: number; procedure: Pick<Procedure, "id" | "name_ar" | "name_en"> }[];
};
export type LabCaseStatus = "sent" | "received" | "delivered" | "cancelled";
export type LabCase = {
  id: number;
  patient_id: number;
  description: string;
  shade: string | null;
  cost: number;
  status: LabCaseStatus;
  sent_on: string;
  due_on: string | null;
  received_on: string | null;
  delivered_on: string | null;
  notes: string | null;
  overdue: boolean;
  lab: { id: number; name: string };
  patient: PatientRef;
  doctor: Person;
};
export type Installment = { id: number; number: number; due_on: string; amount: number; paid_at: string | null; overdue: boolean };
export type InstallmentPlan = {
  id: number;
  total: number;
  status: "active" | "completed" | "cancelled";
  notes: string | null;
  created_at: string;
  installments: Installment[];
  items: { id: number; tooth: number | null; price: number; status: TreatmentStatus; procedure: Pick<Procedure, "id" | "name_ar" | "name_en"> }[];
  creator: Person;
};
export type InstallmentWithPlan = Installment & { plan: { id: number; patient: PatientRef } };
export type InstallmentOverview = { month: string; expected: number; collected: number; installments: InstallmentWithPlan[]; overdue: InstallmentWithPlan[] };
export type ExpenseCategory = "rent" | "utilities" | "suppliers" | "marketing" | "salaries" | "maintenance" | "payables" | "other";
export type Expense = {
  id: number;
  category: ExpenseCategory;
  amount: number;
  spent_on: string;
  payee: string | null;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  voided_at: string | null;
  void_reason: string | null;
  creator: Person;
  voider: Person | null;
};
export type ExpenseMonth = { month: string; expenses: Expense[]; total: number; by_category: Record<ExpenseCategory, number> };
export type Scheme = "percentage" | "salary_target" | "salary" | "per_piece";
export type Compensation = {
  id: number;
  scheme: Scheme;
  percentage: number | null;
  salary: number | null;
  target: number | null;
  bonus_percentage: number | null;
  effective_from: string;
  notes: string | null;
  rates: { procedure_id: number; amount: number }[];
};
export type EarningsTotals = {
  cases: number;
  revenue: number;
  discounts: number;
  lab: number;
  net: number;
  per_case: number;
  salary: number;
  bonus: number;
  earned: number;
  paid: number;
  remaining: number;
  center_profit?: number;
};
export type EarningsRow = {
  id: number;
  performed_at: string;
  patient: PatientRef;
  procedure: Pick<Procedure, "id" | "name_ar" | "name_en">;
  tooth: number | null;
  price: number;
  discount: number;
  lab: number;
  net: number;
  doctor_share: number;
  center_share?: number;
};
export type EarningsReport = {
  doctor: Person;
  month: string;
  compensation: Compensation | null;
  rows: EarningsRow[];
  totals: EarningsTotals;
  missing_rates: string[];
  payouts: { id: number; amount: number; method: PaymentMethod; notes: string | null; created_at: string; creator: Person }[];
};
export type EarningsIndex = { month: string; doctors: { doctor: Person; scheme: Scheme | null; totals: EarningsTotals; missing_rates: string[] }[] };

export type InventoryItem = { id: number; name: string; unit: string; category: string | null; is_active: boolean };
export type StoreType = "main" | "sub" | "consumable";
export type StockLine = { item_id: number; qty: number; min: number | null; par: number | null; low: boolean };
export type StoreStock = { id: number; type: StoreType; name: string; parent_id: number | null; clinic_id: number | null; stock: StockLine[] };
export type StoresResponse = { items: InventoryItem[]; stores: StoreStock[] };
export type RefillRow = { item_id: number; have: number; par: number; need: number; available: number; qty: number };
export type StockMove = {
  id: number;
  type: "receipt" | "transfer_in" | "transfer_out" | "consumption" | "adjustment";
  quantity: number;
  notes: string | null;
  created_at: string;
  batch_id: number | null;
  item: { id: number; name: string; unit: string };
  creator: Person;
  batch: { id: number; unit_cost: number } | null;
};
export type PurchaseOrder = {
  id: number;
  supplier: string;
  status: "draft" | "ordered" | "received" | "cancelled";
  ordered_on: string | null;
  received_on: string | null;
  notes: string | null;
  created_at: string;
  total: number;
  creator: Person;
  lines: { id: number; item: { id: number; name: string; unit: string }; quantity: number; unit_cost: number }[];
};
export type PoSuggestion = { item: { id: number; name: string; unit: string }; have: number; min: number; quantity: number; unit_cost: number };
export type Valuation = { items: { item_id: number; name: string; quantity: number; value: number }[]; total: number };
export type Component = { item_id: number; item: { id: number; name: string; unit: string }; quantity: number };

export type MessageStatus = "scheduled" | "sending" | "sent" | "failed" | "cancelled" | "skipped";
export type PatientMessage = {
  id: number;
  patient_id: number;
  branch_id: number | null;
  kind: string;
  to: string;
  body: string;
  status: MessageStatus;
  send_at: string;
  sent_at: string | null;
  channel: string | null;
  attempts: number;
  error: string | null;
  created_at: string;
  patient: Pick<Patient, "id" | "file_number" | "full_name" | "phone">;
  creator: Person | null;
};
export type MessagePage = {
  data: PatientMessage[];
  meta: { total: number; last_page: number };
  counts: Partial<Record<MessageStatus, number>>;
  /** "log": messages stay here only. "wawp": session WORKING means they reach patients. */
  whatsapp: { channel: string; session: string | null };
};
export type MessageTemplate = { key: string; body: string; is_active: boolean; default: string; customized: boolean; vars: string[] };

export type FollowUpKind = "ortho" | "implant" | "installment";
export type FollowUpCall = { id: number; outcome: "no_answer" | "will_book" | "will_pay" | "declined" | "other"; note: string | null; created_at: string; creator: Person };
type FollowUpBase = { kind: FollowUpKind; subject_id: number; patient_id: number; patient: Pick<Patient, "id" | "file_number" | "full_name" | "phone">; last_call: FollowUpCall | null };
export type OrthoAlert = FollowUpBase & { doctor: string | null; appliance: string; last_contact_on: string; days_since_contact: number };
export type ImplantAlert = FollowUpBase & { open_items: string[]; last_contact_on: string; days_since_contact: number };
export type InstallmentAlert = FollowUpBase & { overdue_count: number; overdue_amount: number; oldest_due_on: string; days_overdue: number };
export type FollowUpList = { ortho: OrthoAlert[]; implant: ImplantAlert[]; installments: InstallmentAlert[]; total: number };

export type TaskStatus = "assigned" | "received" | "started" | "done" | "cancelled";
export type TaskItem = {
  id: number;
  task_template_id: number | null;
  title: string;
  description: string | null;
  assignee_id: number;
  due_on: string;
  priority: "normal" | "high";
  status: TaskStatus;
  received_at: string | null;
  started_at: string | null;
  done_at: string | null;
  note: string | null;
  overdue: boolean;
  assignee: Person;
  creator: Person | null;
};
export type TaskTemplate = {
  id: number;
  title: string;
  description: string | null;
  assignee_id: number;
  recurrence: "daily" | "weekly" | "monthly";
  weekday: number | null;
  month_day: number | null;
  priority: "normal" | "high";
  is_active: boolean;
  assignee: Person;
};
export type Assignee = Person & { roles: string[] };

export type TaskStats = {
  total: number;
  done: number;
  done_on_time: number;
  done_late: number;
  open: number;
  overdue: number;
  completion_rate: number | null;
  on_time_rate: number | null;
};
export type WorkStats = { patients_registered: number; appointments_booked: number; payments_count: number; payments_total: number; procedures_done: number };
export type ContractType = "full_time" | "part_time" | "contractor" | "trainee";
export type EmployeeContract = {
  id: number;
  type: ContractType;
  starts_on: string;
  ends_on: string | null;
  salary: number | null;
  working_hours: string | null;
  terms: string | null;
  document_name: string | null;
  has_document: boolean;
  state: "upcoming" | "active" | "ended";
  created_at: string;
  creator: Person;
};
export type EmployeeProfile = {
  job_title: string | null;
  national_id: string | null;
  birth_date: string | null;
  hired_on: string | null;
  address: string | null;
  emergency_contact: string | null;
  notes: string | null;
};
export type StaffRow = {
  id: number;
  name: string;
  phone: string | null;
  is_active: boolean;
  roles: string[];
  job_title: string | null;
  hired_on: string | null;
  contract: Pick<EmployeeContract, "id" | "type" | "starts_on" | "ends_on" | "state"> | null;
  tasks: TaskStats;
};
export type StaffDetail = {
  user: { id: number; name: string; phone: string | null; email: string | null; is_active: boolean; roles: string[] };
  profile: EmployeeProfile | null;
  contracts: EmployeeContract[];
  performance: { tasks: TaskStats; work: WorkStats };
  month: string;
};

export type LeadStatus = "new" | "contacted" | "booked" | "lost";
export type LeadSource = "website" | "phone" | "whatsapp" | "facebook" | "instagram" | "tiktok" | "google" | "friend" | "walk_in" | "other";
export type CrmLead = {
  id: number;
  branch_id: number | null;
  name: string;
  phone: string;
  source: LeadSource;
  service: string | null;
  preferred_date: string | null;
  message: string | null;
  notes: string | null;
  status: LeadStatus;
  lost_reason: string | null;
  patient_id: number | null;
  contacted_at: string | null;
  converted_at: string | null;
  created_at: string;
  patient: Pick<Patient, "id" | "file_number" | "full_name" | "phone"> | null;
  creator: Person | null;
};
export type LeadPage = { data: CrmLead[]; meta: { total: number; last_page: number }; counts: Partial<Record<LeadStatus, number>> };
export type LeadReport = {
  leads: { source: LeadSource; total: number; new: number; contacted: number; booked: number; lost: number; conversion: number }[];
  patients: { source: string; count: number }[];
  totals: { leads: number; booked: number; patients: number };
};

export type ContactKind = "supplier" | "technician" | "maintenance" | "lab" | "other";
export type Contact = {
  id: number;
  kind: ContactKind;
  name: string;
  company: string | null;
  phone: string;
  phone_alt: string | null;
  email: string | null;
  specialty: string | null;
  notes: string | null;
  is_active: boolean;
};

type ReportTotals = { cases: number; revenue: number; discounts: number; lab: number; net: number };
export type ManagementReport = {
  period: { from: string; to: string };
  summary: {
    revenue: number;
    discounts: number;
    lab: number;
    net: number;
    legacy_charges: number;
    collections: number;
    procedures: number;
    patients_treated: number;
    new_patients: number;
    visits: number;
    avg_wait_minutes: number | null;
    appointments: number;
    no_show_rate: number | null;
    new_ortho_cases: number;
    expenses: number;
  };
  by_category: (ReportTotals & { category: string })[];
  by_doctor: (ReportTotals & { doctor: Person; patients: number })[];
  top_procedures: (ReportTotals & { procedure: { id: number; name_ar: string; name_en: string } })[];
  by_branch: (ReportTotals & { branch_id: number; collections: number })[];
  installments_overdue: { count: number; amount: number };
  profit: { net_revenue: number; doctor_pay: number; expenses: number; consumables: number; profit: number } | null;
  branches: Pick<Branch, "id" | "code" | "name_ar" | "name_en">[];
};

export type SupportKind = "problem" | "request" | "question";
export type SupportStatus = "open" | "in_progress" | "done";
export type SupportTicket = {
  id: number;
  kind: SupportKind;
  page: string | null;
  message: string;
  status: SupportStatus;
  reply: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  user: Person;
  branch: Pick<Branch, "id" | "code" | "name_ar" | "name_en"> | null;
  replier?: Person | null;
};
export type SupportList = { data: SupportTicket[]; counts: Partial<Record<SupportStatus, number>> };

export type ErrorReport = {
  id: number;
  source: "api" | "dashboard";
  type: string;
  message: string;
  location: string | null;
  url: string | null;
  count: number;
  first_seen_at: string;
  last_seen_at: string;
  user: Person | null;
};
export type SystemHealth = {
  checks: {
    backup: { ok: boolean; last: { name: string; at: string; size: number } | null; count: number; offsite: { configured: boolean; last_at: string | null } };
    scheduler: { ok: boolean; last: string | null };
    queue: { ok: boolean; pending: number; oldest: string | null; failed: number };
    messages: { ok: boolean; failed_7d: number; channel: string; session: string | null };
  };
  errors: ErrorReport[];
  errors_open: number;
  tickets_open: number;
  app: { environment: string; php: string; laravel: string; timezone: string; disk_free: number | null; now: string };
};

export type TreatmentInvoice = {
  kind: "planned" | "done";
  patient: { id: number; full_name: string; file_number: string; age: number | null };
  doctor: LetterheadDoctor | null;
  branch: Omit<Branch, "clinics" | "code"> | null;
  items: { id: number; procedure: { name_ar: string; name_en: string }; tooth: number | null; surfaces: string | null; arch: "upper" | "lower" | null; price: number; date: string | null }[];
  total: number;
  total_words: string;
  date: string;
};
