# MediVault 2.0 – setup and feature guide

This is an enhancement of the supplied MediVault project. Existing patient/doctor pages and the existing Node/FastAPI/Ollama structure are retained. New modules are added for:

- **Health Intelligence:** signed-in patient's Firestore timeline, report explanation through the existing `/chat` RAG endpoint, and appointment-summary preparation.
- **Doctor Consultation Copilot:** sends clinician-entered notes to the existing doctor-mode AI endpoint and produces a draft for clinician review. It does not write a clinical note or prescription into a patient chart.
- **Recovery Tracker:** signed-in patient's daily recovery check-ins stored under their own Firestore user document.
- **GeoHealth Finder:** browser geolocation + Leaflet/OpenStreetMap map + Overpass nearby search for hospitals, clinics, doctors, pharmacies and laboratories.

## Run on macOS

### 1. Frontend

```bash
cd server
npm install
npm start
```

Open http://localhost:5050 . Keep the terminal running.

### 2. Ollama

Install Ollama for macOS if needed, then:

```bash
ollama pull llama3.2:3b
ollama list
```

Keep Ollama running. The Python code uses the model configured in `ai-backend/app.py`; confirm that it matches the downloaded model.

### 3. AI backend

In a second terminal:

```bash
cd ai-backend
python3 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

Open http://127.0.0.1:8000/docs to inspect the API.

## New pages

- http://localhost:5050/health-intelligence.html
- http://localhost:5050/doctor-copilot.html
- http://localhost:5050/recovery-tracker.html
- http://localhost:5050/gis.html

Sign in before using the Firebase-backed patient or doctor modules. GeoHealth can be explored independently after granting browser location permission.

## Firebase configuration and rules

The existing `public/js/firebase.js` configuration is retained. Confirm that it points to your intended Firebase project, Email/Password Authentication is enabled, and Firestore is created. The new patient modules write only to the signed-in user's own subcollections:

- `users/{uid}/healthEvents/{eventId}`
- `users/{uid}/recoveryUpdates/{updateId}`

A minimal rules pattern for these *own-account subcollections* is:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    match /users/{uid}/{document=**} {
      allow read, write: if signedIn() && request.auth.uid == uid;
    }
  }
}
```

**Do not blindly replace your existing rules with this example.** It is only a simple own-user-data pattern and does not implement verified-doctor access, patient consent, admin roles, or cross-user sharing. Merge carefully with your existing role-based rules and test with the Firebase Emulator before real use. Never make all medical records publicly readable or writable.

## Important limitations / production readiness

- This is a functional project prototype, not a certified clinical system.
- Report explanations and consultation drafts are AI-generated informational drafts. They can be wrong, incomplete or outdated. A qualified clinician must verify them. No diagnosis, treatment decision or prescription should be made solely from AI output.
- Do not enter real patient-identifiable or sensitive health information until you have appropriate consent, access controls, security review, retention policy and legal/regulatory review.
- GeoHealth uses OpenStreetMap/Overpass community mapping data. Listings, opening hours, provider status and availability may be incomplete or stale. It does not provide ambulance dispatch, real-time bed availability or guaranteed routing.
- QR/time-limited medical-record sharing, family accounts, automated medication scheduling, real appointment waitlists, live provider availability, and aggregate disease heatmaps are **not represented as complete** in this build. They require additional secure backend workflows, consent design and authorization rules; a client-only QR token would not be safe for medical records.
- External map tiles and Overpass search require an internet connection and may be rate-limited.

## Troubleshooting

- If port 5050 is occupied, stop the older Node server with Ctrl+C in its terminal before starting this one.
- If port 8000 is occupied, inspect with `lsof -nP -iTCP:8000 -sTCP:LISTEN` and stop only the old process you recognize, or run the new AI backend on another port and update the frontend fetch URLs.
- If Firebase-backed pages show permission errors, check Authentication, Firestore setup and security rules.
- If AI pages cannot connect, confirm Ollama and FastAPI are running and test `/docs`.


