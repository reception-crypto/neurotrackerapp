# NeuroSol clinic backend 0.11.0

Node/Express backend for canonical disorder definitions, staff-managed patient
profiles, secure mobile enrolment, symptom submission, CSV storage, clinician
review, patient search, mobile diary history, guarded backdated check-ins,
population analytics, deletion safeguards, and PDF reports.

Patients request a profile with their full name and email address. Once staff
verify the person and choose the clinical profile, the portal can create the
patient, issue the one-time code, and email the complete enrolment pack in one
action.

## Configure and verify

```cmd
cd C:\Projects\neurotrackerapp\backend
npm ci
copy .env.example .env
npm test
npm start
```

Production must use:

- a stable random `IDENTITY_SECRET` of at least 32 characters;
- a unique `ADMIN_PASSWORD` of at least 16 characters;
- `HOST=127.0.0.1`, exposed only through the clinic HTTPS reverse proxy;
- `DATA_DIR` outside the source directory where practical;
- `LATEST_MOBILE_BUILD=8` while the Build 9 backend is predeployed, then `9`
  only after Build 9 is downloadable from both stores;
- `MIN_SUPPORTED_MOBILE_BUILD=7` throughout the Build 9 rollout;
- `ENABLE_CUSTOM_DISORDERS=true` and `ENABLE_INDEPENDENT_PROFILES=true` so the
  active Build 8 profile model remains available;
- `MAX_BACKDATE_DAYS=7` unless the clinic explicitly approves another value
  between 1 and 30.

### Automatic enrolment email

Set `ENROLMENT_EMAIL_ENABLED=true` and configure the `SMTP_*` values in `.env`.
For Google Workspace SMTP relay on the clinic server's allowlisted static IP,
use `smtp-relay.gmail.com` on port `587`, keep `SMTP_SECURE=false`, and leave
`SMTP_USER` and `SMTP_PASSWORD` blank. Set the relay's permitted sender to the
address used by `SMTP_FROM`. Set `SMTP_NAME` to the backend's public hostname
so the relay receives a valid public identity in `EHLO`. If the relay requires credentials instead, supply
both `SMTP_USER` and `SMTP_PASSWORD`; never commit those values.

When email is configured, a profile request shows **Create patient and email
enrolment pack**. The message includes Android and iPhone download links, the
private enrolment link, the manual code, expiry, and the emergency disclaimer.
The plaintext code is sent immediately and is still never persisted. If SMTP
delivery fails, the portal displays the code and the delivery error so staff
can recover without issuing a second identity.

Do not replace the existing production `IDENTITY_SECRET`: doing so invalidates
every device credential and unused enrolment code.

## Clinician portal user accounts

The environment-backed `ADMIN_USER` account is the protected system
administrator. It always has all portal functionality and cannot be edited or
deleted through the portal.

Sign in as that account and open `/admin/users` to create additional users.
Passwords must contain at least 12 characters and are stored as salted scrypt
hashes in `DATA_DIR\portal_users.json`; plaintext passwords are never written
to disk. Each account can be independently granted patient review, population
analytics, enrolments, disorder/symptom management, identity recovery, patient
deletion, and CSV export. The server checks permissions on every protected GET
and POST route as well as hiding unavailable navigation links.

The page includes a dedicated **Create Dr Pascoe** preset. The administrator
chooses the initial password; the preset grants only patient review, population
analytics, enrolments, and disorder/symptom management. It does not grant
identity recovery, patient deletion, CSV export, or user administration.

## Create and maintain a patient

Production keeps `ENABLE_INDEPENDENT_PROFILES=true`, so the independent Build 8
editor remains active during Build 9. The legacy nested editor is retained only
for compatibility if that feature gate is deliberately disabled in a
non-production recovery environment.

1. Give the patient the clinic QR code for
   `https://tracker.melindapascoeneurology.com/download`.
2. The patient downloads the app and enters their full name and email address. The portal shows
   the request count beside **Enrolments** and lists it under **Profile requests**.
3. Verify the person against the clinic record, then choose **Create profile**.
   The supplied name is pre-filled but remains editable. A request alone never
   creates a PatientId or clinical record; duplicate pending names are folded
   into one request, and irrelevant requests can be dismissed.
4. Enter the clinic display name and, where available, the optional unique BP
   Patient ID.
5. Select one or more disorders from the controlled disorder list.
6. Select between one and six symptoms independently from the controlled
   symptom list. A symptom is rated once even when several disorders are
   selected.
