import { auth, onAuthStateChanged, signOut } from "./firebase.js";

const list = document.getElementById("doctorList");
const status = document.getElementById("status");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const managedDoctorList = document.getElementById("managedDoctorList");
const doctorPatientList = document.getElementById("doctorPatientList");
let idToken = null;
let ready = false;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}`, ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}

function activateTab(id) {
  document.querySelectorAll(".tab").forEach(button => button.classList.toggle("active", button.dataset.tab === id));
  document.querySelectorAll(".section").forEach(section => section.classList.toggle("active", section.id === id));
  if (id === "manageSection") loadManagedDoctors();
}
document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => activateTab(button.dataset.tab)));
document.getElementById("backToDoctors").addEventListener("click", () => activateTab("manageSection"));

function renderDoctors(doctors) {
  if (!doctors.length) {
    list.innerHTML = '<div class="empty">There are no pending doctor applications.</div>';
    return;
  }
  list.innerHTML = doctors.map((doctor) => `
    <article class="doctor" data-uid="${escapeHtml(doctor.uid)}">
      <h3>${escapeHtml(doctor.fullName || "Unnamed doctor")}</h3>
      <div class="email">${escapeHtml(doctor.email || "No email")}</div>
      <span class="tag">Pending verification</span>
      <div class="details">
        <div><span>Specialization</span><span>${escapeHtml(doctor.specialization || "—")}</span></div>
        <div><span>Qualification</span><span>${escapeHtml(doctor.qualification || "—")}</span></div>
        <div><span>Experience</span><span>${escapeHtml(doctor.experience || "—")}</span></div>
        <div><span>Clinic / Hospital</span><span>${escapeHtml(doctor.clinicName || "—")}</span></div>
        <div><span>Registration / Licence no.</span><span>${escapeHtml(doctor.licenseNumber || "—")}</span></div>
        <div><span>Professional bio</span><span>${escapeHtml(doctor.professionalBio || "—")}</span></div>
        <div><span>Firebase UID</span><span>${escapeHtml(doctor.uid)}</span></div>
      </div>
      <div class="actions"><button class="approve" data-action="approve">Approve</button><button class="reject" data-action="reject">Reject</button></div>
    </article>`).join("");
}

async function loadDoctors() {
  if (!ready) return;
  status.textContent = "Loading pending applications…";
  refreshButton.disabled = true;
  try {
    const data = await api("/api/admin/doctors/pending");
    renderDoctors(data.doctors || []);
    status.textContent = `${(data.doctors || []).length} pending application(s)`;
  } catch (error) { status.textContent = error.message; }
  finally { refreshButton.disabled = false; }
}

async function loadManagedDoctors() {
  if (!ready) return;
  managedDoctorList.innerHTML = '<div class="empty">Loading doctor accounts…</div>';
  try {
    const data = await api("/api/admin/doctors");
    const doctors = data.doctors || [];
    if (!doctors.length) { managedDoctorList.innerHTML = '<div class="empty">No doctor accounts found.</div>'; return; }
    managedDoctorList.innerHTML = doctors.map(doctor => {
      const suspended = doctor.verificationStatus === "suspended" || doctor.disabled;
      const state = escapeHtml(doctor.verificationStatus);
      return `<article class="doctor" data-uid="${escapeHtml(doctor.uid)}">
        <h3>${escapeHtml(doctor.fullName || "Unnamed doctor")}</h3><div class="email">${escapeHtml(doctor.email || "No email")}</div>
        <span class="tag">${state.toUpperCase()}${doctor.disabled ? " · SIGN-IN DISABLED" : ""}</span>
        <div class="details"><div><span>Specialization</span><span>${escapeHtml(doctor.specialization || "—")}</span></div>
        <div><span>Active patients</span><span>${Number(doctor.activePatientCount) || 0}</span></div>
        <div><span>UID</span><span>${escapeHtml(doctor.uid)}</span></div></div>
        <div class="doctor-tools"><button class="view" data-action="view-patients">View patients & prescriptions</button>
        ${suspended ? '<button class="restore" data-action="restore">Restore account</button>' : '<button class="suspend" data-action="suspend">Suspend</button>'}
        <button class="delete" data-action="delete">Delete account</button></div></article>`;
    }).join("");
  } catch (error) { managedDoctorList.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
}

function renderPatientDetails(data) {
  document.getElementById("patientHeading").textContent = `Patients of ${data.doctor?.fullName || "doctor"}`;
  const patients = data.patients || [];
  if (!patients.length) { doctorPatientList.innerHTML = '<div class="empty">No patient links, prescriptions or appointments were found for this doctor.</div>'; return; }
  doctorPatientList.innerHTML = patients.map(patient => `
    <article class="patient"><h3>${escapeHtml(patient.fullName || "Patient")}</h3>
      <div class="patient-meta">Email: ${escapeHtml(patient.email || "Not available")}<br>Patient UID: ${escapeHtml(patient.uid)}<br>
      <span class="pill ${patient.accessActive ? "active" : ""}">${patient.accessActive ? "Active doctor access" : "No active access / historical link"}</span></div>
      <div class="rx"><h4>Prescriptions (${patient.prescriptions?.length || 0})</h4>
      ${(patient.prescriptions || []).length ? patient.prescriptions.map(rx => `<div class="rx-item"><strong>${escapeHtml(rx.medication || "Medication")}</strong><br>
        Date: ${escapeHtml(rx.prescriptionDate || "—")}<br>Dosage: ${escapeHtml(rx.dosage || "—")}<br>Frequency: ${escapeHtml(rx.frequency || "—")}<br>Duration: ${escapeHtml(rx.duration || "—")}<br>
        Additional instructions: ${escapeHtml(rx.instructions || "—")}</div>`).join("") : '<div class="patient-empty">No prescriptions from this doctor.</div>'}</div>
      <div class="rx"><h4>Appointments (${patient.appointments?.length || 0})</h4>
      ${(patient.appointments || []).length ? patient.appointments.map(ap => `<div class="rx-item">${escapeHtml(ap.appointmentDate || "Date not set")} ${escapeHtml(ap.appointmentTime || "")} · ${escapeHtml(ap.status || "Status unavailable")}<br>Reason: ${escapeHtml(ap.reason || "—")}</div>`).join("") : '<div class="patient-empty">No appointments found.</div>'}</div>
    </article>`).join("");
}

managedDoctorList.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const card = button.closest("[data-uid]");
  const uid = card?.dataset.uid;
  const action = button.dataset.action;
  if (!uid) return;
  const name = card.querySelector("h3")?.textContent || "this doctor";
  if (action === "view-patients") {
    doctorPatientList.innerHTML = '<div class="empty">Loading patient and prescription information…</div>';
    activateTab("patientsSection");
    try { renderPatientDetails(await api(`/api/admin/doctors/${encodeURIComponent(uid)}/patients`)); }
    catch (error) { doctorPatientList.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
    return;
  }
  const prompts = {
    suspend: `Suspend ${name}? They will lose sign-in, public listing and all active patient access.`,
    restore: `Restore ${name}? Their previous patient authorizations will remain revoked.`,
    delete: `Permanently delete ${name}'s Authentication account and profile? Historical prescriptions, appointments, messages and medical records will be retained with the original doctor UID for continuity and audit. This cannot be undone.`
  };
  if (!window.confirm(prompts[action])) return;
  button.disabled = true;
  try {
    if (action === "delete") await api(`/api/admin/doctors/${encodeURIComponent(uid)}`, { method: "DELETE" });
    else await api(`/api/admin/doctors/${encodeURIComponent(uid)}/${action}`, { method: "POST" });
    await loadManagedDoctors();
  } catch (error) { window.alert(error.message); button.disabled = false; }
});