## UI and workflow refinements
- Patient navigation exposes patient health intelligence and recovery tracking; the doctor-only consultation copilot is removed from patient navigation.
- Doctor navigation retains the doctor consultation copilot only.
- GeoHealth includes named-place search (geocoding) in addition to current-location search, plus a role-aware dashboard return link.
- Health Intelligence report analysis accepts PDF/JPG/PNG uploads. Text is extracted in the browser (PDF.js for text-based PDFs, Tesseract.js for images) before being sent to the local AI backend. Scanned PDFs may need conversion to an image if they contain no selectable text.
- Appointment time uses hour, minute and AM/PM controls and stores a normalized 24-hour value.
- Health Intelligence, Recovery Tracker and Consultation Copilot include role checks and a dashboard return link.

External OpenStreetMap, Nominatim, PDF.js and Tesseract.js services require an internet connection. Validate Firestore security rules before using real patient data.


## Doctor access to patient recovery tracking
- Added `public/doctor-recovery-tracker.html` for verified doctors.
- From My Patients, after a doctor searches a patient and the active `doctorPatientAccess/{doctorUid}_{patientUid}` authorisation is confirmed, the doctor can open that patient's recovery timeline.
- Doctors can add/update a clinician review note, follow-up status and follow-up plan for each patient-submitted recovery check-in.
- Patient-submitted date, feeling, severity and notes are intentionally read-only in the doctor view. This preserves the patient's original entry while allowing the clinician to append a review.
- The patient's own Recovery Tracker displays the clinician review and follow-up plan.
- Doctor navigation includes Patient Recovery Tracker.

**Firestore security requirement:** The page checks the verified doctor profile and active `doctorPatientAccess` document before loading data. Firestore Security Rules must independently enforce the same authorization for reads and writes to `users/{patientId}/recoveryUpdates/{updateId}`. Allow only the patient owner to create their check-ins; allow an authorised, verified doctor to read and update only the clinician-review fields. Do not rely on front-end checks alone. There is no checked-in rules file in this project archive, so existing deployed rules were not replaced.


# MediVault 3.0 upgrade

## Added patient tools
- Patient Toolkit hub.
- AI Medical Report Comparison: extracts text from two PDF/JPG/PNG files in-browser and sends bounded excerpts to the local FastAPI `/chat` endpoint.
- AI Appointment Preparation: structures patient-entered concerns and questions using the local AI endpoint.
- Medication Review: creates a clinician/pharmacist discussion checklist; it does NOT perform a validated interaction check.
- Emergency Health Card: printable client-side card; it is not stored or shared automatically.
- Existing AI Health Intelligence, AI Assistant, Recovery Tracker and GeoHealth GIS remain in the project.
- Existing doctor Consultation Copilot and doctor patient recovery review remain.

## Run
Frontend: `cd server && npm install && npm start`
AI: `cd ai-backend && python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt && uvicorn app:app --host 127.0.0.1 --port 8000 --reload`
Ollama must be running with the model configured by `ai-backend/app.py`.

## Important scope and safety
These additions are a student/demo prototype. They do not make the system production-ready for real patient data. AI output must be reviewed by a clinician; medication review is not a drug interaction engine. Emergency card is printable only. Family/caregiver delegated access, persistent emergency profiles, QR access, live hospital bed/doctor availability, notifications, and FHIR server integration are not implemented. Configure and test Firestore Security Rules, doctor verification, patient consent, audit logging, and data retention before real use.

## Interoperability direction
For future interoperability, consider mapping patient, practitioner, appointment, observation, diagnostic report, medication and care-plan data to HL7 FHIR resources. FHIR is a widely used standard for exchanging structured healthcare information; see https://isp.healthit.gov/fhir-introduction-0 and https://healthit.gov/interoperability/investments/fhir/.
