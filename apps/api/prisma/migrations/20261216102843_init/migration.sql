-- CreateTable
CREATE TABLE "family_groups" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "max_members" INTEGER NOT NULL DEFAULT 4,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "phone" TEXT,
    "text_size" TEXT NOT NULL DEFAULT 'standard',
    "notification_prefs_json" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivated_at" DATETIME,
    CONSTRAINT "users_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "last_seen_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "auth_tokens" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "user_id" TEXT,
    "email" TEXT NOT NULL,
    "invite_name" TEXT,
    "type" TEXT NOT NULL,
    "role" TEXT,
    "token_hash" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "used_at" DATETIME,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auth_tokens_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "passkey_credentials" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key" TEXT NOT NULL,
    "counter" INTEGER NOT NULL DEFAULT 0,
    "device_type" TEXT NOT NULL,
    "backed_up" BOOLEAN NOT NULL DEFAULT false,
    "transports_json" TEXT NOT NULL DEFAULT '[]',
    "label" TEXT NOT NULL,
    "last_used_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "passkey_credentials_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "passkey_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "webauthn_challenges" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT,
    "type" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "webauthn_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "patient_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dob" TEXT,
    "blood_group" TEXT,
    "allergies" TEXT,
    "emergency_contact" TEXT,
    "doctor_info" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "bp_thresholds_json" TEXT NOT NULL,
    "grace_minutes" INTEGER NOT NULL DEFAULT 60,
    "correction_window_days" INTEGER NOT NULL DEFAULT 7,
    "default_reorder_days" INTEGER NOT NULL DEFAULT 7,
    "critical_stock_days" INTEGER NOT NULL DEFAULT 2,
    "expiry_warning_days" INTEGER NOT NULL DEFAULT 30,
    "weekly_count_enabled" BOOLEAN NOT NULL DEFAULT true,
    "weekly_count_day" INTEGER NOT NULL DEFAULT 0,
    "weekly_count_time" TEXT NOT NULL DEFAULT '10:00',
    "monthly_report_enabled" BOOLEAN NOT NULL DEFAULT true,
    "report_retention_years" INTEGER,
    "preferred_units_json" TEXT NOT NULL,
    "doctor_prep_questions" TEXT,
    "needs_new_prescription" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "patient_profiles_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "vital_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "min_plausible" REAL NOT NULL,
    "max_plausible" REAL NOT NULL,
    "normal_min" REAL,
    "normal_max" REAL,
    "is_builtin" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "vital_types_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vital_types_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "vital_readings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "vital_type_id" TEXT NOT NULL,
    "value_primary" REAL NOT NULL,
    "value_secondary" REAL,
    "pulse" INTEGER,
    "unit" TEXT NOT NULL,
    "measured_at" DATETIME NOT NULL,
    "context" TEXT,
    "notes" TEXT,
    "out_of_range_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "deleted_at" DATETIME,
    CONSTRAINT "vital_readings_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vital_readings_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vital_readings_vital_type_id_fkey" FOREIGN KEY ("vital_type_id") REFERENCES "vital_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "medicines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "generic_name" TEXT,
    "strength" TEXT NOT NULL,
    "form" TEXT NOT NULL,
    "dose_amount" DECIMAL NOT NULL,
    "dose_unit" TEXT NOT NULL,
    "timing" TEXT NOT NULL DEFAULT 'any_time',
    "instructions" TEXT,
    "prescriber" TEXT,
    "pharmacy" TEXT,
    "start_date" TEXT NOT NULL,
    "end_date" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "photo_storage_key" TEXT,
    "photo_mime" TEXT,
    "recorded_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "deleted_at" DATETIME,
    CONSTRAINT "medicines_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "medicines_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "schedule_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "medicine_id" TEXT NOT NULL,
    "time_of_day" TEXT NOT NULL,
    "days_of_week_json" TEXT NOT NULL,
    "dose_amount" DECIMAL NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "schedule_entries_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "dose_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "schedule_entry_id" TEXT NOT NULL,
    "scheduled_at" DATETIME NOT NULL,
    "local_date" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT,
    "actual_time" DATETIME,
    "stock_applied" BOOLEAN NOT NULL DEFAULT false,
    "correction_stock_reversed" BOOLEAN NOT NULL DEFAULT false,
    "is_extra" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by" TEXT,
    "corrected_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dose_logs_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "dose_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "dose_logs_schedule_entry_id_fkey" FOREIGN KEY ("schedule_entry_id") REFERENCES "schedule_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pause_periods" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "medicine_id" TEXT,
    "start_date" TEXT NOT NULL,
    "end_date" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" DATETIME,
    CONSTRAINT "pause_periods_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pause_periods_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pause_periods_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "medicine_id" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unit" TEXT NOT NULL,
    "reorder_threshold_days" INTEGER NOT NULL DEFAULT 7,
    "expiry_date" TEXT,
    "pharmacy" TEXT,
    "last_refill_date" TEXT,
    "last_refill_qty" DECIMAL,
    "ordered_at" DATETIME,
    "expected_arrival_date" TEXT,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stock_items_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "stock_items_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_ledger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "stock_item_id" TEXT NOT NULL,
    "dose_log_id" TEXT,
    "change_amount" DECIMAL NOT NULL,
    "balance_after" DECIMAL NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "unit_cost" DECIMAL,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_ledger_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "stock_ledger_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "stock_ledger_dose_log_id_fkey" FOREIGN KEY ("dose_log_id") REFERENCES "dose_logs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pill_counts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "stock_item_id" TEXT NOT NULL,
    "counted_quantity" DECIMAL NOT NULL,
    "expected_quantity" DECIMAL NOT NULL,
    "difference" DECIMAL NOT NULL,
    "tolerance_used" DECIMAL NOT NULL,
    "within_tolerance" BOOLEAN NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "counted_by" TEXT NOT NULL,
    "counted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" DATETIME,
    "resolution_note" TEXT,
    CONSTRAINT "pill_counts_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pill_counts_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "symptom_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "symptom" TEXT NOT NULL,
    "is_emergency" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "emergency_ack_at" DATETIME,
    "recorded_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "symptom_logs_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "symptom_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "medicine_id" TEXT,
    "report_file_id" TEXT,
    "message" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" DATETIME,
    "acknowledged_by" TEXT,
    "acknowledged_at" DATETIME,
    CONSTRAINT "alerts_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "alerts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "alerts_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "alerts_report_file_id_fkey" FOREIGN KEY ("report_file_id") REFERENCES "report_files" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "alert_id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sent_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" DATETIME,
    "error" TEXT,
    CONSTRAINT "notifications_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notifications_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "alerts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "report_files" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "report_type" TEXT NOT NULL,
    "period_start" TEXT NOT NULL,
    "period_end" TEXT NOT NULL,
    "params_json" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "storage_key" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "page_count" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "retention_warned_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" DATETIME,
    "restore_until" DATETIME,
    CONSTRAINT "report_files_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "report_files_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "report_schedules" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'monthly',
    "run_day" INTEGER NOT NULL DEFAULT 1,
    "run_time" TEXT NOT NULL DEFAULT '07:00',
    "sections_json" TEXT NOT NULL,
    "email_attachment" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_run_month" TEXT,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" DATETIME,
    "last_error" TEXT,
    CONSTRAINT "report_schedules_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "report_schedules_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patient_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family_group_id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "details_json" TEXT NOT NULL DEFAULT '{}',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_family_group_id_fkey" FOREIGN KEY ("family_group_id") REFERENCES "family_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_family_group_id_idx" ON "users"("family_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_tokens_family_group_id_type_idx" ON "auth_tokens"("family_group_id", "type");

