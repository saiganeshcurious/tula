// Payment notification parser: real-looking alerts from UPI apps and bank SMS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNotification, handleNotification } from '../server/notify.js';
import { openDb } from '../server/db.js';
import * as E from '../server/engine.js';
import { ruleParse } from '../server/understand.js';

const GPAY = 'com.google.android.apps.nbu.paisa.user';
const GPAY_BIZ = 'com.google.android.apps.nbu.paisa.merchant';
const PHONEPE = 'com.phonepe.app';
const PHONEPE_BIZ = 'com.phonepe.app.business';
const PAYTM = 'net.one97.paytm';
const PAYTM_BIZ = 'com.paytm.business';
const BHIM = 'in.org.npci.upiapp';
const BHARATPE = 'com.bharatpe.app';
const AMAZON = 'in.amazon.mShop.android.shopping';
const SMS = 'com.google.android.apps.messaging';
const SAMSUNG_SMS = 'com.samsung.android.messaging';

// [package, title, text, expected {amount, payer_name?, reference?, source_app?}]
const POSITIVE = [
  [GPAY, 'Ramesh Kumar paid you ₹40.00', 'Paid to your bank account', { amount: 40, payer_name: 'Ramesh Kumar', source_app: 'Google Pay' }],
  [GPAY, 'Payment received', 'Lakshmi sent you ₹250', { amount: 250, payer_name: 'Lakshmi' }],
  [GPAY_BIZ, '₹120 received', '₹120 received from Suresh Reddy', { amount: 120, payer_name: 'Suresh Reddy', source_app: 'Google Pay for Business' }],
  [GPAY_BIZ, 'Payment received', 'You received ₹1,240.50 from ANITHA S via UPI', { amount: 1241, payer_name: 'ANITHA S' }],
  [PHONEPE, 'Received ₹40 from Priya', 'Money has been credited to your bank account', { amount: 40, payer_name: 'Priya', source_app: 'PhonePe' }],
  [PHONEPE_BIZ, 'Payment Received', '₹ 75 received in your PhonePe Business account from MOHAN LAL', { amount: 75, payer_name: 'MOHAN LAL', source_app: 'PhonePe Business' }],
  [PAYTM, 'Received ₹40', 'Received ₹40 from Rajesh Sharma in your bank account', { amount: 40, payer_name: 'Rajesh Sharma', source_app: 'Paytm' }],
  [PAYTM_BIZ, 'Payment Received', 'Rs.320 received from 98xxxxxx21@paytm. UPI Ref No: 433412345678', { amount: 320, reference: '433412345678', source_app: 'Paytm for Business' }],
  [BHIM, 'Money received', 'You have received Rs.500.00 from kavya.n@okicici. UPI Ref No. 433498765432', { amount: 500, payer_name: 'kavya.n@okicici', reference: '433498765432', source_app: 'BHIM' }],
  [BHARATPE, 'Payment of ₹60 received', 'Payment of ₹60 received from Venkat. RRN 433411112222', { amount: 60, payer_name: 'Venkat', reference: '433411112222', source_app: 'BharatPe' }],
  [AMAZON, 'You received ₹200', 'You received ₹200 from Arjun on Amazon Pay UPI', { amount: 200, payer_name: 'Arjun', source_app: 'Amazon Pay' }],
  [SMS, 'VM-SBIUPI', 'Dear SBI User, your A/c X1234-credited by Rs.40 on 29Nov26 transfer from RAMESH KUMAR Ref No 433412340001 -SBI', { amount: 40, payer_name: 'RAMESH KUMAR', reference: '433412340001', source_app: 'SBI' }],
  [SMS, 'AD-HDFCBK', 'Rs. 150.00 credited to HDFC Bank A/c XX1234 on 29-11-26 from VPA anil.k@okaxis (UPI 433412340002)', { amount: 150, payer_name: 'anil.k@okaxis', reference: '433412340002', source_app: 'HDFC Bank' }],
  [SAMSUNG_SMS, 'ICICIB', 'Dear Customer, Acct XX123 is credited with Rs 90.00 on 29-Nov-26 from SUNITA DEVI. UPI:433412340003-ICICI Bank.', { amount: 90, payer_name: 'SUNITA DEVI', reference: '433412340003', source_app: 'ICICI Bank' }],
  [SMS, 'AX-AXISBK', 'INR 1,240.50 credited to A/c no. XX1234 on 29-11-26 at 10:11:12 IST. Info- UPI/P2M/433412340004/GOPAL RAO/UPI - Axis Bank', { amount: 1241, payer_name: 'GOPAL RAO', reference: '433412340004', source_app: 'Axis Bank' }],
  [SMS, 'KOTAKB', 'Received Rs.40.00 in your Kotak Bank A/c X1234 from meena@ybl on 29-11-26.UPI Ref:433412340005.', { amount: 40, payer_name: 'meena@ybl', reference: '433412340005', source_app: 'Kotak Bank' }],
  [SMS, 'CANBNK', 'An amount of INR 40.00 has been CREDITED to your account XXX1234 on 29/11/2026 towards UPI Ref No 433412340006. Total Avail.Bal INR 5,000.00 - Canara Bank', { amount: 40, reference: '433412340006', source_app: 'Canara Bank' }],
  [SMS, 'UNIONB', 'A/c *1234 Credited for Rs:40.00 on 29-11-2026 10:11:12 by Mob Bk ref no 433412340007 Avl Bal Rs:5000.00.Never Share OTP and Limit:Rs 1L -Union Bank of India', { amount: 40, payer_name: null, reference: '433412340007', source_app: 'Union Bank' }],
  [SMS, 'SBIUPI', 'Your a/c no. XXXXX1234 is credited by Rs.25.00 on 29-11-26 by a/c linked to VPA 9876543210@ybl (UPI Ref no 433412340008). -SBI', { amount: 25, payer_name: '9876543210@ybl', reference: '433412340008' }],
  [GPAY, '₹ 30 received', 'Vijay paid you ₹ 30', { amount: 30, payer_name: 'Vijay' }],
  [PHONEPE, 'Ravi sent you ₹100', 'Tap to see details', { amount: 100, payer_name: 'Ravi' }],
  [SMS, 'IN-KOTAKB', 'Rs 300.00 is credited in your Kotak Bank a/c XX1234 by UPI ID abc@okaxis on 29-Nov-26 (UPI Ref no 433412346666). Refer and earn', { amount: 300, payer_name: 'abc@okaxis', reference: '433412346666' }],
  [SMS, 'HDFC Bank', 'Rs. 150.00 credited to HDFC Bank A/c XX1234 from VPA anil.k@okaxis (UPI 433412340002)', { amount: 150, source_app: 'HDFC Bank' }],
  [SMS, 'VM-SBIUPI-S', 'Dear SBI User, your A/c X1234-credited by Rs.40 on 29Nov26 transfer from RAMU Ref No 433412340001 -SBI', { amount: 40, payer_name: 'RAMU' }],
];