list.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const card = button.closest("[data-uid]");
  const uid = card?.dataset.uid;
  const action = button.dataset.action;
  if (!uid) return;
  const doctorName = card.querySelector("h3")?.textContent || "this doctor";
  const approved = action === "approve";
  const prompt = approved
    ? `Confirm that you independently verified ${doctorName}'s professional credentials and want to approve this account?`
    : `Reject ${doctorName}'s doctor application?`;
  if (!window.confirm(prompt)) return;
  card.querySelectorAll("button").forEach((item) => item.disabled = true);
  try {
    await api(`/api/admin/doctors/${encodeURIComponent(uid)}/${approved ? "approve" : "reject"}`, { method: "POST" });
    await loadDoctors();
  } catch (error) { window.alert(error.message); card.querySelectorAll("button").forEach((item) => item.disabled = false); }
});

refreshButton.addEventListener("click", loadDoctors);
document.getElementById("refreshDoctorsButton").addEventListener("click", loadManagedDoctors);
logoutButton.addEventListener("click", async () => { await signOut(auth); window.location.replace("/login.html"); });

onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.replace("/login.html"); return; }
  try {
    idToken = await user.getIdToken(true);
    const result = await api("/api/admin/me");
    document.getElementById("adminEmail").textContent = result.email || user.email || "Administrator";
    ready = true;
    await loadDoctors();
  } catch (error) {
    status.textContent = error.message;
    if (error.message.toLowerCase().includes("admin")) {
      await signOut(auth);
      window.location.replace("/login.html?admin=required");
    }
  }
});
