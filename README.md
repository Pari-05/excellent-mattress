# Excellent Mattress - Business Management System

A unified **CRM + Order Management + Production Management + Inventory + Sales & Business Analytics** platform built for **Excellent Mattress** as a TypeScript monorepo with two applications sharing one Firebase Spark backend:

- **Android Admin App** (`apps/admin-mobile`) - React Native, Expo, NativeWind, React Navigation, Firebase, Expo Print/Sharing
- **Desktop App** (`apps/desktop`) - Tauri 2, React, Vite, Tailwind CSS, TanStack Table, Recharts, XLSX, Firebase (with distinct **Admin Mode** and **Worker Mode**)
- **Shared Firebase Backend** (`firebase/`) - Firestore Security Rules, Storage Rules, Composite Indexes, Cloud Functions v2
- **Shared Packages** (`packages/`) - `@mms/shared-types`, `@mms/shared-constants`, `@mms/shared-validation`

## Quick Start

1. Copy `.env.example` to `apps/desktop/.env` and `apps/admin-mobile/.env` and fill in your Firebase project keys.
2. Install workspace dependencies:
   ```bash
   npm install
   ```
3. Run typechecks and unit tests:
   ```bash
   npm run typecheck:shared
   npm run typecheck:desktop
   npm run typecheck:mobile
   npm run build:functions
   npm test
   ```
4. Deploy Firebase backend:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage,functions
   ```

## Building Applications

### Windows Desktop Installer (Tauri 2)
Prerequisites: Node.js >= 20, Rust (`rustup`), and Microsoft C++ Build Tools / WebView2.
```bash
npm --workspace=@mms/desktop run tauri build
```
Outputs NSIS / MSI installers in `apps/desktop/src-tauri/target/release/bundle/`.

### Android APK (Expo)
Prerequisites: Node.js >= 20, JDK 17, Android SDK (`ANDROID_HOME`).
```bash
cd apps/admin-mobile
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```
Or via EAS Build:
```bash
eas build --platform android --profile preview
```
