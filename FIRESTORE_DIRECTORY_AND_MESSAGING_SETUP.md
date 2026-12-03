# MediVault: doctor directory and messaging updates

This package adds a privacy-preserving doctor directory and tightens doctor message access.

## What changed

- `public/patient-appointments.html` reads verified listings from `publicDoctorProfiles`, not the private `users` collection.
- `publicDoctorProfiles/{doctorUid}` exposes only `uid`, `fullName`, `specialization`, `role`, and `verificationStatus`.
- Only an authenticated admin (custom claim `admin: true`) can create, update, or delete public directory entries through client SDK writes. Firebase Console administrators can also manage entries.
- The profile must correspond to a doctor whose private `users/{uid}` profile is verified.
- Doctor message reads now require verified-doctor status and active doctor-patient access. The doctor query includes `patientId`.
- Patient-side conversation IDs are normalized to `doctorUid_patientUid` when both IDs are present.
- The user's latest recoveryUpdates read rule (patient, authorized doctor, or admin) is retained.

## Publish a verified doctor for testing

After verifying a doctor in `users/{doctorUid}`, create a document in Firestore:

Collection: `publicDoctorProfiles`
Document ID: the doctor's actual Firebase Authentication UID

Fields:

| Field | Type | Value |
|---|---|---|
| uid | string | Same UID as document ID |
| fullName | string | Doctor's public display name |
| specialization | string | Public specialization |
| role | string | `doctor` |
| verificationStatus | string | `verified` |

Do not copy phone numbers, email addresses, dates of birth, home addresses, or other private profile fields into this collection. Do not publish a doctor unless the corresponding `users/{uid}` record is verified.

For production, automate publishing/unpublishing from a trusted backend when an administrator verifies or revokes a doctor. Never allow a doctor to mark their own private profile as verified.

## Firestore emulator and tests

Prerequisites: Node.js, npm, Firebase CLI, and Java.

Terminal 1:

```powershell
firebase emulators:start --only firestore
```

Terminal 2:

```powershell
npm install
npm run test:rules
```

The tests cover the public doctor directory and message access after authorization revocation. Existing project functionality still needs end-to-end browser testing.

## Firebase project

The `.firebaserc` file targets the existing project `medivault-bff40`. Review this before deploying. To deploy only Firestore rules:

```powershell
firebase deploy --only firestore:rules
```

Do not deploy until the rules tests pass and the actual doctor directory entries and access-grant workflow have been reviewed.