const NEGATIVE = [
  [GPAY, 'Payment successful', 'You paid ₹40 to Ramesh Kumar'],
  [PHONEPE, 'Paid ₹250 to Sri Sai Stores', 'Money sent successfully'],
  [SMS, 'HDFCBK', 'Sent Rs.150.00 From HDFC Bank A/C x1234 To ramesh@okaxis On 29/11/26 Ref 433412349999 Not You? Call 18002586161'],
  [SMS, 'SBIUPI', 'Dear UPI user A/C X1234 debited by 40.0 on date 29Nov26 trf to RAMESH Refno 433412348888. If not u? call 1800111109. -SBI'],
  [SMS, 'ICICIB', 'ICICI Bank Acct XX123 debited for Rs 90.00 on 29-Nov-26; SUNITA DEVI credited. UPI:433412347777. Call 18002662 for dispute.'],
  [SMS, 'AXISBK', '123456 is your OTP for receiving Rs.500 on Axis Bank. Do not share.'],
  [GPAY, 'You won ₹21 cashback!', 'Cashback received in your account for paying with Google Pay'],
  [PHONEPE, 'Get ₹100 on your first payment', 'Offer: pay bills and get ₹100 credited'],
  [GPAY, 'Payment request', 'Ramesh requested ₹40 from you'],
  [PAYTM, 'Collect request', 'Request for ₹200 from shop@paytm. Approve in the app'],
  [PHONEPE, 'Payment failed', 'Your payment of ₹40 from Priya failed. Money will be refunded'],
  [SMS, 'KOTAKB', 'Refund of Rs.299.00 credited to your Kotak Bank A/c X1234 for your cancelled order'],
  [SMS, 'SBIINB', 'Rs.2000 withdrawn at SBI ATM S1AW000123 from A/c X1234 on 29Nov26. Avl Bal Rs.5000'],
  [AMAZON, 'You spent ₹499', 'You spent ₹499 at Amazon using Amazon Pay balance'],
  [SMS, 'CANBNK', 'Your loan EMI of Rs 2,000 is due on 05-12-2026. Ensure balance in a/c XXX1234 - Canara Bank'],
  ['com.whatsapp', 'Mom', 'Did you receive the parcel?'],
  [PAYTM_BIZ, 'Daily summary', 'Payments of ₹4,000 settled to your bank'],
  // Chats, social and email: anyone can type these.
  ['com.whatsapp', 'Ramesh', 'I received ₹500 from Suresh yesterday'],
  ['com.whatsapp.w4b', 'Customer', 'Paid you ₹200, please check. Ref 433412348888'],
  ['org.telegram.messenger', 'Group', 'Rs.40 received from Raju'],
  ['com.instagram.android', 'dm', 'sent you ₹100 lol'],
  ['com.google.android.gm', 'HDFC Bank InstaAlerts', 'Rs.500 credited to your account'],
  // SMS typed by a person (contact name or number, not a bank header).
  [SMS, 'Ramesh', 'Rs.40 received?'],
  [SMS, '+919876543210', 'Hi anna, received ₹500 from you? Pls confirm'],
  // "received" / "credited" that is not a customer paying the shop.
  ['com.dreamplug.androidapp', 'CRED', 'Your credit card bill of ₹4,000 has been received. Thank you'],
  [SMS, 'JD-AIRTEL', 'Recharge of Rs 299 received successfully for 98xxxxxx10. Validity 28 days'],
  [SMS, 'VM-SBIUPI', 'Your UPI transaction of Rs.40 to ramesh@ybl is reversed and credited back to a/c X1234'],
  [PAYTM, 'Money received in Paytm Wallet', 'Add money of ₹500 to your wallet was successful. Added to wallet'],
  [SMS, 'AD-BLINKT', 'Your order of ₹250 has been received by the store. Track on app'],
  [PHONEPE, 'Self transfer', '₹5,000 transferred from SBI to HDFC. Credited to your HDFC account'],
  [BHARATPE, 'Payment declined', 'Payment of ₹60 received from Venkat was declined by the bank'],
];

