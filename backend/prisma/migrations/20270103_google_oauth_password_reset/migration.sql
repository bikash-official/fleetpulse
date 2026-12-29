-- Additive columns on users for Google OAuth linking and single-use password reset.
-- Apply to disposable database only until production migration window is approved.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "googleId" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordResetTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordResetExpiresAt" TIMESTAMPTZ(6);

CREATE UNIQUE INDEX IF NOT EXISTS "users_googleId_key" ON "users"("googleId");
CREATE INDEX IF NOT EXISTS "users_passwordResetTokenHash_idx" ON "users"("passwordResetTokenHash");
