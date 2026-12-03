MEDIVAULT 3.0 — PROFESSIONAL UI REDESIGN
========================================

This build is based on the latest MediVault 3.0 project ZIP previously supplied in this conversation.

WHAT CHANGED
------------
- Added a unified professional visual system across the patient, doctor, admin,
  authentication, records, appointments, profile, GIS, prescription and AI pages.
- Reworked the workspace navigation presentation and sizing to avoid the
  previous split-sidebar/flex-scroll behaviour.
- Redesigned the messaging experience as an inbox-first, two-pane chat workspace:
  conversation list on the left, active conversation on the right, clearer
  message bubbles and a persistent composer.
- Improved typography, spacing, surfaces, tables, form controls, focus states,
  cards and responsive behaviour.
- Kept the existing application HTML content, JavaScript, Firebase flows,
  Firestore rules, backend endpoints, AI backend, RAG and Ollama integration.

IMPORTANT
---------
This is a presentation-layer redesign. It does not claim to fix or validate
every underlying application, Firebase, permissions, messaging or AI issue.
No live browser/Firebase/Ollama end-to-end test was possible in this build
environment. Test the workflows listed below before using real patient data.

INSTALL
-------
1. Stop any running MediVault processes.
2. Extract this ZIP into a NEW folder. Do not merge it into the old project.
3. Keep your Firebase service-account JSON in the credentials folder. This ZIP
   intentionally does not contain private credentials.
4. Open PowerShell in the extracted MediVault_3_0 folder.
5. If Windows blocks the downloaded script, run:
      Set-ExecutionPolicy -Scope Process Bypass -Force
6. Set the Firebase Admin credentials for this PowerShell session. Adjust the
   path only if your credentials file is stored elsewhere:
      $env:GOOGLE_APPLICATION_CREDENTIALS="$PWD\credentials\medivault-service-account.json"
      $env:GOOGLE_CLOUD_PROJECT="medivault-bff40"
      $env:GCLOUD_PROJECT="medivault-bff40"
      Test-Path $env:GOOGLE_APPLICATION_CREDENTIALS
   The result must be True.
7. Start the application:
      .\Start-MediVault.ps1
8. Open:
      http://localhost:5050
9. Hard-refresh each page with Ctrl+Shift+R.

If the startup script does not open the services, follow the existing project
README/startup instructions. Keep the Node, FastAPI and Ollama processes running.

TEST CHECKLIST
--------------
- Patient login and logout.
- Doctor login and logout.
- Admin login and dashboard access.
- Patient and doctor sidebar navigation on every page.
- Doctor appointment acceptance and patient authorization.
- Doctor patient list and record viewing/editing with valid authorization.
- Messaging: search, open old conversation, send from both accounts, verify
  message history and real-time updates.
- Patient AI and Doctor AI streaming.
- Consultation Copilot authorization and streaming.
- GIS, prescriptions and recovery tracker.

If a page has a layout issue, capture the page and browser Console output.
If a workflow fails, capture the Network request and the Node/FastAPI terminal
error. Do not share private keys, passwords, Firebase tokens or patient data.


MESSAGES SIDEBAR ROUTE FIX (FOLLOW-UP)
-------------------------------------
This build also removes the old 900px messages-page breakpoint that changed
the fixed sidebar into a full-width in-flow block. The messages workspace now
keeps the sidebar fixed on desktop/tablet widths and switches to a stacked
layout only at 760px and below. Patient and doctor message pages use the same
correction.


MESSAGES NAVIGATION INITIALIZATION FIX
--------------------------------------
Patient and doctor message pages now render their complete role-specific sidebar
navigation directly in the HTML instead of waiting for the asynchronous Firebase
authentication callback. This prevents the menu from appearing blank/disappearing
while auth initializes. The full patient/doctor navigation options are restored.


SIDEBAR NAVIGATION DOT RESTORATION
----------------------------------
The patient and doctor Messages pages now render the same small muted-green
navigation dots as the other workspace pages. The active page dot is lime
with a subtle halo. Implemented with CSS pseudo-elements so navigation links
and destinations remain unchanged.
