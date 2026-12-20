// Stage 19: the check-in loop in Hausa, Yoruba and Nigerian Pidgin. English text is unchanged.
// These translations are first drafts. Have a native speaker review them before announcing them.
import { days } from './util.js';

export const LANG_NAMES = { en: 'English', ha: 'Hausa', yo: 'Yorùbá', pcm: 'Pidgin' };
const nm = (n) => (n ? ', ' + n : '');
const T = {
  en: {
    go: 'Check in', set: 'Language set to English.',
    reminder: (n, p) => `Time for today's check-in${nm(n)}.\n\nToday's prompt: ${p}`,
    mood: () => 'How are you feeling today? 1 is low, 5 is great.',
    priority: () => 'What is your one priority today? Type it in one line.',
    saved: (p, s, frozen, when) => `Saved. Today's priority: ${p}\nStreak: ${days(s)}.${frozen ? '\n\nYesterday was missed, so I used your streak freeze for this month. Your streak is safe.' : ''}\n\nI will remind you ${when}.`,
    when: (t, prayer) => (prayer ? `after ${prayer} tomorrow` : `at ${t} tomorrow`),
    yd: (p) => `Did you do yesterday's priority?\n"${p}"`, ydBtn: ['Yes', 'Partly', 'No'],
    co: (n, p) => `Evening check${nm(n)}. Did you do today's priority?\n"${p}"`, coBtn: ['Done', 'Partly', 'Not today']
  },
  ha: {
    go: 'Yi rajista', set: 'An saita harshe: Hausa. Ana fassara tambayoyin yau da kullum da manyan maɓallai.',
    reminder: (n, p) => `Lokaci ya yi na rajistar yau${nm(n)}.\n\nTambayar yau: ${p}`,
    mood: () => 'Yaya kake/kike ji a yau? 1 yana nufin ba daɗi, 5 yana nufin da kyau sosai.',
    priority: () => 'Mene ne babban aikin da za ka/ki yi a yau? Rubuta shi a layi ɗaya.',
    saved: (p, s, frozen, when) => `An adana. Babban aikin yau: ${p}\nKwanaki a jere: ${s}.${frozen ? '\n\nAn rasa jiya, don haka na yi amfani da kariyar kwanakinka na wannan wata. Kwanakinka a jere suna nan.' : ''}\n\nZan tuna maka ${when}.`,
    when: (t, prayer) => (prayer ? `gobe bayan sallar ${prayer}` : `gobe da ƙarfe ${t}`),
    yd: (p) => `Ka/Ki yi babban aikin jiya?\n"${p}"`, ydBtn: ['Eh', 'Kaɗan', 'A\'a'],
    co: (n, p) => `Duba maraice${nm(n)}. Ka/Ki yi babban aikin yau?\n"${p}"`, coBtn: ['An yi', 'Kaɗan', 'Ba yau ba']
  },
  yo: {
    go: 'Ṣe àyẹ̀wò', set: 'A ti yan èdè Yorùbá. A ti túmọ̀ àwọn ìbéèrè ojoojúmọ́ àti àwọn bọ́tìnì pàtàkì.',
    reminder: (n, p) => `Àkókò ti tó fún àyẹ̀wò ojoojúmọ́ rẹ${nm(n)}.\n\nÌbéèrè òní: ${p}`,
    mood: () => 'Báwo ni ara rẹ ṣe rí lónìí? 1 túmọ̀ sí kò dára, 5 túmọ̀ sí dáadáa gan-an.',
    priority: () => 'Kí ni iṣẹ́ pàtàkì kan tí o máa ṣe lónìí? Kọ ọ́ sí ìlà kan.',
    saved: (p, s, frozen, when) => `A ti fi pamọ́. Iṣẹ́ pàtàkì òní: ${p}\nỌjọ́ tí ó tẹ̀lé ara wọn: ${s}.${frozen ? '\n\nO fò àná, nítorí náà mo lo ààbò ọjọ́ rẹ fún oṣù yìí. Ọjọ́ rẹ tí ó tẹ̀lé ara wọn wà ní àlàáfíà.' : ''}\n\nN óo rán ọ létí ${when}.`,
    when: (t, prayer) => (prayer ? `ní ọ̀la lẹ́yìn Ṣàláàtì ${prayer}` : `ní ọ̀la ní aago ${t}`),
    yd: (p) => `Ṣé o ṣe iṣẹ́ pàtàkì àná?\n"${p}"`, ydBtn: ['Bẹ́ẹ̀ ni', 'Díẹ̀', 'Rárá'],
    co: (n, p) => `Àyẹ̀wò alẹ́${nm(n)}. Ṣé o ṣe iṣẹ́ pàtàkì òní?\n"${p}"`, coBtn: ['Mo ti ṣe', 'Díẹ̀', 'Kò ṣeé lónìí']
  },
  pcm: {
    go: 'Check in', set: 'Language don set to Pidgin. Di daily questions and main buttons don change.',
    reminder: (n, p) => `Na time to do your check-in today${nm(n)}.\n\nToday question: ${p}`,
    mood: () => 'How you dey feel today? 1 mean say e low, 5 mean say e dey very good.',
    priority: () => 'Wetin be your main work for today? Type am for one line.',
    saved: (p, s, frozen, when) => `I don save am. Your main work today: ${p}\nStreak: ${days(s)}.${frozen ? '\n\nYou miss yesterday, so I use your streak freeze for this month. Your streak safe.' : ''}\n\nI go remind you ${when}.`,
    when: (t, prayer) => (prayer ? `tomorrow after ${prayer}` : `tomorrow by ${t}`),
    yd: (p) => `You do yesterday main work?\n"${p}"`, ydBtn: ['Yes', 'Small', 'No'],
    co: (n, p) => `Evening check${nm(n)}. You do today main work?\n"${p}"`, coBtn: ['I don do', 'Small small', 'Not today']
  }
};
export const langOf = (u) => (u && T[u.lang] ? u.lang : 'en');
export const tr = (u) => T[langOf(u)];
