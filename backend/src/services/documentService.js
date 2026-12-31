import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import bwipjs from 'bwip-js';
import CustomsDocument from '../models/CustomsDocument.js';
import { getRsaKeys } from '../config/keys.js';

export function buildCanonicalPayload(order, docNumber, signedAtIso) {
  const payload = {
    docNumber,
    orderNumber: order.orderNumber,
    signedAt: signedAtIso,
    exporter: 'VIETBRIDGE EXPORT HUB JSC (TAX ID: 0318945120)',
    consignee: order.buyerName,
    destinationCountry: order.destinationCountry,
    incoterms: order.incoterms,
    carrier: order.carrier,
    currency: order.currency,
    subtotalUSD: order.subtotalUSD,
    shippingFeeUSD: order.shippingFeeUSD,
    importDutyUSD: order.importDutyUSD,
    vatUSD: order.vatUSD,
    totalUSD: order.totalUSD,
    totalLocal: order.totalLocal,
    chargeableWeightKg: order.chargeableWeightKg,
    items: order.items.map((i) => ({
      sku: i.sku,
      hsCode: i.hsCode,
      qty: i.qty,
      unitPriceUSD: i.unitPriceUSD,
      sellerName: i.sellerName
    }))
  };
  return JSON.stringify(payload);
}

export async function createSignedCustomsDocument(order) {
  if (order.status === 'cancelled' || order.cancelledAt) throw new Error('Order cancelled.');
  const existing = await CustomsDocument.findOne({ orderId: order._id });
  if (existing) return existing;

  const { privateKey, fingerprint } = getRsaKeys();
  const suffix = order.orderNumber.replace(/^VB-/, '');
  const docNumber = `INV-${suffix}`;
  const barcodeValue = `VBEXP${suffix.replace(/[^A-Z0-9]/gi, '')}`;
  const signedAt = order.createdAt || new Date();
  const signedAtIso = new Date(signedAt).toISOString();

  const canonicalPayload = buildCanonicalPayload(order, docNumber, signedAtIso);
  const sha256Hash = crypto.createHash('sha256').update(canonicalPayload).digest('hex');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(canonicalPayload);
  signer.end();
  const rsaSignature = signer.sign(privateKey, 'base64');

  const totalPackages = Math.max(1, Math.ceil(order.chargeableWeightKg / 12));
  const totalCbm = Number(
    order.items
      .reduce((acc, i) => {
        const d = i.dimensionsCm || { length: 20, width: 15, height: 10 };
        return acc + ((d.length * d.width * d.height) / 1_000_000) * i.qty;
      }, 0)
      .toFixed(4)
  );

  const exporter = {
    company: 'VIETBRIDGE EXPORT HUB JSC',
    taxId: '0318945120',
    address: 'Lot B2, Saigon Hi-Tech Export Logistics Park, Thu Duc City, Ho Chi Minh City, Vietnam',
    portOfExport: 'Tan Son Nhat Intl Airport (SGN) / Cat Lai Port, Vietnam'
  };

  const consignee = {
    name: order.shippingAddress?.fullName || order.buyerName,
    email: order.buyerEmail,
    address: [
      order.shippingAddress?.street,
      order.shippingAddress?.city,
      order.shippingAddress?.postalCode,
      order.destinationCountry
    ]
      .filter(Boolean)
      .join(', '),
    country: order.destinationCountry,
    phone: order.shippingAddress?.phone || '+1-555-0199'
  };

  const invoiceData = {
    invoiceDate: signedAtIso.slice(0, 10),
    carrierName: order.carrierName,
    items: order.items,
    subtotalUSD: order.subtotalUSD,
    shippingFeeUSD: order.shippingFeeUSD,
    importDutyUSD: order.importDutyUSD,
    vatUSD: order.vatUSD,
    discountUSD: order.discountUSD,
    totalUSD: order.totalUSD,
    currency: order.currency,
    exchangeRateAtOrder: order.exchangeRateAtOrder,
    totalLocal: order.totalLocal
  };

  const packingListData = {
    totalPackages,
    netWeightKg: Number((order.actualWeightKg * 0.9).toFixed(2)),
    grossWeightKg: order.actualWeightKg,
    volumetricWeightKg: order.volumetricWeightKg,
    chargeableWeightKg: order.chargeableWeightKg,
    totalCbm,
    packingMaterial: 'Export-grade double-wall corrugated carton + moisture barrier',
    items: order.items.map((i, idx) => ({
      packageNo: `PKG-${String((idx % totalPackages) + 1).padStart(2, '0')}`,
      sku: i.sku,
      nameEn: i.nameEn,
      hsCode: i.hsCode,
      sellerName: i.sellerName,
      originProvince: i.originProvince,
      qty: i.qty,
      netWeightKg: Number((i.weightKg * i.qty * 0.9).toFixed(2)),
      grossWeightKg: Number((i.weightKg * i.qty).toFixed(2)),
      dimensions: i.dimensionsCm
        ? `${i.dimensionsCm.length}x${i.dimensionsCm.width}x${i.dimensionsCm.height} cm`
        : '20x15x10 cm'
    }))
  };

  const doc = await CustomsDocument.create({
    docNumber,
    barcodeValue,
    orderId: order._id,
    orderNumber: order.orderNumber,
    exporter,
    consignee,
    incoterms: order.incoterms,
    currency: order.currency,
    exchangeRate: order.exchangeRateAtOrder,
    invoiceData,
    packingListData,
    canonicalPayload,
    sha256Hash,
    rsaSignature,
    publicKeyFingerprint: fingerprint,
    verifyPath: `/verify/${docNumber}`,
    signedAt
  });

  return doc;
}

