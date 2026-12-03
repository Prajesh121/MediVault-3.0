import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: node scripts/create-admin.js admin@example.com");
  process.exit(1);
}

const app = getApps()[0] || initializeApp({ credential: applicationDefault() });
const auth = getAuth(app);
const db = getFirestore(app);

const user = await auth.getUserByEmail(email);
const claims = { ...(user.customClaims || {}), admin: true };
await auth.setCustomUserClaims(user.uid, claims);
await db.collection("users").doc(user.uid).set({
  uid: user.uid,
  fullName: user.displayName || email.split("@")[0],
  email,
  role: "admin",
  verificationStatus: "not_required",
  adminProvisionedAt: FieldValue.serverTimestamp()
}, { merge: true });

console.log(`Admin access granted to ${email} (${user.uid}).`);
console.log("Sign out and sign in again so Firebase issues a token containing the admin claim.");