for (const [pkg, title, text, want] of POSITIVE) {
  test(`received: ${pkg.split('.').slice(-2).join('.')} | ${text.slice(0, 50)}`, () => {
    const got = parseNotification({ package: pkg, title, text });
    assert.ok(got, 'should be parsed as money received');
    assert.equal(got.amount, want.amount);
    if ('payer_name' in want) assert.equal(got.payer_name, want.payer_name);
    if ('reference' in want) assert.equal(got.reference, want.reference);
    if ('source_app' in want) assert.equal(got.source_app, want.source_app);
  });
}

for (const [pkg, title, text] of NEGATIVE) {
  test(`ignored: ${title} | ${text.slice(0, 50)}`, () => {
    assert.equal(parseNotification({ package: pkg, title, text }), null);
  });
}

test('handleNotification ignores non-payments', () => {
  const db = openDb(':memory:');
  assert.deepEqual(handleNotification(db, E, { package: GPAY, title: 'x', text: 'You paid ₹40 to Ramesh' }), { result: 'ignored' });
});

test('handleNotification: unmatched still says the amount in the phone language', () => {
  const db = openDb(':memory:');
  const r = handleNotification(db, E, { package: GPAY_BIZ, title: 'Payment received', text: '₹987 received from Test Person', posted_at: new Date().toISOString(), lang: 'hi' });
  assert.equal(r.result, 'unmatched');
  assert.equal(r.lang, 'hi');
  assert.equal(r.say, '987 रुपये मिल गए।');
});

test('handleNotification turns the open UPI bill green and stays quiet on a repeat', () => {
  const db = openDb(':memory:');
  const line = 'ek chicken biryani, ek coke';
  const d = E.draftFrom(db, ruleParse(line, E.context(db)), line);
  const { entry } = E.save(db, d);
  assert.equal(entry.status, 'open');
  const body = { package: PHONEPE, title: `Received ₹${entry.total} from Priya`, text: `UPI Ref No 433400001111`, lang: 'te' };
  const r = handleNotification(db, E, body);
  assert.equal(r.result, 'matched');
  assert.equal(r.entry.status, 'paid');
  assert.ok(r.say && r.lang);
  const again = handleNotification(db, E, body);
  assert.equal(again.result, 'duplicate');
  assert.equal(again.say, '');
});
