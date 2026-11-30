// Add a programme by creating a file in lib/programmes/ and listing it here.
// Each programme needs an id (no spaces), a title, a short blurb and a days array of { t: title, l: lesson, k: task }.
import consistency from './programmes/consistency.js';
import deepwork from './programmes/deepwork.js';
import routine from './programmes/routine.js';
import reading from './programmes/reading.js';
import clarity from './programmes/goals.js';
import detox from './programmes/detox.js';
import skill from './programmes/skill.js';

export const PROGRAMMES = [consistency, deepwork, routine, reading, clarity, detox, skill];

export const getProgramme = (id) => PROGRAMMES.find((p) => p.id === id) || null;
