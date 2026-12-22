export function unsupportedActionPromise(body: string): boolean {
  return /\b(will|shall)\b.*\b(assist|contact|call|reach|respond|help)|\b(payment|subscription|account)\b.*\b(verified|activated)|\b(i|we)(?:'ve| have)\s+(verified|activated)|प्रतिनिधि.*(?:करेंगे|करेगा)|(?:भुगतान|सदस्यता).*(?:सत्यापित|सक्रिय)|representative.*(?:karega|karenge)/i.test(
    body,
  );
}