7. Choose **Create patient and email enrolment pack**. The backend issues the
   one-time code and sends the pack directly. **Create patient and enrolment
   code** remains available as a manual fallback.

Codes expire after seven days and work once. Only an HMAC digest is stored.
Opening the HTTPS invitation page does not redeem the code and shows no patient
name or clinical details.

Use **Edit profile** for later clinical changes. The revision increments only
when disorders or symptoms change; a BP Patient ID-only edit keeps the same
clinical revision. Converting a nested Build 7 profile to the independent model
creates a new schema-3 revision and retains every earlier revision unchanged.
The portal blocks that conversion while the patient still has an active device
that has not reported the Build 8 independent-profile capability.

## Build 8 disorder and symptom catalogue

Disorder definitions are managed at `/admin/disorders`; symptom definitions are
managed separately at `/admin/symptoms`. Schema-3 profiles can combine any
active disorders with any one to six active symptoms. There is no
symptom-to-disorder mapping in the new model. The former nested mappings remain
stored and interpreted only for Build 7 profiles and historical revisions.

Staff can also create a new symptom by typing its exact clinical name twice.
Case, whitespace, punctuation-normalised, and dash variants of existing names
are rejected. The new symptom receives an immutable, readable canonical ID
derived from its original approved name (for example, `Postural tremor`
becomes `postural-tremor`) and requires Build 8 when selected in a patient
profile. If two distinct names collapse to the same machine-safe slug, a short
uniqueness suffix is added. It immediately becomes an independent catalogue
choice; it is not nested under a disorder.

Custom symptoms and disorders are never hard-deleted. Archive them to prevent
future selection. Reactivation restores their previous stable ID and disorder
associations. Correcting a custom symptom name preserves its ID and creates a
new revision for currently assigned profiles that use it. Earlier profile
revisions and submitted display labels remain unchanged.

Custom definitions are never hard-deleted. Archive a definition to remove it
from future profile assignments while retaining historical profiles, CSV rows,
and analytics. Correcting a custom name preserves its ID and creates a new
profile revision for every currently assigned patient. The previous revision
and previous submitted labels remain auditable.

The active Migraine vocabulary includes both `Vertigo` and `Dizziness`.
`Visual aura` is retained as a historical-only canonical symptom so existing
Build 7 profile revisions and submissions remain valid, but it cannot be
selected for a new or edited profile.

The backend creates `disorder_catalog.json` with an audit log. Catalogue schema
2 adds custom symptoms and per-disorder symptom availability additively. A
schema-1 catalogue is validated and backed up before migration. Existing
custom disorders and audit events are retained. The identity and CSV migration
still preserves canonical disorder/symptom IDs and historical labels. If an
existing profile cannot be resolved, the identity migration aborts without
overwriting the source file.

The guarded Build 8 rollout is complete. Do not repeat its preactivation step
or turn either Build 8 profile gate off during Build 9 deployment.

Build 7 remains a supported production client. The mobile configuration route
advertises Build 7 as the latest compatible build to Build 7 because that app
treats `latestBuild` as a mandatory update. Build 8 clients see Build 8. This
prevents a nominal “latest” value from accidentally disabling the public Build
7 app.

A profile containing a custom disorder or custom symptom requires Build 8 and
the `X-NeuroSol-Disorders: canonical-v1` capability header. A schema-3 profile
also requires `X-NeuroSol-Profile-Model: independent-v1`. An older client
receives HTTP `426` without consuming the one-time code. Existing Build 7
patients continue normally. Do not convert an existing profile until every
active device for that patient has been observed with the required Build 8
capabilities. The profile editor enforces this. Revoke a genuinely obsolete
device rather than bypassing the safeguard.

## Build 9 patient identity search and diary

The authenticated portal header searches clinic display name, BP Patient ID,
Support ID, and internal PatientId. BP Patient ID is optional clinic metadata,
is unique without regard to case, and does not change the clinical profile
revision. It is never returned by a public or mobile API.

Build 9 adds an authenticated `/api/diary` endpoint. It derives the patient
only from the enrolled device credential, returns no other identity, and sends
at most the requested 30, 60, or 90-day window. The mobile app merges those
clinic-held entries with locally queued entries and renders wellness and
symptom line graphs.

In Patient Review, the primary metric continues to control the daily calendar.
Clinicians can also select any available wellness, average-symptom, or assigned
symptom metrics as additional trend lines on the same chart. Mixed charts use a
fixed 0–100% wellness axis on the left and a fixed 0–10 symptom axis on the
right, with a labelled colour legend for every selected line.

