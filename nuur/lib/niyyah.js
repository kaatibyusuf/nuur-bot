// Niyyah of the day: an optional line after each check-in that helps a member set their intention for the priority they just named.
export const NIYYAHS = [
  'Before you begin, renew your niyyah. Do it for the sake of Allah, and ask Him to accept it.',
  'Ask yourself why this matters. Let your answer be one that Allah would be pleased with.',
  'Begin with Bismillah, then give it your full attention for the first ten minutes.',
  'A small deed done sincerely is worth more than a large one done to be seen. Keep this one quiet and honest.',
  'Intend that this work will benefit someone besides you. Let that be part of your niyyah.',
  'Ask Allah for ease in it, then do your part with care.',
  'Make your niyyah for today: to do what is in front of you well, and to leave the result with Allah.',
  'Pause for a breath, say Bismillah, and start with the hardest part.',
  'Intend to be better today than yesterday in this one thing.',
  'Whatever happens with it today, your effort and your intention are what you carry forward.',
  'Remember that actions are judged by intentions. Let yours be clear before you start.',
  'Make a short du\'a for tawfiq, then begin.',
  'Ask Allah to make this work a means of good for you and for the people around you.',
  'Do it with ihsan, as though you are being watched by Him, because you are.'
];

export function niyyahLine(priority, date) {
  const [y, m, d] = date.split('-').map(Number);
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return `Niyyah for today: "${priority}"\n${NIYYAHS[((n % NIYYAHS.length) + NIYYAHS.length) % NIYYAHS.length]}`;
}

export async function niyyahCommand(chat, user, d) {
  const on = user.niyyah !== true;
  await d.db.saveUser(chat, { niyyah: on });
  return d.tg.send(chat, on
    ? 'Niyyah is on. After each check-in, I will send a short reminder to set your intention for your priority. Send /niyyah again to turn it off.'
    : 'Niyyah is off. Send /niyyah to turn it on again.');
}
