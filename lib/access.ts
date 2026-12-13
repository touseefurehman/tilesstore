import type { Role } from "./session";

/**
 * What a cashier may open. Everything else is for the admin only.
 * proxy.ts sends cashiers away from any other address, and server actions and API routes check the role again.
 */
const CASHIER_PATHS = [/^\/$/, /^\/pos$/, /^\/invoices$/, /^\/invoices\/\d+$/, /^\/api\/card(\/[^/]+\/[a-z]+)?$/];

export const canOpen = (role: Role, path: string) => role === "admin" || CASHIER_PATHS.some((re) => re.test(path));
