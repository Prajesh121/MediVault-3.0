MEDIVAULT 3.0 — COMPLETE WINDOWS BUILD WITH STREAMING AI

1. Extract this ZIP.
2. Install Node.js LTS, Python 3.10+, and Ollama if not already installed.
3. Download the local model once: ollama pull llama3.2:3b
4. Open PowerShell in the extracted MediVault_3_0 folder.
5. Run:
   Set-ExecutionPolicy -Scope Process Bypass
   .\Start-MediVault.ps1
6. First launch creates ai-backend\.venv and installs Python requirements; this may take
   several minutes. The script then starts Node and FastAPI and opens http://localhost:5050.

CONFIGURATION REQUIRED
- The full project files and streaming AI updates are included.
- Private Firebase service-account credentials are not bundled. Configure credentials
  using your own secure setup; never place service-account JSON in public/.
- Check public/js/firebase.js points to your Firebase project, with Authentication and
  Firestore configured.
- Python packages and the Ollama model are installed locally on first setup, not bundled,
  because native environments are OS- and machine-specific.

STREAMING FEATURES
- Patient AI Assistant and Doctor AI Assistant stream responses progressively.
- Doctor Consultation Copilot streams drafts progressively and retains verified-doctor
  authorization checks.
- Patient emergency detection runs before model generation.
- Existing POST /chat endpoint remains for compatibility.

API docs: http://127.0.0.1:8000/docs
Keep the opened terminal windows running while using MediVault.

SAFETY: This is a prototype, not a clinically validated medical device. AI output may be
wrong or incomplete. Clinicians must independently verify clinical content. Do not use
this prototype for emergency diagnosis or treatment decisions.
