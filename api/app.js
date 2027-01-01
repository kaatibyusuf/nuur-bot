// The Nuur phone app's one server address. The logic is in lib/app.js.
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';
import { handleApp } from '../lib/app.js';
export default (req, res) => handleApp(req, res, { db, tg });