export async function verifyCustomsDocument(docNumber, simulateTamper = false) {
  const doc = await CustomsDocument.findOne({ docNumber: String(docNumber).toUpperCase() });
  if (!doc) return null;

  const { publicKey } = getRsaKeys();
  const payloadToVerify = simulateTamper
    ? doc.canonicalPayload.replace(`"totalUSD":${doc.invoiceData.totalUSD}`, '"totalUSD":1.00')
    : doc.canonicalPayload;

  const computedHash = crypto.createHash('sha256').update(payloadToVerify).digest('hex');
  const hashMatches = computedHash === doc.sha256Hash;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(payloadToVerify);
  verifier.end();
  const signatureValid = verifier.verify(publicKey, doc.rsaSignature, 'base64');

  if (!simulateTamper) {
    doc.verifiedCount += 1;
    doc.lastVerifiedAt = new Date();
    await doc.save();
  }

  return {
    doc,
    verification: {
      valid: hashMatches && signatureValid,
      hashMatches,
      signatureValid,
      simulatedTamper: simulateTamper,
      expectedSha256: doc.sha256Hash,
      computedSha256: computedHash,
      algorithm: 'RSA-2048 + SHA-256 (PKCS#1 v1.5)',
      publicKeyFingerprint: doc.publicKeyFingerprint,
      verifiedAt: new Date().toISOString()
    }
  };
}

