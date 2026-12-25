let next;
export const setContext = (result) => { next = result; };
export async function createSupabaseContext(_req, options) {
  return typeof next === 'function' ? next(options) : next;
}
