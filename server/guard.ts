// Who may call this server. Listening on loopback does not keep a web page out:
// evil.com can point its own name at 127.0.0.1 and be treated as same-origin.
// What gives it away is the Host and Origin it has to send, so both must name
// this machine. That holds in Docker too, where the server listens on every
// interface but is only published on the host's loopback.
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;

export function isLocalRequest(host: string | undefined, origin: string | undefined): boolean {
  if (!LOCAL.test((host || '').replace(/:\d+$/, ''))) return false;
  if (origin === undefined) return true; // not a browser page: an agent, curl
  try {
    return LOCAL.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}
