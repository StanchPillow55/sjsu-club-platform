// Lets node:test load the Deno Edge Functions: Node strips the types, and the
// one Deno-only import is replaced by a stand-in that returns the test's context.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'npm:@supabase/server') {
      return { url: new URL('./fake-supabase-server.mjs', import.meta.url).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