Patients may record today or one of the previous `MAX_BACKDATE_DAYS` calendar
days. Each Build 9 entry includes its creation timestamp, local UTC offset, and
whether the date was selected as today or backdated. The backend validates
those fields while retaining the legacy path for genuine Build 7/8 queue items
created before upgrade. Existing one-submission-per-patient-per-date and exact
submission-id idempotency protections remain unchanged.

Build 9 uses the additive capability header:

```text
X-NeuroSol-Build: 9
X-NeuroSol-Diary: patient-diary-v1
X-NeuroSol-UTC-Offset-Minutes: <current device offset from UTC>
```

The offset header lets the diary endpoint apply an exact local 30/60/90-day
window for patients in every time zone; it does not replace the timestamp and
offset validation on submitted check-ins.

Predeploy backend `0.11.0` with `LATEST_MOBILE_BUILD=8`. After Build 9 is live
on both stores, change only `LATEST_MOBILE_BUILD` to `9`. The build-specific
advertising contract continues returning latest 7 to Build 7, latest 8 to
Build 8, and latest 9 to Build 9; no older supported client is forced to
upgrade.

For a reinstall or replacement phone, use **New device code** on the existing
Support ID. Do not create a second patient identity.

## Enrolment identity collision recovery

If several codes were accidentally issued from one patient edit form, stop the
backend service and preserve the entire data directory before doing anything
else. Set `ENROLMENT_INCIDENT_LOCKDOWN=true`, restart the backend, and confirm
`/health` reports `"enrolmentIncidentLockdown":true`. The lockdown leaves the
clinician portal available but returns HTTP 503 for mobile enrolment, profile
sync, and symptom uploads.

Open `/admin/enrolments/recovery`. For each code that was actually sent to the
wrong person, enter the exact original code and correct display name. The first
successful recovery quarantines the shared identity, invalidates all original
codes attached to it, and blocks its devices while the records are separated.
For a previously used code, the server matches the redemption time to one exact
device credential. That device is bridged only to the recovered PatientId so
its pending entries reach the correct profile. Each wrongly attached code is
recovered into a distinct PatientId with its issue-time clinical profile
revision and a one-time replacement code. The server creates an identity-store
backup before every recovery.

Do not recover legitimate later codes that were issued to the same retained
patient. Once every incorrectly attached code has been separated and staff have
verified that the remaining original codes are genuine same-patient reissues,
the retained source identity may be released from quarantine. The guarded
release records `quarantineReleasedAt` and the
`disentangled-source-restored` disposition, while preserving every recovered
PatientId and device bridge. Both the retained patient’s direct device and the
recovered patient’s bridged device can then authenticate independently. The
portal labels the retained record **Restored disentangled identity**.

Do not automatically reassign existing CSV submissions from the collision
identity: the current CSV schema cannot prove which person made an old entry.
Keep those rows as incident evidence and reconcile them only with independent
clinical confirmation. Original codes invalidated during containment remain
invalid after release; issue a fresh code if a retained patient has not yet
enrolled. When all affected identities have been either recovered or verified
as the retained patient, set `ENROLMENT_INCIDENT_LOCKDOWN=false`, restart, and
confirm `/health` reports `false` before reopening mobile access.

## Mobile version policy

The backend recognises the Build 7 protocol:

```text
X-NeuroSol-Build: 7
X-NeuroSol-Profile: clinic-managed-v1
```

Build 7 submissions have no payload `schemaVersion`; absence is interpreted as
schema 1. Their disorder and symptom labels are validated against the assigned
`ProfileRevision`, mapped to canonical IDs on the server, and retained with the
same `PatientId` and `ProfileRevision`.

Build 8 schema 2 requests additionally use:

```text
X-NeuroSol-Build: 8
X-NeuroSol-Profile: clinic-managed-v1
X-NeuroSol-Disorders: canonical-v1
```

Schema 2 payloads declare `schemaVersion: 2` and use canonical disorder and
symptom IDs. Missing schema-version data always follows the Build 7/schema 1
path, including when sent by a newer client. Unknown schema versions are
rejected.

Build 8 independent profiles use:

```text
X-NeuroSol-Build: 8
X-NeuroSol-Profile: clinic-managed-v1
X-NeuroSol-Disorders: canonical-v1
X-NeuroSol-Profile-Model: independent-v1
```

Schema 3 payloads declare `schemaVersion: 3` and contain between one and six
unique `Independent` symptom records. The records carry canonical symptom IDs
and no per-row disorder. The assigned profile’s disorder IDs and display-name
snapshots are stored once per row in the additive `ProfileDisorderIds` and
`ProfileDisorders` columns for filtering and auditability.

