import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SettingsSection } from "@/components/ui/settings-section";
import { AccountDangerZone } from "@/features/auth/components/danger-zone";
import { DeleteImportedDataRow } from "@/features/imports/components/delete-imported-data";
import { PrivacySettingsSection } from "@/features/privacy/components/privacy-settings-section";
import { FinancialPreferencesForm } from "@/features/settings/components/financial-preferences-form";
import { NotificationsForm } from "@/features/settings/components/notifications-form";
import { ProfileForm } from "@/features/settings/components/profile-form";
import { SettingsSkeleton } from "@/features/settings/components/settings-skeleton";
import { getSettingsData } from "@/features/settings/queries";

export const metadata: Metadata = { title: "Settings · SpendSense" };

/**
 * Figma "Settings — /settings", with the Danger zone moved to the bottom
 * (it changes important things) and holding delete data, change password
 * and delete account.
 */
export default function SettingsPage() {
  return (
    <div className="mx-auto flex max-w-269 flex-col gap-8">
      <div>
        <h1 className="text-page-title text-heading">Settings</h1>
        <p className="text-body text-foreground-muted">
          Manage your account, preferences, and data
        </p>
      </div>

      {/* getSettingsData() reads the session, so everything waits behind Suspense */}
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsSections />
      </Suspense>
    </div>
  );
}

async function SettingsSections() {
  await connection(); // request-time only (see header-auth-actions)
  const data = await getSettingsData();
  // null = not signed in; RequireSession in the layout redirects to /login
  if (!data) return null;

  return (
    <div className="flex flex-col gap-8">
      <ProfileForm name={data.name} email={data.email} />
      <FinancialPreferencesForm monthlyIncomePounds={data.monthlyIncomePounds} goal={data.goal} />
      <NotificationsForm initial={data.notifications} />
      <PrivacySettingsSection />

      <SettingsSection id="danger-heading" title="Danger zone" tone="danger">
        <DeleteImportedDataRow counts={data.importedCounts} proof={data.deletionProof} />
        <hr className="border-divider" />
        <AccountDangerZone proof={data.deletionProof} />
      </SettingsSection>
    </div>
  );
}
