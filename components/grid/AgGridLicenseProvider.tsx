"use client";

import type { ReactNode } from "react";
import { AllEnterpriseModule, IntegratedChartsModule, LicenseManager } from "ag-grid-enterprise";
import { AgChartsCommunityModule } from "ag-charts-community";
import { AgGridProvider } from "ag-grid-react";

const LICENSE_KEY = "Using_this_{AG_Grid}_Enterprise_key_{AG-082670}_in_excess_of_the_licence_granted_is_not_permitted___Please_report_misuse_to_legal@ag-grid.com___For_help_with_changing_this_key_please_contact_info@ag-grid.com___{LARSEN_&_TOUBRO_LIMITED}_is_granted_a_{Multiple_Applications}_Developer_License_for_{2}_Front-End_JavaScript_developers___All_Front-End_JavaScript_developers_need_to_be_licensed_in_addition_to_the_ones_working_with_{AG_Grid}_Enterprise___This_key_has_been_granted_a_Deployment_License_Add-on_for_{2}_Production_Environments___This_key_works_with_{AG_Grid}_Enterprise_versions_released_before_{14_July_2026}____[v3]_[01]_MTc4Mzk4MzYwMDAwMA==d0623c984f5954f4215024c1d7e57a7d";

LicenseManager.setLicenseKey(LICENSE_KEY);

const GRID_MODULES = [AllEnterpriseModule, IntegratedChartsModule.with(AgChartsCommunityModule)];

export default function AgGridLicenseProvider({ children }: { children: ReactNode }) {
  return <AgGridProvider modules={GRID_MODULES}>{children}</AgGridProvider>;
}
