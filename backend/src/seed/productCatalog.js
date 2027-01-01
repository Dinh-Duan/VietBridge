import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const IMAGES_MANIFEST_PATH = path.join(__dirname, 'productImagesBySku.json');
export const STATUS_MANIFEST_PATH = path.join(__dirname, 'productCatalogStatus.json');

/**
 * Canonical VietBridge Export product catalog with fixed, immutable SKUs.
 * Never derive SKUs from array order or counters; add new items with a new unique SKU.
 */
export const CATALOG_PRODUCTS = [
  // Handicrafts (HS 4602.12)
  { sku: 'VB-HAN-1001', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Phu Vinh Handwoven Rattan Pendant Lamp', nameVi: 'Đèn thả mây tre đan Phú Vinh', priceUSD: 48, weightKg: 0.85, dims: [42, 42, 34], featured: true },
  { sku: 'VB-HAN-1002', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Bamboo Serving Tray with Mother-of-Pearl Inlay', nameVi: 'Khay trà tre khảm trai thủ công', priceUSD: 34, weightKg: 0.65, dims: [38, 28, 8], featured: true },
  { sku: 'VB-HAN-1003', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Woven Seagrass Storage Basket Set (3-Piece)', nameVi: 'Bộ 3 giỏ cói biển đan tay xuất khẩu', priceUSD: 52, weightKg: 1.35, dims: [40, 40, 32], featured: true },
  { sku: 'VB-HAN-1004', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Herringbone Woven Seagrass Nesting Basket Set (4-Pc)', nameVi: 'Bộ 4 giỏ cói đan xương cá màu trắng ngà', priceUSD: 38, weightKg: 0.95, dims: [36, 30, 18] },
  { sku: 'VB-HAN-1005', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handcrafted Lacquered Bamboo Fruit Bowl', nameVi: 'Tô trái cây tre sơn mài thủ công', priceUSD: 32, weightKg: 0.52, dims: [30, 30, 14] },
  { sku: 'VB-HAN-1006', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Vietnamese Conical Bamboo Wall Mirror', nameVi: 'Gương treo tường khung tre thủ công', priceUSD: 64, weightKg: 1.4, dims: [55, 55, 10] },
  { sku: 'VB-HAN-1007', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handwoven Natural Rattan Botanical Display Basket', nameVi: 'Giỏ mây đan tay có quai trưng bày hoa khô', priceUSD: 29, weightKg: 0.62, dims: [30, 30, 24] },
  { sku: 'VB-HAN-1008', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handwoven Seagrass Belly Picnic & Laundry Basket', nameVi: 'Giỏ cói bụng tròn hai quai dã ngoại đan tay', priceUSD: 45, weightKg: 1.1, dims: [40, 30, 26] },
  { sku: 'VB-HAN-1009', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Artisan Aged Rattan Bread & Serving Tray Set (5-Pc)', nameVi: 'Bộ 5 khay mây đan hun khói đựng bánh và trà', priceUSD: 42, weightKg: 0.88, dims: [38, 28, 12] },
  { sku: 'VB-HAN-1010', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Quang Nam Hand-Carved Natural Wood Tasting Spoon', nameVi: 'Muỗng gỗ thủ công Quảng Nam dùng trà và mật ong', priceUSD: 16, weightKg: 0.14, dims: [22, 6, 4] },
  { sku: 'VB-HAN-1011', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Hand-carved Coconut Shell Candle Holder', nameVi: 'Cốc nến gáo dừa chạm khắc thủ công', priceUSD: 18, weightKg: 0.24, dims: [12, 12, 10] },
  { sku: 'VB-HAN-1012', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Quang Nam Hand-Whittled Deep Wooden Coffee & Spice Scoop', nameVi: 'Muôi gỗ đục tay Quảng Nam múc hạt và gia vị', priceUSD: 19, weightKg: 0.18, dims: [24, 8, 5] },
  { sku: 'VB-HAN-1013', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Quang Nam Hand-Turned Acacia Wood Salad Bowl & Plate Set', nameVi: 'Bộ tô đĩa gỗ keo tiện tay Quảng Nam cao cấp', priceUSD: 54, weightKg: 1.35, dims: [32, 32, 16] },
  { sku: 'VB-HAN-1014', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handwoven Rattan Crossbody Resort Bag', nameVi: 'Túi đeo chéo mây đan thủ công', priceUSD: 36, weightKg: 0.32, dims: [22, 22, 9] },
  { sku: 'VB-HAN-1015', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handwoven Split-Bamboo Market & Harvest Crate', nameVi: 'Sọt tre chẻ nan đan tay lưu trữ thủ công', priceUSD: 36, weightKg: 0.92, dims: [40, 30, 22] },
  { sku: 'VB-HAN-1016', category: 'handicrafts', hsCode: '4602.12', nameEn: 'Handwoven Ribbed Bamboo Hanging Basket', nameVi: 'Giỏ tre đan gân nổi có quai treo thủ công', priceUSD: 31, weightKg: 0.58, dims: [28, 28, 30] },

  // Ceramics (HS 6912.00)
  { sku: 'VB-CER-1017', category: 'ceramics', hsCode: '6912.00', nameEn: 'Bat Trang Celadon Crackle Glaze Teapot Set', nameVi: 'Bộ ấm trà men rạn ngọc Bát Tràng', priceUSD: 74, weightKg: 2.15, dims: [32, 24, 18], featured: true },
  { sku: 'VB-CER-1018', category: 'ceramics', hsCode: '6912.00', nameEn: 'Chu Dau Hand-Painted Blue Cobalt Vase', nameVi: 'Bình hoa gốm Chu Đậu vẽ lam thủ công', priceUSD: 88, weightKg: 2.6, dims: [26, 26, 36], featured: true },
  { sku: 'VB-CER-1019', category: 'ceramics', hsCode: '6912.00', nameEn: 'Artisan Matte Stoneware Dinnerware Set (8-Pc)', nameVi: 'Bộ bát đĩa gốm đá men lì 8 món', priceUSD: 96, weightKg: 3.8, dims: [34, 34, 24], featured: true },
  { sku: 'VB-CER-1020', category: 'ceramics', hsCode: '6912.00', nameEn: 'Vietnamese Ceramic Pour-Over Coffee Dripper', nameVi: 'Phin lọc cà phê gốm thủ công men hỏa biến', priceUSD: 34, weightKg: 0.62, dims: [16, 16, 14] },
  { sku: 'VB-CER-1021', category: 'ceramics', hsCode: '6912.00', nameEn: 'Hand-Thrown Lotus Incense Burner Ceramic', nameVi: 'Lư xông trầm hoa sen gốm Bát Tràng', priceUSD: 27, weightKg: 0.48, dims: [14, 14, 13] },
  { sku: 'VB-CER-1022', category: 'ceramics', hsCode: '6912.00', nameEn: 'Bat Trang Minimalist Cream Matte Ceramic Ramen Bowl', nameVi: 'Tô mì gốm men kem lì tối giản Bát Tràng', priceUSD: 34, weightKg: 0.85, dims: [22, 22, 12] },
  { sku: 'VB-CER-1023', category: 'ceramics', hsCode: '6912.00', nameEn: 'Bat Trang Ceramic Bonsai Planter with Tray', nameVi: 'Chậu gốm trồng Bonsai kèm đĩa hứng', priceUSD: 49, weightKg: 2.2, dims: [28, 22, 14] },
  { sku: 'VB-CER-1024', category: 'ceramics', hsCode: '6912.00', nameEn: 'Chu Dau Hand-Painted Floral Porcelain Bowl Trio (3-Pc)', nameVi: 'Bộ 3 bát sứ vẽ hoa văn cổ điển Chu Đậu', priceUSD: 46, weightKg: 1.15, dims: [20, 20, 16] },
  { sku: 'VB-CER-1025', category: 'ceramics', hsCode: '6912.00', nameEn: 'Chu Dau Ash-Glazed Speckled Stoneware Serving Bowl Set', nameVi: 'Bộ bát đĩa gốm men tro chấm bi Chu Đậu', priceUSD: 58, weightKg: 1.65, dims: [26, 26, 16] },
  { sku: 'VB-CER-1026', category: 'ceramics', hsCode: '6912.00', nameEn: 'Hand-Thrown Speckled Moss-Green Ceramic Tea Tumbler', nameVi: 'Ly gốm trụ men rêu chấm bi chân đất mộc', priceUSD: 26, weightKg: 0.45, dims: [11, 11, 15] },
  { sku: 'VB-CER-1027', category: 'ceramics', hsCode: '6912.00', nameEn: 'Handmade Raw Terracotta Bud Vase Trio (3-Pc)', nameVi: 'Bộ 3 lọ hoa đất nung mộc vuốt tay thủ công', priceUSD: 44, weightKg: 1.45, dims: [28, 18, 22] },
  { sku: 'VB-CER-1028', category: 'ceramics', hsCode: '6912.00', nameEn: 'Bat Trang Artisan Glazed Dipping & Sauce Dish Set (6-Pc)', nameVi: 'Bộ 6 chén chấm gốm men nghệ nhân Bát Tràng', priceUSD: 24, weightKg: 0.58, dims: [18, 18, 9] },
  { sku: 'VB-CER-1029', category: 'ceramics', hsCode: '6912.00', nameEn: 'Artisan Tenmoku Black Glazed Ceramic Matcha Bowl (Chawan)', nameVi: 'Bát đánh trà gốm men đen huyền thủ công', priceUSD: 32, weightKg: 0.52, dims: [16, 16, 12] },
  { sku: 'VB-CER-1030', category: 'ceramics', hsCode: '6912.00', nameEn: 'Hand-Painted Crane Decorative Wall Plate', nameVi: 'Đĩa gốm treo tường vẽ hạc thủ công', priceUSD: 62, weightKg: 1.55, dims: [32, 32, 8] },
  { sku: 'VB-CER-1031', category: 'ceramics', hsCode: '6912.00', nameEn: 'Chu Dau Wood-Fired Kiln-Glazed Ceramic Espresso Cup', nameVi: 'Tách Espresso gốm men hỏa biến nung củi Chu Đậu', priceUSD: 28, weightKg: 0.38, dims: [12, 12, 12] },
  { sku: 'VB-CER-1032', category: 'ceramics', hsCode: '6912.00', nameEn: 'Chu Dau Deep Teal Matte Stoneware Serving Platter', nameVi: 'Đĩa bày gốm đá men xanh lục đậm Chu Đậu', priceUSD: 48, weightKg: 1.45, dims: [34, 34, 6] },

  // Coffee & Tea (HS 0901.21 / 0902.10)
  { sku: 'VB-COF-1033', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Cau Dat Single-Origin Arabica Whole Bean (500g)', nameVi: 'Cà phê Arabica nguyên hạt Cầu Đất 500g', priceUSD: 26, weightKg: 0.56, dims: [22, 14, 9], featured: true },
  { sku: 'VB-COF-1034', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Buon Ma Thuot Fine Robusta Honey Process (500g)', nameVi: 'Cà phê Fine Robusta chế biến mật ong Buôn Ma Thuột', priceUSD: 22, weightKg: 0.56, dims: [22, 14, 9] },
  { sku: 'VB-COF-1035', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Ha Giang Ancient Shan Tuyet White Tea (150g)', nameVi: 'Trà trắng Shan Tuyết cổ thụ Hà Giang 150g', priceUSD: 39, weightKg: 0.28, dims: [16, 12, 12], featured: true },
  { sku: 'VB-COF-1036', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'West Lake Lotus-Scented Green Tea Gift Tin', nameVi: 'Trà ướp sen Tây Hồ hộp thiếc cao cấp', priceUSD: 46, weightKg: 0.32, dims: [18, 14, 12], featured: true },
  { sku: 'VB-COF-1037', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Vietnamese Traditional Stainless Phin + Coffee Kit', nameVi: 'Bộ phin pha cà phê inox & cà phê rang mộc', priceUSD: 29, weightKg: 0.68, dims: [22, 16, 12] },
  { sku: 'VB-COF-1038', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Da Lat Typica Micro-Lot Washed Pour-Over Roast (250g)', nameVi: 'Cà phê Typica Đà Lạt rang mộc chuẩn Pour-Over 250g', priceUSD: 21, weightKg: 0.3, dims: [18, 11, 7] },
  { sku: 'VB-COF-1039', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Thai Nguyen Tan Cuong Imperial Loose-Leaf Green Tea (200g)', nameVi: 'Trà xanh móc câu Tân Cương Thái Nguyên 200g', priceUSD: 25, weightKg: 0.3, dims: [18, 12, 8] },
  { sku: 'VB-COF-1040', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Saigon Specialty Cold Brew Coffee Steep Pack (12-Pack)', nameVi: 'Bộ 12 túi lọc cà phê ủ lạnh Sài Gòn', priceUSD: 24, weightKg: 0.36, dims: [20, 14, 8] },
  { sku: 'VB-COF-1041', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Organic Bao Loc Roasted Oolong Tea (250g)', nameVi: 'Trà Ô Long Bảo Lộc hữu cơ 250g', priceUSD: 28, weightKg: 0.34, dims: [18, 12, 9] },
  { sku: 'VB-COF-1042', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Dak Lak Espresso Blend Dark Roast Whole Bean (1kg)', nameVi: 'Cà phê Espresso Đắk Lắk rang đậm gói 1kg', priceUSD: 34, weightKg: 1.08, dims: [28, 16, 11] },
  { sku: 'VB-COF-1043', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Vietnam Highland Botanical & Loose-Leaf Tea Tasting Sampler (6 Blends)', nameVi: 'Bộ 6 vị trà thảo mộc và trà lá rời tuyển chọn', priceUSD: 29, weightKg: 0.32, dims: [24, 16, 7] },
  { sku: 'VB-COF-1044', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Son La Natural Process Arabica Export Roast (500g)', nameVi: 'Cà phê Arabica Sơn La sơ chế tự nhiên bao đay 500g', priceUSD: 32, weightKg: 0.56, dims: [24, 16, 9] },
  { sku: 'VB-COF-1045', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Artisan Vietnamese Green Tea & Cast-Iron Teapot Tasting Set', nameVi: 'Bộ thưởng trà xanh đặc sản kèm ấm gang và khay tre', priceUSD: 68, weightKg: 1.85, dims: [32, 24, 16] },
  { sku: 'VB-COF-1046', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Da Lat Dried Rosebud & Cinnamon Herbal Infusion Tea (120g)', nameVi: 'Trà hoa hồng sấy lạnh & quế thảo mộc Đà Lạt 120g', priceUSD: 22, weightKg: 0.24, dims: [18, 12, 8] },
  { sku: 'VB-COF-1047', category: 'coffee_tea', hsCode: '0902.10', nameEn: 'Suoi Giang Wild Red Tea Aged Cake (200g)', nameVi: 'Bánh hồng trà cổ thụ Suối Giàng 200g', priceUSD: 42, weightKg: 0.29, dims: [20, 20, 4] },
  { sku: 'VB-COF-1048', category: 'coffee_tea', hsCode: '0901.21', nameEn: 'Single-Serve Specialty Hanging Drip Coffee Bags (10-Pack)', nameVi: 'Hộp 10 túi cà phê phin giấy đặc sản Việt', priceUSD: 17, weightKg: 0.22, dims: [16, 13, 9] },

  // Silk & Textiles (HS 6214.10)
  { sku: 'VB-SIL-1049', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Van Phuc 100% Mulberry Silk Scarf Hand-Dyed', nameVi: 'Khăn choàng lụa tơ tằm Vạn Phúc nhuộm thủ công', priceUSD: 44, weightKg: 0.14, dims: [24, 16, 3], featured: true },
  { sku: 'VB-SIL-1050', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Bao Loc Natural Raw Silk Pillowcase Pair', nameVi: 'Cặp vỏ gối lụa tơ tằm tự nhiên Bảo Lộc', priceUSD: 58, weightKg: 0.22, dims: [26, 20, 4], featured: true },
  { sku: 'VB-SIL-1051', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Sa Pa Indigo Hmong Hand-Embroidered Cushion Cover', nameVi: 'Vỏ gối thổ cẩm nhuộm chàm thêu tay Sa Pa', priceUSD: 36, weightKg: 0.26, dims: [25, 22, 4], featured: true },
  { sku: 'VB-SIL-1052', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Vietnamese Lotus Silk Luxury Necktie', nameVi: 'Cà vạt lụa tơ sen cao cấp thủ công', priceUSD: 68, weightKg: 0.12, dims: [28, 10, 3] },
  { sku: 'VB-SIL-1053', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Handwoven Natural Oatmeal Linen & Silk Table Runner (180cm)', nameVi: 'Khăn trải bàn vải lanh pha lụa màu mộc dệt tay 180cm', priceUSD: 49, weightKg: 0.34, dims: [28, 22, 4] },
  { sku: 'VB-SIL-1054', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Van Phuc Pearl-White 100% Mulberry Silk Sleep Shawl', nameVi: 'Khăn lụa tơ tằm Vạn Phúc trắng ngọc trai nguyên chất', priceUSD: 52, weightKg: 0.16, dims: [24, 16, 3] },
  { sku: 'VB-SIL-1055', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Hoi An Lantern Brocade Clutch Purse', nameVi: 'Ví cầm tay gấm thổ cẩm Hội An', priceUSD: 34, weightKg: 0.19, dims: [24, 15, 4] },
  { sku: 'VB-SIL-1056', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Natural Indigo Hemp Throw Blanket', nameVi: 'Chăn phủ sofa sợi gai nhuộm chàm tự nhiên', priceUSD: 84, weightKg: 0.92, dims: [34, 28, 10] },
  { sku: 'VB-SIL-1057', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Sa Pa Hand-Embroidered Floral Brocade Textile Panel Set', nameVi: 'Bộ dải vải thổ cẩm thêu hoa thủ công Sa Pa', priceUSD: 42, weightKg: 0.28, dims: [26, 20, 4] },
  { sku: 'VB-SIL-1058', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Van Phuc Champagne Satin Silk Lounge Wrap', nameVi: 'Khăn choàng lụa satin tơ tằm Vạn Phúc màu kem sâm panh', priceUSD: 64, weightKg: 0.24, dims: [28, 22, 4] },
  { sku: 'VB-SIL-1059', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Handwoven Raw-Edge Linen & Cotton Napkin Set (6-Pc)', nameVi: 'Bộ 6 khăn ăn vải lanh cotton tua rua dệt thủ công', priceUSD: 32, weightKg: 0.26, dims: [22, 18, 4] },
  { sku: 'VB-SIL-1060', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Handwoven Textured Cotton & Teal Tassel Throw Blanket', nameVi: 'Chăn dệt nổi cotton tự nhiên phối tua rua thủ công', priceUSD: 76, weightKg: 0.88, dims: [34, 28, 10] },
  { sku: 'VB-SIL-1061', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Highland Brocade Tote Bag Artisan Weave', nameVi: 'Túi tote thổ cẩm Tây Nguyên dệt tay', priceUSD: 39, weightKg: 0.32, dims: [32, 26, 5] },
  { sku: 'VB-SIL-1062', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Botanical Hand-Dyed Mulberry Silk Scarf Collection', nameVi: 'Khăn choàng lụa tơ tằm nhuộm thảo mộc đa sắc', priceUSD: 48, weightKg: 0.16, dims: [26, 18, 3] },
  { sku: 'VB-SIL-1063', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Highland Geometric Striped Brocade Woven Table Throw', nameVi: 'Khăn phủ bàn thổ cẩm sọc hình học dệt tay Tây Nguyên', priceUSD: 54, weightKg: 0.56, dims: [30, 24, 6] },
  { sku: 'VB-SIL-1064', category: 'silk_textiles', hsCode: '6214.10', nameEn: 'Sa Pa Botanical Hand-Embroidered Raw Linen Cushion Textile', nameVi: 'Vải lanh mộc thêu tay họa tiết thảo mộc Sa Pa', priceUSD: 34, weightKg: 0.22, dims: [24, 18, 3] }
];

// Guard against accidental duplicate SKUs in catalog edits
const seenSkus = new Set();
for (const item of CATALOG_PRODUCTS) {
  if (!item.sku || seenSkus.has(item.sku)) {
    throw new Error(`Invalid or duplicate fixed SKU in CATALOG_PRODUCTS: ${item.sku}`);
  }
  seenSkus.add(item.sku);
}

export function loadProductImagesBySku() {
  return JSON.parse(fs.readFileSync(IMAGES_MANIFEST_PATH, 'utf8'));
}

export function loadProductCatalogStatus() {
  return JSON.parse(fs.readFileSync(STATUS_MANIFEST_PATH, 'utf8'));
}

export function getImagesArrayForSku(imagesMap, sku) {
  const entry = imagesMap?.[sku];
  if (!entry) return [];
  const main = typeof entry.main === 'string' && entry.main.trim() ? entry.main.trim() : '';
  const gallery = Array.isArray(entry.gallery)
    ? entry.gallery.map((u) => String(u || '').trim()).filter((u) => u && u !== main)
    : [];
  return main ? [main, ...gallery] : [];
}

/**
 * Resolves explicit media and visibility for a SKU from the two separated manifests.
 * Visibility (isActive) is strictly controlled by productCatalogStatus.json,
 * and a SKU without an approved main image is never activated on the storefront.
 */
export function resolveSeedProductState(sku, imagesMap = loadProductImagesBySku(), statusMap = loadProductCatalogStatus()) {
  const images = getImagesArrayForSku(imagesMap, sku);
  const statusEntry = statusMap?.[sku];
  const isActive = Boolean(statusEntry?.isActive) && images.length > 0;
  return { images, isActive };
}

export function getApprovedActiveCatalog(imagesMap = loadProductImagesBySku(), statusMap = loadProductCatalogStatus()) {
  return CATALOG_PRODUCTS.map((item) => {
    const { images, isActive } = resolveSeedProductState(item.sku, imagesMap, statusMap);
    return { ...item, images, isActive };
  }).filter((item) => item.isActive);
}
