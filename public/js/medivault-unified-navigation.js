/* MediVault single-source sidebar navigation. Rebuilds one navigation region only. */
(() => {
  'use strict';
  const patientLinks = [
    ['Dashboard','/patient-dashboard.html'],['Medical Records','/patient-records.html'],
    ['Appointments','/patient-appointments.html'],['Nearby Healthcare (GIS)','/gis.html'],['AI Health Intelligence','/health-intelligence.html'],
    ['Recovery Tracker','/recovery-tracker.html'],['Prescriptions','/patient-prescriptions.html'],['Messages','/patient-messages.html'],
    ['AI Assistant','/patient-assistant.html'],['My Profile','/patient-profile.html'],['Settings','/patient-settings.html'],['Health Toolkit','/patient-tools.html']
  ];
  const doctorLinks = [
    ['Dashboard','/doctor-dashboard.html'],['Medical Records','/doctor-records.html'],
    ['My Patients','/doctor-patients.html'],['Appointments','/doctor-appointments.html'],['Nearby Healthcare (GIS)','/gis.html'],
    ['Consultation Copilot','/doctor-copilot.html'],['Prescriptions','/doctor-prescriptions.html'],['Messages','/doctor-messages.html'],
    ['AI Health Assistant','/doctor-assistant.html'],['Patient Recovery Tracker','/doctor-recovery-tracker.html'],['Profile','/doctor-profile.html'],['Settings','/doctor-settings.html']
  ];
  const path = (location.pathname.split('/').pop() || '').toLowerCase();
  const isExplicitDoctor = /^doctor-/.test(path);
  const isExplicitPatient = /^patient-/.test(path);
  const norm = s => (s || '').split(/[?#]/)[0].replace(/\\/g,'/').replace(/^\.\//,'').replace(/^\//,'').toLowerCase();

  function detectRole(sidebar) {
    if (isExplicitDoctor) return 'doctor';
    if (isExplicitPatient) return 'patient';
    const hrefs = [...sidebar.querySelectorAll('a[href]')].map(a => norm(a.getAttribute('href')));
    if (hrefs.some(h => h.startsWith('doctor-'))) return 'doctor';
    const profileText = sidebar.querySelector('.profile-mini,.mini-profile,.user-card')?.textContent?.toLowerCase() || '';
    if (/\bdoctor\b/.test(profileText)) return 'doctor';
    const labelText = sidebar.querySelector('.nav-label')?.textContent?.toLowerCase() || '';
    return labelText.includes('doctor') ? 'doctor' : 'patient';
  }

  function applyOne(sidebar) {
    if (sidebar.dataset.mvNavBuilt === '1') return;
    const role = detectRole(sidebar);
    const links = role === 'doctor' ? doctorLinks : patientLinks;
    const oldNavs = [...sidebar.querySelectorAll('nav')];
    const primary = oldNavs[0] || document.createElement('nav');
    // Remove every legacy nav so old menus cannot remain below or above the new one.
    oldNavs.forEach(nav => nav.remove());
    primary.replaceChildren();
    primary.className = 'mv-unified-nav';
    primary.setAttribute('aria-label', role === 'doctor' ? 'Doctor navigation' : 'Patient navigation');
    links.forEach(([label, href]) => {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      if (path === href.slice(1).toLowerCase()) {
        a.classList.add('active');
        a.setAttribute('aria-current','page');
      }
      primary.appendChild(a);
    });
    const label = sidebar.querySelector('.nav-label');
    if (label) {
      label.textContent = role === 'doctor' ? 'DOCTOR WORKSPACE' : 'PATIENT WORKSPACE';
      label.insertAdjacentElement('afterend', primary);
    } else {
      const brand = sidebar.querySelector('.brand,.sidebar-brand');
      if (brand) brand.insertAdjacentElement('afterend', primary); else sidebar.prepend(primary);
    }
    // Redundant workspace cards caused the second fake navigation panel seen in the sidebar.
    sidebar.querySelectorAll('.workspace-card,.workspace-selector,.sidebar-workspace-select').forEach(el => el.remove());
    sidebar.classList.add('mv-sidebar-stable');
    sidebar.dataset.mvNavBuilt = '1';
  }

  function run() { document.querySelectorAll('aside.sidebar').forEach(applyOne); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once:true });
  else run();
})();
