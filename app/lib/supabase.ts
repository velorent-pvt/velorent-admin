import { createBrowserClient } from "@supabase/ssr";

// Login happens on the server (see supabase.server.ts), which stores the
// session in cookies. The browser client must read those cookies, or every
// request from the admin pages reaches the database as an anonymous user.
export const supabase = createBrowserClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_API_KEY,
);
