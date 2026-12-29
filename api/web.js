// The website's one server address: dashboard sign-in, the reading community form and deletion requests.
// The logic is in lib/web.js and lib/signup.js.
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';
import { handleWeb } from '../lib/web.js';
export default (req, res) => handleWeb(req, res, { db, tg, admin: process.env.ADMIN_CHAT_ID || null });
