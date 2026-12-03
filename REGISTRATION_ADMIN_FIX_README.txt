MediVault 3.0 — Registration and Admin Login Fix

Fixes included:
1. Removed a duplicate `const username` declaration in public/js/register.js. This was a JavaScript syntax error that prevented the registration script from loading, so doctor registration could not proceed.
2. Removed a duplicated username validation block.
3. Added admin-role routing in public/js/login.js to /admin.html.
4. Restored admin.html, js/admin.js, admin API routes in server/server.js, and server/scripts/create-admin.js from the matching MediVault Admin Management Upgrade.
5. Added firebase-admin dependency to server/package.json.

INSTALL:
- Back up your current MediVault_3_0 folder first.
- Extract this ZIP and use the included MediVault_3_0 folder as the project folder.
- Preserve your existing Firebase web config in public/js/firebase.js if it differs from the included one.
- Preserve your service-account JSON file; do not share it.
- In PowerShell, from the project root:
    Set-ExecutionPolicy -Scope Process Bypass -Force
    cd server
    npm install
    cd ..
    .\Start-MediVault.ps1

ADMIN:
- The login page now routes role=admin to /admin.html.
- The admin page also requires a Firebase custom claim admin=true.
- If admin was already provisioned, sign out and sign back in after confirming the claim exists.
- If needed, set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service-account JSON path and GOOGLE_CLOUD_PROJECT=medivault-bff40, then from server folder run:
    node scripts/create-admin.js admin1@gmail.com
- Restart the Node server and sign in again.

SECURITY:
- Do not make admin status selectable during public registration.
- Never expose the service-account JSON or admin credentials.
- Doctor accounts remain pending until independently verified by an administrator.

VALIDATION:
- JavaScript syntax checked for register.js, login.js and admin.js.
- Node server.js syntax checked.
- This package has not been tested against your live Firebase project; check browser Console and server logs if any Firestore permission or credential error remains.
