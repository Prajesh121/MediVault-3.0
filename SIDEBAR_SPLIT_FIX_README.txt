MediVault 3.0 — Sidebar split/duplicate navigation repair

What changed:
- Replaced the navigation controller with a single-source implementation.
- It removes all legacy <nav> elements before creating exactly one role-specific navigation list.
- Removed the redundant workspace-card/selector panel that could appear as a second sidebar section.
- Applied a single flex layout: fixed header/profile, one independently scrollable navigation region, and a bottom logout/footer region.
- Added the navigation controller to every page containing the MediVault sidebar.
- Removed the white background treatment from page headings so the heading blends with the workspace canvas.

No Firebase data, Firestore rules, credentials, Node API routes, or AI backend logic were intentionally changed.

Install:
1. Stop MediVault services.
2. Back up the existing project folder.
3. Extract this ZIP into a NEW folder.
4. Copy your own credentials/medivault-service-account.json into the extracted credentials folder.
5. Open PowerShell in the extracted MediVault_3_0 folder.
6. Run: Set-ExecutionPolicy -Scope Process Bypass -Force
7. Run: .\Start-MediVault.ps1
8. Hard-refresh the browser with Ctrl+Shift+R.

Validation performed: JavaScript syntax checks, HTML parsing, sidebar page/controller coverage, and ZIP integrity. Live Firebase/browser testing is still required.
