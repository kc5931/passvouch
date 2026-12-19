import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createAuthClient } from "better-auth/client";
import { useSyncExternalStore } from "react";

import { clearPrivateQueries, healthQuery, keys, meQuery } from "~/lib/queries";
import { DEMO_PERSONAS } from "~/shared/demo";

export function useDemoViewer(): boolean {
  const { data: health } = useHealth();
  const { data: me } = useMe();
  if (!me?.user) return Boolean(health?.demo && !health.social.length);
  return Object.values(DEMO_PERSONAS).some((p) => p.email === me.user?.email);
}

export type Persona = "seller" | "buyer";

export const PERSONAS: Record<
  Persona,
  { name: string; first: string; role: string; home: string }
> = {
  seller: { name: "Sam Seller", first: "Sam", role: "Demo Seller", home: "/create" },
  buyer: { name: "Bea Buyer", first: "Bea", role: "Demo Buyer", home: "/browse" },
};

let authClient: ReturnType<typeof createAuthClient> | null = null;

function auth() {
  authClient ??= createAuthClient({ baseURL: window.location.origin });
  return authClient;
}

/** A same-origin path, or home. Blocks protocol-relative and absolute redirects. */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (raw.length > 500 || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\"))
    return "/";
  return raw;
}

export function useMe() {
  return useQuery(meQuery);
}

export function useViewerId(): string | null {
  return useMe().data?.user?.id ?? null;
}

export function useHealth() {
  return useQuery(healthQuery);
}

export function useDemoMode(): boolean {
  return useHealth().data?.demo ?? false;
}

export function personaOf(name: string | undefined): Persona | null {
  if (name === PERSONAS.seller.name) return "seller";
  if (name === PERSONAS.buyer.name) return "buyer";
  return null;
}

export function useSwitchPersona() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: keys.persona,
    mutationFn: async (persona: Persona) => {
      const response = await fetch("/api/auth/demo-persona", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ persona }),
      });
      if (!response.ok) throw new Error("persona sign-in failed");
      return persona;
    },
    onSuccess: async () => {
      clearPrivateQueries(queryClient);
      await queryClient.invalidateQueries({ queryKey: keys.me });
    },
  });
}

export async function startSocialSignIn(provider: "google" | "apple", callbackURL: string) {
  const result = await auth().signIn.social({ provider, callbackURL });
  if (result.error) throw new Error("social sign-in failed");
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await auth().signOut();
      if (result.error) throw new Error("sign-out failed");
    },
    onSuccess: () => {
      clearPrivateQueries(queryClient);
      queryClient.setQueryData(keys.me, { user: null, gmailConnected: false, balanceReady: false });
    },
  });
}

function subscribeNever(): () => void {
  return () => undefined;
}

/** `false` on the server and during hydration, then `true`. Gates anything timezone or clock based. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
