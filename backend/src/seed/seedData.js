import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { connectDB, disconnectDB } from '../config/db.js';
import User from '../models/User.js';
import CountryConfig from '../models/CountryConfig.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import Order from '../models/Order.js';
import CustomsDocument from '../models/CustomsDocument.js';
import EventLog from '../models/EventLog.js';
import EmailCampaign from '../models/EmailCampaign.js';
import AuditLog from '../models/AuditLog.js';
import Review from '../models/Review.js';
import AffiliatePartner from '../models/AffiliatePartner.js';
import AffiliateClick from '../models/AffiliateClick.js';
import WholesaleInquiry from '../models/WholesaleInquiry.js';
import ReturnRequest from '../models/ReturnRequest.js';
import Notification from '../models/Notification.js';
import PayoutRequest from '../models/PayoutRequest.js';
import Conversation from '../models/Conversation.js';
import DirectMessage from '../models/DirectMessage.js';
import { getExchangeRates } from '../services/exchangeRateService.js';
import { createSignedCustomsDocument } from '../services/documentService.js';
import { createPaymentSignature } from '../services/paymentService.js';

// Deterministic PRNG for reproducible realistic 6-month analytics data
function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COUNTRIES_DATA = [
  {
    code: 'US',
    name: { vi: 'Hoa Kỳ', en: 'United States' },
    mapName: 'United States of America',
    coordinates: [-98.5, 39.8],
    customsHubName: 'JFK / LAX US CBP Gateway',
    currency: 'USD',
    currencySymbol: '$',
    timezone: 'America/New_York',
    deMinimisUSD: 800,
    vatRate: 0.06,
    dutyRatesByHs: { '4602': 0.055, '6912': 0.098, '0901': 0.0, '0902': 0.032, '6214': 0.115 },
    shippingZone: 'NA-1',
    freeShippingThresholdUSD: 180,
    avgCustomsHours: 24,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 24, perHalfKgUSD: 7.5, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 16 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 26, perHalfKgUSD: 7.2, fuelSurchargeRate: 0.13, minDays: 4, maxDays: 7, avgCustomsHours: 18 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 22, perHalfKgUSD: 6.8, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 22 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 14, perHalfKgUSD: 4.5, fuelSurchargeRate: 0.08, minDays: 10, maxDays: 16, avgCustomsHours: 40 }
    ]
  },
  {
    code: 'GB',
    name: { vi: 'Vương quốc Anh', en: 'United Kingdom' },
    mapName: 'United Kingdom',
    coordinates: [-2.5, 54.0],
    customsHubName: 'London Heathrow (LHR) UK Border Force',
    currency: 'GBP',
    currencySymbol: '£',
    timezone: 'Europe/London',
    deMinimisUSD: 170,
    vatRate: 0.2,
    dutyRatesByHs: { '4602': 0.04, '6912': 0.08, '0901': 0.02, '0902': 0.02, '6214': 0.10 },
    shippingZone: 'EU-2',
    freeShippingThresholdUSD: 170,
    avgCustomsHours: 22,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 22, perHalfKgUSD: 6.9, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 15 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 24, perHalfKgUSD: 6.7, fuelSurchargeRate: 0.13, minDays: 5, maxDays: 7, avgCustomsHours: 17 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 21, perHalfKgUSD: 6.3, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 20 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 13, perHalfKgUSD: 4.2, fuelSurchargeRate: 0.08, minDays: 9, maxDays: 15, avgCustomsHours: 38 }
    ]
  },
  {
    code: 'DE',
    name: { vi: 'Đức', en: 'Germany' },
    mapName: 'Germany',
    coordinates: [10.4, 51.1],
    customsHubName: 'Frankfurt (FRA) EU Zollamt',
    currency: 'EUR',
    currencySymbol: '€',
    timezone: 'Europe/Berlin',
    deMinimisUSD: 160,
    vatRate: 0.19,
    dutyRatesByHs: { '4602': 0.037, '6912': 0.075, '0901': 0.025, '0902': 0.02, '6214': 0.08 },
    shippingZone: 'EU-1',
    freeShippingThresholdUSD: 165,
    avgCustomsHours: 28,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 21, perHalfKgUSD: 6.6, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 18 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 23, perHalfKgUSD: 6.5, fuelSurchargeRate: 0.13, minDays: 5, maxDays: 7, avgCustomsHours: 22 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 20, perHalfKgUSD: 6.2, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 25 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 13, perHalfKgUSD: 4.1, fuelSurchargeRate: 0.08, minDays: 10, maxDays: 16, avgCustomsHours: 46 }
    ]
  },
  {
    code: 'FR',
    name: { vi: 'Pháp', en: 'France' },
    mapName: 'France',
    coordinates: [2.2, 46.2],
    customsHubName: 'Paris CDG Douanes Hub',
    currency: 'EUR',
    currencySymbol: '€',
    timezone: 'Europe/Paris',
    deMinimisUSD: 160,
    vatRate: 0.2,
    dutyRatesByHs: { '4602': 0.037, '6912': 0.075, '0901': 0.025, '0902': 0.02, '6214': 0.08 },
    shippingZone: 'EU-1',
    freeShippingThresholdUSD: 165,
    avgCustomsHours: 26,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 22, perHalfKgUSD: 6.8, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 17 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 23, perHalfKgUSD: 6.6, fuelSurchargeRate: 0.13, minDays: 5, maxDays: 7, avgCustomsHours: 20 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 21, perHalfKgUSD: 6.3, fuelSurchargeRate: 0.12, minDays: 6, maxDays: 9, avgCustomsHours: 24 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 13.5, perHalfKgUSD: 4.3, fuelSurchargeRate: 0.08, minDays: 10, maxDays: 16, avgCustomsHours: 44 }
    ]
  },
  {
    code: 'JP',
    name: { vi: 'Nhật Bản', en: 'Japan' },
    mapName: 'Japan',
    coordinates: [138.2, 36.2],
    customsHubName: 'Narita (NRT) Japan Customs',
    currency: 'JPY',
    currencySymbol: '¥',
    timezone: 'Asia/Tokyo',
    deMinimisUSD: 105,
    vatRate: 0.1,
    dutyRatesByHs: { '4602': 0.032, '6912': 0.025, '0901': 0.0, '0902': 0.03, '6214': 0.075 },
    shippingZone: 'APAC-1',
    freeShippingThresholdUSD: 110,
    avgCustomsHours: 12,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 14, perHalfKgUSD: 4.2, fuelSurchargeRate: 0.12, minDays: 2, maxDays: 4, avgCustomsHours: 8 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 15, perHalfKgUSD: 4.1, fuelSurchargeRate: 0.11, minDays: 3, maxDays: 5, avgCustomsHours: 10 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 13.5, perHalfKgUSD: 3.9, fuelSurchargeRate: 0.11, minDays: 3, maxDays: 5, avgCustomsHours: 11 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 9, perHalfKgUSD: 2.6, fuelSurchargeRate: 0.07, minDays: 5, maxDays: 8, avgCustomsHours: 20 }
    ]
  },
  {
    code: 'AU',
    name: { vi: 'Úc', en: 'Australia' },
    mapName: 'Australia',
    coordinates: [133.8, -25.3],
    customsHubName: 'Sydney (SYD) Australian Border Force',
    currency: 'AUD',
    currencySymbol: 'A$',
    timezone: 'Australia/Sydney',
    deMinimisUSD: 660,
    vatRate: 0.1,
    dutyRatesByHs: { '4602': 0.05, '6912': 0.05, '0901': 0.0, '0902': 0.0, '6214': 0.05 },
    shippingZone: 'OCE-1',
    freeShippingThresholdUSD: 160,
    avgCustomsHours: 25,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 20, perHalfKgUSD: 6.2, fuelSurchargeRate: 0.13, minDays: 4, maxDays: 6, avgCustomsHours: 16 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 21, perHalfKgUSD: 6.0, fuelSurchargeRate: 0.12, minDays: 4, maxDays: 7, avgCustomsHours: 19 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 19, perHalfKgUSD: 5.8, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 22 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 12, perHalfKgUSD: 3.8, fuelSurchargeRate: 0.08, minDays: 8, maxDays: 14, avgCustomsHours: 42 }
    ]
  },
  {
    code: 'CA',
    name: { vi: 'Canada', en: 'Canada' },
    mapName: 'Canada',
    coordinates: [-106.3, 56.1],
    customsHubName: 'Vancouver (YVR) CBSA Hub',
    currency: 'CAD',
    currencySymbol: 'C$',
    timezone: 'America/Toronto',
    deMinimisUSD: 110,
    vatRate: 0.13,
    dutyRatesByHs: { '4602': 0.06, '6912': 0.085, '0901': 0.0, '0902': 0.0, '6214': 0.12 },
    shippingZone: 'NA-2',
    freeShippingThresholdUSD: 185,
    avgCustomsHours: 27,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 25, perHalfKgUSD: 7.8, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 7, avgCustomsHours: 19 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 27, perHalfKgUSD: 7.4, fuelSurchargeRate: 0.13, minDays: 5, maxDays: 7, avgCustomsHours: 21 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 23, perHalfKgUSD: 7.0, fuelSurchargeRate: 0.12, minDays: 6, maxDays: 9, avgCustomsHours: 26 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 15, perHalfKgUSD: 4.8, fuelSurchargeRate: 0.08, minDays: 11, maxDays: 18, avgCustomsHours: 45 }
    ]
  },
  {
    code: 'SG',
    name: { vi: 'Singapore', en: 'Singapore' },
    mapName: 'Singapore',
    coordinates: [103.8, 1.35],
    customsHubName: 'Changi (SIN) Singapore Customs',
    currency: 'SGD',
    currencySymbol: 'S$',
    timezone: 'Asia/Singapore',
    deMinimisUSD: 300,
    vatRate: 0.09,
    dutyRatesByHs: { '4602': 0.0, '6912': 0.0, '0901': 0.0, '0902': 0.0, '6214': 0.0 },
    shippingZone: 'ASEAN-1',
    freeShippingThresholdUSD: 80,
    avgCustomsHours: 8,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 10, perHalfKgUSD: 2.8, fuelSurchargeRate: 0.1, minDays: 1, maxDays: 3, avgCustomsHours: 6 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 11, perHalfKgUSD: 2.7, fuelSurchargeRate: 0.1, minDays: 2, maxDays: 3, avgCustomsHours: 7 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 10, perHalfKgUSD: 2.6, fuelSurchargeRate: 0.1, minDays: 2, maxDays: 4, avgCustomsHours: 8 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 6.5, perHalfKgUSD: 1.8, fuelSurchargeRate: 0.06, minDays: 4, maxDays: 6, avgCustomsHours: 14 }
    ]
  },
  {
    code: 'KR',
    name: { vi: 'Hàn Quốc', en: 'South Korea' },
    mapName: 'South Korea',
    coordinates: [127.8, 35.9],
    customsHubName: 'Incheon (ICN) Korea Customs Service',
    currency: 'KRW',
    currencySymbol: '₩',
    timezone: 'Asia/Seoul',
    deMinimisUSD: 150,
    vatRate: 0.1,
    dutyRatesByHs: { '4602': 0.04, '6912': 0.05, '0901': 0.02, '0902': 0.04, '6214': 0.08 },
    shippingZone: 'APAC-1',
    freeShippingThresholdUSD: 105,
    avgCustomsHours: 13,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 13, perHalfKgUSD: 3.9, fuelSurchargeRate: 0.12, minDays: 2, maxDays: 4, avgCustomsHours: 9 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 14, perHalfKgUSD: 3.8, fuelSurchargeRate: 0.11, minDays: 2, maxDays: 4, avgCustomsHours: 10 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 13, perHalfKgUSD: 3.6, fuelSurchargeRate: 0.11, minDays: 3, maxDays: 5, avgCustomsHours: 12 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 8.5, perHalfKgUSD: 2.4, fuelSurchargeRate: 0.07, minDays: 5, maxDays: 8, avgCustomsHours: 21 }
    ]
  },
  {
    code: 'NL',
    name: { vi: 'Hà Lan', en: 'Netherlands' },
    mapName: 'Netherlands',
    coordinates: [5.3, 52.1],
    customsHubName: 'Amsterdam Schiphol (AMS) Douane',
    currency: 'EUR',
    currencySymbol: '€',
    timezone: 'Europe/Amsterdam',
    deMinimisUSD: 160,
    vatRate: 0.21,
    dutyRatesByHs: { '4602': 0.037, '6912': 0.075, '0901': 0.025, '0902': 0.02, '6214': 0.08 },
    shippingZone: 'EU-1',
    freeShippingThresholdUSD: 160,
    avgCustomsHours: 19,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 21, perHalfKgUSD: 6.5, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 14 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 22, perHalfKgUSD: 6.4, fuelSurchargeRate: 0.13, minDays: 4, maxDays: 7, avgCustomsHours: 16 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 20, perHalfKgUSD: 6.1, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 19 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 13, perHalfKgUSD: 4.0, fuelSurchargeRate: 0.08, minDays: 9, maxDays: 15, avgCustomsHours: 34 }
    ]
  },
  {
    code: 'CH',
    name: { vi: 'Thụy Sĩ', en: 'Switzerland' },
    mapName: 'Switzerland',
    coordinates: [8.2, 46.8],
    customsHubName: 'Zurich (ZRH) Swiss Customs FOCBS',
    currency: 'CHF',
    currencySymbol: 'CHF ',
    timezone: 'Europe/Zurich',
    deMinimisUSD: 70,
    vatRate: 0.081,
    dutyRatesByHs: { '4602': 0.03, '6912': 0.05, '0901': 0.0, '0902': 0.0, '6214': 0.06 },
    shippingZone: 'EU-3',
    freeShippingThresholdUSD: 190,
    avgCustomsHours: 21,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 24, perHalfKgUSD: 7.1, fuelSurchargeRate: 0.14, minDays: 4, maxDays: 6, avgCustomsHours: 15 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 25, perHalfKgUSD: 6.9, fuelSurchargeRate: 0.13, minDays: 5, maxDays: 7, avgCustomsHours: 18 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 23, perHalfKgUSD: 6.6, fuelSurchargeRate: 0.12, minDays: 5, maxDays: 8, avgCustomsHours: 21 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 14.5, perHalfKgUSD: 4.4, fuelSurchargeRate: 0.08, minDays: 10, maxDays: 16, avgCustomsHours: 36 }
    ]
  },
  {
    code: 'AE',
    name: { vi: 'UAE (Dubai)', en: 'United Arab Emirates' },
    mapName: 'United Arab Emirates',
    coordinates: [54.3, 24.4],
    customsHubName: 'Dubai (DXB) Customs Clearance Hub',
    currency: 'AED',
    currencySymbol: 'AED ',
    timezone: 'Asia/Dubai',
    deMinimisUSD: 270,
    vatRate: 0.05,
    dutyRatesByHs: { '4602': 0.05, '6912': 0.05, '0901': 0.05, '0902': 0.05, '6214': 0.05 },
    shippingZone: 'ME-1',
    freeShippingThresholdUSD: 155,
    avgCustomsHours: 17,
    carriers: [
      { code: 'DHL', name: 'DHL Express Worldwide', baseFeeUSD: 19, perHalfKgUSD: 5.8, fuelSurchargeRate: 0.13, minDays: 3, maxDays: 5, avgCustomsHours: 12 },
      { code: 'FEDEX', name: 'FedEx Intl Priority', baseFeeUSD: 20, perHalfKgUSD: 5.7, fuelSurchargeRate: 0.12, minDays: 4, maxDays: 6, avgCustomsHours: 14 },
      { code: 'UPS', name: 'UPS Worldwide Expedited', baseFeeUSD: 18, perHalfKgUSD: 5.4, fuelSurchargeRate: 0.12, minDays: 4, maxDays: 7, avgCustomsHours: 17 },
      { code: 'EMS', name: 'VNPost EMS International', baseFeeUSD: 12, perHalfKgUSD: 3.6, fuelSurchargeRate: 0.08, minDays: 8, maxDays: 13, avgCustomsHours: 30 }
    ]
  }
];

