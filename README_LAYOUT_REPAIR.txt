MediVault 3.0 — Layout Repair & Professional UI Stabilization

WHAT CHANGED
- Replaced the role-detection logic in public/js/medivault-unified-navigation.js. It now identifies doctor vs patient from the sidebar's existing doctor routes/profile rather than only the URL. This prevents shared pages such as GIS/People Directory from accidentally switching to the patient menu.
- The navigation controller reuses existing anchors where possible and keeps logout controls outside the generated navigation.
- Added public/css/medivault-layout-stability.css and loaded it after the existing theme CSS on all 30 HTML pages.
- Stabilized the sidebar as a fixed-height flex layout, made only the navigation list scroll, and moved logout controls into normal layout flow so they cannot overlap the last menu item.
- Corrected content offset rules to apply only to the top-level workspace/main element, not nested main.page elements. Added responsive layouts and AI chat width constraints.
- Kept application JavaScript, Firebase configuration, Firestore rules, AI backend, Ollama model settings and data files unchanged, except for the shared navigation controller.

INSTALLATION
1. Stop MediVault processes.
2. Back up the current working project folder.
3. Extract this ZIP into a new folder.
4. Copy your private Firebase service-account JSON into:
   MediVault_3_0\credentials\medivault-service-account.json
5. Open PowerShell in the extracted MediVault_3_0 folder.
6. Run:
   Set-ExecutionPolicy -Scope Process Bypass -Force
   .\Start-MediVault.ps1
7. If the script prompts, choose R (Run once). Keep service terminal windows open.
8. Open http://localhost:5050 and hard-refresh with Ctrl+Shift+R.

VALIDATION PERFORMED
- ZIP integrity checked.
- JavaScript syntax check passed for the navigation controller.
- All 30 HTML pages parsed successfully.
- CSS parser reported no syntax errors in the new layout stylesheet.
- Confirmed the stylesheet is referenced by all 30 HTML pages.

IMPORTANT LIMITATIONS
- This is a frontend/navigation layout repair. It does not change Firebase authorization or grant patient access.
- The Firestore “Missing or insufficient permissions” message in the supplied screenshots means the doctor is not currently authorized for that patient (or the access document/rules do not match). This cannot safely be fixed by CSS or by weakening Firestore rules. An administrator must grant the intended access and the rules must enforce it.
- Doctor patient lookup still uses UID in this build; username-based lookup requires a separate backend + Firestore authorization workflow and is not silently substituted here.
- No honest developer can guarantee zero bugs without running end-to-end tests against the actual Firebase project and browser. Keep the previous working project as a backup until you test each role and page.
- Do not deploy Firestore rules as part of this UI update. No rules change is included.
