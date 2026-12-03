
import React, { useEffect, useState } from "react";
import "./DoctorProfile.css";

// Connect this component to your existing Firebase auth instance.
// The profile uses the signed-in Firebase user for name and email.
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";

export default function DoctorProfile() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  if (loading) {
    return <main className="profile-page">Loading profile...</main>;
  }

  if (!user) {
    return (
      <main className="profile-page">
        <section className="profile-card">
          <h2>Sign in required</h2>
          <p>Please sign in to view your doctor profile.</p>
        </section>
      </main>
    );
  }

  const name =
    user.displayName ||
    user.email?.split("@")[0] ||
    "Doctor";

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <main className="profile-page">
      <header className="profile-heading">
        <div>
          <div className="eyebrow">HEALTH MANAGEMENT</div>
          <h1>Profile</h1>
        </div>

        <div className="live-indicator">
          <span className="status-dot" />
          Account information
        </div>
      </header>

      <section className="profile-intro">
        <div>
          <div className="eyebrow">ACCOUNT MANAGEMENT</div>
          <h2>My Profile</h2>
          <p>Manage your professional account information.</p>
        </div>

        <div className="overview-pill">
          <span className="status-dot" />
          Account Overview
        </div>
      </section>

      <section className="profile-hero">
        <div className="profile-avatar">
          {user.photoURL ? (
            <img src={user.photoURL} alt="Doctor profile" />
          ) : (
            initials
          )}
        </div>

        <div className="hero-details">
          <div className="eyebrow">WELCOME TO MEDIVAULT</div>
          <h2>{name}</h2>
          <p>Healthcare Professional</p>

          <div className="account-pill">
            <span className="status-dot" />
            Doctor Account
          </div>
        </div>

        <div className="hero-watermark" aria-hidden="true">
          +
        </div>
      </section>

      <section className="personal-section">
        <h2>Personal Information</h2>
        <p className="section-description">
          Your registered account details.
        </p>

        <div className="information-grid">
          <InfoCard
            label="FULL NAME"
            value={name}
            symbol="P"
            color="blue"
          />

          <InfoCard
            label="EMAIL ADDRESS"
            value={user.email || "No email provided"}
            symbol="@"
            color="purple"
          />

          <InfoCard
            label="ACCOUNT ROLE"
            value="Doctor"
            symbol="✓"
            color="green"
          />

          <InfoCard
            label="AUTHENTICATION"
            value="Firebase Authentication"
            symbol="F"
            color="orange"
          />
        </div>
      </section>

      <div className="profile-disclaimer">
        Account details are read from the current Firebase sign-in session.
        Doctor permissions must also be verified by your backend.
      </div>
    </main>
  );
}

function InfoCard({ label, value, symbol, color }) {
  return (
    <article className="information-card">
      <div className={`information-icon ${color}`}>
        {symbol}
      </div>

      <div className="information-content">
        <div className="information-label">{label}</div>
        <div className="information-value">{value}</div>
      </div>
    </article>
  );
}
