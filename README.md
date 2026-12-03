# MediVault 3.0

**Real-Time Doctor–Patient Health Record Management System with AI Integration**

MediVault is an academic healthcare-management project with separate patient, doctor, and administrator workspaces. It brings together appointment workflows, medical records, doctor–patient messaging, and AI-assisted health-information features.

> **Important:** This is a development/academic prototype. It is not a certified medical device, and its AI output is not a diagnosis or treatment recommendation. Do not use it for real clinical decisions or sensitive patient data without appropriate clinical, security, privacy, and legal validation.

## Features

### Patient workspace
- Patient dashboard and profile management.
- View personal medical records and health information.
- Appointment workflows.
- Messaging with doctors.
- Prescription and recovery-tracking pages.
- AI health assistant with streamed responses and research retrieval.
- Patient-controlled consent for eligible doctors to access medical records.

### Doctor workspace
- Doctor dashboard and profile.
- Doctor verification workflow.
- View patients associated with accepted appointments.
- Access patient records when the required patient authorization is active.
- Appointment and prescription workflows.
- Real-time patient messaging.
- Doctor AI assistant and Consultation Copilot.

### Administration
- Administrator dashboard and account-management workflows.
- Doctor verification support.

### AI and research
- Local language-model integration through Ollama.
- FastAPI AI backend.
- Retrieval-augmented generation (RAG) using the PubMedQA research dataset.
- Patient and doctor response modes.
- Streaming responses in supported AI interfaces.
- Pattern-based emergency-phrase detection. This is not clinically validated and cannot reliably identify or rule out emergencies.

### Additional modules
- GIS / nearby healthcare interface.
- Recovery tracker.
- Health tools and supporting pages.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Main backend | Node.js, Express |
| Authentication and database | Firebase Authentication, Cloud Firestore |
| Administrative Firebase access | Firebase Admin SDK |
| AI API | Python, FastAPI |
| Local language model | Ollama (`llama3.2:3b` in the current setup) |
| Retrieval / embeddings | Sentence Transformers and PubMedQA |
| Version control | Git and GitHub |

## Project structure

```text
MediVault_3_0/
├── ai-backend/              # FastAPI AI service, RAG code and research dataset
├── public/                  # Patient, doctor and admin web interfaces
│   ├── css/                 # Stylesheets
│   └── js/                  # Frontend JavaScript
├── server/                  # Node.js / Express backend
├── credentials/             # Local Firebase credentials (never commit)
├── firebase.json            # Firebase project configuration
├── firestore.rules          # Firestore security rules
├── firestore.indexes.json   # Firestore indexes
├── package.json             # Node.js dependencies and scripts
├── Start-MediVault.ps1      # Windows startup script
└── Stop-MediVault.ps1       # Windows shutdown script
```

## Prerequisites

Install:
- Git
- Node.js and npm
- Python compatible with `ai-backend/requirements.txt`
- Ollama
- A Firebase project with Authentication and Cloud Firestore configured

Download the AI model once:

```powershell
ollama pull llama3.2:3b
ollama list
```

## Local setup on Windows

### 1. Clone the repository

```powershell
git clone https://github.com/Prajesh121/MediVault-3.0.git
cd MediVault-3.0
```

### 2. Install Node.js dependencies

From the project root:

```powershell
npm install
cd server
npm install
cd ..
```

### 3. Configure Firebase credentials

Create or use your own Firebase project. Configure Firebase Authentication and Cloud Firestore.

For local development, place your Firebase Admin service-account JSON at:

```text
credentials/medivault-service-account.json
```

Set the environment variables in the PowerShell window used to start MediVault. Replace the placeholder with your Firebase project ID:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="$PWD\credentials\medivault-service-account.json"
$env:GOOGLE_CLOUD_PROJECT="YOUR_FIREBASE_PROJECT_ID"
$env:GCLOUD_PROJECT="YOUR_FIREBASE_PROJECT_ID"
Test-Path $env:GOOGLE_APPLICATION_CREDENTIALS
```

The final command should return `True`.

**Never commit service-account JSON files, private keys, passwords, access tokens, or `.env` files.** Keep them excluded through `.gitignore`.

### 4. Configure Firestore

Review these files before deploying to your Firebase project:

- `firebase.json`
- `firestore.rules`
- `firestore.indexes.json`

Deploy only after confirming the target Firebase project and reviewing the rules:

```powershell
firebase use YOUR_FIREBASE_PROJECT_ID
firebase deploy --only firestore:rules,firestore:indexes
```

Do not deploy unreviewed security rules to a production project.

### 5. Set up the Python AI backend

From the project root:

```powershell
cd ai-backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

If PowerShell blocks activation, run this in the current PowerShell process:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
```

Then activate the virtual environment again.

### 6. Start Ollama

Ensure the Ollama application/service is running. Check the model:

```powershell
ollama list
```

If it is missing:

```powershell
ollama pull llama3.2:3b
```

### 7. Start MediVault

Return to the project root:

```powershell
cd ..
```

Ensure the Firebase environment variables are set in this PowerShell session, then run:

```powershell
.\Start-MediVault.ps1
```

Keep the service terminal windows open while using the application.

Open:

- Frontend: `http://localhost:5050`
- AI API documentation: `http://127.0.0.1:8000/docs`

Stop the services with:

```powershell
.\Stop-MediVault.ps1
```

## Git workflow

After making changes:

```powershell
git add .
git status
git commit -m "Describe your changes"
git push
```

Always inspect `git status` before committing. Confirm that credentials, private keys, `.env` files, virtual environments, and dependency folders are not staged.

## Security and privacy

- Keep Firebase Admin service-account credentials outside version control.
- Use least-privilege Firestore rules and verify server-side authorization.
- Appointment acceptance, messaging access, and medical-record access are separate permissions.
- Test patient consent and record-access revocation carefully.
- Do not store or upload real patient information in a public repository or development environment.
- Before deployment, review authentication, authorization, data retention, audit logging, backups, and account deactivation/deletion behavior.
- Rotate any credential that has accidentally been committed or shared.

## Limitations

- This is an academic/development project and has not been independently security-audited or clinically validated.
- AI responses can be inaccurate or incomplete and must not be treated as medical diagnosis or treatment.
- Emergency detection is pattern-based and may miss emergencies or produce false alarms. In an emergency, contact local emergency services.
- Setup details may vary with Firebase configuration, software versions, and local environment.

## Contributing

1. Fork the repository.
2. Create a feature branch.
3. Make and test your changes.
4. Submit a pull request describing the change and testing performed.

## License

No license has been specified. Until a license is added, standard copyright restrictions apply; others do not automatically have permission to reuse, distribute, or modify this project.
