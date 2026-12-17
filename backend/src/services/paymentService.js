import crypto from 'crypto';

const HMAC_SECRET = () => process.env.PAYMENT_HMAC_SECRET || 'vietbridge_hmac_sandbox_secret_2026';

export function createPaymentSignature({ orderRef, amountUSD, currency, provider, timestamp }) {
  const canonical = `${orderRef}|${Number(amountUSD).toFixed(2)}|${currency}|${provider}|${timestamp}`;
  return crypto.createHmac('sha256', HMAC_SECRET()).update(canonical).digest('hex');
}

export function verifyPaymentSignature({ orderRef, amountUSD, currency, provider, timestamp, signature }) {
  if (!signature) return false;
  const expected = createPaymentSignature({ orderRef, amountUSD, currency, provider, timestamp });
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildVietQrData({ amountVND, orderRef }) {
  const bankId = process.env.VIETQR_BANK_ID || 'MB';
  const accountNo = process.env.VIETQR_ACCOUNT_NO || '0987654321012';
  const accountName = process.env.VIETQR_ACCOUNT_NAME || 'VIETBRIDGE EXPORT HUB';
  const roundedVnd = Math.max(10000, Math.round(amountVND));
  const addInfo = `VIETBRIDGE ${orderRef}`;
  const qrImageUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${roundedVnd}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent(accountName)}`;

  return {
    bankId,
    accountNo,
    accountName,
    amountVND: roundedVnd,
    transferContent: addInfo,
    qrImageUrl
  };
}
