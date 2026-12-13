# Supabase Auth, Gmail SMTP, and OTP Email Template Setup

Because `SUPABASE_SECRET_KEY` is a project API key rather than a Supabase Management API personal access token, configure Gmail SMTP and the email templates once in the Supabase Dashboard UI.

## 1. Create a Gmail App Password

1. Open your Google Account → **Security** → enable **2-Step Verification** if not already active.
2. Open **App passwords** (search "App passwords" in Google Account settings).
3. Create an app password named `Supabase SMTP` and copy the 16-character password (spaces stripped).

## 2. Configure Gmail SMTP in Supabase

1. Open **Supabase Dashboard** → **Project Settings** → **Authentication** (or **Authentication → Emails → SMTP Settings**).
2. Enable **Enable Custom SMTP**.
3. Enter:
   - **Sender email:** `your-gmail-address@gmail.com`
   - **Sender name:** `OneCliq Supplier Import`
   - **Host:** `smtp.gmail.com`
   - **Port number:** `465` (SSL) or `587` (STARTTLS)
   - **Username:** `your-gmail-address@gmail.com`
   - **Password:** your 16-character Gmail App Password
   - **Minimum interval per user:** `60` seconds
4. Click **Save changes**.

## 3. Configure Email Auth Providers & OTP Templates

1. In **Supabase Dashboard → Authentication → Providers → Email**:
   - Ensure **Enable Email provider** is ON.
   - Ensure **Confirm email** is ON (required for sign-up OTP verification).
2. In **Supabase Dashboard → Authentication → Emails (Templates)**:
   - Open **Confirm signup**:
     - **Subject:** `Your OneCliq verification code: {{ .Token }}`
     - **Body (Source / HTML):** paste the contents of `supabase/templates/confirm-signup-otp.html`.
   - Open **Magic Link**:
     - **Subject:** `Your OneCliq sign-in OTP: {{ .Token }}`
     - **Body (Source / HTML):** paste the contents of `supabase/templates/magic-link-otp.html`.
   - Click **Save** on both templates.

> Note: Using `{{ .Token }}` instead of `{{ .ConfirmationURL }}` makes Supabase deliver a 6-digit numeric OTP directly in the email body for both sign-up verification and passwordless OTP sign-in.
