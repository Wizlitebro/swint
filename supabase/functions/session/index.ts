// Verifies a Firebase ID token, creates/loads the profile, and returns a short-lived Supabase JWT.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'npm:jose@5';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const projectId = Deno.env.get('FIREBASE_PROJECT_ID')!;
const IDENTITY_PHOTO_BUCKET = 'onboarding-identity';
const MAX_IDENTITY_PHOTO_BYTES = 1_500_000;
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const idToken = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
    const { payload } = await jwtVerify(idToken, jwks, { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId });
    const uid = payload.sub as string;
    const email = String(payload.email ?? '').toLowerCase();
    // An unverified email must never reach a profile, or anyone could claim the admin address.
    if (!email || payload.email_verified !== true) return json({ error: 'Verify your email first.' }, 403);

    const body = await req.json().catch(() => ({}));
    const isSuper = email === (Deno.env.get('SUPER_ADMIN_EMAIL') ?? '').toLowerCase();
    let { data: profile } = await db.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (profile && body.active_role) {
      const switchableRoles = ['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff', 'super_admin'];
      if (!switchableRoles.includes(body.active_role) || !profile.available_roles?.includes(body.active_role)) {
        return json({ error: 'That role is not available for this account.' }, 400);
      }
      const { data: updatedProfile, error: roleUpdateError } = await db.from('profiles')
        .update({ active_role: body.active_role }).eq('id', uid).select('*').single();
      if (roleUpdateError) {
        console.error('Could not update the active profile role:', roleUpdateError.message);
        return json({ error: 'Could not switch roles. Please try again.' }, 500);
      }
      profile = updatedProfile;
    }

    if (!profile && isSuper) {
      ({ data: profile } = await db.from('profiles').insert({
        id: uid, email, full_name: String(payload.name ?? 'Super Admin'), role: 'super_admin',
        primary_role: 'super_admin', active_role: 'super_admin', available_roles: ['super_admin'], approved: true,
      }).select().single());
    } else if (!profile && body.onboard) {
      const { role, title, school_id, academic_unit_id, department_id, programme_id, cohort_id, full_name, matric_number } = body.onboard;
      if (!['student', 'lecturer', 'non_academic_staff'].includes(role)) return json({ error: 'Choose student, lecturer or non-academic staff.' }, 400);
      if (body.onboard.registration_confirmed !== true) {
        return json({ error: 'Confirm that your institution and academic details are correct before completing onboarding.' }, 400);
      }
      const needsIdentityReview = ['lecturer', 'non_academic_staff'].includes(role);
      let identityPhotoBytes: Uint8Array | null = null;
      if (needsIdentityReview) {
        if (body.onboard.identity_photo_consent !== true) {
          return json({ error: 'Consent to the temporary identity photo is required.' }, 400);
        }
        const photoDataUrl = body.onboard.identity_photo_data_url;
        const photoMatch = typeof photoDataUrl === 'string' && photoDataUrl.length <= 2_000_000
          ? /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(photoDataUrl)
          : null;
        if (!photoMatch) return json({ error: 'Take a new photo with the camera before submitting.' }, 400);
        try {
          const binary = atob(photoMatch[1]);
          if (!binary.length || binary.length > MAX_IDENTITY_PHOTO_BYTES
            || binary.charCodeAt(0) !== 0xff || binary.charCodeAt(1) !== 0xd8 || binary.charCodeAt(2) !== 0xff) {
            return json({ error: 'The captured photo is invalid or too large. Retake it and try again.' }, 400);
          }
          identityPhotoBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        } catch {
          return json({ error: 'The captured photo could not be read. Retake it and try again.' }, 400);
        }
      }
      const { data: school } = await db.from('schools').select('id').eq('id', school_id).eq('active', true).maybeSingle();
      if (!school || !String(full_name ?? '').trim()) return json({ error: 'Enter your name and choose your school.' }, 400);
      const normalizedMatric = role === 'student' ? String(matric_number ?? '').trim() : null;
      if (role === 'student' && !normalizedMatric) return json({ error: 'Enter your matric number or application number.' }, 400);
      if (normalizedMatric && normalizedMatric.length > 64) return json({ error: 'Your student identifier must be 64 characters or fewer.' }, 400);
      const profileTitle = String(title ?? '').trim();
      const allowedTitles = role === 'student'
        ? ['Mr.', 'Miss']
        : ['Mr.', 'Mrs.', 'Miss', 'Dr.', 'Prof.', 'Engr.', 'Barr.'];
      if (profileTitle && !allowedTitles.includes(profileTitle)) {
        return json({ error: 'Choose a title available for your account type.' }, 400);
      }
      let selectedUnitId: string | null = null;
      let selectedDepartmentId: string | null = null;
      if (role === 'student') {
        const { data: unit } = await db.from('academic_units').select('id')
          .eq('id', academic_unit_id).eq('school_id', school_id).eq('active', true).maybeSingle();
        if (!unit) return json({ error: 'Choose a faculty or school at your selected institution.' }, 400);
        const { data: department } = await db.from('departments').select('id')
          .eq('id', department_id).eq('school_id', school_id).eq('academic_unit_id', academic_unit_id).eq('active', true).maybeSingle();
        if (!department) return json({ error: 'Choose a department under your selected faculty or school.' }, 400);
        selectedUnitId = unit.id;
        selectedDepartmentId = department.id;
      }
      let selectedProgrammeId: string | null = null;
      let selectedCohortId: string | null = null;
      if (role === 'student') {
        const { data: selectedProgramme } = await db.from('academic_programmes').select('id')
          .eq('id', programme_id).eq('department_id', department_id).eq('active', true).maybeSingle();
        if (!selectedProgramme) return json({ error: 'Choose a programme in your selected department.' }, 400);
        const { data: selectedCohort } = await db.from('academic_cohorts').select('id')
          .eq('id', cohort_id).eq('programme_id', programme_id).eq('active', true).maybeSingle();
        if (!selectedCohort) return json({ error: 'Choose a class or cohort in your selected programme.' }, 400);
        selectedProgrammeId = selectedProgramme.id;
        selectedCohortId = selectedCohort.id;
      }
      let identityPhotoPath: string | null = null;
      if (identityPhotoBytes) {
        identityPhotoPath = `${uid}/${crypto.randomUUID()}.jpg`;
        const { error: photoError } = await db.storage.from(IDENTITY_PHOTO_BUCKET).upload(
          identityPhotoPath,
          identityPhotoBytes,
          { contentType: 'image/jpeg', cacheControl: '0', upsert: false },
        );
        if (photoError) {
          console.error('Could not store the applicant identity photo:', photoError.message);
          return json({ error: 'Could not securely save your camera photo. Try again before submitting.' }, 502);
        }
      }
      const { data: createdProfile, error: profileInsertError } = await db.from('profiles').insert({
        id: uid, email, full_name: String(full_name).trim(), title: profileTitle || null, role, school_id,
        primary_role: role, active_role: role, available_roles: [role],
        academic_unit_id: selectedUnitId, department_id: selectedDepartmentId,
        programme_id: selectedProgrammeId, cohort_id: selectedCohortId,
        matric_number: normalizedMatric,
        approved: role === 'student',
        lecturer_approval_status: needsIdentityReview ? 'pending' : 'approved',
        identity_photo_path: identityPhotoPath,
        identity_photo_consent_at: identityPhotoPath ? new Date().toISOString() : null,
      }).select().single();
      if (profileInsertError) {
        if (identityPhotoPath) {
          const { error: cleanupError } = await db.storage.from(IDENTITY_PHOTO_BUCKET).remove([identityPhotoPath]);
          if (cleanupError) console.error('Could not remove an unlinked applicant photo:', cleanupError.message);
        }
        console.error('Could not create the onboarding profile:', profileInsertError.message);
        return json({ error: 'Could not create your Swint profile. Check your details and try again.' }, 409);
      }
      profile = createdProfile;
    } else if (profile && isSuper && profile.role !== 'super_admin') {
      ({ data: profile } = await db.from('profiles').update({
        role: 'super_admin',
        active_role: 'super_admin',
        available_roles: [...new Set([
          ...(Array.isArray(profile.available_roles) ? profile.available_roles : []),
          profile.role,
          profile.primary_role,
          profile.previous_role,
          profile.active_role,
          'super_admin',
        ].filter((role) => ['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff', 'super_admin'].includes(role)))],
        approved: true,
      }).eq('id', uid).select().single());
    }

    if (profile?.disabled_at) return json({ error: 'This account has been disabled. Contact Swint support for help.' }, 403);

    let institutionTheme = null;
    let institutionThemeError = '';
    if (profile?.school_id) {
      const { data: school, error: themeLoadError } = await db.from('schools')
        .select('theme_id,primary_hex,accent_hex,allow_dark_mode,short_name,name')
        .eq('id', profile.school_id)
        .maybeSingle();
      if (themeLoadError || !school) {
        institutionThemeError = themeLoadError?.message || 'The profile institution could not be found.';
        console.error('Could not load the institution theme:', institutionThemeError);
      } else {
        institutionTheme = school;
      }
    }

    let passkeyRequired = false;
    const activeRole = profile?.active_role || profile?.role;
    if (profile && ['super_admin', 'institution_admin'].includes(activeRole)) {
      if (profile.passkey_required_after && new Date(profile.passkey_required_after).getTime() <= Date.now()) {
        const { count, error: passkeyCountError } = await db.from('passkey_credentials')
          .select('credential_id', { count: 'exact', head: true })
          .eq('user_id', uid);
        if (passkeyCountError) throw passkeyCountError;
        passkeyRequired = !count;
      }
    }

    const token = await new SignJWT({ role: 'authenticated', email })
      .setProtectedHeader({ alg: 'HS256' }).setSubject(uid).setAudience('authenticated')
      .setIssuedAt().setExpirationTime('1h')
      .sign(new TextEncoder().encode(Deno.env.get('SB_JWT_SECRET')!));
    const sessionProfile = profile
      ? {
          ...profile,
          base_role: profile.primary_role || profile.role,
          role: profile.active_role || profile.role,
          passkey_required: passkeyRequired,
        }
      : null;
    return json({ token, profile: sessionProfile, institutionTheme, institutionThemeError });
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not start your session. Log in again.' }, 401);
  }
});
