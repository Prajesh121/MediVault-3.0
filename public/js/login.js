
import {
  auth,
  db,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  doc,
  getDoc
} from "./firebase.js";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  const message = document.getElementById("loginMessage");
  const button = document.getElementById("loginButton");
  const forgotButton = document.getElementById("forgotPassword");
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const year = document.getElementById("year");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  if (!form || !message || !button || !emailInput || !passwordInput) {
    console.error(
      "Login setup error: check the IDs in login.html."
    );
    return;
  }

  function showMessage(text, type) {
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  // Prevent the browser from submitting a POST request to Express.
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    button.disabled = true;
    button.textContent = "Signing in...";
    showMessage("Checking your account...", "info");

    let authenticatedUser = null;

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      authenticatedUser = credential.user;

      const profileSnapshot = await getDoc(
        doc(db, "users", authenticatedUser.uid)
      );

      if (!profileSnapshot.exists()) {
        await signOut(auth);

        showMessage(
          "Your login succeeded, but your MediVault profile was not found. Contact support.",
          "error"
        );
        return;
      }

      const profile = profileSnapshot.data();

      if (profile.uid !== authenticatedUser.uid) {
        await signOut(auth);
        showMessage(
          "Your account profile could not be verified.",
          "error"
        );
        return;
      }

      if (profile.accountStatus === "temporarily_deactivated") {
        const reactivate = window.confirm(
          "This account is temporarily deactivated. Reactivate it now to continue signing in?"
        );
        if (!reactivate) {
          await signOut(auth);
          showMessage("Your account remains temporarily deactivated. Sign in and choose Reactivate when you are ready.", "info");
          return;
        }
        const idToken = await authenticatedUser.getIdToken(true);
        const response = await fetch("/api/account/reactivate", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
          body: JSON.stringify({})
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Could not reactivate your account.");
        profile.accountStatus = "active";
      }

      if (profile.role === "admin") {
        window.location.href = "/admin.html";
        return;
      }

      if (profile.role === "doctor") {
        if (profile.verificationStatus !== "verified") {
          await signOut(auth);

          showMessage(
            "Your doctor account is awaiting verification. Doctor access is not available until an administrator verifies your account.",
            "error"
          );
          return;
        }

        window.location.href = "/doctor-dashboard.html";
        return;
      }

      if (profile.role === "patient") {
        window.location.href = "/patient-dashboard.html";
        return;
      }

      await signOut(auth);
      showMessage(
        "Your account has an unrecognised role. Please contact support.",
        "error"
      );

    } catch (error) {
      console.error("MediVault login error:", error);

      // Clear the Firebase session if a later profile check fails.
      if (authenticatedUser) {
        try {
          await signOut(auth);
        } catch (signOutError) {
          console.error("Sign-out error:", signOutError);
        }
      }

      const messages = {
        "auth/invalid-credential":
          "Incorrect email or password.",
        "auth/user-not-found":
          "No account was found for this email.",
        "auth/wrong-password":
          "Incorrect email or password.",
        "auth/invalid-email":
          "Please enter a valid email address.",
        "auth/too-many-requests":
          "Too many attempts. Please wait before trying again.",
        "auth/network-request-failed":
          "Network error. Check your internet connection.",
        "permission-denied":
          "MediVault could not read your profile. Check the Firestore rules.",
        "unavailable":
          "Firestore is temporarily unavailable. Please try again."
      };

      showMessage(
        messages[error.code] ||
          `Login failed: ${error.code || error.message}`,
        "error"
      );

    } finally {
      button.disabled = false;
      button.textContent = "Log In";
    }
  });

  if (forgotButton) {
    forgotButton.addEventListener("click", async () => {
      const email = emailInput.value.trim();

      if (!email) {
        showMessage(
          "Enter your email address first, then click Forgot password.",
          "error"
        );
        emailInput.focus();
        return;
      }

      forgotButton.disabled = true;

      try {
        await sendPasswordResetEmail(auth, email);

        showMessage(
          "If an account exists for this address, a password reset email will be sent.",
          "success"
        );
      } catch (error) {
        console.error("Password reset error:", error);

        showMessage(
          error.code === "auth/invalid-email"
            ? "Please enter a valid email address."
            : "Could not send the reset email. Check your connection and Firebase settings.",
          "error"
        );
      } finally {
        forgotButton.disabled = false;
      }
    });
  }
});
