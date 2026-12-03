# MediVault 3.0 – create and connect your own Firebase project

This archive has been detached from the previous Firebase project. The old project's web configuration has been removed from `public/js/firebase.js`. You must create a Firebase project that you own and paste its Web App configuration before running the site.

## A. Create your Firebase project

1. Open https://console.firebase.google.com/ and sign in with your own Google account.
2. Click **Add project**. Use a name such as `MediVault-Prajesh` (or another name you choose).
3. Follow the setup screens. Google Analytics is not required for this prototype; you can disable it.
4. When the project is ready, open **Project Overview**.
5. Click the Web icon (`</>`) to register a web app.
6. Give the app a name such as `MediVault Web`. Do not select Firebase Hosting unless you intend to deploy there.
7. Firebase will display a `firebaseConfig` object. Keep this page open; you need its values.

## B. Paste your own web configuration

1. In VS Code open `public/js/firebase.js`.
2. Find the `const firebaseConfig = { ... }` block.
3. Replace each placeholder with the matching value from the Firebase console:
   - `apiKey` ← `apiKey`
   - `authDomain` ← `authDomain`
   - `projectId` ← `projectId`
   - `storageBucket` ← `storageBucket`
   - `messagingSenderId` ← `messagingSenderId`
   - `appId` ← `appId`
4. Keep the quotation marks and commas. Do not paste the entire `const firebaseConfig` declaration inside the existing block.
5. Save the file. Do not reuse your friend's old project values.

The Firebase web config is intended to be present in a browser app; it is not an admin credential. Never put a service-account private key, Admin SDK key, database password, or other secret in this file or in frontend code.

## C. Enable Email/Password sign-in

1. In Firebase Console, open **Build → Authentication**.
2. Click **Get started** if prompted.
3. Open **Sign-in method**.
4. Enable **Email/Password** and save.
5. Do not enable anonymous sign-in for this application.

## D. Create Cloud Firestore

1. Open **Build → Firestore Database**.
2. Click **Create database**.
3. Choose production mode, then select a region close to your expected users. For an India-based project, choose an available India region if offered. The region cannot easily be changed after database creation.
4. Finish creating the database.
5. Do not choose test mode for a health-record application.

## E. Configure security rules before testing

The project includes a draft `firestore.rules` file aligned with the current frontend operations. It is a starting point for testing, not a production certification. The application accesses these paths:
- `users/{uid}` and its `healthEvents` / `recoveryUpdates` subcollections
- `appointments`
- `medicalRecords`
- `prescriptions`
- `messages`
- `doctorPatientAccess`

The UI checks roles and patient authorisation, but frontend checks are not security. Firestore rules must independently enforce the same restrictions. In particular:
- Users may read/update only their own profile, with protected role/verification fields.
- Doctor verification and `doctorPatientAccess` documents must be created/changed only by a trusted administrator.
- Doctors must be verified and have active patient authorisation before accessing that patient's records, prescriptions, messages or recovery updates.
- Patients may read only their own records, prescriptions, messages and timeline entries.
- Never use `allow read, write: if true`.
- Never deploy the old friend's rules blindly, and do not use a permissive catch-all rule.

Before publishing, test the rules against every page in the Firebase Emulator. Do not use real patient data during testing. The doctor-patient access workflow depends on administrator-created documents; the frontend does not grant access by itself.

## F. Create a first admin/verified doctor safely

New doctor registrations are stored with `role: "doctor"` and `verificationStatus: "pending"`. They cannot use verified-doctor features until an administrator verifies them. Do not let users self-edit these fields from the browser.

For a student demo, you can manage verification from the Firebase Console after confirming the identity and professional details. For a real deployment, use a trusted server/Admin SDK or Cloud Function protected by an administrator role. Never add admin privileges from frontend JavaScript.

The doctor-patient access page expects a document in `doctorPatientAccess` with document ID:
`DOCTOR_UID_PATIENT_UID`
and fields:
`doctorId`, `patientId`, `active: true`.
Create this only after the patient has explicitly authorised that doctor. The app's browser-side check is not sufficient without matching Firestore rules.

## G. Run and verify

1. Start the frontend in one terminal:
   ```powershell
   cd server
   npm install
   npm start
   ```
2. Open `http://localhost:5050`.
3. Register a test patient and confirm:
   - Firebase Authentication → Users contains the account.
   - Firestore → `users` contains a document whose ID equals that account's UID.
4. Register a separate test doctor. Confirm the profile has `role: "doctor"` and `verificationStatus: "pending"`.
5. Verify the doctor only through your trusted admin process.
6. Create a test patient-authorisation document only for a patient who has consented.
7. Test appointment, record, prescription, messaging, recovery and health-timeline permissions using two separate accounts.
8. Check the browser developer console and Firebase Authentication/Firestore logs for errors.

## Known integration fixes applied in this archive

- Kept the Firebase web configuration currently supplied for the `medivault-bff40` project. Replace it only if you create a different Firebase project.
- Added the missing Firestore `orderBy` export required by Recovery Tracker and Health Intelligence.
- Standardised the Patient Appointments page's direct Firebase Auth import to SDK version 12.4.0, matching the shared Firebase module. Mixing SDK versions can cause confusing runtime issues.

## Important

This is a student project prototype, not a production clinical records system. Do not upload real patient-identifiable data until you have a complete rules audit, consent process, trusted doctor-verification workflow, secure server-side authorization for AI requests, backup/retention controls and appropriate legal/privacy review.
