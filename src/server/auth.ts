import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nanoid } from "nanoid";

import { getDb, schema } from "../db";
import { ConfigError, getConfig } from "./env";
import type { PassVouchEnv } from "./env";

export const DEMO_PERSONAS = {
  seller: { name: "Sam Seller", email: "sam.seller@demo.passvouch.app" },
  buyer: { name: "Bea Buyer", email: "bea.buyer@demo.passvouch.app" },
} as const;

export type DemoPersona = keyof typeof DEMO_PERSONAS;

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === "string" && Object.hasOwn(DEMO_PERSONAS, value);
}

/** Only the local simulator, which holds no real funds, runs without a configured secret. */
const SIMULATOR_AUTH_SECRET = "passvouch-simulator-only-secret-do-not-deploy";

function authSecret(env: PassVouchEnv, chainId: number): string {
  if (env.BETTER_AUTH_SECRET) return env.BETTER_AUTH_SECRET;
  if (chainId === 31337) return SIMULATOR_AUTH_SECRET;
  throw new ConfigError("BETTER_AUTH_SECRET is not set");
}

function socialProviders(env: PassVouchEnv) {
  return {
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            accessType: "offline" as const,
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: "consent" as const,
          },
        }
      : {}),
    ...(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET
      ? { apple: { clientId: env.APPLE_CLIENT_ID, clientSecret: env.APPLE_CLIENT_SECRET } }
      : {}),
  };
}

function createAuth(env: PassVouchEnv) {
  const config = getConfig(env);
  return betterAuth({
    appName: "PassVouch",
    baseURL: config.publicAppUrl,
    secret: authSecret(env, config.chainId),
    database: drizzleAdapter(getDb(env.DB), {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: { enabled: config.demo && config.chainId !== 8453 },
    socialProviders: socialProviders(env),
    advanced: {
      cookiePrefix: "pv",
      database: { generateId: () => nanoid() },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const instances = new WeakMap<object, Auth>();

/** One better-auth instance per D1 binding and isolate. */
export function getAuth(env: PassVouchEnv): Auth {
  const cached = instances.get(env.DB);
  if (cached) return cached;
  const created = createAuth(env);
  instances.set(env.DB, created);
  return created;
}

async function personaPassword(env: PassVouchEnv, email: string): Promise<string> {
  const config = getConfig(env);
  const data = new TextEncoder().encode(
    `pv-demo-persona|${authSecret(env, config.chainId)}|${email}`,
  );
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Signs in a demo persona, creating its account on first use. Returns better-auth's response, which
 * carries the session cookie. Throws when demo mode is off.
 */
export async function signInDemoPersona(
  env: PassVouchEnv,
  persona: DemoPersona,
  headers: Headers,
): Promise<Response> {
  const config = getConfig(env);
  if (!config.demo || config.chainId === 8453) throw new ConfigError("Demo sign-in is disabled");
  const auth = getAuth(env);
  const { name, email } = DEMO_PERSONAS[persona];
  const password = await personaPassword(env, email);
  const existing = await getDb(env.DB).query.user.findFirst({
    where: (table, { eq }) => eq(table.email, email),
  });
  if (!existing) await auth.api.signUpEmail({ body: { name, email, password } });
  return auth.api.signInEmail({ body: { email, password }, headers, asResponse: true });
}