const CATEGORY_CATALOG = {
  handicrafts: {
    hsCode: '4602.12',
    images: [
      '/images/products/handicrafts-lamp.jpg',
      '/images/products/handicrafts-tray.jpg',
      '/images/products/handicrafts-basket.jpg',
      '/images/products/handicrafts-decor.jpg'
    ],
    items: [
      ['Phu Vinh Handwoven Rattan Pendant Lamp', 'Đèn thả mây tre đan Phú Vinh', 48, 0.85, [42, 42, 34]],
      ['Bamboo Serving Tray with Mother-of-Pearl Inlay', 'Khay trà tre khảm trai thủ công', 34, 0.65, [38, 28, 8]],
      ['Woven Seagrass Storage Basket Set (3-Piece)', 'Bộ 3 giỏ cói biển đan tay xuất khẩu', 52, 1.35, [40, 40, 32]],
      ['Artisan Rattan Round Placemat Set (6-Piece)', 'Bộ 6 lót bàn tròn mây tự nhiên', 28, 0.55, [36, 36, 6]],
      ['Handcrafted Lacquered Bamboo Fruit Bowl', 'Tô trái cây tre sơn mài thủ công', 32, 0.52, [30, 30, 14]],
      ['Vietnamese Conical Bamboo Wall Mirror', 'Gương treo tường khung tre thủ công', 64, 1.4, [55, 55, 10]],
      ['Natural Rattan Tissue Box Cover', 'Hộp đựng giấy ăn mây đan tinh xảo', 22, 0.35, [25, 14, 11]],
      ['Handwoven Water Hyacinth Picnic Basket', 'Giỏ dã ngoại lục bình đan tay', 45, 1.1, [40, 30, 26]],
      ['Eco Bamboo Cutlery Travel Kit (4 Sets)', 'Bộ muỗng nĩa tre du lịch thân thiện môi trường', 19, 0.28, [24, 12, 5]],
      ['Rattan Wine Bottle Holder Artisan Edition', 'Giá đựng rượu vang mây tự nhiên', 29, 0.45, [28, 16, 22]],
      ['Hand-carved Coconut Shell Candle Holder', 'Cốc nến gáo dừa chạm khắc thủ công', 18, 0.24, [12, 12, 10]],
      ['Woven Rattan Laptop Stand Ergonomic', 'Giá đỡ laptop mây tre đan xuất khẩu', 39, 0.72, [34, 26, 12]],
      ['Quang Nam Bamboo Wind Chime Acoustic', 'Chuông gió tre Quảng Nam âm mộc', 24, 0.48, [45, 14, 14]],
      ['Handwoven Rattan Crossbody Resort Bag', 'Túi đeo chéo mây đan thủ công', 36, 0.32, [22, 22, 9]],
      ['Seagrass Floor Cushion Pouf Natural', 'Đệm ngồi bệt cói tự nhiên đan tay', 58, 1.65, [46, 46, 18]],
      ['Mini Rattan Bread Proofing Banneton (2-Pack)', 'Bộ 2 rổ ủ bột bánh mì mây tự nhiên', 26, 0.42, [26, 26, 14]]
    ]
  },
  ceramics: {
    hsCode: '6912.00',
    images: [
      '/images/products/ceramics-teapot.jpg',
      '/images/products/ceramics-vase.jpg',
      '/images/products/ceramics-tableware.jpg'
    ],
    items: [
      ['Bat Trang Celadon Crackle Glaze Teapot Set', 'Bộ ấm trà men rạn ngọc Bát Tràng', 74, 2.15, [32, 24, 18]],
      ['Chu Dau Hand-Painted Blue Cobalt Vase', 'Bình hoa gốm Chu Đậu vẽ lam thủ công', 88, 2.6, [26, 26, 36]],
      ['Artisan Matte Stoneware Dinnerware Set (8-Pc)', 'Bộ bát đĩa gốm đá men lì 8 món', 96, 3.8, [34, 34, 24]],
      ['Vietnamese Ceramic Pour-Over Coffee Dripper', 'Phin lọc cà phê gốm thủ công men hỏa biến', 34, 0.62, [16, 16, 14]],
      ['Hand-Thrown Lotus Incense Burner Ceramic', 'Lư xông trầm hoa sen gốm Bát Tràng', 27, 0.48, [14, 14, 13]],
      ['Kiln-Changed Glaze Ramen Bowl Pair', 'Cặp tô mì men hỏa biến thủ công', 42, 1.35, [24, 24, 16]],
      ['Bat Trang Ceramic Bonsai Planter with Tray', 'Chậu gốm trồng Bonsai kèm đĩa hứng', 49, 2.2, [28, 22, 14]],
      ['Handcrafted Ceramic Espresso Cup Set (4-Pc)', 'Bộ 4 tách Espresso gốm men tro', 38, 0.95, [22, 22, 10]],
      ['Traditional Dragon-Embossed Tea Caddy Jar', 'Hũ đựng trà gốm đắp nổi thủ công', 44, 0.85, [16, 16, 20]],
      ['Minimalist White Porcelain Table Pitcher', 'Bình rót nước sứ trắng tối giản', 36, 1.05, [20, 16, 24]],
      ['Terracotta Herb Planter Trio Handmade', 'Bộ 3 chậu gốm đất nung trồng thảo mộc', 54, 2.9, [36, 18, 18]],
      ['Bat Trang Glazed Soy & Dipping Dish Set (6-Pc)', 'Bộ 6 chén chấm gốm men ngọc', 24, 0.58, [18, 18, 9]],
      ['Artisan Ceramic Matcha Whisk Bowl (Chawan)', 'Bát đánh trà gốm thủ công men rạn', 31, 0.52, [16, 16, 12]],
      ['Hand-Painted Crane Decorative Wall Plate', 'Đĩa gốm treo tường vẽ hạc thủ công', 62, 1.55, [32, 32, 8]],
      ['Ceramic Essential Oil Diffuser Stoneware', 'Đèn xông tinh dầu gốm đá thủ công', 29, 0.64, [15, 15, 16]],
      ['Heritage Indigo Serving Platter Oval', 'Đĩa bầu dục gốm men chàm cổ truyền', 56, 1.85, [38, 24, 8]]
    ]
  },
  coffee_tea: {
    hsCode: '0901.21',
    images: [
      '/images/products/coffee-beans.jpg',
      '/images/products/coffee-phin.jpg',
      '/images/products/tea-shantuyet.jpg',
      '/images/products/tea-lotus.jpg'
    ],
    items: [
      ['Cau Dat Single-Origin Arabica Whole Bean (500g)', 'Cà phê Arabica nguyên hạt Cầu Đất 500g', 26, 0.56, [22, 14, 9]],
      ['Buon Ma Thuot Fine Robusta Honey Process (500g)', 'Cà phê Fine Robusta chế biến mật ong Buôn Ma Thuột', 22, 0.56, [22, 14, 9]],
      ['Ha Giang Ancient Shan Tuyet White Tea (150g)', 'Trà trắng Shan Tuyết cổ thụ Hà Giang 150g', 39, 0.28, [16, 12, 12], '0902.10'],
      ['West Lake Lotus-Scented Green Tea Gift Tin', 'Trà ướp sen Tây Hồ hộp thiếc cao cấp', 46, 0.32, [18, 14, 12], '0902.10'],
      ['Vietnamese Traditional Stainless Phin + Coffee Kit', 'Bộ phin pha cà phê inox & cà phê rang mộc', 29, 0.68, [22, 16, 12]],
      ['Da Lat Typica Micro-Lot Washed Roast (250g)', 'Cà phê Typica Đà Lạt rang mộc 250g', 19, 0.3, [18, 11, 7]],
      ['Thai Nguyen Tan Cuong Imperial Green Tea (200g)', 'Trà Tân Cương Thái Nguyên đặc sản 200g', 25, 0.3, [18, 12, 8], '0902.10'],
      ['Saigon Cold Brew Coffee Concentrate Sachets (12-Pack)', 'Bộ 12 túi lọc cà phê ủ lạnh Sài Gòn', 24, 0.36, [20, 14, 8]],
      ['Organic Bao Loc Roasted Oolong Tea (250g)', 'Trà Ô Long Bảo Lộc hữu cơ 250g', 28, 0.34, [18, 12, 9], '0902.10'],
      ['Dak Lak Espresso Blend Dark Roast (1kg Micro-Bulk)', 'Cà phê Espresso Đắk Lắk rang đậm gói 1kg', 34, 1.08, [28, 16, 11]],
      ['Artichoke & Herbal Wellness Tea Da Lat (100g)', 'Trà hoa Atisô thảo mộc Đà Lạt 100g', 16, 0.2, [16, 11, 7], '0902.10'],
      ['Son La Natural Process Arabica Tasting Flight (3x150g)', 'Bộ thử vị 3 dòng Arabica Sơn La', 32, 0.55, [24, 18, 8]],
      ['Jasmine Blossom Hand-Rolled Green Tea (150g)', 'Trà xanh ướp hoa nhài tự nhiên 150g', 21, 0.24, [16, 11, 9], '0902.10'],
      ['Vietnamese Egg Coffee Instant Artisan Box (10 Cups)', 'Hộp cà phê trứng pha nhanh vị Hà Nội', 18, 0.34, [19, 13, 8]],
      ['Suoi Giang Wild Red Tea Aged Cake (200g)', 'Bánh hồng trà cổ thụ Suối Giàng 200g', 42, 0.29, [20, 20, 4], '0902.10'],
      ['Single-Serve Specialty Drip Coffee Bags (10-Pack)', 'Hộp 10 túi cà phê phin giấy đặc sản Việt', 17, 0.22, [16, 13, 9]]
    ]
  },
  silk_textiles: {
    hsCode: '6214.10',
    images: [
      '/images/products/silk-scarf.jpg',
      '/images/products/silk-pillow.jpg',
      '/images/products/brocade-indigo.jpg'
    ],
    items: [
      ['Van Phuc 100% Mulberry Silk Scarf Hand-Dyed', 'Khăn choàng lụa tơ tằm Vạn Phúc nhuộm thủ công', 44, 0.14, [24, 16, 3]],
      ['Bao Loc Natural Raw Silk Pillowcase Pair', 'Cặp vỏ gối lụa tơ tằm tự nhiên Bảo Lộc', 58, 0.22, [26, 20, 4]],
      ['Sa Pa Indigo Hmong Hand-Embroidered Cushion Cover', 'Vỏ gối thổ cẩm nhuộm chàm thêu tay Sa Pa', 36, 0.26, [25, 22, 4]],
      ['Vietnamese Lotus Silk Luxury Necktie', 'Cà vạt lụa tơ sen cao cấp thủ công', 68, 0.12, [28, 10, 3]],
      ['Handwoven Linen & Silk Table Runner (180cm)', 'Khăn trải bàn lanh pha lụa dệt thủ công', 49, 0.34, [28, 22, 4]],
      ['Mulberry Silk Sleep Eye Mask Gift Set', 'Bịt mắt ngủ lụa tơ tằm kèm túi rút', 21, 0.1, [20, 11, 3]],
      ['Hoi An Lantern Brocade Clutch Purse', 'Ví cầm tay gấm thổ cẩm Hội An', 34, 0.19, [24, 15, 4]],
      ['Natural Indigo Hemp Throw Blanket', 'Chăn phủ sofa sợi gai nhuộm chàm tự nhiên', 84, 0.92, [34, 28, 10]],
      ['Hand-Painted Silk Pocket Square Trio', 'Bộ 3 khăn cài túi áo vest lụa vẽ tay', 32, 0.09, [18, 14, 2]],
      ['Silk Kimono Lounge Robe Heritage Print', 'Áo choàng lụa mặc nhà họa tiết di sản', 79, 0.31, [30, 24, 5]],
      ['Embroidered Vietnamese Cotton Napkin Set (6-Pc)', 'Bộ 6 khăn ăn vải cotton thêu hoa sen', 29, 0.24, [22, 18, 4]],
      ['Silk Hair Scrunchie Set Natural Botanical Dye (4-Pc)', 'Bộ 4 dây buộc tóc lụa nhuộm thảo mộc', 16, 0.08, [16, 12, 3]],
      ['Highland Brocade Tote Bag Artisan Weave', 'Túi tote thổ cẩm Tây Nguyên dệt tay', 39, 0.32, [32, 26, 5]],
      ['Van Phuc Jacquard Silk Shawl Emerald', 'Khăn choàng lụa gấm Vạn Phúc xanh ngọc', 54, 0.18, [26, 18, 3]],
      ['Hand-Quilted Cotton Tea Cozy Vietnamese Motif', 'Chụp giữ ấm bình trà chần bông thêu tay', 24, 0.18, [22, 20, 5]],
      ['Brocade Passport Holder & Luggage Tag Set', 'Bộ bọc hộ chiếu & thẻ hành lý thổ cẩm', 22, 0.12, [18, 13, 3]]
    ]
  }
};

