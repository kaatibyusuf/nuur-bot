// Checks a Bachs key and the reading community product. It never takes a payment and never prints the key.
// In PowerShell, from the project folder:
//   $env:BACHS_API_KEY = Read-Host "Bachs key"; node scripts/bachs-check.mjs; Remove-Item Env:BACHS_API_KEY
import { bachsClient, PRODUCTS } from '../lib/bachs.js';
const b = bachsClient();
if (!b) { console.log('No key found, or it does not start with sk_sandbox_ or sk_live_.'); process.exit(1); }
console.log(`Mode: ${b.mode}\nProduct: ${PRODUCTS[b.mode]}`);
try {
  const p = await b.product();
  const price = p.price || p;
  console.log(`Name: ${p.name}\nPrice: ${price.currency || ''} ${price.amount || JSON.stringify(p.price)}${p.billing_cycle ? '\nWARNING: this product repeats. The reading community should be a one-time payment.' : ''}`);
} catch (e) { console.log('Could not read the product: ' + e.message); }
if (b.mode === 'sandbox') {
  try { console.log('Test payment page: ' + await b.checkout({ id: 0, name: 'Test Reader', email: 'test@example.com', month: 'Month 0' }, 'https://nuurbot.app')); }
  catch (e) { console.log('Could not open a checkout: ' + e.message); process.exitCode = 1; }
} else console.log('Live key: no checkout was opened.');