-- CreateIndex
CREATE INDEX "auth_tokens_email_type_idx" ON "auth_tokens"("email", "type");

-- CreateIndex
CREATE UNIQUE INDEX "passkey_credentials_credential_id_key" ON "passkey_credentials"("credential_id");

-- CreateIndex
CREATE INDEX "passkey_credentials_user_id_idx" ON "passkey_credentials"("user_id");

-- CreateIndex
CREATE INDEX "passkey_credentials_family_group_id_idx" ON "passkey_credentials"("family_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "webauthn_challenges_challenge_key" ON "webauthn_challenges"("challenge");

-- CreateIndex
CREATE INDEX "webauthn_challenges_expires_at_idx" ON "webauthn_challenges"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "patient_profiles_family_group_id_key" ON "patient_profiles"("family_group_id");

-- CreateIndex
CREATE INDEX "vital_types_family_group_id_patient_id_idx" ON "vital_types"("family_group_id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "vital_types_patient_id_key_key" ON "vital_types"("patient_id", "key");

-- CreateIndex
CREATE INDEX "vital_readings_family_group_id_patient_id_measured_at_idx" ON "vital_readings"("family_group_id", "patient_id", "measured_at");

-- CreateIndex
CREATE INDEX "vital_readings_patient_id_vital_type_id_measured_at_idx" ON "vital_readings"("patient_id", "vital_type_id", "measured_at");

-- CreateIndex
CREATE INDEX "medicines_family_group_id_patient_id_status_idx" ON "medicines"("family_group_id", "patient_id", "status");

-- CreateIndex
CREATE INDEX "schedule_entries_medicine_id_is_active_idx" ON "schedule_entries"("medicine_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "dose_logs_idempotency_key_key" ON "dose_logs"("idempotency_key");

-- CreateIndex
CREATE INDEX "dose_logs_patient_id_local_date_idx" ON "dose_logs"("patient_id", "local_date");

-- CreateIndex
CREATE INDEX "dose_logs_family_group_id_patient_id_scheduled_at_idx" ON "dose_logs"("family_group_id", "patient_id", "scheduled_at");

-- CreateIndex
CREATE UNIQUE INDEX "dose_logs_schedule_entry_id_scheduled_at_key" ON "dose_logs"("schedule_entry_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "pause_periods_family_group_id_patient_id_start_date_end_date_idx" ON "pause_periods"("family_group_id", "patient_id", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_medicine_id_key" ON "stock_items"("medicine_id");

-- CreateIndex
CREATE INDEX "stock_items_family_group_id_idx" ON "stock_items"("family_group_id");

-- CreateIndex
CREATE INDEX "stock_ledger_stock_item_id_created_at_idx" ON "stock_ledger"("stock_item_id", "created_at");

-- CreateIndex
CREATE INDEX "pill_counts_stock_item_id_counted_at_idx" ON "pill_counts"("stock_item_id", "counted_at");

-- CreateIndex
CREATE INDEX "symptom_logs_family_group_id_patient_id_created_at_idx" ON "symptom_logs"("family_group_id", "patient_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_dedupe_key_key" ON "alerts"("dedupe_key");

-- CreateIndex
CREATE INDEX "alerts_patient_id_resolved_at_created_at_idx" ON "alerts"("patient_id", "resolved_at", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_sent_at_idx" ON "notifications"("user_id", "read_at", "sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "report_files_storage_key_key" ON "report_files"("storage_key");

-- CreateIndex
CREATE INDEX "report_files_patient_id_deleted_at_created_at_idx" ON "report_files"("patient_id", "deleted_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "report_schedules_patient_id_key" ON "report_schedules"("patient_id");

-- CreateIndex
CREATE INDEX "audit_logs_family_group_id_created_at_idx" ON "audit_logs"("family_group_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entity_id_idx" ON "audit_logs"("entity", "entity_id");
