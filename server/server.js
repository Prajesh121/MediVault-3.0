import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const app = express();
const PORT = Number(process.env.PORT || 5050);
const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const publicDirectory = path.resolve(currentDirectory, "../public");

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use(express.static(publicDirectory));

function adminServices() {
  const firebaseApp = getApps()[0] || initializeApp({ credential: applicationDefault() });
  return { auth: getAuth(firebaseApp), db: getFirestore(firebaseApp) };
}

async function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer (.+)$/i);
  if (!match) return res.status(401).json({ error: "Sign in with an administrator account." });
  try {
    const services = adminServices();
    const decoded = await services.auth.verifyIdToken(match[1], true);
    if (decoded.admin !== true) return res.status(403).json({ error: "Administrator access is required." });
    req.adminUid = decoded.uid;
    req.adminEmail = decoded.email || "";
    req.services = services;
    next();
  } catch (error) {
    console.error("Admin authentication failed:", error.message);
    return res.status(401).json({ error: "Admin authentication failed. Check server credentials and sign in again." });
  }
}


// Registration endpoints. Username checks and profile creation run through the
// trusted Admin SDK so unauthenticated visitors never need Firestore directory reads.
const usernameCheckHits = new Map();
function validUsername(value) {
  return typeof value === "string" && /^[a-z0-9_]{3,24}$/.test(value);
}
function registrationRateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (usernameCheckHits.get(ip) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 30) return res.status(429).json({ error: "Too many registration checks. Please wait a minute." });
  recent.push(now);
  usernameCheckHits.set(ip, recent);
  next();
}

app.get("/api/registration/username-available", registrationRateLimit, async (req, res) => {
  const username = String(req.query.username || "").trim().toLowerCase();
  if (!validUsername(username)) return res.status(400).json({ available: false, error: "Username must be 3–24 characters and contain only lowercase letters, numbers or underscores." });
  try {
    const { db } = adminServices();
    const [reservation, directory, legacyUsers] = await Promise.all([
      db.collection("usernameReservations").doc(username).get(),
      db.collection("publicUserDirectory").doc(username).get(),
      db.collection("users").where("username", "==", username).limit(1).get()
    ]);
    const available = !reservation.exists && !directory.exists && legacyUsers.empty;
    return res.json({ available });
  } catch (error) {
    console.error("Username availability check failed:", error);
    return res.status(503).json({ available: false, error: "Username service is temporarily unavailable. Please try again." });
  }
});

app.post("/api/registration/complete", async (req, res) => {
  const authHeader = req.headers.authorization || "";
  const tokenMatch = authHeader.match(/^Bearer (.+)$/i);
  if (!tokenMatch) return res.status(401).json({ error: "Authentication token is missing. Please retry registration." });

  const body = req.body || {};
  const username = String(body.username || "").trim().toLowerCase();
  const fullName = String(body.fullName || "").trim();
  const role = body.role;
  if (!validUsername(username)) return res.status(400).json({ error: "Invalid username." });
  if (!fullName || fullName.length > 100) return res.status(400).json({ error: "Enter a valid full name (maximum 100 characters)." });
  if (!['patient', 'doctor'].includes(role)) return res.status(400).json({ error: "Invalid account type." });

  const doctorFields = ['specialization', 'qualification', 'experience', 'clinicName', 'licenseNumber', 'professionalBio'];
  const doctorDetails = {};
  if (role === 'doctor') {
    for (const field of doctorFields) {
      const value = String(body[field] || '').trim();
      if (!value || value.length > 2000) return res.status(400).json({ error: `Please provide valid ${field}.` });
      doctorDetails[field] = value;
    }
  }

  try {
    const { auth, db } = adminServices();
    const decoded = await auth.verifyIdToken(tokenMatch[1]);
    if (!decoded.email) return res.status(401).json({ error: "The authenticated account has no email address." });

    const userRef = db.collection('users').doc(decoded.uid);
    const reservationRef = db.collection('usernameReservations').doc(username);
    const directoryRef = db.collection('publicUserDirectory').doc(username);
    const legacyUsers = await db.collection('users').where('username', '==', username).limit(1).get();
    if (!legacyUsers.empty && legacyUsers.docs[0].id !== decoded.uid) {
      return res.status(409).json({ code: 'USERNAME_TAKEN', error: 'That username is already taken. Choose another one.' });
    }

    await db.runTransaction(async (transaction) => {
      const [userSnap, reservationSnap, directorySnap] = await Promise.all([
        transaction.get(userRef), transaction.get(reservationRef), transaction.get(directoryRef)
      ]);
      if (userSnap.exists) {
        const existing = userSnap.data();
        if (existing.username === username && existing.role === role) return;
        throw Object.assign(new Error('A profile already exists for this account. Contact support if registration was interrupted.'), { status: 409, code: 'PROFILE_EXISTS' });
      }
      if ((reservationSnap.exists && reservationSnap.data().uid !== decoded.uid) || directorySnap.exists) {
        throw Object.assign(new Error('That username is already taken. Choose another one.'), { status: 409, code: 'USERNAME_TAKEN' });
      }
      const profile = {
        uid: decoded.uid,
        fullName,
        username,
        email: decoded.email,
        role,
        verificationStatus: role === 'doctor' ? 'pending' : 'not_required',
        createdAt: FieldValue.serverTimestamp(),
        ...(role === 'doctor' ? doctorDetails : {})
      };
      transaction.create(userRef, profile);
      transaction.create(reservationRef, {
        username, uid: decoded.uid, role,
        createdAt: FieldValue.serverTimestamp()
      });
    });
    return res.json({ success: true, uid: decoded.uid, role, verificationStatus: role === 'doctor' ? 'pending' : 'not_required' });
  } catch (error) {
    if (error.code === 'USERNAME_TAKEN' || error.code === 'PROFILE_EXISTS') {
      return res.status(error.status || 409).json({ code: error.code, error: error.message });
    }
    console.error("Registration profile creation failed:", error);
    return res.status(500).json({ error: "Your Firebase account was created, but the MediVault profile could not be saved. Please contact support and provide your registration email." });
  }
});


