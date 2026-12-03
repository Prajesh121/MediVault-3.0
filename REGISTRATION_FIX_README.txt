MEDIVAULT 3.0 — DOCTOR/PATIENT REGISTRATION FIX

WHAT CHANGED
- Username availability is checked by the Node.js backend using Firebase Admin SDK.
- Registration profile + username reservation are written atomically by the backend.
- Doctors remain pending verification; no doctor is automatically published.
- Patient directory publication remains opt-in; no private medical data is exposed.
- Registration now displays backend errors and logs useful diagnostics.
- A username race conflict cleans up the just-created Firebase Auth account where possible.

INSTALL
1. Stop the currently running Node server with Ctrl+C.
2. Back up your existing MediVault_3_0 folder.
3. Extract this ZIP and use its MediVault_3_0 folder as your project.
4. Preserve your credentials\medivault-service-account.json and Firebase configuration.
5. In the PowerShell window used to start Node, set these variables (adjust path if needed):
   $env:GOOGLE_APPLICATION_CREDENTIALS="D:\medivault\MediVault_3_0_Registration_Admin_Fix\MediVault_3_0\credentials\medivault-service-account.json"
   $env:GOOGLE_CLOUD_PROJECT="medivault-bff40"
   $env:GCLOUD_PROJECT="medivault-bff40"
6. Run: cd server; npm install; npm start
7. Hard-refresh browser with Ctrl+Shift+R.

TEST
- Register a test doctor with a new email and username. Expected: success message and pending verification.
- Confirm users/{uid} and usernameReservations/{username} exist in Firestore.
- Register a test patient with a different username. Expected: successful registration.
- Try a duplicate username. Expected: clear username-taken message before Firebase Auth account creation.

NOTES
- This package does not deploy Firestore rules. usernameReservations is server-managed by Firebase Admin and is denied to client SDKs by default.
- Do not commit or share the service-account JSON.
- If an earlier attempt created an Auth account but no Firestore profile, do not repeatedly register that email; it needs recovery using the Firebase Auth UID.
- Admin endpoints and existing admin claim logic are preserved.
