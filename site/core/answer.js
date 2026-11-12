// Base64 over UTF-8: only to prevent accidental spoilers, not to hide anything.
export function encodeAnswer(answer) {
  const bytes = new TextEncoder().encode(JSON.stringify(answer));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function decodeAnswer(encoded) {
  const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
