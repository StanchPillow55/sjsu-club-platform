// supabase-js reports every non-2xx Edge Function response with the same generic
// message and keeps the real Response on error.context. Read our { error } body.
export async function functionErrorMessage(error) {
  try {
    const body = await error.context.clone().json();
    if (typeof body?.error === 'string' && body.error) return body.error;
  } catch {
    // Not one of our JSON errors (network failure, platform error page).
  }
  return error?.message || 'Request failed';
}
