import { auth, db, doc, getDoc } from "./firebase.js";
import { onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, updatePassword, signOut } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

const $ = (id) => document.getElementById(id);
const statusEl = $("mvSettingsStatus");
let currentUser = null;
let savedPreferences = {};

function status(message, type = "info") {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.dataset.type = type;
  statusEl.classList.add("show");
}
async function api(path, method = "GET", body) {
  if (!currentUser) throw new Error("Please sign in again.");
  const token = await currentUser.getIdToken(true);
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
function busy(button, value, label) {
  button.disabled = value;
  if (value) { button.dataset.oldLabel = button.textContent; button.textContent = label || "Please wait..."; }
  else button.textContent = button.dataset.oldLabel || label || "Save";
}
async function reauthenticateForSensitiveAction() {
  const password = $("mvConfirmPassword")?.value || "";
  if (!currentUser?.email || !password) throw new Error("Enter your current password in the security confirmation field first.");
  const credential = EmailAuthProvider.credential(currentUser.email, password);
  await reauthenticateWithCredential(currentUser, credential);
  $("mvConfirmPassword").value = "";
}

async function loadSettings(user) {
  currentUser = user;
  try {
    const data = await api("/api/account/settings");
    savedPreferences = data.preferences || {};
    $("mvEmailNotifications").checked = savedPreferences.emailNotifications !== false;
    $("mvAppointmentReminders").checked = savedPreferences.appointmentReminders !== false;
    $("mvVisibility").value = savedPreferences.profileDiscoverability || "authorized_only";
    if (data.accountStatus === "temporarily_deactivated") status("This account is currently paused. Sign-in reactivation is required to restore normal access.", "warning");
  } catch (error) {
    status(error.message, "error");
  }
}
onAuthStateChanged(auth, user => {
  if (user) loadSettings(user);
  else currentUser = null;
});

$("mvChangePassword")?.addEventListener("click", async () => {
  const button = $("mvChangePassword");
  const current = $("mvCurrentPassword").value;
  const next = $("mvNewPassword").value;
  if (!current || next.length < 8) return status("Enter your current password and a new password of at least 8 characters.", "error");
  if (!currentUser?.email) return status("Password changes require an email/password account.", "error");
  busy(button, true, "Updating...");
  try {
    const credential = EmailAuthProvider.credential(currentUser.email, current);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, next);
    $("mvCurrentPassword").value = ""; $("mvNewPassword").value = "";
    status("Password updated successfully.", "success");
  } catch (error) {
    status(error.code === "auth/wrong-password" || error.code === "auth/invalid-credential"
      ? "Current password is incorrect."
      : error.code === "auth/weak-password" ? "Choose a stronger password."
      : error.code === "auth/requires-recent-login" ? "Please sign in again, then retry."
      : `Could not update password: ${error.message}`, "error");
  } finally { busy(button, false); }
});

async function savePreferences() {
  try {
    await api("/api/account/settings", "PATCH", { preferences: {
      emailNotifications: $("mvEmailNotifications").checked,
      appointmentReminders: $("mvAppointmentReminders").checked,
      profileDiscoverability: $("mvVisibility").value
    }});
    status("Privacy and notification preferences saved.", "success");
  } catch (error) { status(error.message, "error"); }
}
["mvEmailNotifications","mvAppointmentReminders","mvVisibility"].forEach(id => $(id)?.addEventListener("change", savePreferences));

$("mvSignOutAll")?.addEventListener("click", async () => {
  const button = $("mvSignOutAll");
  if (!confirm("Sign out all devices? You will need to sign in again here.")) return;
  busy(button, true, "Revoking sessions...");
  try {
    await reauthenticateForSensitiveAction();
    await api("/api/account/sign-out-all", "POST", {});
    await signOut(auth);
    window.location.replace("/login.html");
  } catch (error) { status(error.message, "error"); busy(button, false); }
});

$("mvDeactivate")?.addEventListener("click", async () => {
  const button = $("mvDeactivate");
  if (!confirm("Temporarily deactivate your MediVault account? You will be signed out. You can reactivate by signing in again.")) return;
  busy(button, true, "Deactivating...");
  try {
    await reauthenticateForSensitiveAction();
    const result = await api("/api/account/deactivate", "POST", {});
    status(result.message, "success");
    await signOut(auth);
    window.location.replace("/login.html");
  } catch (error) { status(error.message, "error"); busy(button, false); }
});

$("mvDeleteAccount")?.addEventListener("click", async () => {
  const button = $("mvDeleteAccount");
  const confirmation = $("mvDeleteConfirmation").value.trim();
  if (confirmation !== "DELETE MY ACCOUNT") return status('Type exactly "DELETE MY ACCOUNT" to continue.', "error");
  if (!confirm("This permanently deletes your sign-in account and profile. Official clinical records may be retained. This cannot be undone. Continue?")) return;
  busy(button, true, "Deleting account...");
  try {
    await reauthenticateForSensitiveAction();
    const result = await api("/api/account/permanent", "DELETE", { confirmation });
    status(result.message, "success");
    await signOut(auth);
    window.location.replace("/login.html");
  } catch (error) { status(error.message, "error"); busy(button, false); }
});
