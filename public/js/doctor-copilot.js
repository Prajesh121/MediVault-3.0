import { auth, db, onAuthStateChanged, doc, getDoc, signOut } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const form = $("copilotForm");
const status = $("copilotStatus");
const submitButton = form?.querySelector('button[type="submit"], button:not([type])');
let doctorAuthorized = false;
let checkingAccess = true;

function showAccessDenied(message) {
  doctorAuthorized = false;
  if (form) {
    form.querySelectorAll("input, textarea, button").forEach((el) => { el.disabled = true; });
  }
  const copy = $("copyDraft");
  if (copy) copy.disabled = true;
  if (status) status.textContent = message;
}

onAuthStateChanged(auth, async (user) => {
  checkingAccess = true;
  if (!user) {
    showAccessDenied("Please sign in with an approved doctor account to use the Consultation Copilot.");
    window.location.replace("/login.html?next=doctor-copilot");
    return;
  }

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const profile = snap.exists() ? snap.data() : null;
    if (!profile || profile.uid !== user.uid || profile.role !== "doctor" || profile.verificationStatus !== "verified") {
      await signOut(auth);
      showAccessDenied("Access restricted. Only verified doctor accounts can use the Consultation Copilot. You have been signed out.");
      window.setTimeout(() => window.location.replace("/login.html"), 1200);
      return;
    }
    doctorAuthorized = true;
    if (status) status.textContent = "Verified doctor access confirmed. Drafts are not saved to patient records.";
  } catch (error) {
    console.error("Copilot access check failed:", error);
    showAccessDenied("Could not verify your doctor permissions. Please sign in again or contact the administrator.");
    try { await signOut(auth); } catch {}
    window.location.replace("/login.html");
  } finally {
    checkingAccess = false;
  }
});

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (checkingAccess || !doctorAuthorized) {
    if (status) status.textContent = "Only verified doctors can generate consultation drafts.";
    return;
  }

  const question = `Create a structured consultation documentation DRAFT from clinician-provided text. Do not add facts, diagnoses, tests, or treatment not present. Mark missing information as not provided. Clearly label this as draft requiring clinician review.\nPatient reference: ${$("patientRef").value}\nPresenting concern: ${$("concern").value}\nHistory/findings: ${$("findings").value}\nClinician assessment: ${$("assessment").value}\nClinician-entered plan: ${$("plan").value}`;
  const button = submitButton;
  if (button) button.disabled = true;
  $("draft").textContent = "Generating draft…";
  try {
    const response = await fetch("http://127.0.0.1:8000/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
      body: JSON.stringify({ question, mode: "doctor" })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.detail || "AI request failed");
    }
    if (!response.body) throw new Error("Streaming is not supported by this browser.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let draftText = "";
    $("draft").textContent = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";
      for (const raw of events) {
        const line = raw.split("\n").find(x => x.startsWith("data: "));
        if (!line) continue;
        const payload = JSON.parse(line.slice(6));
        if (payload.type === "token") {
          draftText += payload.content || "";
          $("draft").textContent = draftText;
        } else if (payload.type === "error") {
          throw new Error(payload.detail || "AI generation failed");
        }
      }
    }
    if (!draftText.trim()) throw new Error("The AI service returned an empty draft.");
    $("draft").textContent = draftText + "\n\nDRAFT — clinician must verify every statement before use.";
    status.textContent = "Draft generated. Review carefully; nothing has been added to a patient record.";
  } catch (error) {
    $("draft").textContent = "AI service unavailable: " + error.message;
    status.textContent = "Check the AI backend at 127.0.0.1:8000.";
  } finally {
    if (button) button.disabled = false;
  }
});

$("copyDraft")?.addEventListener("click", async () => {
  if (!doctorAuthorized) return;
  try {
    await navigator.clipboard.writeText($("draft").textContent);
    status.textContent = "Draft copied.";
  } catch { status.textContent = "Clipboard permission unavailable."; }
});
