# Firebase / Google Configuration Report (Stage 1)

Date: 2026-12-13. Method: full-repository search for `firebase`,
`google-services`, `com.google.gms`, `firebaseio`, OAuth client IDs, SHA-1/256
references, and Firebase initialization; inspection of Android Gradle deps and
`package.json` files. No credential values were found or are reproduced here.

## Findings

| Item | Result |
|---|---|
| `google-services.json` | **Absent** (searched entire repo). |
| Firebase Android deps (`firebase-bom`, `firebase-auth`, `play-services-auth`) | **None.** `frontend/android/app/build.gradle` dependencies are only React Android/Hermes, AppCompat, Material, and `com.wireguard.android:tunnel`. |
| Firebase JS/TS SDK (`firebase`, `@firebase/*`) | **None** in any `package.json`. |
| Firebase initialization (`FirebaseApp.initializeApp`, `getAuth`, AuthState listeners) | **None.** |
| Firestore or any Firebase service usage | **None.** |
| Google OAuth Android client ID / Web client ID | **None in repo.** |
| SHA-1 / SHA-256 fingerprint references for Google sign-in | **None.** (Release signing uses the repo's Gradle keystore properties/secrets; CI falls back to a bundled *test-only* keystore — its SHA-1 must not be registered for production Google sign-in.) |
| Android package name | `com.nexora.app` (namespace + applicationId). Any future Firebase project must register **this** package. |
| Existing Google button | Welcome-screen “Continue with Google” shows an explicit not-configured notice; it does not simulate sign-in. |

**Conclusion:** Firebase/Google sign-in is entirely unconfigured. The primary
auth system remains the existing Node/Express/MySQL/JWT stack — no duplicate
identity system exists or was introduced.

## Exactly what is missing to enable real Google sign-in

1. **Firebase project + Android app registration** for package `com.nexora.app`,
   producing `google-services.json` (place at `frontend/android/app/google-services.json`;
   never commit production secrets beyond what that file normally contains).
2. **Android OAuth client** in Google Cloud Console for `com.nexora.app` with
   the **debug** SHA-1 and the **production release** SHA-1. Prerequisite: replace
   the bundled test-only signing keystore with the real release key first —
   registering fingerprints of the public test key would be wrong and insecure.
3. **Web OAuth client ID** (audience for ID-token verification on the backend).
4. **Gradle wiring:** Google Services plugin + Firebase Authentication /
   Google Sign-In library versions pinned exactly and verified against RN 0.74.5
   (the repo pins native libraries for this reason).
5. **Backend verification endpoint** (new, deliberate): `POST /api/v1/auth/google`
   that verifies the Firebase/Google ID token (signature, issuer, audience =
   Web client ID, expiry), then either logs into the existing `vpn_users` row
   by verified email or creates one with a random unusable password hash +
   `display_name` from the token, and issues the existing session shape
   (access + rotating refresh, device binding unchanged). No second session system.
6. **Frontend flow:** native account picker → ID token → backend exchange →
   existing `setSession`. Loading/error/offline states reuse the typed API errors.
   `google-services.json` values are configuration, not server secrets; the Web
   client secret (if a server-side OAuth flow were chosen instead of ID-token
   verification) must stay in backend env only — the ID-token design above needs
   no client secret.

Until 1–5 exist, Google sign-in correctly reports “not configured in this build.”