// Authenticated patient/doctor directory, consultation list and messaging APIs.
// These routes use the Admin SDK, so every authorization check is performed here.
async function requireSignedInUser(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer (.+)$/i);
  if (!match) return res.status(401).json({ error: "Please sign in again." });
  try {
    const { auth, db } = adminServices();
    const decoded = await auth.verifyIdToken(match[1], true);
    const profileSnap = await db.collection("users").doc(decoded.uid).get();
    if (!profileSnap.exists) return res.status(403).json({ error: "Your MediVault profile was not found." });
    const profile = profileSnap.data();
    if (!['patient', 'doctor'].includes(profile.role)) return res.status(403).json({ error: "This account cannot use patient/doctor features." });
    if (profile.role === 'doctor' && profile.verificationStatus !== 'verified') return res.status(403).json({ error: "Your doctor account must be verified first." });
    req.user = { uid: decoded.uid, email: decoded.email || profile.email || '', role: profile.role, profile };
    req.authTime = Number(decoded.auth_time || 0);
    req.services = { auth, db };
    next();
  } catch (error) {
    console.error("User authentication failed:", error.message);
    return res.status(401).json({ error: "Authentication failed. Sign in again." });
  }
}

function normalizeIdentifier(value) { return String(value || '').trim().replace(/^@/, '').toLowerCase(); }
async function findAccountByIdentifier(db, identifier) {
  const value = normalizeIdentifier(identifier);
  if (!value || value.length > 254) return null;
  let snap = await db.collection('users').where('username', '==', value).limit(2).get();
  if (snap.empty && value.includes('@')) snap = await db.collection('users').where('email', '==', value).limit(2).get();
  if (snap.size !== 1) return null;
  return { uid: snap.docs[0].id, ...snap.docs[0].data() };
}
async function hasActiveDoctorAccess(db, doctorId, patientId) {
  const snap = await db.collection('doctorPatientAccess').doc(`${doctorId}_${patientId}`).get();
  return snap.exists && snap.data().doctorId === doctorId && snap.data().patientId === patientId && snap.data().active === true;
}
async function hasActiveDoctorRelationship(db, doctorId, patientId) {
  const relationshipRef = db.collection('doctorPatientRelationships').doc(`${doctorId}_${patientId}`);
  const snap = await relationshipRef.get();
  if (snap.exists) {
    const d = snap.data();
    if (d.doctorId === doctorId && d.patientId === patientId && d.active === true) return true;
    // An explicit revocation must never be silently undone by an old appointment.
    return false;
  }

  // Repair older accepted appointments where the appointment was approved but
  // the relationship write was missed by an earlier app version.
  const appointments = await db.collection('appointments')
    .where('doctorId', '==', doctorId)
    .where('patientId', '==', patientId)
    .limit(50).get();
  const accepted = appointments.docs
    .map(d => ({ id: d.id, data: d.data() }))
    .filter(x => ['approved', 'accepted', 'completed'].includes(String(x.data.status || '').toLowerCase()))
    .sort((a, b) => String(b.data.updatedAt || b.data.createdAt || '').localeCompare(String(a.data.updatedAt || a.data.createdAt || '')))[0];

  if (accepted) {
    const completed = String(accepted.data.status || '').toLowerCase() === 'completed';
    await relationshipRef.create({
      doctorId, patientId, active: true,
      relationshipStatus: completed ? 'consulted' : 'upcoming',
      sourceAppointmentId: accepted.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      ...(completed ? { completedAt: FieldValue.serverTimestamp() } : { acceptedAt: FieldValue.serverTimestamp() })
    }).catch(async error => {
      // A concurrent request may have created it; re-read rather than failing.
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
    });
    const repaired = await relationshipRef.get();
    const d = repaired.data() || {};
    if (d.doctorId === doctorId && d.patientId === patientId && d.active === true) return true;
  }

  // Backward compatibility for existing admin-created grants.
  return hasActiveDoctorAccess(db, doctorId, patientId);
}
function safeUserLabel(profile, uid) {
  return { uid, fullName: String(profile.fullName || 'MediVault user'), username: String(profile.username || ''), email: String(profile.email || ''), role: profile.role, specialization: String(profile.specialization || '') };
}

// Exact username/email lookup only. Patients can find verified doctors; doctors
// can find only patients for whom their account has active authorization.
app.get('/api/people/lookup', requireSignedInUser, async (req, res) => {
  const identifier = normalizeIdentifier(req.query.q);
  if (!identifier) return res.status(400).json({ error: 'Enter a username or email address.' });
  try {
    const { db } = req.services;
    const target = await findAccountByIdentifier(db, identifier);
    if (!target) return res.status(404).json({ error: 'No matching account was found.' });
    if (target.uid === req.user.uid) return res.status(400).json({ error: 'You cannot start a conversation with yourself.' });
    if (req.user.role === 'patient') {
      if (target.role !== 'doctor' || target.verificationStatus !== 'verified') return res.status(404).json({ error: 'No verified doctor was found for that username or email.' });
      if (!await hasActiveDoctorRelationship(db, target.uid, req.user.uid)) return res.status(403).json({ error: 'You can message this doctor after they accept an appointment with you.' });
    } else {
      if (target.role !== 'patient') return res.status(404).json({ error: 'No patient account was found for that username or email.' });
      if (!await hasActiveDoctorRelationship(db, req.user.uid, target.uid)) return res.status(403).json({ error: 'You can message this patient after you accept their appointment.' });
    }
    return res.json({ user: safeUserLabel(target, target.uid) });
  } catch (error) {
    console.error('People lookup failed:', error);
    return res.status(500).json({ error: 'Could not search accounts right now.' });
  }
});


