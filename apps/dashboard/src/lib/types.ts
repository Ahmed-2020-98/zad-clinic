import type { Schemas } from "./api";

/** Models come from the API's OpenAPI document; relations loaded by the API are added here. */
type Ref<T extends keyof Schemas, K extends keyof Schemas[T]> = Pick<Schemas[T], K>;

export type Patient = Omit<Schemas["Patient"], "allergies" | "chronic_diseases"> & {
  allergies: string[] | null;
  chronic_diseases: string[] | null; age?: number | null; visits_count?: number; files_count?: number; prescriptions_count?: number };
export type PatientRef = Ref<"Patient", "id" | "file_number" | "full_name" | "phone"> & { allergies?: string[] | null };
export type Person = { id: number; name: string };
export type Clinic = { id: number; name: string; branch_id: number };
export type Branch = { id: number; code: string; name_ar: string; name_en: string; clinics: Clinic[] };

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
  doctor: Person;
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
  maps_url: string | null;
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
