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
