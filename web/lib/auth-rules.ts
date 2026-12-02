// Pure sign-in rules (no server imports), shared by routes and tests.
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

/** Safe post-login redirect: same-site paths only. */
export const safeNext = (next: unknown) => (typeof next === 'string' && /^\/(?!\/)[\w\-/?=&%.#]*$/.test(next) ? next : '/account');