export async function generateCustomsPdfBuffer(docRecord, baseUrl = 'http://localhost:5173') {
  const verifyUrl = `${baseUrl}${docRecord.verifyPath}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 110, margin: 1 });
  const barcodeBuffer = await bwipjs.toBuffer({
    bcid: 'code128',
    text: docRecord.barcodeValue,
    scale: 2,
    height: 10,
    includetext: true,
    textxalign: 'center'
  });

  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    pdf.on('data', (c) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    // ================= PAGE 1: COMMERCIAL INVOICE =================
    pdf.rect(0, 0, 595, 78).fill('#0f3f31');
    pdf.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text('COMMERCIAL INVOICE', 40, 22);
    pdf
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#aee2cb')
      .text('VIETBRIDGE EXPORT HUB — CROSS-BORDER MICRO-EXPORT CUSTOMS DECLARATION', 40, 46);

    pdf.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text(`Doc No: ${docRecord.docNumber}`, 400, 24, { align: 'right', width: 155 });
    pdf.font('Helvetica').fontSize(9).text(`Order: ${docRecord.orderNumber}`, 400, 40, { align: 'right', width: 155 });
    pdf.text(`Date: ${docRecord.invoiceData.invoiceDate}`, 400, 54, { align: 'right', width: 155 });

    // Barcode top-right below banner
    pdf.image(barcodeBuffer, 390, 88, { width: 165 });

    // Exporter & Consignee boxes
    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text('EXPORTER / SHIPPER', 40, 92);
    pdf.font('Helvetica').fontSize(8.5).fillColor('#334155');
    pdf.text(docRecord.exporter.company, 40, 106, { width: 250 });
    pdf.text(`Tax ID: ${docRecord.exporter.taxId}`, 40, 118);
    pdf.text(docRecord.exporter.address, 40, 130, { width: 280 });
    pdf.text(`Port of Export: ${docRecord.exporter.portOfExport}`, 40, 154, { width: 280 });

    pdf.moveTo(40, 175).lineTo(555, 175).strokeColor('#cbd5e1').stroke();

    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text('CONSIGNEE / IMPORTER', 40, 185);
    pdf.font('Helvetica').fontSize(8.5).fillColor('#334155');
    pdf.text(docRecord.consignee.name, 40, 199);
    pdf.text(docRecord.consignee.address, 40, 211, { width: 260 });
    pdf.text(`Email: ${docRecord.consignee.email} | Tel: ${docRecord.consignee.phone}`, 40, 235);

    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text('SHIPMENT & TRADE TERMS', 330, 185);
    pdf.font('Helvetica').fontSize(8.5).fillColor('#334155');
    pdf.text(`Incoterms 2020: ${docRecord.incoterms}`, 330, 199);
    pdf.text(`Carrier: ${docRecord.invoiceData.carrierName}`, 330, 211);
    pdf.text(`Destination Country: ${docRecord.consignee.country}`, 330, 223);
    pdf.text(`Settlement Currency: ${docRecord.currency} (1 USD = ${docRecord.exchangeRate} ${docRecord.currency})`, 330, 235, { width: 225 });

    // Items table header
    let y = 265;
    pdf.rect(40, y, 515, 22).fill('#f1f5f9');
    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8);
    pdf.text('SKU / HS CODE', 46, y + 7);
    pdf.text('DESCRIPTION & VIETNAMESE PRODUCER', 135, y + 7);
    pdf.text('ORIGIN', 330, y + 7);
    pdf.text('QTY', 385, y + 7, { width: 30, align: 'right' });
    pdf.text('UNIT (USD)', 422, y + 7, { width: 60, align: 'right' });
    pdf.text('TOTAL (USD)', 488, y + 7, { width: 62, align: 'right' });

    y += 26;
    pdf.font('Helvetica').fontSize(8).fillColor('#1e293b');
    for (const item of docRecord.invoiceData.items) {
      if (y > 590) break;
      pdf.text(`${item.sku}\nHS: ${item.hsCode}`, 46, y, { width: 85 });
      pdf.text(`${item.nameEn}\nProducer: ${item.sellerName}`, 135, y, { width: 190 });
      pdf.text(`VN (${item.originProvince})`, 330, y, { width: 55 });
      pdf.text(String(item.qty), 385, y, { width: 30, align: 'right' });
      pdf.text(`$${Number(item.unitPriceUSD).toFixed(2)}`, 422, y, { width: 60, align: 'right' });
      pdf.text(`$${Number(item.lineTotalUSD).toFixed(2)}`, 488, y, { width: 62, align: 'right' });
      y += 28;
      pdf.moveTo(40, y - 4).lineTo(555, y - 4).strokeColor('#e2e8f0').stroke();
    }

    // Totals block
    const totalsY = Math.max(y + 10, 470);
    pdf.rect(330, totalsY, 225, 118).fill('#f8fafc').strokeColor('#cbd5e1').stroke();
    const rows = [
      ['Subtotal (FOB Vietnam):', `$${Number(docRecord.invoiceData.subtotalUSD).toFixed(2)}`],
      ['International Freight:', `$${Number(docRecord.invoiceData.shippingFeeUSD).toFixed(2)}`],
      ['Estimated Import Duty:', `$${Number(docRecord.invoiceData.importDutyUSD).toFixed(2)}`],
      ['Destination VAT / GST:', `$${Number(docRecord.invoiceData.vatUSD).toFixed(2)}`],
      ['Discount / Voucher:', `-$${Number(docRecord.invoiceData.discountUSD || 0).toFixed(2)}`]
    ];
    let ry = totalsY + 10;
    pdf.font('Helvetica').fontSize(8.5).fillColor('#334155');
    for (const [label, val] of rows) {
      pdf.text(label, 340, ry);
      pdf.text(val, 460, ry, { width: 85, align: 'right' });
      ry += 14;
    }
    pdf.moveTo(340, ry + 2).lineTo(545, ry + 2).strokeColor('#0f3f31').stroke();
    pdf.font('Helvetica-Bold').fontSize(10).fillColor('#0f3f31');
    pdf.text(docRecord.incoterms === 'DAP' ? 'PAID TODAY (USD):' : 'TOTAL LANDED (USD):', 340, ry + 8);
    pdf.text(`$${Number(docRecord.invoiceData.totalUSD).toFixed(2)}`, 460, ry + 8, { width: 85, align: 'right' });
    pdf.font('Helvetica').fontSize(8.5).fillColor('#475569');
    pdf.text(`Local Equivalent (${docRecord.currency}):`, 340, ry + 23);
    pdf.text(`${Number(docRecord.invoiceData.totalLocal).toLocaleString()} ${docRecord.currency}`, 445, ry + 23, { width: 100, align: 'right' });

    if (docRecord.incoterms === 'DAP') {
      const due = docRecord.invoiceData.importDutyUSD + docRecord.invoiceData.vatUSD;
      pdf.text('Estimated due on arrival: USD ' + due.toFixed(2), 340, ry + 35);
    }

    // Digital Signature Seal + QR Code
    const sigY = 620;
    pdf.rect(40, sigY, 515, 138).fill('#eef9f4').strokeColor('#167758').lineWidth(1.2).stroke();
    pdf.image(qrBuffer, 52, sigY + 14, { width: 105 });

    pdf.fillColor('#0f3f31').font('Helvetica-Bold').fontSize(10).text('DIGITALLY SIGNED ELECTRONIC CUSTOMS CERTIFICATE', 170, sigY + 14);
    pdf.font('Helvetica').fontSize(8).fillColor('#1e293b');
    pdf.text('Algorithm: RSA-2048 with SHA-256 (PKCS#1 v1.5) — VietBridge Export PKI', 170, sigY + 30);
    pdf.text(`Signed Timestamp (UTC): ${new Date(docRecord.signedAt).toISOString()}`, 170, sigY + 42);
    pdf.text(`Public Key Fingerprint: ${docRecord.publicKeyFingerprint}`, 170, sigY + 54);
    pdf.text(`Document SHA-256 Digest: ${docRecord.sha256Hash}`, 170, sigY + 66, { width: 375 });
    pdf.text(`RSA Signature (Base64 Prefix): ${docRecord.rsaSignature.slice(0, 72)}...`, 170, sigY + 90, { width: 375 });
    pdf.fillColor('#167758').font('Helvetica-Bold').fontSize(8.5).text(`Verify Online / Scan QR: ${verifyUrl}`, 170, sigY + 114, { width: 375 });

    // ================= PAGE 2: PACKING LIST =================
    pdf.addPage();
    pdf.rect(0, 0, 595, 70).fill('#1e293b');
    pdf.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text('EXPORT PACKING LIST', 40, 20);
    pdf.font('Helvetica').fontSize(9).fillColor('#cbd5e1').text(`Ref Commercial Invoice: ${docRecord.docNumber} | Order: ${docRecord.orderNumber}`, 40, 44);

    const pl = docRecord.packingListData;
    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('CONSOLIDATED SHIPMENT MEASUREMENTS', 40, 88);
    pdf.rect(40, 104, 515, 62).fill('#f8fafc').strokeColor('#cbd5e1').stroke();

    pdf.font('Helvetica').fontSize(8.5).fillColor('#334155');
    pdf.text(`Total Packages: ${pl.totalPackages} Carton(s)`, 52, 114);
    pdf.text(`Net Weight: ${pl.netWeightKg} kg`, 215, 114);
    pdf.text(`Gross Weight: ${pl.grossWeightKg} kg`, 380, 114);
    pdf.text(`Volumetric Weight (L*W*H/5000): ${pl.volumetricWeightKg} kg`, 52, 132);
    pdf.text(`Chargeable Weight: ${pl.chargeableWeightKg} kg`, 270, 132);
    pdf.text(`Total Volume: ${pl.totalCbm} CBM`, 430, 132);
    pdf.text(`Packing Material: ${pl.packingMaterial}`, 52, 149);

    let py = 186;
    pdf.rect(40, py, 515, 22).fill('#f1f5f9');
    pdf.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8);
    pdf.text('PKG #', 46, py + 7);
    pdf.text('SKU / ITEM', 95, py + 7);
    pdf.text('HS CODE', 265, py + 7);
    pdf.text('QTY', 330, py + 7);
    pdf.text('NET / GROSS KG', 370, py + 7);
    pdf.text('DIMENSIONS', 465, py + 7);

    py += 26;
    pdf.font('Helvetica').fontSize(8).fillColor('#1e293b');
    for (const pItem of pl.items) {
      if (py > 670) break;
      pdf.text(pItem.packageNo, 46, py);
      pdf.text(`${pItem.sku} — ${pItem.nameEn}\n(${pItem.sellerName})`, 95, py, { width: 165 });
      pdf.text(pItem.hsCode, 265, py);
      pdf.text(String(pItem.qty), 330, py);
      pdf.text(`${pItem.netWeightKg} / ${pItem.grossWeightKg} kg`, 370, py);
      pdf.text(pItem.dimensions, 465, py);
      py += 28;
      pdf.moveTo(40, py - 4).lineTo(555, py - 4).strokeColor('#e2e8f0').stroke();
    }

    pdf.fillColor('#475569').font('Helvetica').fontSize(8.5).text(
      'Exporter Declaration: We hereby certify that this Commercial Invoice and Packing List show the actual price of the goods described, that all particulars are true and correct, and that the products are of Vietnamese origin.',
      40,
      700,
      { width: 515 }
    );
    pdf.fillColor('#0f3f31').font('Helvetica-Bold').fontSize(8.5).text(
      `Digitally Sealed by VIETBRIDGE EXPORT HUB | SHA-256: ${docRecord.sha256Hash.slice(0, 32)}...`,
      40,
      742
    );

    pdf.end();
  });
}
