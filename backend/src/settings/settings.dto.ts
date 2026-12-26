export interface CreateUserDto {
  email: string;
  name: string;
  role?: string;
}

export interface UpdateObjectDto {
  name?: string;
  companyName?: string;
  branchName?: string;
  make?: string;
  model?: string;
  isImmobilized?: boolean;
}

export interface CreateDriverDto {
  name: string;
  email?: string;
  phone: string;
  licenseNumber: string;
  licenseClass?: string;
  assignedVehicleId?: string | null;
}

export interface ToggleAlertRuleDto {
  isEnabled?: boolean;
  thresholdValue?: number;
  notifyEmail?: boolean;
  notifySms?: boolean;
}

export interface CreateAnnouncementDto {
  title: string;
  message: string;
  audience?: string;
}

export interface CreateReminderDto {
  title: string;
  reminderType?: string;
  dueDate: string;
  vehicleId?: string;
  odometerDue?: number;
}

export interface CreateExpenseCategoryDto {
  name: string;
  description?: string;
}

export interface CreateGeofenceDto {
  name: string;
  description?: string;
  color?: string;
  coordinates: Array<[number, number]>;
}

export interface CreateTechnicianDto {
  name: string;
  email: string;
  phone: string;
  specialty?: string;
  region?: string;
}

export interface UpdateTechnicianLeaveDto {
  availabilityStatus: string;
  leaveFrom?: string | null;
  leaveTo?: string | null;
  leaveReason?: string | null;
}

export interface CreateTechnicianTaskDto {
  technicianId: string;
  vehicleId?: string;
  title: string;
  taskType?: string;
  scheduledFor: string;
}

export interface CreatePartDto {
  sku: string;
  name: string;
  category?: string;
  unitPriceAud: number;
  stockQuantity: number;
}

export interface CreateVendorDto {
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  serviceType?: string;
}

export interface CreateApiKeyDto {
  name: string;
  scopes?: string[];
}

export interface BulkVehicleRowDto {
  registrationNumber: string;
  name: string;
  companyName?: string;
  branchName?: string;
  make?: string;
  model?: string;
  imei?: string;
}
