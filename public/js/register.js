import {
  auth,
  createUserWithEmailAndPassword,
  signOut,
  deleteUser
} from "./firebase.js";

const $ = (id) => document.getElementById(id);
const form = $("registerForm");
const message = $("registerMessage");
const button = $("registerButton");
const roleSelect = $("role");
const doctorFields = $("doctorProfessionalFields");

function showMessage(text, type = "error") {
  if (!message) return;
  message.textContent = text;
  message.className = `message show ${type}`;
}
function setLoading(loading) {
  if (!button) return;
  button.disabled = loading;
  button.textContent = loading ? "Creating account..." : "Create Account";
}
function updateDoctorFields() {
  if (!roleSelect || !doctorFields) return;
  const isDoctor = roleSelect.value === "doctor";
  doctorFields.hidden = !isDoctor;
  ["specialization", "qualification", "experience", "clinicName", "licenseNumber", "professionalBio"]
    .forEach((id) => { const field = $(id); if (field) field.required = isDoctor; });
}
function getValue(id) { return $(id)?.value.trim() || ""; }
function explainError(error) {
  console.error("MediVault registration error:", error);
  if (error?.code === "auth/email-already-in-use") return "This email is already registered. Please log in instead.";
  if (error?.code === "auth/invalid-email") return "Please enter a valid email address.";
  if (error?.code === "auth/weak-password") return "Your password is too weak. Use at least 6 characters.";
  if (error?.code === "auth/network-request-failed") return "Network error. Check your internet connection and try again.";
  return error?.message || "Registration failed. Please try again.";
}

if (!form || !message || !button || !roleSelect) {
  console.error("Registration page is missing a required element. Check register.html IDs.");
} else {
  updateDoctorFields();
  roleSelect.addEventListener("change", updateDoctorFields);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    const fullName = getValue("fullName");
    const username = getValue("username").toLowerCase();
    const email = getValue("registerEmail").toLowerCase();
    const password = $("registerPassword")?.value || "";
    const confirmPassword = $("confirmPassword")?.value || "";
    const role = roleSelect.value;
    if (!fullName || !username || !email || !password || !confirmPassword || !role) return showMessage("Please fill in all required fields.");
    if (!/^[a-z0-9_]{3,24}$/.test(username)) return showMessage("Username must be 3–24 characters and contain only letters, numbers or underscores.");
    if (!["patient", "doctor"].includes(role)) return showMessage("Please select a valid account type.");
    if (password.length < 6) return showMessage("Password must contain at least 6 characters.");
    if (password !== confirmPassword) return showMessage("Passwords do not match.");

    const doctorDetails = {
      specialization: getValue("specialization"), qualification: getValue("qualification"),
      experience: getValue("experience"), clinicName: getValue("clinicName"),
      licenseNumber: getValue("licenseNumber"), professionalBio: getValue("professionalBio")
    };
    if (role === "doctor" && Object.values(doctorDetails).some((value) => !value)) return showMessage("Please complete all doctor professional fields.");

    setLoading(true);
    let createdUser = null;
    try {
      showMessage("Checking username availability...", "info");
      const availabilityResponse = await fetch(`/api/registration/username-available?username=${encodeURIComponent(username)}`, { headers: { Accept: "application/json" } });
      const availability = await availabilityResponse.json().catch(() => ({}));
      if (!availabilityResponse.ok) throw new Error(availability.error || "Username service is unavailable. Please try again.");
      if (!availability.available) {
        showMessage("That username is already taken. Choose another one.");
        setLoading(false);
        return;
      }

      showMessage("Creating your Firebase account...", "info");
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      createdUser = credential.user;
      const idToken = await createdUser.getIdToken(true);

      showMessage("Saving your MediVault profile...", "info");
      const response = await fetch("/api/registration/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ fullName, username, role, ...doctorDetails })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.code === "USERNAME_TAKEN") {
          // This account was just created by this form. Remove it if its username
          // lost a simultaneous reservation race, so the user can retry cleanly.
          try { await deleteUser(createdUser); createdUser = null; }
          catch (cleanupError) { console.error("Could not clean up newly-created account after username conflict:", cleanupError); }
        }
        throw new Error(result.error || `Profile creation failed (HTTP ${response.status}).`);
      }

      await signOut(auth);
      createdUser = null;
      showMessage(role === "doctor"
        ? "Account created. Your doctor account is pending verification. Redirecting to login..."
        : "Account created successfully. Redirecting to login...", "success");
      window.setTimeout(() => window.location.replace("/login.html?registered=1"), 900);
    } catch (error) {
      showMessage(explainError(error));
      if (createdUser) {
        console.error("Firebase Authentication account exists but registration did not finish. The account UID is:", createdUser.uid);
        try { await signOut(auth); } catch (signOutError) { console.error("Could not sign out after incomplete registration:", signOutError); }
        showMessage(`${explainError(error)} If this email now says it is already registered, contact support with the email address so the incomplete profile can be recovered.`);
      }
    } finally {
      setLoading(false);
    }
  });
}
