import {
  db,
  env,
  handler,
  HttpError,
  json,
  safeEqual,
} from "../_shared/util.ts";
import { getFirebaseAdminAccessToken } from "../_shared/firebase_admin.ts";

const GRACE_PERIOD_MS = 72 * 60 * 60 * 1000;
const MAX_RESULTS = 1000;

type FirebaseAccount = {
  localId?: string;
  email?: string;
  createdAt?: string | number;
  lastLoginAt?: string | number;
};

function timestamp(value: string | number | undefined): number | null {
  if (value === undefined || value === "") return null;
  const parsed = typeof value === "number" || /^\d+$/.test(String(value))
    ? Number(value)
    : Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

async function listAccounts(projectId: string, accessToken: string) {
  const accounts: FirebaseAccount[] = [];
  let nextPageToken = "";
  do {
    const url = new URL(
      `https://identitytoolkit.googleapis.com/v1/projects/${
        encodeURIComponent(projectId)
      }/accounts:batchGet`,
    );
    url.searchParams.set("maxResults", String(MAX_RESULTS));
    if (nextPageToken) url.searchParams.set("nextPageToken", nextPageToken);

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      throw new HttpError(
        502,
        "Could not reach Firebase to inspect incomplete accounts.",
      );
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new HttpError(
        502,
        `Firebase could not list accounts for incomplete-signup cleanup (${response.status}).`,
      );
    }
    accounts.push(...(Array.isArray(result?.users) ? result.users : []));
    nextPageToken = typeof result?.nextPageToken === "string"
      ? result.nextPageToken
      : "";
  } while (nextPageToken);
  return accounts;
}

async function deleteAccounts(
  projectId: string,
  accessToken: string,
  localIds: string[],
) {
  for (let offset = 0; offset < localIds.length; offset += 1000) {
    const batch = localIds.slice(offset, offset + 1000);
    let response: Response;
    try {
      response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${
          encodeURIComponent(projectId)
        }/accounts:batchDelete`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ localIds: batch, force: true }),
        },
      );
    } catch {
      throw new HttpError(
        502,
        "Could not reach Firebase to delete incomplete accounts.",
      );
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new HttpError(
        502,
        `Firebase could not delete abandoned accounts (${response.status}).`,
      );
    }
    const failures = Array.isArray(result?.errors)
      ? result.errors.filter((entry: { message?: string }) =>
        entry?.message !== "USER_NOT_FOUND"
      )
      : [];
    if (failures.length) {
      throw new HttpError(
        502,
        `Firebase could not confirm deletion of ${failures.length} abandoned account(s).`,
      );
    }
  }
}

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") {
    throw new HttpError(405, "Use POST to clean up incomplete signups.");
  }
  const expectedSecret = env("PAYMENT_REMINDER_CRON_SECRET");
  if (!expectedSecret) {
    throw new HttpError(
      503,
      "Incomplete-signup cleanup scheduling is not configured.",
    );
  }
  const suppliedSecret = (req.headers.get("authorization") || "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (!safeEqual(suppliedSecret, expectedSecret)) {
    throw new HttpError(401, "Unauthorized.");
  }

  const { projectId, accessToken } = await getFirebaseAdminAccessToken();
  const allAccounts = await listAccounts(projectId, accessToken);
  const cutoff = Date.now() - GRACE_PERIOD_MS;
  const protectedEmail = env("SUPER_ADMIN_EMAIL").toLowerCase();
  if (!protectedEmail) {
    throw new HttpError(503, "The configured Super Admin email is missing.");
  }
  const candidates = allAccounts.filter((account) => {
    const createdAt = timestamp(account.createdAt);
    const lastLoginAt = timestamp(account.lastLoginAt);
    return Boolean(account.localId) &&
      account.email?.toLowerCase() !== protectedEmail &&
      createdAt !== null &&
      createdAt <= cutoff &&
      (account.lastLoginAt === undefined || account.lastLoginAt === "" ||
        lastLoginAt !== null) &&
      (lastLoginAt === null || lastLoginAt <= cutoff);
  });

  let deleted = 0;
  const batches = [];
  for (let offset = 0; offset < candidates.length; offset += 1000) {
    batches.push(candidates.slice(offset, offset + 1000));
  }
  for (const batch of batches) {
    const localIds = batch.map((account) => account.localId as string);
    const { data: existingProfiles, error: profileError } = await db
      .from("profiles")
      .select("id")
      .in("id", localIds);
    if (profileError) {
      throw new HttpError(
        500,
        `Could not verify incomplete-signup eligibility: ${profileError.message}`,
      );
    }

    const onboardedIds = new Set(
      (existingProfiles || []).map((profile) => profile.id),
    );
    const toDelete = batch
      .filter((account) => !onboardedIds.has(account.localId as string))
      .map((account) => account.localId as string);
    if (!toDelete.length) continue;

    await deleteAccounts(projectId, accessToken, toDelete);
    deleted += toDelete.length;
  }

  return json({ scanned: allAccounts.length, deleted, grace_period_hours: 72 });
}));
