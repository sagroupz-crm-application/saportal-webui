const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const NUMBER = "23456789";
const SPECIAL = "!@#$%&*?";

function randomIndex(max: number): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] % max;
}
function pick(chars: string) { return chars[randomIndex(chars.length)]; }

export function generateSecurePassword(length = 18): string {
  const size = Math.max(12, Math.min(128, length));
  const all = UPPER + LOWER + NUMBER + SPECIAL;
  const chars = [pick(UPPER), pick(LOWER), pick(NUMBER), pick(SPECIAL)];
  while (chars.length < size) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function passwordStrength(password: string): { score: number; label: string; hint: string } {
  if (!password) return { score: 0, label: "Auto-generate if blank", hint: "Leave blank to receive a one-time temporary password." };
  let score = 0;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
  const label = ["Very weak", "Weak", "Fair", "Good", "Strong"][score];
  const hint = password.length < 12 ? "Use at least 12 characters; 16 or more is recommended." : "Use a unique password that is not shared with another system.";
  return { score, label, hint };
}