Unsupported global requests receive HTTP `426` with `app_update_required`.
Production refuses to start if `MIN_SUPPORTED_MOBILE_BUILD` is anything other
than 7. A patient-specific profile containing a custom disorder may still
require Build 8 because Build 7 cannot represent it.

Build 7 submissions must exactly match the assigned profile revision. The
portal records the most recently observed app build and payload schema for each
active device. Review `/admin/disorders` and `/admin/enrolments` before any
future compatibility retirement; traffic observations never retire Build 7
automatically.

## Portal and runtime data

- Patient review: `/admin`
- Population analytics: `/admin/population`
- Profile and enrolment administration: `/admin/enrolments`
- Controlled disorder list: `/admin/disorders`
- Controlled symptom list: `/admin/symptoms`
- Backed-up patient deletion: `/admin/patients`
- CSV export: `/admin/export.csv`
- Health: `/health`
- Mobile configuration: `/api/mobile-config`
- Patient-scoped mobile diary: `/api/diary`

PatientId is the patient grouping, filtering, daily uniqueness, and deletion
key. The clinic-stored name is only a display label. `DisorderId` and
`SymptomId` are the canonical clinical grouping keys; `Disorder` and `Symptom`
remain human-readable snapshots for legacy rows. `ProfileRevision`,
`DisorderId`, and `SymptomId` remain present. `PayloadSchemaVersion` records
whether the accepted payload used schema 1, 2, or 3; schema-3 rows additionally
carry `ProfileDisorderIds` and `ProfileDisorders`.

The runtime directory contains `symptom_entries.csv`,
`identity_store.json`, `disorder_catalog.json`, migration backups, and deletion
backups. Protect all of them as clinical information and back up the CSV,
identity store, and disorder catalogue together. Catalogue edits are audited;
do not edit `disorder_catalog.json` by hand.

## Google Play review

Reusable reviewer access remains restricted to a synthetic identity:

```env
REVIEW_ENROLMENT_CODE=<random 12-character code>
REVIEW_PATIENT_ID_PREFIX=pt-review-google-play
REVIEW_DISPLAY_NAME=Google Play Review
```

Each clean reviewer installation receives a separate synthetic PatientId and
the fixed synthetic Migraine profile. Never use real patient information.

## Correcting accidental Event entries

In Patient Review, select the patient and use **Delete entry** in the Events table. Confirm the deletion when prompted. This requires both Patient Review and Manage Patients permissions (administrators have access). The server verifies the patient/entry pair and CSRF token before deleting. Event definitions, assignments and other entries remain intact; availability and once-per-day checks are recalculated from the remaining history. Deleted entries cannot be restored through the portal.

The mobile homepage now requires an explicit **Confirm Event** action after an Event is tapped (and after choosing an occurrence time for timed Events). Cancel or dismiss the dialog to leave the Event unrecorded. Build and distribute the updated Flutter app to enable this behaviour on phones; deploy the updated backend for portal deletion.


## Optional clinician patient-profile passwords

Existing and newly enrolled patients are unprotected by default. The protected
system administrator can set, change or remove an individual password from
Patient Review. Passwords are separate from clinician login and mobile-device
enrolment. Once protection is set, even the administrator must unlock that
patient before changing or removing the password.

- Passwords must be 8–128 characters. The server stores salted scrypt hashes in
  the configured DATA_DIR's patient_profile_passwords.json, never plaintext.
- An unlock lasts 15 minutes and is bound to the patient and clinician
  credential. Unlocking another protected patient replaces the browser cookie.
  The Lock profile now button clears the cookie.
- Five failed attempts for a patient trigger a temporary rate limit. Attempt
  counters are process-local; the persistent password hashes survive restarts.
- Locked patients remain discoverable by name and clinic identifiers, but
  clinical records, individual PDF reports and enrolment details require an
  unlock. Protected patients are excluded from bulk CSV, cohort reports and
  population analytics, even while individually unlocked.
- Mobile submission, mobile diary history and device credentials are unchanged.
  This is portal access control, not encryption of stored clinical records.
- Back up the password file with the rest of DATA_DIR and restrict its filesystem
  access. Do not delete it to recover a forgotten password. There is no portal
  bypass or automated password recovery. Reverting to a backend that predates
  this feature removes enforcement; do not roll back while relying on these
  locks without an equivalent restriction.

Run the backend test suite with `npm test` before deployment. The existing
offline deployment pack includes the password module.
