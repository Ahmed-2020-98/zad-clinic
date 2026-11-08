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