function pickProductImages(catKey, nameEn, fallbackList, idx) {
  const n = nameEn.toLowerCase();
  let primary = fallbackList[idx % fallbackList.length];
  if (catKey === 'handicrafts') {
    if (n.includes('lamp') || n.includes('mirror') || n.includes('chime') || n.includes('candle')) {
      primary = '/images/products/handicrafts-lamp.jpg';
    } else if (n.includes('basket') || n.includes('banneton') || n.includes('cushion') || n.includes('bag')) {
      primary = '/images/products/handicrafts-basket.jpg';
    } else if (n.includes('tray') || n.includes('bowl') || n.includes('stand')) {
      primary = '/images/products/handicrafts-tray.jpg';
    } else {
      primary = '/images/products/handicrafts-decor.jpg';
    }
  } else if (catKey === 'ceramics') {
    if (n.includes('teapot') || n.includes('tea caddy') || n.includes('matcha') || n.includes('pitcher')) {
      primary = '/images/products/ceramics-teapot.jpg';
    } else if (n.includes('vase') || n.includes('plate') || n.includes('planter') || n.includes('incense') || n.includes('diffuser')) {
      primary = '/images/products/ceramics-vase.jpg';
    } else {
      primary = '/images/products/ceramics-tableware.jpg';
    }
  } else if (catKey === 'coffee_tea') {
    if (n.includes('phin') || n.includes('drip') || n.includes('cold brew') || n.includes('egg coffee')) {
      primary = '/images/products/coffee-phin.jpg';
    } else if (n.includes('lotus') || n.includes('jasmine') || n.includes('herbal') || n.includes('artichoke')) {
      primary = '/images/products/tea-lotus.jpg';
    } else if (n.includes('tea')) {
      primary = '/images/products/tea-shantuyet.jpg';
    } else {
      primary = '/images/products/coffee-beans.jpg';
    }
  } else if (catKey === 'silk_textiles') {
    if (n.includes('pillow') || n.includes('mask') || n.includes('scrunchie') || n.includes('napkin')) {
      primary = '/images/products/silk-pillow.jpg';
    } else if (n.includes('indigo') || n.includes('brocade') || n.includes('hemp') || n.includes('cushion') || n.includes('tote') || n.includes('clutch') || n.includes('passport') || n.includes('runner') || n.includes('cozy')) {
      primary = '/images/products/brocade-indigo.jpg';
    } else {
      primary = '/images/products/silk-scarf.jpg';
    }
  }
  return [primary];
}

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export async function runSeed({ force = false } = {}) {
  const existingProducts = await Product.countDocuments();
  if (existingProducts > 0 && !force) {
    console.log(`[Seed] Database already populated (${existingProducts} products). Skipping seed.`);
    return;
  }

  console.log('[Seed] Populating VietBridge Export database (64 products, 450 orders, 3600+ events)...');
  const rng = mulberry32(20261215);

  if (force) {
    await Promise.all([
      User.deleteMany({}),
      CountryConfig.deleteMany({}),
      Product.deleteMany({}),
      Voucher.deleteMany({}),
      Order.deleteMany({}),
      CustomsDocument.deleteMany({}),
      EventLog.deleteMany({}),
      EmailCampaign.deleteMany({}),
      AuditLog.deleteMany({}),
      PayoutRequest.deleteMany({}),
      Conversation.deleteMany({}),
      DirectMessage.deleteMany({})
    ]);
  }

  // 1. Exchange Rates (live API with fallback)
  const fx = await getExchangeRates(true);

  // 2. Countries
  await CountryConfig.insertMany(COUNTRIES_DATA);
  const countryMap = new Map(COUNTRIES_DATA.map((c) => [c.code, c]));

  // 3. Users (4 roles: admin, operator, 8 sellers, 14 international customers)
  const [adminHash, opHash, sellerHash, buyerHash] = await Promise.all([
    bcrypt.hash('Admin@123', 10),
    bcrypt.hash('Operator@123', 10),
    bcrypt.hash('Seller@123', 10),
    bcrypt.hash('Buyer@123', 10)
  ]);

  const adminUser = await User.create({
    name: 'Nguyen Minh Tuan (Admin)',
    email: 'admin@vietbridge.vn',
    passwordHash: adminHash,
    role: 'admin',
    preferredLang: 'vi',
    preferredCurrency: 'USD',
    country: 'US',
    timezone: 'Asia/Ho_Chi_Minh'
  });

  const operatorUser = await User.create({
    name: 'Tran Thu Ha (Export Ops)',
    email: 'operator@vietbridge.vn',
    passwordHash: opHash,
    role: 'operator',
    preferredLang: 'vi',
    preferredCurrency: 'USD',
    country: 'US',
    timezone: 'Asia/Ho_Chi_Minh'
  });

  const sellerSeeds = [
    { email: 'seller@vietbridge.vn', name: 'Le Van Hung', shopName: 'HTX May Tre Phu Vinh', originProvince: 'Ha Noi', category: 'handicrafts' },
    { email: 'quangnam.craft@vietbridge.vn', name: 'Pham Thi Lan', shopName: 'Quang Nam Bamboo Guild', originProvince: 'Quang Nam', category: 'handicrafts' },
    { email: 'battrang.ceramic@vietbridge.vn', name: 'Vu Duc Anh', shopName: 'Bat Trang Minh Tam Kiln', originProvince: 'Ha Noi', category: 'ceramics' },
    { email: 'chudau.pottery@vietbridge.vn', name: 'Do Hoang Nam', shopName: 'Chu Dau Heritage Ceramics', originProvince: 'Hai Duong', category: 'ceramics' },
    { email: 'caudat.coffee@vietbridge.vn', name: 'Nguyen Quoc Bao', shopName: 'Cau Dat Highland Roasters', originProvince: 'Lam Dong', category: 'coffee_tea' },
    { email: 'shantuyet.tea@vietbridge.vn', name: 'Hoang Mai Chi', shopName: 'Ha Giang Ancient Tea Co-op', originProvince: 'Ha Giang', category: 'coffee_tea' },
    { email: 'vanphuc.silk@vietbridge.vn', name: 'Bui Thanh Tam', shopName: 'Van Phuc Artisan Silk House', originProvince: 'Ha Noi', category: 'silk_textiles' },
    { email: 'sapa.brocade@vietbridge.vn', name: 'Giang A Pao', shopName: 'Sa Pa Indigo Brocade Collective', originProvince: 'Lao Cai', category: 'silk_textiles' }
  ];

  const sellers = await User.insertMany(
    sellerSeeds.map((s) => ({
      name: s.name,
      email: s.email,
      passwordHash: sellerHash,
      role: 'seller',
      shopName: s.shopName,
      originProvince: s.originProvince,
      preferredLang: 'vi',
      preferredCurrency: 'USD',
      country: 'VN',
      timezone: 'Asia/Ho_Chi_Minh'
    }))
  );

  const sellersByCategory = {
    handicrafts: [sellers[0], sellers[1]],
    ceramics: [sellers[2], sellers[3]],
    coffee_tea: [sellers[4], sellers[5]],
    silk_textiles: [sellers[6], sellers[7]]
  };

  const buyerSeeds = [
    { name: 'Emily Carter', email: 'buyer@vietbridge.com', country: 'US', city: 'New York', street: '412 Mercer St', postalCode: '10013' },
    { name: 'Michael Reynolds', email: 'm.reynolds@usmail.test', country: 'US', city: 'San Francisco', street: '745 Mission St', postalCode: '94103' },
    { name: 'Sarah Jenkins', email: 's.jenkins@ukmail.test', country: 'GB', city: 'London', street: '28 Shoreditch High St', postalCode: 'E1 6PG' },
    { name: 'Lukas Weber', email: 'lukas.weber@demail.test', country: 'DE', city: 'Berlin', street: 'Torstrasse 112', postalCode: '10119' },
    { name: 'Hannah Fischer', email: 'h.fischer@demail.test', country: 'DE', city: 'Munich', street: 'Sendlinger Str 45', postalCode: '80331' },
    { name: 'Camille Laurent', email: 'camille@frmail.test', country: 'FR', city: 'Paris', street: '19 Rue de Turenne', postalCode: '75004' },
    { name: 'Kenji Takahashi', email: 'kenji.t@jpmail.test', country: 'JP', city: 'Tokyo', street: '3-14-5 Aoyama Minato-ku', postalCode: '107-0062' },
    { name: 'Yuki Sato', email: 'yuki.sato@jpmail.test', country: 'JP', city: 'Osaka', street: '2-8-1 Namba Chuo-ku', postalCode: '542-0076' },
    { name: 'Liam OConnor', email: 'liam@aumail.test', country: 'AU', city: 'Sydney', street: '88 Crown St Surry Hills', postalCode: '2010' },
    { name: 'Chloe Tremblay', email: 'chloe@camail.test', country: 'CA', city: 'Toronto', street: '310 Queen St West', postalCode: 'M5V 2A2' },
    { name: 'Wei Ming Tan', email: 'weiming@sgmail.test', country: 'SG', city: 'Singapore', street: '45 Tiong Bahru Rd', postalCode: '160045' },
    { name: 'Min-Jun Kim', email: 'minjun@krmail.test', country: 'KR', city: 'Seoul', street: '124 Garosu-gil Gangnam-gu', postalCode: '06035' },
    { name: 'Sanne de Vries', email: 'sanne@nlmail.test', country: 'NL', city: 'Amsterdam', street: 'Prinsengracht 215', postalCode: '1015 DT' },
    { name: 'Marc Keller', email: 'marc@chmail.test', country: 'CH', city: 'Zurich', street: 'Bahnhofstrasse 71', postalCode: '8001' },
    { name: 'Omar Al-Mansoori', email: 'omar@aemail.test', country: 'AE', city: 'Dubai', street: 'Al Wasl Rd Jumeirah 1', postalCode: '00000' }
  ];

  const buyers = await User.insertMany(
    buyerSeeds.map((b) => {
      const cfg = countryMap.get(b.country);
      return {
        name: b.name,
        email: b.email,
        passwordHash: buyerHash,
        role: 'customer',
        preferredLang: 'en',
        preferredCurrency: cfg.currency,
        country: b.country,
        timezone: cfg.timezone,
        shippingAddress: {
          fullName: b.name,
          street: b.street,
          city: b.city,
          postalCode: b.postalCode,
          country: b.country,
          phone: '+1-555-0148'
        },
        savedAddresses: [
          {
            label: 'Home',
            fullName: b.name,
            phone: '+1-555-0148',
            street: b.street,
            city: b.city,
            postalCode: b.postalCode,
            country: b.country,
            isDefault: true
          }
        ]
      };
    })
  );

  // 4. 64 Bilingual Export Products
  const productDocs = [];
  let skuCounter = 1001;
  for (const [catKey, catData] of Object.entries(CATEGORY_CATALOG)) {
    catData.items.forEach((entry, idx) => {
      const [nameEn, nameVi, priceUSD, weightKg, dims, customHs] = entry;
      const lowerName = `${nameEn} ${nameVi}`.toLowerCase();
      let seller = sellersByCategory[catKey][idx % 2];
      if (catKey === 'coffee_tea') {
        seller = lowerName.includes('tea') || lowerName.includes('trà') || lowerName.includes('shan tuyet') || lowerName.includes('ha giang')
          ? sellers[5] // Ha Giang Ancient Tea Co-op
          : sellers[4]; // Cau Dat Highland Roasters
      } else if (catKey === 'ceramics') {
        seller = lowerName.includes('chu dau') || lowerName.includes('chu đậu')
          ? sellers[3]
          : sellers[2];
      } else if (catKey === 'handicrafts') {
        seller = lowerName.includes('quang nam') || lowerName.includes('quảng nam') || lowerName.includes('hoi an') || lowerName.includes('hội an')
          ? sellers[1]
          : sellers[0];
      } else if (catKey === 'silk_textiles') {
        seller = lowerName.includes('sa pa') || lowerName.includes('sapa') || lowerName.includes('brocade') || lowerName.includes('thổ cẩm') || lowerName.includes('indigo')
          ? sellers[7]
          : sellers[6];
      }
      const sku = `VB-${catKey.slice(0, 3).toUpperCase()}-${skuCounter++}`;
      const hsCode = customHs || catData.hsCode;
      productDocs.push({
        sku,
        slug: slugify(nameEn),
        name: { en: nameEn, vi: nameVi },
        shortDesc: {
          en: `Export-grade ${nameEn} crafted in ${seller.originProvince}, Vietnam. Ships worldwide with automated customs clearance.`,
          vi: `${nameVi} chuẩn xuất khẩu từ ${seller.originProvince}, Việt Nam. Giao quốc tế kèm ước tính thuế & chứng từ hải quan ký số.`
        },
        description: {
          en: `Handcrafted directly by ${seller.shopName} (${seller.originProvince}, Vietnam). Packed at VietBridge Export Hub in moisture-resistant double-wall export cartons. Classified under HS Code ${hsCode} for transparent international duty estimation and seamless customs declaration. Micro-B2B tier pricing available for boutiques and global resellers.`,
          vi: `Sản phẩm được chế tác trực tiếp bởi ${seller.shopName} (${seller.originProvince}, Việt Nam), gom hàng và đóng gói chuẩn xuất khẩu tại VietBridge Export Hub. Phân loại rõ mã HS ${hsCode} giúp tự động tính thuế nhập khẩu & phát hành bộ chứng từ Commercial Invoice / Packing List có chữ ký số RSA-2048. Có giá sỉ ưu đãi cho tiểu thương quốc tế.`
        },
        category: catKey,
        hsCode,
        originProvince: seller.originProvince,
        sellerId: seller._id,
        sellerName: seller.shopName,
        priceUSD,
        compareAtPriceUSD: idx < 3 ? Number((priceUSD * 1.22).toFixed(2)) : null,
        tierPricing: [
          { minQty: 5, priceUSD: Number((priceUSD * 0.92).toFixed(2)) },
          { minQty: 15, priceUSD: Number((priceUSD * 0.84).toFixed(2)) }
        ],
        variants: idx < 2
          ? [
              { sku: `${sku}-S`, labelEn: 'Standard', labelVi: 'Tiêu chuẩn', priceUSD, stock: 25 + Math.floor(rng() * 40), weightKg },
              { sku: `${sku}-L`, labelEn: 'Gift Set / Large', labelVi: 'Hộp quà / Cỡ lớn', priceUSD: Number((priceUSD * 1.35).toFixed(2)), stock: 12 + Math.floor(rng() * 25), weightKg: Number((weightKg * 1.25).toFixed(2)) }
            ]
          : [],
        weightKg,
        dimensionsCm: { length: dims[0], width: dims[1], height: dims[2] },
        stock: 35 + Math.floor(rng() * 140),
        images: pickProductImages(catKey, nameEn, catData.images, idx),
        tags: ['vietnam-export', catKey, seller.originProvince.toLowerCase(), `hs-${hsCode}`],
        rating: 0,
        reviewCount: 0,
        featured: idx < 3,
        isActive: true
      });
    });
  }

  const products = await Product.insertMany(productDocs);

  // 5. Vouchers
  const nextYear = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  await Voucher.insertMany([
    {
      code: 'WELCOMEUS10',
      description: { vi: 'Giảm 10% cho khách Mỹ & Canada từ $40', en: '10% off orders over $40 to US & Canada' },
      discountType: 'percent',
      discountValue: 10,
      minOrderUSD: 40,
      applicableCountries: ['US', 'CA'],
      utmCampaign: 'us_craft_q4',
      expiresAt: nextYear
    },
    {
      code: 'EUCRAFT15',
      description: { vi: 'Giảm 15% đơn hàng xuất khẩu sang EU & UK từ $80', en: '15% off EU & UK orders over $80' },
      discountType: 'percent',
      discountValue: 15,
      minOrderUSD: 80,
      applicableCountries: ['DE', 'FR', 'NL', 'GB', 'CH'],
      utmCampaign: 'eu_coffee_export',
      expiresAt: nextYear
    },
    {
      code: 'FREESHIP120',
      description: { vi: 'Miễn phí vận chuyển quốc tế cho đơn từ $120', en: 'Free international shipping on orders $120+' },
      discountType: 'free_shipping',
      discountValue: 100,
      minOrderUSD: 120,
      applicableCountries: [],
      utmCampaign: 'cart_recovery',
      expiresAt: nextYear
    },
    {
      code: 'GLOBAL15',
      description: { vi: 'Giảm trực tiếp $15 cho đơn xuất khẩu toàn cầu từ $90', en: '$15 off global export orders $90+' },
      discountType: 'fixed_usd',
      discountValue: 15,
      minOrderUSD: 90,
      applicableCountries: [],
      utmCampaign: 'global_launch',
      expiresAt: nextYear
    },
    {
      code: 'JPTEA10',
      description: { vi: 'Giảm 10% đặc sản Việt Nam giao tới Nhật, Hàn Quốc & Singapore', en: '10% off Vietnamese specialties to Japan, Korea & Singapore' },
      discountType: 'percent',
      discountValue: 10,
      minOrderUSD: 35,
      applicableCountries: ['JP', 'KR', 'SG'],
      utmCampaign: 'apac_specialty',
      expiresAt: nextYear
    }
  ]);

  // 6. Seed 450 Orders across the past 6 months (180 days)
  const countryWeights = [
    ['US', 24], ['DE', 13], ['GB', 12], ['JP', 11], ['AU', 10],
    ['FR', 7], ['CA', 7], ['SG', 5], ['KR', 4], ['NL', 3], ['CH', 2], ['AE', 2]
  ];
  const weightedCountryPool = [];
  for (const [code, w] of countryWeights) {
    for (let i = 0; i < w; i++) weightedCountryPool.push(code);
  }

  const utmChannels = [
    { source: 'google_ads', medium: 'cpc', campaign: 'us_craft_q4', weight: 28 },
    { source: 'organic_seo', medium: 'hreflang_search', campaign: 'intl_seo', weight: 24 },
    { source: 'email_timezone', medium: 'email', campaign: 'tz_morning_recovery', weight: 19 },
    { source: 'meta_intl', medium: 'paid_social', campaign: 'eu_coffee_export', weight: 15 },
    { source: 'pinterest', medium: 'social', campaign: 'artisan_decor', weight: 8 },
    { source: 'direct', medium: 'none', campaign: 'direct', weight: 6 }
  ];
  const utmPool = [];
  for (const u of utmChannels) {
    for (let i = 0; i < u.weight; i++) utmPool.push(u);
  }

  const nowMs = Date.now();
  const sixMonthsMs = 180 * 24 * 3600 * 1000;
  const seededOrders = [];

  for (let i = 0; i < 450; i++) {
    // Upward growth trend across 6 months (more recent months have slightly higher density)
    const skew = Math.pow(rng(), 0.78);
    const createdAt = new Date(nowMs - skew * sixMonthsMs);

    const countryCode = weightedCountryPool[Math.floor(rng() * weightedCountryPool.length)];
    const countryCfg = countryMap.get(countryCode);
    const matchingBuyers = buyers.filter((b) => b.country === countryCode);
    const buyer = matchingBuyers[Math.floor(rng() * matchingBuyers.length)] || buyers[0];

    const numItems = rng() < 0.55 ? 1 : rng() < 0.85 ? 2 : 3;
    const picked = [];
    const usedIdx = new Set();
    for (let j = 0; j < numItems; j++) {
      let pIdx = Math.floor(rng() * products.length);
      while (usedIdx.has(pIdx)) pIdx = (pIdx + 1) % products.length;
      usedIdx.add(pIdx);
      const prod = products[pIdx];
      const qty = rng() < 0.72 ? 1 : rng() < 0.9 ? 2 : 5; // occasional Micro-B2B small batch!
      const unitPriceUSD = qty >= 5 ? prod.tierPricing[0].priceUSD : prod.priceUSD;
      picked.push({
        productId: prod._id,
        sku: prod.sku,
        slug: prod.slug,
        nameEn: prod.name.en,
        nameVi: prod.name.vi,
        category: prod.category,
        hsCode: prod.hsCode,
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        originProvince: prod.originProvince,
        qty,
        unitPriceUSD,
        lineTotalUSD: Number((unitPriceUSD * qty).toFixed(2)),
        weightKg: prod.weightKg,
        dimensionsCm: prod.dimensionsCm
      });
    }

    const subtotalUSD = Number(picked.reduce((s, x) => s + x.lineTotalUSD, 0).toFixed(2));
    const actualWeightKg = Number(picked.reduce((s, x) => s + x.weightKg * x.qty, 0).toFixed(2));
    const volumetricWeightKg = Number(
      picked.reduce(
        (s, x) => s + ((x.dimensionsCm.length * x.dimensionsCm.width * x.dimensionsCm.height) / 5000) * x.qty,
        0
      ).toFixed(2)
    );
    const chargeableWeightKg = Math.max(0.5, Math.ceil(Math.max(actualWeightKg, volumetricWeightKg) * 2) / 2);

    const carrierPickRoll = rng();
    const carrierObj =
      carrierPickRoll < 0.42
        ? countryCfg.carriers[0] // DHL
        : carrierPickRoll < 0.68
        ? countryCfg.carriers[1] // FedEx
        : carrierPickRoll < 0.83
        ? countryCfg.carriers[2] // UPS
        : countryCfg.carriers[3]; // EMS

    const extraSteps = Math.max(0, Math.round((chargeableWeightKg - 0.5) * 2));
    const rawShip = (carrierObj.baseFeeUSD + extraSteps * carrierObj.perHalfKgUSD) * (1 + carrierObj.fuelSurchargeRate);
    const shippingFeeUSD =
      subtotalUSD >= countryCfg.freeShippingThresholdUSD && carrierObj.code === 'EMS'
        ? 0
        : Number(rawShip.toFixed(2));

    const aboveDeMinimis = subtotalUSD > countryCfg.deMinimisUSD;
    const importDutyUSD = aboveDeMinimis
      ? Number(
          picked
            .reduce((s, x) => s + x.lineTotalUSD * (countryCfg.dutyRatesByHs[x.hsCode.slice(0, 4)] ?? 0.05), 0)
            .toFixed(2)
        )
      : 0;
    const vatUSD = Number(((subtotalUSD + shippingFeeUSD + importDutyUSD) * countryCfg.vatRate).toFixed(2));
    const discountUSD = rng() < 0.22 ? Number((subtotalUSD * 0.1).toFixed(2)) : 0;
    const totalUSD = Number(Math.max(10, subtotalUSD + shippingFeeUSD + importDutyUSD + vatUSD - discountUSD).toFixed(2));
    const rate = fx.rates[countryCfg.currency] || 1;
    const totalLocal = Number((totalUSD * rate).toFixed(countryCfg.currency === 'JPY' || countryCfg.currency === 'KRW' ? 0 : 2));
    const shippingToOrderRatio = Number((shippingFeeUSD / Math.max(1, subtotalUSD)).toFixed(4));

    const ageDays = (nowMs - createdAt.getTime()) / (24 * 3600 * 1000);
    const isCancelled = rng() < 0.045;
    let status = 'delivered';
    if (isCancelled) status = 'cancelled';
    else if (ageDays < 1.5) status = 'processing';
    else if (ageDays < 3.5) status = 'customs_clearance';
    else if (ageDays < 7) status = 'in_transit';

    const customsHours = Number((carrierObj.avgCustomsHours * (0.72 + rng() * 0.6)).toFixed(1));
    const transitHours = Number(((carrierObj.minDays + rng() * (carrierObj.maxDays - carrierObj.minDays)) * 24).toFixed(1));
    const utm = utmPool[Math.floor(rng() * utmPool.length)];
    const orderNumber = `VB-2026-${String(1001 + i).padStart(4, '0')}`;
    const provider = rng() < 0.78 ? 'stripe_sandbox' : 'vietqr_dynamic';
    const ts = createdAt.getTime();

    const voucherCode =
      discountUSD > 0
        ? ['US', 'CA'].includes(countryCode)
          ? 'WELCOMEUS10'
          : ['DE', 'FR', 'NL', 'GB', 'CH'].includes(countryCode)
          ? 'EUCRAFT15'
          : ['JP', 'KR', 'SG'].includes(countryCode)
          ? 'JPTEA10'
          : 'GLOBAL15'
        : shippingFeeUSD === 0 && subtotalUSD >= 120
        ? 'FREESHIP120'
        : '';

    const uniqueSellerIds = [...new Set(picked.map((x) => String(x.sellerId)))];
    const readySellerIds = ['packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered'].includes(status)
      ? uniqueSellerIds
      : [];

    const packedAt = new Date(ts + 16 * 3600 * 1000);
    const customsStartAt = new Date(ts + 24 * 3600 * 1000);
    const clearedAt = new Date(customsStartAt.getTime() + customsHours * 3600 * 1000);
    const inTransitAt = new Date(clearedAt.getTime() + 4 * 3600 * 1000);
    const deliveredAt = new Date(inTransitAt.getTime() + transitHours * 3600 * 1000);

    const timeline = [
      { status: 'paid', location: 'VietBridge Export Hub (HCMC)', note: 'Payment HMAC verified', timestamp: createdAt }
    ];
    if (status === 'cancelled') {
      timeline.push({
        status: 'cancelled',
        location: 'VietBridge Export Hub (HCMC)',
        note: 'Order cancelled prior to dispatch',
        timestamp: new Date(ts + 6 * 3600 * 1000)
      });
    } else if (status === 'processing') {
      timeline.push({
        status: 'processing',
        location: 'Vietnamese Craft Workshop',
        note: 'Workshop preparing export packaging',
        timestamp: new Date(ts + 4 * 3600 * 1000)
      });
    } else {
      timeline.push({
        status: 'packed',
        location: 'VietBridge Export Hub (HCMC)',
        note: 'Export carton sealed & weighed',
        timestamp: packedAt
      });
      timeline.push({
        status: 'customs_clearance',
        location: countryCfg.customsHubName,
        note: `Customs declaration submitted (${customsHours}h)`,
        timestamp: customsStartAt
      });
      if (['cleared', 'in_transit', 'delivered'].includes(status)) {
        timeline.push({
          status: 'cleared',
          location: countryCfg.customsHubName,
          note: 'Customs cleared & released to carrier',
          timestamp: clearedAt
        });
      }
      if (['in_transit', 'delivered'].includes(status)) {
        timeline.push({
          status: 'in_transit',
          location: `${carrierObj.name} Regional Hub`,
          note: `In transit to ${buyer.shippingAddress.city}, ${countryCode}`,
          timestamp: inTransitAt
        });
      }
      if (status === 'delivered') {
        timeline.push({
          status: 'delivered',
          location: `${buyer.shippingAddress.city}, ${countryCode}`,
          note: `Delivered via ${carrierObj.name}`,
          timestamp: deliveredAt
        });
      }
    }

    seededOrders.push({
      orderNumber,
      userId: buyer._id,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerTimezone: buyer.timezone,
      shippingAddress: {
        fullName: buyer.name,
        street: buyer.shippingAddress.street,
        city: buyer.shippingAddress.city,
        postalCode: buyer.shippingAddress.postalCode,
        country: countryCode,
        phone: buyer.shippingAddress.phone
      },
      items: picked,
      readySellerIds,
      destinationCountry: countryCode,
      currency: countryCfg.currency,
      exchangeRateAtOrder: rate,
      incoterms: 'DDP',
      carrier: carrierObj.code,
      carrierName: carrierObj.name,
      actualWeightKg,
      volumetricWeightKg,
      chargeableWeightKg,
      subtotalUSD,
      shippingFeeUSD,
      importDutyUSD,
      vatUSD,
      discountUSD,
      voucherCode,
      totalUSD,
      totalLocal,
      shippingToOrderRatio,
      status,
      ...(status === 'delivered' && { deliveredAt }),
      ...(isCancelled && {
        cancelledAt: timeline.at(-1).timestamp,
        cancellation: {state:'completed', refundUSD: totalUSD, refundedAt: timeline.at(-1).timestamp}
      }),
      customsHours: isCancelled ? 0 : customsHours,
      transitHours: isCancelled ? 0 : transitHours,
      timeline,
      payment: {
        provider,
        sandboxRef: `SBX-${orderNumber}`,
        hmacSignature: createPaymentSignature({
          orderRef: orderNumber,
          amountUSD: totalUSD,
          currency: countryCfg.currency,
          provider,
          timestamp: ts
        }),
        integrityVerified: true,
        paidAt: createdAt,
        status: 'succeeded'
      },
      utm: { source: utm.source, medium: utm.medium, campaign: utm.campaign },
      createdAt,
      updatedAt: createdAt
    });
  }

  const insertedOrders = await Order.insertMany(seededOrders);

  // Sync Voucher.usedCount strictly from real seeded Orders in DB
  const voucherUsageAgg = await Order.aggregate([
    { $match: { status: { $ne: 'cancelled' }, voucherCode: { $nin: ['', null] } } },
    { $group: { _id: '$voucherCode', count: { $sum: 1 } } }
  ]);
  await Promise.all(
    voucherUsageAgg.map((v) =>
      Voucher.updateOne({ code: v._id }, { $set: { usedCount: v.count } })
    )
  );

  // Sign official RSA-2048 Customs Documents for the 35 most recent non-cancelled orders (others auto-generate on demand!)
  const recentOrders = [...insertedOrders]
    .filter((o) => o.status !== 'cancelled')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 35);

  for (const ord of recentOrders) {
    const doc = await createSignedCustomsDocument(ord);
    ord.documentId = doc._id;
    ord.documentNumber = doc.docNumber;
    await ord.save();
  }

  // 7. Seed 3,600+ Event & Traffic Logs with clear Shipping Fee -> Cart Abandonment correlation
  const eventDocs = [];
  const devices = ['desktop', 'desktop', 'mobile', 'mobile', 'tablet'];

  // Purchase events matching real orders
  for (const ord of insertedOrders) {
    if (ord.status === 'cancelled') continue;
    const sess = `sess-${ord.orderNumber}`;
    eventDocs.push(
      {
        sessionId: sess,
        userId: ord.userId,
        eventType: 'add_to_cart',
        path: `/en/products/${ord.items[0].slug}`,
        category: ord.items[0].category,
        country: ord.destinationCountry,
        currency: ord.currency,
        cartValueUSD: ord.subtotalUSD,
        shippingFeeUSD: ord.shippingFeeUSD,
        shippingRatio: ord.shippingToOrderRatio,
        utmSource: ord.utm.source,
        utmMedium: ord.utm.medium,
        utmCampaign: ord.utm.campaign,
        deviceType: devices[Math.floor(rng() * devices.length)],
        createdAt: new Date(ord.createdAt.getTime() - 900_000)
      },
      {
        sessionId: sess,
        userId: ord.userId,
        eventType: 'page_view',
        path: '/en',
        category: ord.items[0].category,
        country: ord.destinationCountry,
        currency: ord.currency,
        utmSource: ord.utm.source,
        utmMedium: ord.utm.medium,
        utmCampaign: ord.utm.campaign,
        deviceType: devices[Math.floor(rng() * devices.length)],
        createdAt: new Date(ord.createdAt.getTime() - 900_000)
      },
      {
        sessionId: sess,
        userId: ord.userId,
        eventType: 'begin_checkout',
        path: '/en/checkout',
        category: ord.items[0].category,
        country: ord.destinationCountry,
        currency: ord.currency,
        cartValueUSD: ord.subtotalUSD,
        shippingFeeUSD: ord.shippingFeeUSD,
        shippingRatio: ord.shippingToOrderRatio,
        utmSource: ord.utm.source,
        utmMedium: ord.utm.medium,
        utmCampaign: ord.utm.campaign,
        deviceType: devices[Math.floor(rng() * devices.length)],
        createdAt: new Date(ord.createdAt.getTime() - 300_000)
      },
      {
        sessionId: sess,
        userId: ord.userId,
        eventType: 'purchase',
        path: '/en/checkout',
        category: ord.items[0].category,
        country: ord.destinationCountry,
        currency: ord.currency,
        cartValueUSD: ord.subtotalUSD,
        shippingFeeUSD: ord.shippingFeeUSD,
        shippingRatio: ord.shippingToOrderRatio,
        utmSource: ord.utm.source,
        utmMedium: ord.utm.medium,
        utmCampaign: ord.utm.campaign,
        deviceType: devices[Math.floor(rng() * devices.length)],
        createdAt: ord.createdAt
      }
    );
  }

  // Simulated browsing + shipping estimation + realistic cart abandonment by country & shipping ratio
  const countryAbandonProfiles = {
    US: { baseShipRatio: 0.31, abandonProb: 0.64 },
    CA: { baseShipRatio: 0.35, abandonProb: 0.69 },
    DE: { baseShipRatio: 0.29, abandonProb: 0.60 },
    FR: { baseShipRatio: 0.30, abandonProb: 0.62 },
    GB: { baseShipRatio: 0.28, abandonProb: 0.58 },
    AU: { baseShipRatio: 0.27, abandonProb: 0.56 },
    CH: { baseShipRatio: 0.33, abandonProb: 0.65 },
    NL: { baseShipRatio: 0.26, abandonProb: 0.54 },
    AE: { baseShipRatio: 0.23, abandonProb: 0.47 },
    JP: { baseShipRatio: 0.16, abandonProb: 0.33 },
    KR: { baseShipRatio: 0.15, abandonProb: 0.31 },
    SG: { baseShipRatio: 0.11, abandonProb: 0.24 }
  };

  const categories = ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'];

  for (let i = 0; i < 1200; i++) {
    const createdAt = new Date(nowMs - Math.pow(rng(), 0.85) * sixMonthsMs);
    const countryCode = weightedCountryPool[Math.floor(rng() * weightedCountryPool.length)];
    const cfg = countryMap.get(countryCode);
    const profile = countryAbandonProfiles[countryCode];
    const cat = categories[Math.floor(rng() * categories.length)];
    const utm = utmPool[Math.floor(rng() * utmPool.length)];
    const sess = `browse-${i}`;
    const dev = devices[Math.floor(rng() * devices.length)];

    eventDocs.push({
      sessionId: sess,
      eventType: 'page_view',
      path: `/en/catalog?category=${cat}`,
      category: cat,
      country: countryCode,
      currency: cfg.currency,
      utmSource: utm.source,
      utmMedium: utm.medium,
      utmCampaign: utm.campaign,
      deviceType: dev,
      createdAt
    });

    const viewedProduct = rng() < 0.78;
    if (viewedProduct) {
      eventDocs.push({
        sessionId: sess,
        eventType: 'product_view',
        path: `/en/products/${cat}`,
        category: cat,
        country: countryCode,
        currency: cfg.currency,
        utmSource: utm.source,
        utmMedium: utm.medium,
        utmCampaign: utm.campaign,
        deviceType: dev,
        createdAt: new Date(createdAt.getTime() + 45_000)
      });
    }

    // Cart + shipping estimate + abandonment (heavier ceramics have higher shipping ratio)
    if (viewedProduct && rng() < 0.52) {
      const catFactor = cat === 'ceramics' ? 1.28 : cat === 'handicrafts' ? 1.12 : cat === 'silk_textiles' ? 0.72 : 0.85;
      const shipRatio = Number((profile.baseShipRatio * catFactor * (0.85 + rng() * 0.3)).toFixed(3));
      const cartValue = Number((45 + rng() * 140).toFixed(2));
      const shipFee = Number((cartValue * shipRatio).toFixed(2));

      eventDocs.push({
        sessionId: sess,
        eventType: 'add_to_cart',
        path: '/en/cart',
        category: cat,
        country: countryCode,
        currency: cfg.currency,
        cartValueUSD: cartValue,
        shippingFeeUSD: shipFee,
        shippingRatio: shipRatio,
        utmSource: utm.source,
        utmMedium: utm.medium,
        utmCampaign: utm.campaign,
        deviceType: dev,
        createdAt: new Date(createdAt.getTime() + 120_000)
      });

      if (rng() < profile.abandonProb) {
        eventDocs.push({
          sessionId: sess,
          eventType: 'begin_checkout',
          path: '/en/checkout',
          category: cat,
          country: countryCode,
          currency: cfg.currency,
          cartValueUSD: cartValue,
          shippingFeeUSD: shipFee,
          shippingRatio: shipRatio,
          utmSource: utm.source,
          utmMedium: utm.medium,
          utmCampaign: utm.campaign,
          deviceType: dev,
          createdAt: new Date(createdAt.getTime() + 300_000)
        });
        eventDocs.push({
          sessionId: sess,
          eventType: 'cart_abandoned',
          path: '/en/checkout',
          category: cat,
          country: countryCode,
          currency: cfg.currency,
          cartValueUSD: cartValue,
          shippingFeeUSD: shipFee,
          shippingRatio: shipRatio,
          utmSource: utm.source,
          utmMedium: utm.medium,
          utmCampaign: utm.campaign,
          deviceType: dev,
          createdAt: new Date(createdAt.getTime() + 420_000)
        });
      }
    }
  }

  // Add 65 suspicious bot clicks from a fraudulent social_ads cluster (for Security Monitor!)
  const botTime = new Date(nowMs - 3 * 24 * 3600 * 1000);
  for (let b = 0; b < 65; b++) {
    eventDocs.push({
      sessionId: `bot-cluster-${b}`,
      eventType: 'page_view',
      path: '/en/campaigns/us-craft',
      category: 'handicrafts',
      country: 'US',
      currency: 'USD',
      utmSource: 'meta_intl',
      utmMedium: 'paid_social',
      utmCampaign: 'eu_coffee_export',
      deviceType: 'mobile',
      ip: '185.220.101.47',
      isSuspiciousBot: true,
      createdAt: new Date(botTime.getTime() + b * 2000)
    });
  }

  await EventLog.insertMany(eventDocs);

  // 8. Seed 120 Timezone-aware Email Marketing Campaigns (comparing TZ-optimized vs Generic blast)
  const emailDocs = [];
  for (let e = 0; e < 120; e++) {
    const buyer = buyers[e % buyers.length];
    const cfg = countryMap.get(buyer.country);
    const isTzOpt = e < 80; // 80 timezone-optimized, 40 generic blasts
    const roll = rng();
    let status = 'sent';
    if (isTzOpt) {
      status = roll < 0.21 ? 'clicked' : roll < 0.52 ? 'opened' : roll < 0.9 ? 'sent' : 'scheduled';
    } else {
      status = roll < 0.06 ? 'clicked' : roll < 0.20 ? 'opened' : 'sent';
    }
    const createdAt = new Date(nowMs - rng() * 90 * 24 * 3600 * 1000);
    const trig = e % 3 === 0 ? 'cart_recovery' : e % 3 === 1 ? 'order_confirmation' : 'seasonal_promo';
    const targetHour = isTzOpt ? (e % 2 === 0 ? 9 : 19) : (e % 2 === 0 ? 2 : 3);
    emailDocs.push({
      campaignName: isTzOpt ? `Local Golden Hour ${String(targetHour).padStart(2, '0')}:30 (${buyer.country})` : 'Generic VN Time Blast',
      triggerType: trig,
      recipientEmail: buyer.email,
      recipientName: buyer.name,
      country: buyer.country,
      timezone: cfg.timezone,
      language: 'en',
      targetLocalHour: targetHour,
      targetLocalMinute: 30,
      scheduledLocalDisplay: `${createdAt.toISOString().slice(0, 10)} ${String(targetHour).padStart(2, '0')}:30 (${cfg.timezone})`,
      scheduledUtcAt: createdAt,
      sentAt: status === 'scheduled' ? null : createdAt,
      status,
      isTimezoneOptimized: isTzOpt,
      subject:
        trig === 'cart_recovery'
          ? `[VietBridge] Save on shipping to ${buyer.country} with FREESHIP120`
          : trig === 'order_confirmation'
          ? `[VietBridge] Your Export Order & Signed Customs Invoice`
          : `[VietBridge] Handcrafted Vietnamese Goods — Direct to ${buyer.country}`,
      htmlBody: `<p>Hi ${buyer.name}, personalized cross-border offer for ${buyer.country} (${cfg.timezone}).</p>`,
      utmCampaign: isTzOpt ? 'tz_morning_recovery' : 'generic_blast',
      createdAt
    });
  }
  await EmailCampaign.insertMany(emailDocs);

  // 9. Seed 45 Security & Operations Audit Logs
  const auditSeeds = [
    { action: 'BRUTE_FORCE_LOCK', severity: 'critical', actorEmail: 'admin@vietbridge.vn', actorRole: 'guest', ip: '91.134.18.202', country: 'RU', resource: 'POST /api/auth/login', details: { failedAttempts: 5, lockedMinutes: 15 } },
    { action: 'PAYMENT_TAMPER_DETECTED', severity: 'critical', actorEmail: 'suspicious@temp.test', actorRole: 'customer', ip: '45.142.120.11', country: 'US', resource: 'POST /api/orders/checkout', details: { clientClaimedUSD: 1.0, serverCalculatedUSD: 142.5, hmacValid: false } },
    { action: 'BOT_CLICK_BURST', severity: 'critical', actorEmail: 'anonymous', actorRole: 'guest', ip: '185.220.101.47', country: 'US', resource: 'GET /en/campaigns/us-craft', details: { clicksIn2Min: 65, utmSource: 'meta_intl' } },
    { action: 'PAYMENT_TAMPER_DETECTED', severity: 'critical', actorEmail: 'tamper.test@mail.test', actorRole: 'customer', ip: '103.22.14.9', country: 'DE', resource: 'POST /api/orders/checkout', details: { clientClaimedUSD: 5.0, serverCalculatedUSD: 188.2, hmacValid: false } },
    { action: 'ORDER_CANCELLED_ABNORMAL', severity: 'warn', actorEmail: 'm.reynolds@usmail.test', actorRole: 'customer', ip: '73.162.88.14', country: 'US', resource: 'POST /api/orders/cancel', details: { reason: '3 consecutive high-value cancellations in 10 minutes' } },
    { action: 'RBAC_DENIED', severity: 'warn', actorEmail: 'seller@vietbridge.vn', actorRole: 'seller', ip: '113.161.72.44', country: 'VN', resource: 'GET /api/analytics/overview', details: { requiredRoles: ['admin'], actualRole: 'seller' } },
    { action: 'LOGIN_FAILED', severity: 'warn', actorEmail: 'operator@vietbridge.vn', actorRole: 'guest', ip: '118.70.44.91', country: 'VN', resource: 'POST /api/auth/login', details: { attempt: 3 } },
    { action: 'DOCUMENT_SIGNED', severity: 'info', actorEmail: operatorUser.email, actorRole: 'operator', ip: '113.161.72.10', country: 'VN', resource: 'RSA-2048 Signer', details: { algorithm: 'RSA-SHA256', batchCount: 35 } },
    { action: 'ADMIN_CONFIG_UPDATED', severity: 'info', actorEmail: adminUser.email, actorRole: 'admin', ip: '113.161.72.10', country: 'VN', resource: 'PUT /api/countries/US', details: { deMinimisUSD: 800, freeShippingThresholdUSD: 180 } }
  ];

  const expandedAudits = [];
  for (let a = 0; a < 42; a++) {
    const base = auditSeeds[a % auditSeeds.length];
    expandedAudits.push({
      ...base,
      createdAt: new Date(nowMs - Math.floor(rng() * 30 * 24 * 3600 * 1000))
    });
  }
  await AuditLog.insertMany(expandedAudits);

  // 10. Seed Sample Verified Product Reviews
  await Review.deleteMany({});
  const reviewSamplesByCategory = {
    handicrafts: [
      { rating: 5, title: 'Fine natural weaving', comment: 'Double-walled export carton arrived intact in New York. The natural rattan weave and moisture treatment look even better in person.' },
      { rating: 5, title: 'Authentic Vietnamese craft', comment: 'Fast DHL customs clearance and clear Commercial Invoice QR verification.' },
      { rating: 4, title: 'Sturdy export packaging', comment: 'Very pleased with the handwoven finish and warm tone. Delivery took 6 days door-to-door.' },
      { rating: 5, title: 'Popular in our boutique', comment: 'Our customers love the village craft story and consistent HS-coded paperwork.' }
    ],
    ceramics: [
      { rating: 5, title: 'Beautiful glaze craftsmanship', comment: 'Packaging was double-walled with molded foam and arrived intact in New York. Glaze texture looks even better in person.' },
      { rating: 5, title: 'Authentic Bat Trang quality', comment: 'Fast DHL customs clearance and clear Commercial Invoice QR verification.' },
      { rating: 4, title: 'Safe fragile packaging', comment: 'Very pleased with the kiln-fired stoneware finish. Delivery took 6 days door-to-door.' },
      { rating: 5, title: 'Wonderful tea gift set', comment: 'Our boutique customers love the handmade story and consistent HS-coded documents.' }
    ],
    coffee_tea: [
      { rating: 5, title: 'Fresh highland aroma', comment: 'One-way valve bags kept the roast aroma intact all the way to New York. Clean, balanced cup.' },
      { rating: 5, title: 'Smooth customs clearance', comment: 'Fast DHL customs clearance and clear Commercial Invoice QR verification.' },
      { rating: 4, title: 'Well-sealed export tins', comment: 'Very pleased with the freshness and clear origin labeling. Delivery took 6 days door-to-door.' },
      { rating: 5, title: 'Great specialty lot', comment: 'Our cafe guests love the single-origin story and consistent HS-coded documents.' }
    ],
    silk_textiles: [
      { rating: 5, title: 'Soft natural drape', comment: 'Wrapped cleanly in acid-free tissue and arrived intact in New York. Natural dye tones look even richer in person.' },
      { rating: 5, title: 'Authentic mulberry silk', comment: 'Fast DHL customs clearance and clear Commercial Invoice QR verification.' },
      { rating: 4, title: 'Careful boutique packing', comment: 'Very pleased with the handwoven texture and hem stitching. Delivery took 6 days door-to-door.' },
      { rating: 5, title: 'Standout textile gift', comment: 'Our boutique customers love the artisan weaving story and consistent HS-coded documents.' }
    ]
  };
  const reviewDocs = [];
  for (let pIdx = 0; pIdx < products.length; pIdx++) {
    const prod = products[pIdx];
    const samples = reviewSamplesByCategory[prod.category] || reviewSamplesByCategory.handicrafts;
    const numReviews = (pIdx % 3) + 1; // 1 to 3 verified reviews per product so counts always match DB exactly
    for (let rIdx = 0; rIdx < numReviews; rIdx++) {
      const u = buyers[(pIdx + rIdx) % buyers.length];
      const tpl = samples[(pIdx + rIdx) % samples.length];
      reviewDocs.push({
        productId: prod._id,
        userId: u._id,
        authorName: u.name,
        country: u.country || 'US',
        rating: tpl.rating,
        title: tpl.title,
        comment: tpl.comment,
        verifiedPurchase: insertedOrders.some(o => o.status === 'delivered' && String(o.userId) === String(u._id) && o.items.some(i => String(i.productId) === String(prod._id))),
        createdAt: new Date(nowMs - Math.floor(rng() * 60 * 24 * 3600 * 1000))
      });
    }
  }
  await Review.insertMany(reviewDocs);

  // Sync exact rating & reviewCount onto every Product from real Review documents (fixes BUG-05!)
  const reviewAgg = await Review.aggregate([
    { $group: { _id: '$productId', avg: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);
  await Promise.all(
    reviewAgg.map((r) =>
      Product.updateOne(
        { _id: r._id },
        { $set: { rating: Number(r.avg.toFixed(1)), reviewCount: r.count } }
      )
    )
  );

  // 11. Seed Affiliate Partners & Click History (including suspicious click bursts)
  await AffiliatePartner.deleteMany({});
  await AffiliateClick.deleteMany({});
  const partnerSeeds = [
    { code: 'KOL_US_CRAFT', name: 'Hannah Home Studio', channel: 'youtube', country: 'US', commissionRate: 0.08, totalClicks: 420, suspiciousClicks: 14, conversions: 28, revenueUSD: 3840.5, commissionUSD: 307.24, isActive: true },
    { code: 'KOL_EU_COFFEE', name: 'Kaffee Berlin Guide', channel: 'instagram', country: 'DE', commissionRate: 0.1, totalClicks: 315, suspiciousClicks: 6, conversions: 19, revenueUSD: 2290.0, commissionUSD: 229.0, isActive: true },
    { code: 'KOL_JP_CERAMIC', name: 'Kyoto Tea & Clay', channel: 'pinterest', country: 'JP', commissionRate: 0.08, totalClicks: 288, suspiciousClicks: 2, conversions: 24, revenueUSD: 3120.75, commissionUSD: 249.66, isActive: true },
    { code: 'BLOG_AU_HOME', name: 'Southern Living Blog', channel: 'blog', country: 'AU', commissionRate: 0.07, totalClicks: 164, suspiciousClicks: 9, conversions: 11, revenueUSD: 1480.0, commissionUSD: 103.6, isActive: true }
  ];
  await AffiliatePartner.insertMany(partnerSeeds);

  const clickDocs = [];
  for (let c = 0; c < 36; c++) {
    const p = partnerSeeds[c % partnerSeeds.length];
    const suspicious = c < 7;
    clickDocs.push({
      partnerCode: p.code,
      ipHash: suspicious ? 'deadbeef1234567890abcdef' : `validhash${String(c).padStart(15, '0')}`,
      sessionId: `aff-seed-${c}`,
      landingPath: `/en?ref=${p.code}`,
      isSuspicious: suspicious,
      createdAt: new Date(nowMs - Math.floor(rng() * 14 * 24 * 3600 * 1000))
    });
  }
  await AffiliateClick.insertMany(clickDocs);

  await AuditLog.create({
    action: 'AFFILIATE_CLICK_FRAUD',
    severity: 'warn',
    actorEmail: 'anonymous',
    actorRole: 'guest',
    ip: '198.51.100.42',
    country: 'US',
    resource: 'REF:KOL_US_CRAFT',
    details: { partnerCode: 'KOL_US_CRAFT', recentClicks10m: 8, note: 'Seeded burst anomaly' }
  });

  // 12. Seed Unique Workshop Bios, Product Q&A, Wholesale RFQs, Return Claims & Notifications
  const uniqueBios = {
    'seller@vietbridge.vn': {
      vi: 'HTX Mây Tre Phú Vinh (Hà Nội) với hơn 400 năm nghề đan mây tre truyền thống, chuyên xuất khẩu đèn, giỏ và khay decor đạt chuẩn chống ẩm mốc.',
      en: 'Phu Vinh Rattan Cooperative (Hanoi) carries over 400 years of weaving heritage, exporting moisture-treated rattan lamps, baskets, and home trays worldwide.'
    },
    'quangnam.craft@vietbridge.vn': {
      vi: 'Hiệp hội Tre Mỹ nghệ Quảng Nam gần Hội An — chế tác thủ công sản phẩm tre ép, đèn lồng và đồ bàn ăn thân thiện môi trường cho các boutique châu Âu.',
      en: 'Quang Nam Bamboo Guild near Hoi An — crafting eco-friendly pressed bamboo trays, lanterns, and tableware for European & North American boutiques.'
    },
    'battrang.ceramic@vietbridge.vn': {
      vi: 'Lò gốm Minh Tâm Bát Tràng — nung trên 1.250°C bằng men rạn ngọc và men lì không chì, an toàn thực phẩm theo chuẩn FDA/EU, đóng gói xốp đúc chống sốc.',
      en: 'Bat Trang Minh Tam Kiln — kiln-fired above 1,250°C with lead-free celadon & matte glazes, FDA/EU food-safe certified, shipped in custom molded foam.'
    },
    'chudau.pottery@vietbridge.vn': {
      vi: 'Gốm di sản Chu Đậu (Hải Dương) — vẽ lam thủ công từ họa tiết thế kỷ XV, chuyên bình hoa, đĩa treo tường và bộ trà quà tặng ngoại giao.',
      en: 'Chu Dau Heritage Ceramics (Hai Duong) — hand-painted cobalt motifs inspired by 15th-century Vietnamese tradeware, ideal for curated gift collections.'
    },
    'caudat.coffee@vietbridge.vn': {
      vi: 'Xưởng rang Cầu Đất (Lâm Đồng) ở độ cao 1.600m — tuyển chọn Arabica & Robusta rang mộc, đóng túi van một chiều giữ trọn hương khi vận chuyển quốc tế.',
      en: 'Cau Dat Highland Roasters (Lam Dong, 1,600m elevation) — small-batch washed Arabica & fine Robusta sealed in one-way valve bags for global air freight.'
    },
    'shantuyet.tea@vietbridge.vn': {
      vi: 'HTX Trà cổ thụ Hà Giang — thu hái búp trà Shan Tuyết trên rừng mây Tây Côn Lĩnh, chế biến bạch trà và lục trà hữu cơ kèm chứng từ nguồn gốc rõ ràng.',
      en: 'Ha Giang Ancient Tea Co-op — wild-harvested Shan Tuyet buds from high-altitude cloud forests, processed into organic white and green export teas.'
    },
    'vanphuc.silk@vietbridge.vn': {
      vi: 'Nhà lụa Vạn Phúc (Hà Nội) — dệt tơ tằm tự nhiên, nhuộm màu thủ công tinh tế cho khăn choàng, cà vạt và vỏ gối lụa cao cấp xuất khẩu sang Nhật & EU.',
      en: 'Van Phuc Artisan Silk House (Hanoi) — weaving pure mulberry silk scarves, ties, and pillowcases favored by Japanese and European lifestyle buyers.'
    },
    'sapa.brocade@vietbridge.vn': {
      vi: 'Tổ hợp Thổ cẩm Chàm Sa Pa (Lào Cai) — nhuộm chàm tự nhiên và thêu tay của nghệ nhân H’Mông/Dao đỏ, cam kết thương mại công bằng trực tiếp từ bản.',
      en: 'Sa Pa Indigo Brocade Collective (Lao Cai) — natural indigo dyeing and hand embroidery by H’Mong & Red Dao artisans under fair-trade pricing.'
    }
  };
  const uniqueBanners = {
    'seller@vietbridge.vn': '/images/products/handicrafts-lamp.jpg',
    'quangnam.craft@vietbridge.vn': '/images/products/handicrafts-tray.jpg',
    'battrang.ceramic@vietbridge.vn': '/images/products/ceramics-teapot.jpg',
    'chudau.pottery@vietbridge.vn': '/images/products/ceramics-vase.jpg',
    'caudat.coffee@vietbridge.vn': '/images/workshops/workshop-coffee-tea.jpg',
    'shantuyet.tea@vietbridge.vn': '/images/products/tea-shantuyet.jpg',
    'vanphuc.silk@vietbridge.vn': '/images/products/silk-scarf.jpg',
    'sapa.brocade@vietbridge.vn': '/images/products/brocade-indigo.jpg'
  };
  const uniqueMoq = {
    'seller@vietbridge.vn': {
      vi: 'Nhận đơn sỉ từ 5 sp, khắc thẻ thương hiệu từ 20 sp, giao hàng 7–10 ngày.',
      en: 'Wholesale from 5 pcs, custom hangtags from 20 pcs, 7–10 day lead time.'
    },
    'quangnam.craft@vietbridge.vn': {
      vi: 'Sỉ từ 5 bộ, tùy chỉnh kích thước từ 30 bộ, xử lý chống ẩm xuất khẩu.',
      en: 'MOQ 5 sets, custom sizing from 30 sets, export moisture-treated.'
    },
    'battrang.ceramic@vietbridge.vn': {
      vi: 'Sỉ từ 5 bộ trà/bát, đóng xốp đúc chống sốc, nhận men theo yêu cầu từ 25 bộ.',
      en: 'MOQ 5 sets in molded export foam; custom glaze batches from 25 sets.'
    },
    'chudau.pottery@vietbridge.vn': {
      vi: 'Sỉ từ 5 bình/đĩa vẽ lam, kèm hộp quà xuất khẩu, thời gian hoàn thiện 10–14 ngày.',
      en: 'MOQ 5 hand-painted pieces with gift boxes, 10–14 day lead time.'
    },
    'caudat.coffee@vietbridge.vn': {
      vi: 'Rang mới theo đơn từ 5 gói, đóng van 1 chiều 250g/500g/1kg, giao 3–5 ngày.',
      en: 'Roasted to order from 5 bags in one-way valve pouches, 3–5 day dispatch.'
    },
    'shantuyet.tea@vietbridge.vn': {
      vi: 'Sỉ từ 5 hộp thiếc/túi zip bạc, hỗ trợ nhãn phụ tiếng Anh/Nhật từ 20 hộp.',
      en: 'MOQ 5 tins, English/Japanese export labels available from 20 tins.'
    },
    'vanphuc.silk@vietbridge.vn': {
      vi: 'Sỉ từ 5 khăn/vỏ gối lụa, kèm hộp giấy mỹ thuật, nhuộm màu riêng từ 15 chiếc.',
      en: 'MOQ 5 silk pieces in presentation boxes, custom dye lots from 15 pcs.'
    },
    'sapa.brocade@vietbridge.vn': {
      vi: 'Sỉ từ 5 sản phẩm thổ cẩm nhuộm chàm, hoàn thiện thêu tay trong 7–12 ngày.',
      en: 'MOQ 5 hand-embroidered indigo pieces, 7–12 day artisan production.'
    }
  };
  const sellersForBio = await User.find({ role: 'seller' });
  for (const s of sellersForBio) {
    s.workshopBio = uniqueBios[s.email] || {
      vi: `${s.shopName} tại ${s.originProvince} — xưởng thủ công đạt chuẩn xuất khẩu.`,
      en: `${s.shopName} in ${s.originProvince} — export-ready Vietnamese craft workshop.`
    };
    s.workshopBanner = uniqueBanners[s.email] || '/images/products/handicrafts-lamp.jpg';
    s.moqPolicy = uniqueMoq[s.email] || {
      vi: 'Nhận đơn sỉ từ 5 sản phẩm, đóng gói chuẩn xuất khẩu.',
      en: 'Wholesale orders from 5 pieces with export-ready packaging.'
    };
    await s.save();
  }

  // Seed realistic workshop followers & wishlist items in DB across buyers
  const sellerIdsAll = sellersForBio.map((s) => s._id);
  for (let bIdx = 0; bIdx < buyers.length; bIdx++) {
    const followed = [
      sellerIdsAll[bIdx % sellerIdsAll.length],
      sellerIdsAll[(bIdx + 2) % sellerIdsAll.length],
      sellerIdsAll[(bIdx + 5) % sellerIdsAll.length]
    ];
    const wishlist = bIdx === 0
      ? [products[0]._id, products[16]._id, products[48]._id]
      : [products[(bIdx * 3) % products.length]._id];
    await User.updateOne(
      { _id: buyers[bIdx]._id },
      { $set: { followedWorkshops: followed, wishlist } }
    );
  }

  await WholesaleInquiry.deleteMany({});
  const demoBuyer = buyers[0];
  const demoSeller = sellersForBio[0] || { _id: products[0].sellerId };
  const demoSellerProd = products.find((p) => String(p.sellerId) === String(demoSeller._id)) || products[0];
  const rfqDocs = [
    {
      productId: demoSellerProd._id,
      productName: demoSellerProd.name.en,
      sellerId: demoSellerProd.sellerId,
      buyerId: demoBuyer._id,
      buyerName: demoBuyer.name,
      buyerEmail: demoBuyer.email,
      destinationCountry: 'US',
      requestedQty: 25,
      targetUnitPriceUSD: Number((demoSellerProd.priceUSD * 0.78).toFixed(2)),
      incoterms: 'DDP',
      notes: 'Looking for seasonal boutique restock with hangtags.',
      status: 'open'
    },
    {
      productId: demoSellerProd._id,
      productName: demoSellerProd.name.en,
      sellerId: demoSellerProd.sellerId,
      buyerId: buyers[1]._id,
      buyerName: buyers[1].name,
      buyerEmail: buyers[1].email,
      destinationCountry: 'DE',
      requestedQty: 40,
      targetUnitPriceUSD: Number((demoSellerProd.priceUSD * 0.75).toFixed(2)),
      incoterms: 'DAP',
      notes: 'Annual EU trade fair showcase batch.',
      status: 'quoted',
      quotedUnitPriceUSD: Number((demoSellerProd.priceUSD * 0.8).toFixed(2)),
      leadTimeDays: 14,
      sellerNote: 'Includes export fumigation & gift sleeves.',
      quotedAt: new Date(nowMs - 2 * 86400_000)
    }
  ];
  await WholesaleInquiry.insertMany(rfqDocs);

  await ReturnRequest.deleteMany({});
  const deliveredOrders = insertedOrders.filter((o) => o.status === 'delivered');
  const returnDocs = deliveredOrders.slice(0, 2).map((o, idx) => ({
    orderId: o._id,
    orderNumber: o.orderNumber,
    userId: o.userId,
    reason: idx === 0 ? 'damaged_in_transit' : 'not_as_described',
    description: idx === 0
      ? 'Outer carton arrived slightly dented and one rim had a minor hairline crack.'
      : 'Color shade appeared slightly warmer than storefront studio photo.',
    requestedRefundUSD: Number((o.subtotalUSD * 0.5).toFixed(2)),
    status: idx === 0 ? 'pending' : 'approved',
    resolutionNote: idx === 0 ? '' : 'Approved partial goodwill refund with no return shipment required.',
    resolvedByName: idx === 0 ? '' : operatorUser.name,
    resolvedAt: idx === 0 ? null : new Date(nowMs - 86400_000)
  }));
  if (returnDocs.length) await ReturnRequest.insertMany(returnDocs);

  await Notification.deleteMany({});
  await Notification.insertMany([
    {
      userId: demoBuyer._id,
      type: 'system',
      title: 'Chào mừng tới VietBridge Export',
      message: 'Khám phá tính năng mới: Theo dõi xưởng làng nghề, Yêu cầu báo giá sỉ (RFQ), So sánh sản phẩm & Đổi trả xuyên biên giới.',
      link: '/vi/workshops'
    },
    {
      userId: demoSeller._id,
      type: 'rfq',
      title: 'Bạn có yêu cầu báo giá sỉ mới',
      message: `${demoBuyer.name} đang hỏi giá sỉ 25 sản phẩm ${demoSellerProd.name.vi}.`,
      link: '/seller/inquiries'
    }
  ]);

  // 13. Seed Payout Requests so Seller Finance & Admin Payouts show real DB records
  await PayoutRequest.deleteMany({});
  const payoutSeeds = [
    {
      seller: sellersForBio[0],
      amountUSD: 240.0,
      bankName: 'Vietcombank',
      accountNo: '0011004567890',
      accountHolder: 'LE VAN HUNG',
      note: 'Đối soát doanh thu đợt 1 tháng 12',
      status: 'paid',
      resolutionNote: 'Đã chuyển khoản thành công qua lệnh FT261201',
      resolvedByName: adminUser.name,
      resolvedAt: new Date(nowMs - 10 * 86400_000),
      createdAt: new Date(nowMs - 12 * 86400_000)
    },
    {
      seller: sellersForBio[2],
      amountUSD: 185.5,
      bankName: 'Techcombank',
      accountNo: '19034567890123',
      accountHolder: 'VU DUC ANH',
      note: 'Rút doanh thu đơn gốm xuất Nhật & EU',
      status: 'approved',
      resolutionNote: 'Đã duyệt đối soát, chờ giải ngân đợt kế tiếp',
      resolvedByName: adminUser.name,
      resolvedAt: new Date(nowMs - 2 * 86400_000),
      createdAt: new Date(nowMs - 3 * 86400_000)
    },
    {
      seller: sellersForBio[4],
      amountUSD: 145.0,
      bankName: 'MB Bank',
      accountNo: '0987654321098',
      accountHolder: 'NGUYEN QUOC BAO',
      note: 'Đối soát lô cà phê Cầu Đất tháng 12',
      status: 'pending',
      createdAt: new Date(nowMs - 1 * 86400_000)
    },
    {
      seller: sellersForBio[6],
      amountUSD: 160.0,
      bankName: 'BIDV',
      accountNo: '21510002345678',
      accountHolder: 'BUI THANH TAM',
      note: 'Đối soát doanh thu khăn lụa Vạn Phúc',
      status: 'paid',
      resolutionNote: 'Đã hoàn tất chuyển khoản',
      resolvedByName: adminUser.name,
      resolvedAt: new Date(nowMs - 5 * 86400_000),
      createdAt: new Date(nowMs - 7 * 86400_000)
    }
  ].filter((p) => p.seller);

  const seededPayouts = await PayoutRequest.insertMany(
    payoutSeeds.map((p) => ({
      sellerId: p.seller._id,
      sellerName: p.seller.shopName || p.seller.name,
      amountUSD: p.amountUSD,
      bankName: p.bankName,
      accountNo: p.accountNo,
      accountHolder: p.accountHolder,
      note: p.note,
      status: p.status,
      resolutionNote: p.resolutionNote || '',
      resolvedByName: p.resolvedByName || '',
      resolvedAt: p.resolvedAt || null,
      createdAt: p.createdAt,
      updatedAt: p.resolvedAt || p.createdAt
    }))
  );

  // 14. Seed 1-on-1 Buyer <-> Workshop Conversations & Direct Messages
  await DirectMessage.deleteMany({});
  await Conversation.deleteMany({});
  const chatPairs = [
    {
      buyer: demoBuyer,
      seller: sellersForBio[0],
      product: products.find((p) => String(p.sellerId) === String(sellersForBio[0]?._id)) || products[0],
      buyerMsg: 'Hi! Are the Phu Vinh rattan lamps moisture-treated for humid coastal interiors in New York?',
      sellerReply: 'Hello Emily, yes — every rattan lampshade is kiln-dried and sealed with natural moisture protection before export packing.'
    },
    {
      buyer: demoBuyer,
      seller: sellersForBio[2],
      product: products.find((p) => String(p.sellerId) === String(sellersForBio[2]?._id)) || products[16],
      buyerMsg: 'Can we order 10 celadon teapot sets with custom gift sleeves for our studio clients?',
      sellerReply: 'Certainly. We pack each teapot set in molded foam and can prepare custom gift sleeves within 7–10 days.'
    },
    {
      buyer: buyers[3] || demoBuyer,
      seller: sellersForBio[0],
      product: products.find((p) => String(p.sellerId) === String(sellersForBio[0]?._id) && p.slug !== products[0].slug) || products[1],
      buyerMsg: 'Guten Tag! Do you include HS 4602.12 commercial invoices for EU customs clearance?',
      sellerReply: 'Yes, every order includes a signed Commercial Invoice and Packing List with HS 4602.12 and QR verification.'
    }
  ].filter((c) => c.buyer && c.seller && c.product);

  let seededMsgCount = 0;
  for (let idx = 0; idx < chatPairs.length; idx++) {
    const pair = chatPairs[idx];
    const t1 = new Date(nowMs - (idx + 2) * 3600 * 1000 * 6);
    const t2 = new Date(t1.getTime() + 25 * 60 * 1000);
    const conv = await Conversation.create({
      buyerId: pair.buyer._id,
      sellerId: pair.seller._id,
      lastMessageText: pair.sellerReply,
      lastMessageAt: t2,
      lastSenderId: pair.seller._id,
      unreadByBuyer: idx === 0 ? 1 : 0,
      unreadBySeller: 0
    });
    await DirectMessage.insertMany([
      {
        conversationId: conv._id,
        senderId: pair.buyer._id,
        senderRole: 'customer',
        senderName: pair.buyer.name,
        body: pair.buyerMsg,
        productRef: {
          productId: pair.product._id,
          slug: pair.product.slug,
          nameEn: pair.product.name.en,
          nameVi: pair.product.name.vi,
          priceUSD: pair.product.priceUSD,
          image: pair.product.images?.[0] || ''
        },
        readAt: t2,
        createdAt: t1,
        updatedAt: t1
      },
      {
        conversationId: conv._id,
        senderId: pair.seller._id,
        senderRole: 'seller',
        senderName: pair.seller.shopName || pair.seller.name,
        body: pair.sellerReply,
        readAt: idx === 0 ? null : t2,
        createdAt: t2,
        updatedAt: t2
      }
    ]);
    seededMsgCount += 2;
  }

  console.log(
    `[Seed] Complete! Products: ${products.length} | Orders: ${insertedOrders.length} | Events: ${eventDocs.length} | Emails: ${emailDocs.length} | Reviews: ${reviewDocs.length} | RFQs: ${rfqDocs.length} | Returns: ${returnDocs.length} | Payouts: ${seededPayouts.length} | Chats: ${chatPairs.length} (${seededMsgCount} msgs) | Affiliates: ${partnerSeeds.length} | Audits: ${expandedAudits.length + 1}`
  );
}

// Allow standalone CLI execution: `npm run seed`
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  const force = process.argv.includes('--force');
  connectDB()
    .then(() => runSeed({ force }))
    .then(() => disconnectDB())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}
