import { beforeAll, afterAll, beforeEach, describe, it } from "vitest";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, query, where, setDoc, addDoc, serverTimestamp } from "firebase/firestore";
import { readFileSync } from "node:fs";

let testEnv;
const projectId = "medivault-bff40";

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firestore.rules", "utf8")
    }
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users", "patient1"), {
      uid: "patient1", role: "patient", verificationStatus: "not_required"
    });
    await setDoc(doc(db, "users", "doctor1"), {
      uid: "doctor1", role: "doctor", verificationStatus: "verified"
    });
    await setDoc(doc(db, "users", "doctor2"), {
      uid: "doctor2", role: "doctor", verificationStatus: "verified"
    });
    await setDoc(doc(db, "users", "pendingDoctor"), {
      uid: "pendingDoctor", role: "doctor", verificationStatus: "pending"
    });
    await setDoc(doc(db, "publicDoctorProfiles", "doctor1"), {
      uid: "doctor1", fullName: "Dr One", specialization: "Cardiology",
      role: "doctor", verificationStatus: "verified"
    });
    await setDoc(doc(db, "doctorPatientAccess", "doctor1_patient1"), {
      doctorId: "doctor1", patientId: "patient1", active: true,
      createdAt: new Date(), createdBy: "admin"
    });
    await setDoc(doc(db, "messages", "m1"), {
      conversationId: "doctor1_patient1", doctorId: "doctor1", patientId: "patient1",
      senderId: "patient1", receiverId: "doctor1", text: "Hello", createdAt: new Date()
    });
  });
});

describe("public doctor directory", () => {
  it("allows an authenticated patient to query verified public doctors", async () => {
    const db = testEnv.authenticatedContext("patient1").firestore();
    const q = query(collection(db, "publicDoctorProfiles"), where("verificationStatus", "==", "verified"));
    const result = await assertSucceeds(getDocs(q));
    if (result.size !== 1) throw new Error(`Expected one public doctor, got ${result.size}`);
  });

  it("does not allow a patient to create or modify public doctor profiles", async () => {
    const db = testEnv.authenticatedContext("patient1").firestore();
    await assertFails(setDoc(doc(db, "publicDoctorProfiles", "patient1"), {
      uid: "patient1", fullName: "Fake Doctor", specialization: "General",
      role: "doctor", verificationStatus: "verified"
    }));
  });

  it("does not expose private users collection doctor profiles to patients", async () => {
    const db = testEnv.authenticatedContext("patient1").firestore();
    await assertFails(getDocs(query(collection(db, "users"), where("role", "==", "doctor"))));
  });
});

describe("message authorization", () => {
  it("allows a patient to read their own messages", async () => {
    const db = testEnv.authenticatedContext("patient1").firestore();
    const q = query(collection(db, "messages"), where("patientId", "==", "patient1"));
    await assertSucceeds(getDocs(q));
  });

  it("allows an authorized doctor to read a patient's conversation", async () => {
    const db = testEnv.authenticatedContext("doctor1").firestore();
    const q = query(collection(db, "messages"),
      where("doctorId", "==", "doctor1"),
      where("patientId", "==", "patient1"),
      where("conversationId", "==", "doctor1_patient1"));
    await assertSucceeds(getDocs(q));
  });

  it("denies a doctor access to messages after access is revoked", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "doctorPatientAccess", "doctor1_patient1"), {
        doctorId: "doctor1", patientId: "patient1", active: false,
        createdAt: new Date(), createdBy: "admin"
      });
    });
    const db = testEnv.authenticatedContext("doctor1").firestore();
    const q = query(collection(db, "messages"),
      where("doctorId", "==", "doctor1"),
      where("patientId", "==", "patient1"),
      where("conversationId", "==", "doctor1_patient1"));
    await assertFails(getDocs(q));
  });
});