// Patient-controlled medical-record consent. Appointment acceptance enables
// messaging, but never grants clinical-record access without explicit consent.
app.get('/api/patient/record-access', requireSignedInUser, async (req, res) => {
  if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patient access is required.' });
  try {
    const { db } = req.services;
    const [appointmentSnap, grants] = await Promise.all([
      db.collection('appointments').where('patientId', '==', req.user.uid).limit(500).get(),
      db.collection('doctorPatientAccess').where('patientId', '==', req.user.uid).get()
    ]);
    // Backfill only missing relationship documents. Never overwrite an existing
    // inactive relationship because that may represent an explicit revocation.
    const relationshipsBefore = await db.collection('doctorPatientRelationships').where('patientId', '==', req.user.uid).get();
    const knownDoctorIds = new Set(relationshipsBefore.docs.map(d => d.data().doctorId));
    const batch = db.batch();
    let writes = 0;
    for (const appointmentDoc of appointmentSnap.docs) {
      const appointment = appointmentDoc.data();
      const status = String(appointment.status || '').toLowerCase();
      if (!appointment.doctorId || knownDoctorIds.has(appointment.doctorId) || !['approved', 'accepted', 'completed'].includes(status)) continue;
      const relationshipRef = db.collection('doctorPatientRelationships').doc(`${appointment.doctorId}_${req.user.uid}`);
      batch.create(relationshipRef, {
        doctorId: appointment.doctorId, patientId: req.user.uid, active: true,
        relationshipStatus: status === 'completed' ? 'consulted' : 'upcoming',
        sourceAppointmentId: appointmentDoc.id, createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      knownDoctorIds.add(appointment.doctorId);
      writes++;
      if (writes >= 450) break;
    }
    if (writes) await batch.commit();
    const relationships = writes ? await db.collection('doctorPatientRelationships').where('patientId', '==', req.user.uid).get() : relationshipsBefore;
    const grantMap = new Map(grants.docs.map(d => [d.data().doctorId, d.data()]));
    const doctors = await Promise.all(relationships.docs.filter(d => d.data().active === true).map(async d => {
      const relationship = d.data();
      const doctorId = relationship.doctorId;
      const profileSnap = await db.collection('users').doc(doctorId).get();
      if (!profileSnap.exists || profileSnap.data().role !== 'doctor' || profileSnap.data().verificationStatus !== 'verified') return null;
      const p = profileSnap.data();
      const grant = grantMap.get(doctorId) || {};
      return {
        doctorId,
        fullName: p.fullName || 'Doctor',
        username: p.username || '',
        email: p.email || '',
        relationshipStatus: relationship.relationshipStatus || 'upcoming',
        accessActive: grant.active === true,
        grantedAt: grant.grantedAt || null
      };
    }));
    res.json({ doctors: doctors.filter(Boolean).sort((a,b) => a.fullName.localeCompare(b.fullName)) });
  } catch (error) {
    console.error('Patient record-consent list failed:', error);
    res.status(500).json({ error: 'Could not load your doctor access settings.' });
  }
});

app.post('/api/patient/record-access/:doctorId', requireSignedInUser, async (req, res) => {
  if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patient access is required.' });
  const doctorId = String(req.params.doctorId || '').trim();
  if (!doctorId || doctorId.length > 128 || doctorId === req.user.uid) return res.status(400).json({ error: 'Invalid doctor account.' });
  try {
    const { db } = req.services;
    const relationshipRef = db.collection('doctorPatientRelationships').doc(`${doctorId}_${req.user.uid}`);
    const doctorRef = db.collection('users').doc(doctorId);
    const accessRef = db.collection('doctorPatientAccess').doc(`${doctorId}_${req.user.uid}`);
    await db.runTransaction(async tx => {
      const [relationshipSnap, doctorSnap] = await Promise.all([tx.get(relationshipRef), tx.get(doctorRef)]);
      if (!relationshipSnap.exists || relationshipSnap.data().active !== true || relationshipSnap.data().doctorId !== doctorId || relationshipSnap.data().patientId !== req.user.uid) {
        throw Object.assign(new Error('This doctor does not have an accepted appointment relationship with you.'), { status: 403 });
      }
      if (!doctorSnap.exists || doctorSnap.data().role !== 'doctor' || doctorSnap.data().verificationStatus !== 'verified') {
        throw Object.assign(new Error('This doctor account is not verified.'), { status: 403 });
      }
      tx.set(accessRef, {
        doctorId, patientId: req.user.uid, active: true,
        grantedBy: req.user.uid,
        consentVersion: 'medical-record-access-v1',
        grantedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    });
    res.json({ success: true, doctorId, accessActive: true });
  } catch (error) {
    console.error('Patient medical-record consent grant failed:', error);
    res.status(error.status || 500).json({ error: error.message || 'Could not grant medical-record access.' });
  }
});

app.delete('/api/patient/record-access/:doctorId', requireSignedInUser, async (req, res) => {
  if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patient access is required.' });
  const doctorId = String(req.params.doctorId || '').trim();
  if (!doctorId || doctorId.length > 128 || doctorId === req.user.uid) return res.status(400).json({ error: 'Invalid doctor account.' });
  try {
    const { db } = req.services;
    const accessRef = db.collection('doctorPatientAccess').doc(`${doctorId}_${req.user.uid}`);
    const snap = await accessRef.get();
    if (!snap.exists || snap.data().patientId !== req.user.uid || snap.data().doctorId !== doctorId) {
      return res.status(404).json({ error: 'No active record-access grant was found.' });
    }
    await accessRef.set({
      active: false,
      revokedBy: req.user.uid,
      revokedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    res.json({ success: true, doctorId, accessActive: false });
  } catch (error) {
    console.error('Patient medical-record consent revoke failed:', error);
    res.status(500).json({ error: 'Could not revoke medical-record access.' });
  }
});


// Patients who completed an appointment or have an active clinical access grant.
// Appointment history alone never grants access to the medical record.
app.get('/api/doctor/patients', requireSignedInUser, async (req, res) => {
  if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Verified doctor access is required.' });
  try {
    const { db } = req.services;
    const [accessSnap, relationshipSnap, appointmentSnap] = await Promise.all([
      db.collection('doctorPatientAccess').where('doctorId', '==', req.user.uid).get(),
      db.collection('doctorPatientRelationships').where('doctorId', '==', req.user.uid).get(),
      db.collection('appointments').where('doctorId', '==', req.user.uid).limit(500).get()
    ]);
    // Backfill relationships for appointments that were accepted before this
    // automatic workflow was installed. Only the assigned verified doctor can
    // trigger this for their own accepted/completed appointments.
    const backfill = db.batch();
    let backfillCount = 0;
    for (const d of appointmentSnap.docs) {
      const a = d.data();
      const status = String(a.status || '').toLowerCase();
      if (!a.patientId || !['approved','accepted','completed'].includes(status)) continue;
      const relRef = db.collection('doctorPatientRelationships').doc(`${req.user.uid}_${a.patientId}`);
      backfill.set(relRef, {
        doctorId: req.user.uid, patientId: a.patientId, active: true,
        relationshipStatus: status === 'completed' ? 'consulted' : 'upcoming',
        sourceAppointmentId: d.id, updatedAt: FieldValue.serverTimestamp(),
        ...(status === 'completed' ? { completedAt: FieldValue.serverTimestamp() } : { acceptedAt: FieldValue.serverTimestamp() })
      }, { merge: true });
      backfillCount++;
      if (backfillCount >= 450) break;
    }
    if (backfillCount) await backfill.commit();

    const map = new Map();
    for (const d of accessSnap.docs) {
      const a = d.data(); if (a.patientId) map.set(a.patientId, { accessActive: a.active === true, relationshipActive: false, relationshipStatus: '', consulted: false, lastAppointment: '' });
    }
    for (const d of relationshipSnap.docs) {
      const a = d.data(); if (a.active === true && a.patientId) map.set(a.patientId, { ...(map.get(a.patientId) || {}), accessActive: (map.get(a.patientId)?.accessActive === true), relationshipActive: true, relationshipStatus: a.relationshipStatus || 'upcoming', consulted: a.relationshipStatus === 'consulted', lastAppointment: map.get(a.patientId)?.lastAppointment || '' });
    }
    for (const d of appointmentSnap.docs) {
      const a = d.data(); if (!a.patientId) continue;
      const item = map.get(a.patientId) || { accessActive: false, relationshipActive: false, relationshipStatus: '', consulted: false, lastAppointment: '' };
      const status = String(a.status || '').toLowerCase();
      if (status === 'completed') item.consulted = true;
      if (status === 'approved' || status === 'accepted' || status === 'completed') item.relationshipActive = true;
      const date = String(a.appointmentDate || ''); if (date > item.lastAppointment) item.lastAppointment = date;
      map.set(a.patientId, item);
    }
    const patients = await Promise.all([...map.entries()].map(async ([patientId, flags]) => {
      const snap = await db.collection('users').doc(patientId).get();
      if (!snap.exists || snap.data().role !== 'patient') return null;
      const p = snap.data();
      return { uid: patientId, fullName: p.fullName || 'Patient', username: p.username || '', email: p.email || '', accessActive: flags.accessActive === true, relationshipActive: flags.relationshipActive === true, relationshipStatus: flags.consulted ? 'consulted' : (flags.relationshipActive ? 'upcoming' : ''), consulted: flags.consulted === true, lastAppointment: flags.lastAppointment || '' };
    }));
    res.json({ patients: patients.filter(Boolean).sort((a,b) => a.fullName.localeCompare(b.fullName)) });
  } catch (error) {
    console.error('Doctor patient list failed:', error);
    res.status(500).json({ error: 'Could not load your patients.' });
  }
});

// Appointment status changes are performed by the trusted server. Accepting an
// appointment atomically establishes the doctor-patient relationship; completion
// updates its clinical status. Medical-record access remains a separate consent.
app.post('/api/appointments/:appointmentId/status', requireSignedInUser, async (req, res) => {
  if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Verified doctor access is required.' });
  const appointmentId = String(req.params.appointmentId || '').trim();
  const nextStatus = String(req.body?.status || '').trim();
  if (!appointmentId || appointmentId.length > 180 || !['Approved','Rejected','Completed'].includes(nextStatus)) return res.status(400).json({ error: 'Invalid appointment status request.' });
  try {
    const { db } = req.services;
    const appointmentRef = db.collection('appointments').doc(appointmentId);
    let patientId = '';
    await db.runTransaction(async tx => {
      const appointmentSnap = await tx.get(appointmentRef);
      if (!appointmentSnap.exists) throw Object.assign(new Error('Appointment not found.'), { status: 404 });
      const appointment = appointmentSnap.data();
      if (appointment.doctorId !== req.user.uid) throw Object.assign(new Error('You cannot update another doctor’s appointment.'), { status: 403 });
      if (!appointment.patientId) throw Object.assign(new Error('Appointment has no patient account linked.'), { status: 400 });
      const current = String(appointment.status || 'Pending').toLowerCase();
      if (['completed','rejected','cancelled','canceled'].includes(current)) throw Object.assign(new Error('This appointment is already closed.'), { status: 409 });
      if (nextStatus === 'Completed' && !['approved','accepted'].includes(current)) throw Object.assign(new Error('Only an accepted appointment can be marked completed.'), { status: 409 });
      patientId = appointment.patientId;
      const patientRef = db.collection('users').doc(patientId);
      const patientSnap = await tx.get(patientRef);
      if (!patientSnap.exists || patientSnap.data().role !== 'patient') throw Object.assign(new Error('The linked patient account could not be verified.'), { status: 400 });
      tx.update(appointmentRef, { status: nextStatus, updatedAt: FieldValue.serverTimestamp() });
      const relationshipRef = db.collection('doctorPatientRelationships').doc(`${req.user.uid}_${patientId}`);
      if (nextStatus === 'Approved') {
        tx.set(relationshipRef, {
          doctorId: req.user.uid, patientId, active: true, relationshipStatus: 'upcoming',
          sourceAppointmentId: appointmentId,
          createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
          acceptedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      } else if (nextStatus === 'Completed') {
        tx.set(relationshipRef, {
          doctorId: req.user.uid, patientId, active: true, relationshipStatus: 'consulted',
          sourceAppointmentId: appointmentId, updatedAt: FieldValue.serverTimestamp(),
          completedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      }
    });
    res.json({ success: true, appointmentId, patientId, status: nextStatus, relationshipActive: nextStatus !== 'Rejected' });
  } catch (error) {
    console.error('Appointment status update failed:', error);
    res.status(error.status || 500).json({ error: error.message || 'Could not update appointment.' });
  }
});

app.get('/api/messages/conversations', requireSignedInUser, async (req, res) => {
  try {
    const { db } = req.services;
    if (!['doctor', 'patient'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Messaging is available only to patients and verified doctors.' });
    }

    // Read both the current participant field and legacy sender/receiver records.
    const fields = req.user.role === 'doctor'
      ? ['doctorId', 'senderId', 'receiverId']
      : ['patientId', 'senderId', 'receiverId'];
    const snapshots = await Promise.all(fields.map(field =>
      db.collection('messages').where(field, '==', req.user.uid).limit(500).get()
    ));
    const docs = new Map();
    for (const snap of snapshots) for (const d of snap.docs) docs.set(d.id, d);

    const groups = new Map();
    for (const d of docs.values()) {
      const m = d.data() || {};
      let doctorId = String(m.doctorId || '');
      let patientId = String(m.patientId || '');

      // Recover participant IDs from sender/receiver on legacy messages.
      if (!doctorId || !patientId) {
        const senderId = String(m.senderId || '');
        const receiverId = String(m.receiverId || '');
        if (req.user.role === 'doctor') {
          doctorId = req.user.uid;
          patientId = senderId === req.user.uid ? receiverId : senderId;
        } else {
          patientId = req.user.uid;
          doctorId = senderId === req.user.uid ? receiverId : senderId;
        }
      }
      if (!doctorId || !patientId) continue;
      const otherId = req.user.role === 'doctor' ? patientId : doctorId;
      if (!otherId || otherId === req.user.uid) continue;
      const stamp = m.createdAt?.toMillis?.() || (m.createdAt ? new Date(m.createdAt).getTime() : 0) || 0;
      const conversationId = `${doctorId}_${patientId}`;
      const old = groups.get(otherId);
      if (!old || stamp >= old.lastTimestamp) {
        groups.set(otherId, { otherId, doctorId, patientId, conversationId, lastMessage: String(m.text || ''), lastTimestamp: stamp });
      }
    }

    const conversations = await Promise.all([...groups.values()].map(async item => {
      if (!await hasActiveDoctorRelationship(db, item.doctorId, item.patientId)) return null;
      const profileSnap = await db.collection('users').doc(item.otherId).get();
      if (!profileSnap.exists) return null;
      return { ...item, user: safeUserLabel(profileSnap.data(), item.otherId) };
    }));
    res.json({ conversations: conversations.filter(Boolean).sort((a, b) => b.lastTimestamp - a.lastTimestamp) });
  } catch (error) {
    console.error('Conversation list failed:', error);
    res.status(500).json({ error: 'Could not load conversations.' });
  }
});

app.get('/api/messages/:conversationId', requireSignedInUser, async (req, res) => {
  try {
    const { db } = req.services;
    const id = String(req.params.conversationId || '');
    let doctorId = '', patientId = '';
    if (req.user.role === 'doctor' && id.startsWith(`${req.user.uid}_`)) { doctorId=req.user.uid; patientId=id.slice(req.user.uid.length+1); }
    else if (req.user.role === 'patient' && id.endsWith(`_${req.user.uid}`)) { patientId=req.user.uid; doctorId=id.slice(0,-(req.user.uid.length+1)); }
    if (!doctorId || !patientId || !await hasActiveDoctorRelationship(db,doctorId,patientId)) return res.status(403).json({error:'You are not authorized for this conversation. Confirm that the appointment was accepted.'});
    // Merge current records with older schemas, so one current message cannot hide legacy history.
    const queries=[
      db.collection('messages').where('conversationId','==',id).limit(500),
      db.collection('messages').where('doctorId','==',doctorId).limit(500),
      db.collection('messages').where('patientId','==',patientId).limit(500),
      db.collection('messages').where('senderId','==',req.user.uid).limit(500),
      db.collection('messages').where('receiverId','==',req.user.uid).limit(500)
    ];
    const snapshots=await Promise.all(queries.map(q=>q.get()));
    const candidates=new Map(); for(const snap of snapshots)for(const d of snap.docs)candidates.set(d.id,d);
    const messages=[];
    for(const d of candidates.values()){
      const m=d.data()||{};let dId=String(m.doctorId||''),pId=String(m.patientId||'');
      const sender=String(m.senderId||m.senderUid||m.fromUid||''),receiver=String(m.receiverId||m.recipientId||m.receiverUid||m.toUid||'');
      if(!dId||!pId){if(sender===doctorId||receiver===doctorId){dId=doctorId;pId=sender===doctorId?receiver:sender;}else if(sender===patientId||receiver===patientId){pId=patientId;dId=sender===patientId?receiver:sender;}}
      if(dId!==doctorId||pId!==patientId)continue;
      const value=m.createdAt||m.timestamp||m.sentAt||null;const created=value?.toDate?.()||(value?new Date(value):null);
      messages.push({id:d.id,text:String(m.text||m.message||m.content||''),senderId:sender||String(m.createdBy||m.userId||''),createdAt:created&&!Number.isNaN(created.getTime())?created.toISOString():null});
    }
    messages.sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
    res.json({messages:messages.filter(m=>m.text),conversationId:id});
  } catch(error){console.error('Load messages failed:',error);res.status(500).json({error:'Could not load this conversation.'});}
});

app.post('/api/messages', requireSignedInUser, async (req, res) => {
  const recipientUid = String(req.body?.recipientUid || '').trim();
  const identifier = normalizeIdentifier(req.body?.identifier);
  const text = String(req.body?.text || '').trim();
  if (!recipientUid && !identifier) return res.status(400).json({ error: 'Choose a conversation recipient.' });
  if (!text || text.length > 4000) return res.status(400).json({ error: 'Message must contain 1–4000 characters.' });
  try {
    const { db } = req.services;
    const target = recipientUid
      ? await db.collection('users').doc(recipientUid).get().then(s => s.exists ? { uid: s.id, ...s.data() } : null)
      : await findAccountByIdentifier(db, identifier);
    if (!target || target.uid === req.user.uid) return res.status(404).json({ error: 'The recipient could not be found.' });

    const doctorId = req.user.role === 'doctor' ? req.user.uid : target.uid;
    const patientId = req.user.role === 'patient' ? req.user.uid : target.uid;
    if ((req.user.role === 'doctor' && target.role !== 'patient') ||
        (req.user.role === 'patient' && (target.role !== 'doctor' || target.verificationStatus !== 'verified'))) {
      return res.status(400).json({ error: 'Choose a valid patient or verified doctor.' });
    }
    if (!await hasActiveDoctorRelationship(db, doctorId, patientId)) {
      return res.status(403).json({ error: 'An accepted appointment is required before messaging.' });
    }

    const conversationId = `${doctorId}_${patientId}`;
    const ref = await db.collection('messages').add({
      conversationId, doctorId, patientId,
      senderId: req.user.uid, receiverId: target.uid,
      text, createdAt: FieldValue.serverTimestamp()
    });
    res.json({ success: true, messageId: ref.id, conversationId, user: safeUserLabel(target, target.uid) });
  } catch (error) {
    console.error('Send message failed:', error);
    res.status(500).json({ error: 'Message could not be sent.' });
  }
});

app.get("/api/health", (_req, res) => res.json({ status: "ok", message: "MediVault server is running" }));
app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ uid: req.adminUid, email: req.adminEmail, admin: true }));

app.get("/api/admin/doctors/pending", requireAdmin, async (req, res) => {
  try {
    const snapshot = await req.services.db.collection("users")
      .where("role", "==", "doctor")
      .where("verificationStatus", "==", "pending")
      .limit(100).get();
    const doctors = snapshot.docs.map((document) => {
      const data = document.data();
      return {
        uid: document.id, fullName: data.fullName || "", email: data.email || "",
        specialization: data.specialization || "", qualification: data.qualification || "",
        experience: data.experience || "", clinicName: data.clinicName || "",
        licenseNumber: data.licenseNumber || "", professionalBio: data.professionalBio || ""
      };
    });
    res.json({ doctors });
  } catch (error) {
    console.error("Could not load doctor applications:", error);
    res.status(500).json({ error: "Could not load doctor applications." });
  }
});

async function decideDoctor(req, res, decision) {
  const uid = String(req.params.uid || "").trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Invalid doctor UID." });
  const { db, auth } = req.services;
  const userRef = db.collection("users").doc(uid);
  const publicRef = db.collection("publicDoctorProfiles").doc(uid);
  try {
    await db.runTransaction(async (transaction) => {
      const userSnapshot = await transaction.get(userRef);
      if (!userSnapshot.exists) throw new Error("Doctor profile not found.");
      const doctor = userSnapshot.data();
      if (doctor.role !== "doctor") throw new Error("The selected account is not a doctor.");
      if (doctor.verificationStatus !== "pending") throw new Error("This application is no longer pending.");
      if (decision === "approve") {
        transaction.update(userRef, { verificationStatus: "verified", verifiedAt: FieldValue.serverTimestamp(), verifiedBy: req.adminUid });
        transaction.set(publicRef, {
          uid, fullName: String(doctor.fullName || ""), specialization: String(doctor.specialization || ""),
          role: "doctor", verificationStatus: "verified"
        });
      } else {
        transaction.update(userRef, { verificationStatus: "rejected", rejectedAt: FieldValue.serverTimestamp(), rejectedBy: req.adminUid });
        transaction.delete(publicRef);
      }
      const auditRef = db.collection("adminAuditLogs").doc();
      transaction.set(auditRef, {
        action: decision === "approve" ? "doctor_approved" : "doctor_rejected",
        targetUid: uid, actorUid: req.adminUid, actorEmail: req.adminEmail,
        createdAt: FieldValue.serverTimestamp()
      });
    });
    if (decision === "approve") {
      try { await auth.setCustomUserClaims(uid, { ...(await auth.getUser(uid)).customClaims, doctorVerified: true }); }
      catch (claimError) { console.error("Doctor custom claim update failed (Firestore verification remains authoritative):", claimError.message); }
    } else {
      try { await auth.setCustomUserClaims(uid, { ...(await auth.getUser(uid)).customClaims, doctorVerified: false }); }
      catch (claimError) { console.error("Doctor custom claim update failed:", claimError.message); }
    }
    return res.json({ success: true, uid, verificationStatus: decision === "approve" ? "verified" : "rejected" });
  } catch (error) {
    const clientErrors = ["Doctor profile not found.", "The selected account is not a doctor.", "This application is no longer pending."];
    return res.status(clientErrors.includes(error.message) ? 400 : 500).json({ error: error.message || "Could not update doctor application." });
  }
}

app.post("/api/admin/doctors/:uid/approve", requireAdmin, (req, res) => decideDoctor(req, res, "approve"));
app.post("/api/admin/doctors/:uid/reject", requireAdmin, (req, res) => decideDoctor(req, res, "reject"));



function safeDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

async function writeAdminAudit(db, action, targetUid, req, extra = {}) {
  await db.collection("adminAuditLogs").add({
    action, targetUid, actorUid: req.adminUid, actorEmail: req.adminEmail,
    createdAt: FieldValue.serverTimestamp(), ...extra
  });
}

async function setDoctorVerificationClaim(auth, uid, verified) {
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(user.customClaims || {}), doctorVerified: verified });
}

async function revokeDoctorPatientAccess(db, doctorUid, req) {
  const snapshot = await db.collection("doctorPatientAccess").where("doctorId", "==", doctorUid).get();
  // Firestore batches are limited to 500 writes.
  for (let start = 0; start < snapshot.docs.length; start += 450) {
    const batch = db.batch();
    for (const doc of snapshot.docs.slice(start, start + 450)) {
      batch.update(doc.ref, { active: false, updatedAt: FieldValue.serverTimestamp(), revokedBy: req.adminUid });
    }
    await batch.commit();
  }
  return snapshot.size;
}

app.get("/api/admin/doctors", requireAdmin, async (req, res) => {
  try {
    const snapshot = await req.services.db.collection("users").where("role", "==", "doctor").limit(300).get();
    const doctors = await Promise.all(snapshot.docs.map(async (document) => {
      const data = document.data();
      const [authUser, accessSnapshot] = await Promise.all([
        req.services.auth.getUser(document.id).catch(() => null),
        req.services.db.collection("doctorPatientAccess").where("doctorId", "==", document.id).where("active", "==", true).get()
      ]);
      return {
        uid: document.id, fullName: data.fullName || "", email: data.email || authUser?.email || "",
        specialization: data.specialization || "", verificationStatus: data.verificationStatus || "unknown",
        disabled: authUser?.disabled ?? false, activePatientCount: accessSnapshot.size
      };
    }));
    doctors.sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
    res.json({ doctors });
  } catch (error) {
    console.error("Could not load doctor management list:", error);
    res.status(500).json({ error: "Could not load doctor accounts." });
  }
});

app.post("/api/admin/doctors/:uid/suspend", requireAdmin, async (req, res) => {
  const uid = String(req.params.uid || "").trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Invalid doctor UID." });
  try {
    const { db, auth } = req.services;
    const ref = db.collection("users").doc(uid);
    const snap = await ref.get();
    if (!snap.exists || snap.data().role !== "doctor") return res.status(404).json({ error: "Doctor account not found." });
    if (uid === req.adminUid) return res.status(400).json({ error: "You cannot suspend your own administrator account." });
    await auth.updateUser(uid, { disabled: true });
    await ref.update({ verificationStatus: "suspended", suspendedAt: FieldValue.serverTimestamp(), suspendedBy: req.adminUid });
    await db.collection("publicDoctorProfiles").doc(uid).delete().catch(() => {});
    const revokedAccessCount = await revokeDoctorPatientAccess(db, uid, req);
    await setDoctorVerificationClaim(auth, uid, false).catch((error) => console.error("Could not update doctor claim:", error.message));
    await writeAdminAudit(db, "doctor_suspended", uid, req, { revokedAccessCount });
    res.json({ success: true, uid, verificationStatus: "suspended", revokedAccessCount });
  } catch (error) {
    console.error("Could not suspend doctor:", error);
    res.status(500).json({ error: "Could not suspend this doctor account. Check server logs." });
  }
});

app.post("/api/admin/doctors/:uid/restore", requireAdmin, async (req, res) => {
  const uid = String(req.params.uid || "").trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Invalid doctor UID." });
  try {
    const { db, auth } = req.services;
    const ref = db.collection("users").doc(uid);
    const snap = await ref.get();
    if (!snap.exists || snap.data().role !== "doctor") return res.status(404).json({ error: "Doctor account not found." });
    if (snap.data().verificationStatus !== "suspended") return res.status(400).json({ error: "Only suspended doctors can be restored." });
    await auth.updateUser(uid, { disabled: false });
    await ref.update({ verificationStatus: "verified", restoredAt: FieldValue.serverTimestamp(), restoredBy: req.adminUid });
    const doctor = (await ref.get()).data();
    await db.collection("publicDoctorProfiles").doc(uid).set({
      uid, fullName: String(doctor.fullName || ""), specialization: String(doctor.specialization || ""),
      role: "doctor", verificationStatus: "verified"
    });
    await setDoctorVerificationClaim(auth, uid, true).catch((error) => console.error("Could not update doctor claim:", error.message));
    await writeAdminAudit(db, "doctor_restored", uid, req, { note: "Previous patient access grants remain inactive and require fresh authorization." });
    res.json({ success: true, uid, verificationStatus: "verified", accessRestored: false });
  } catch (error) {
    console.error("Could not restore doctor:", error);
    res.status(500).json({ error: "Could not restore this doctor account. Check server logs." });
  }
});

app.delete("/api/admin/doctors/:uid", requireAdmin, async (req, res) => {
  const uid = String(req.params.uid || "").trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Invalid doctor UID." });
  if (uid === req.adminUid) return res.status(400).json({ error: "You cannot delete your own administrator account." });
  try {
    const { db, auth } = req.services;
    const ref = db.collection("users").doc(uid);
    const snap = await ref.get();
    if (!snap.exists || snap.data().role !== "doctor") return res.status(404).json({ error: "Doctor account not found." });
    const revokedAccessCount = await revokeDoctorPatientAccess(db, uid, req);
    await db.collection("publicDoctorProfiles").doc(uid).delete().catch(() => {});
    // Keep prescriptions, appointments, messages and medical records for continuity/audit;
    // remove the login and profile and retain the original doctor UID as historical attribution.
    await auth.deleteUser(uid);
    await ref.delete();
    await writeAdminAudit(db, "doctor_account_deleted", uid, req, { revokedAccessCount, clinicalHistoryRetained: true });
    res.json({ success: true, uid, revokedAccessCount, clinicalHistoryRetained: true });
  } catch (error) {
    console.error("Could not delete doctor:", error);
    res.status(500).json({ error: "Could not delete this doctor account. Check server logs." });
  }
});

app.get("/api/admin/doctors/:uid/patients", requireAdmin, async (req, res) => {
  const uid = String(req.params.uid || "").trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Invalid doctor UID." });
  try {
    const { db } = req.services;
    const doctorSnap = await db.collection("users").doc(uid).get();
    if (!doctorSnap.exists || doctorSnap.data().role !== "doctor") return res.status(404).json({ error: "Doctor profile not found." });
    const [accessSnap, prescriptionSnap, appointmentSnap] = await Promise.all([
      db.collection("doctorPatientAccess").where("doctorId", "==", uid).get(),
      db.collection("prescriptions").where("doctorId", "==", uid).limit(500).get(),
      db.collection("appointments").where("doctorId", "==", uid).limit(500).get()
    ]);
    const patientIds = new Set();
    accessSnap.docs.forEach((doc) => { const id = doc.data().patientId; if (id) patientIds.add(id); });
    prescriptionSnap.docs.forEach((doc) => { const id = doc.data().patientId; if (id) patientIds.add(id); });
    appointmentSnap.docs.forEach((doc) => { const id = doc.data().patientId; if (id) patientIds.add(id); });
    const patients = await Promise.all([...patientIds].map(async (patientId) => {
      const [patientSnap, accessDoc] = await Promise.all([
        db.collection("users").doc(patientId).get(),
        db.collection("doctorPatientAccess").doc(`${uid}_${patientId}`).get()
      ]);
      const patient = patientSnap.exists ? patientSnap.data() : {};
      const prescriptions = prescriptionSnap.docs.filter((doc) => doc.data().patientId === patientId).map((doc) => {
        const d = doc.data();
        return {
          id: doc.id, medication: d.medication || "", dosage: d.dosage || "", frequency: d.frequency || "",
          duration: d.duration || "", prescriptionDate: d.prescriptionDate || "", instructions: d.instructions || "",
          createdAt: safeDate(d.createdAt), updatedAt: safeDate(d.updatedAt)
        };
      }).sort((a, b) => String(b.prescriptionDate).localeCompare(String(a.prescriptionDate)));
      const appointments = appointmentSnap.docs.filter((doc) => doc.data().patientId === patientId).map((doc) => {
        const d = doc.data();
        return { id: doc.id, appointmentDate: d.appointmentDate || "", appointmentTime: d.appointmentTime || "", reason: d.reason || "", status: d.status || "" };
      });
      return {
        uid: patientId, fullName: patient.fullName || "Patient profile unavailable", email: patient.email || "",
        accessActive: accessDoc.exists && accessDoc.data().active === true,
        prescriptions, appointments
      };
    }));
    patients.sort((a, b) => a.fullName.localeCompare(b.fullName));
    await writeAdminAudit(db, "doctor_patient_clinical_summary_viewed", uid, req, { patientCount: patients.length, prescriptionCount: prescriptionSnap.size });
    res.json({ doctor: { uid, fullName: doctorSnap.data().fullName || "" }, patients });
  } catch (error) {
    console.error("Could not load doctor patients:", error);
    res.status(500).json({ error: "Could not load this doctor's patient and prescription summary." });
  }
});


// Secure self-service account settings. The Admin SDK verifies the Firebase ID token.
function requireRecentAccountAuth(req, res) {
  const ageSeconds = Math.floor(Date.now() / 1000) - req.authTime;
  if (ageSeconds > 300) {
    res.status(401).json({ error: "For security, sign in again before this sensitive action." });
    return false;
  }
  return true;
}

app.get("/api/account/settings", requireSignedInUser, async (req, res) => {
  try {
    const ref = req.services.db.collection("users").doc(req.user.uid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "Account profile not found." });
    const data = snap.data();
    res.json({
      accountStatus: data.accountStatus || "active",
      preferences: data.accountPreferences || {
        emailNotifications: true,
        appointmentReminders: true,
        profileDiscoverability: "authorized_only"
      }
    });
  } catch (error) {
    console.error("Account settings read failed:", error);
    res.status(500).json({ error: "Could not load account settings." });
  }
});

app.patch("/api/account/settings", requireSignedInUser, async (req, res) => {
  try {
    const allowed = ["emailNotifications", "appointmentReminders", "profileDiscoverability"];
    const input = req.body?.preferences || {};
    const updates = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(input, key)) {
        if (key === "profileDiscoverability") {
          if (!["authorized_only", "hidden"].includes(input[key])) {
            return res.status(400).json({ error: "Invalid profile visibility setting." });
          }
        } else if (typeof input[key] !== "boolean") {
          return res.status(400).json({ error: "Notification settings must be true or false." });
        }
        updates[`accountPreferences.${key}`] = input[key];
      }
    }
    if (!Object.keys(updates).length) return res.status(400).json({ error: "No valid settings were supplied." });
    updates.updatedAt = FieldValue.serverTimestamp();
    await req.services.db.collection("users").doc(req.user.uid).update(updates);
    res.json({ ok: true, message: "Privacy settings saved." });
  } catch (error) {
    console.error("Account settings update failed:", error);
    res.status(500).json({ error: "Could not save account settings." });
  }
});

app.post("/api/account/deactivate", requireSignedInUser, async (req, res) => {
  if (!requireRecentAccountAuth(req, res)) return;
  try {
    const ref = req.services.db.collection("users").doc(req.user.uid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "Account profile not found." });
    if (snap.data().role === "admin") return res.status(403).json({ error: "Administrator accounts cannot be self-deactivated." });
    await ref.update({
      accountStatus: "temporarily_deactivated",
      deactivatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    await req.services.auth.revokeRefreshTokens(req.user.uid);
    res.json({ ok: true, message: "Account temporarily deactivated. You can reactivate it at your next sign-in." });
  } catch (error) {
    console.error("Account deactivation failed:", error);
    res.status(500).json({ error: "Could not temporarily deactivate your account." });
  }
});

app.post("/api/account/reactivate", requireSignedInUser, async (req, res) => {
  if (!requireRecentAccountAuth(req, res)) return;
  try {
    const ref = req.services.db.collection("users").doc(req.user.uid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: "Account profile not found." });
    await ref.update({
      accountStatus: "active",
      reactivatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    res.json({ ok: true, message: "Your account is active again." });
  } catch (error) {
    console.error("Account reactivation failed:", error);
    res.status(500).json({ error: "Could not reactivate your account." });
  }
});

app.post("/api/account/sign-out-all", requireSignedInUser, async (req, res) => {
  if (!requireRecentAccountAuth(req, res)) return;
  try {
    await req.services.auth.revokeRefreshTokens(req.user.uid);
    res.json({ ok: true, message: "Other sessions have been signed out. Sign in again on this device." });
  } catch (error) {
    console.error("Session revocation failed:", error);
    res.status(500).json({ error: "Could not sign out other sessions." });
  }
});

app.delete("/api/account/permanent", requireSignedInUser, async (req, res) => {
  if (!requireRecentAccountAuth(req, res)) return;
  if (req.body?.confirmation !== "DELETE MY ACCOUNT") {
    return res.status(400).json({ error: 'Type "DELETE MY ACCOUNT" to confirm permanent deletion.' });
  }
  try {
    const { auth: adminAuth, db } = req.services;
    const userRef = db.collection("users").doc(req.user.uid);
    const snap = await userRef.get();
    if (!snap.exists) return res.status(404).json({ error: "Account profile not found." });
    const profile = snap.data();
    if (profile.role === "admin") return res.status(403).json({ error: "Administrator accounts cannot be permanently deleted here." });

    // Preserve clinical/audit records for applicable retention requirements. Remove
    // the login identity and user profile; do not cascade-delete official medical records.
    await db.collection("accountDeletionAudit").doc(req.user.uid).set({
      uid: req.user.uid,
      role: profile.role || "unknown",
      deletedAt: FieldValue.serverTimestamp(),
      clinicalRecordsPreserved: true,
      reason: "User-requested account deletion"
    });
    await adminAuth.deleteUser(req.user.uid);
    await userRef.delete();
    res.json({ ok: true, message: "Your sign-in account and profile have been permanently deleted. Clinical records may be retained under the applicable retention policy." });
  } catch (error) {
    console.error("Permanent account deletion failed:", error);
    res.status(500).json({ error: "Could not delete the account. Contact the administrator if this continues." });
  }
});


app.get("/", (_req, res) => res.sendFile(path.join(publicDirectory, "index.html")));
app.listen(PORT, () => {
  console.log(`MediVault running at http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
});
