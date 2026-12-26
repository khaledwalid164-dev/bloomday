// Major cities & complete official subdivisions for all 200 countries & territories in countries.js.
// Tuple: [enName, arName, lat, lon, tz?, altNames?] (tz omitted/null when matching country default tz)
import { COUNTRIES, findCountry } from './countries.js';

export const MAJOR_CITIES = {
  // --- Arab countries (22) ---
  EG: [
    ['Cairo', 'القاهرة', 30.0444, 31.2357, null, ['Cairo Governorate', 'Al-Qahirah', 'محافظة القاهرة', 'القاهرة الكبرى']],
    ['Alexandria', 'الإسكندرية', 31.2001, 29.9187, null, ['Alexandria Governorate', 'Al-Iskandariyah', 'محافظة الإسكندرية', 'برج العرب', 'Borg El Arab']],
    ['Giza', 'الجيزة', 30.0131, 31.2089, null, ['Giza Governorate', 'Al-Jizah', 'محافظة الجيزة', '6th of October', 'السادس من أكتوبر', 'الشيخ زايد']],
    ['Banha', 'بنها', 30.466, 31.1848, null, ['Qalyubia', 'Qalyubiya', 'Kalyobiya', 'القليوبية', 'محافظة القليوبية', 'شبرا الخيمة', 'Shubra El-Kheima']],
    ['Mansoura', 'المنصورة', 31.0409, 31.3785, null, ['Dakahlia', 'Al-Dakahlia', 'الدقهلية', 'محافظة الدقهلية', 'ميت غمر', 'طلخا']],
    ['Tanta', 'طنطا', 30.7865, 31.0004, null, ['Gharbia', 'Al-Gharbia', 'الغربية', 'محافظة الغربية', 'المحلة الكبرى', 'El-Mahalla El-Kubra']],
    ['Zagazig', 'الزقازيق', 30.5877, 31.502, null, ['Sharqia', 'Ash-Sharqia', 'Sharkia', 'الشرقية', 'محافظة الشرقية', 'العاشر من رمضان', '10th of Ramadan']],
    ['Shibin El Kom', 'شبين الكوم', 30.5526, 31.0101, null, ['Monufia', 'Menoufia', 'المنوفية', 'محافظة المنوفية', 'مدينة السادات', 'Sadat City']],
    ['Damanhour', 'دمنهور', 31.0341, 30.4682, null, ['Beheira', 'Al-Beheira', 'البحيرة', 'محافظة البحيرة', 'كفر الدوار', 'Kafr El-Dawwar']],
    ['Kafr El Sheikh', 'كفر الشيخ', 31.1107, 30.9388, null, ['Kafr El Sheikh Governorate', 'محافظة كفر الشيخ', 'دسوق', 'Desouk']],
    ['Damietta', 'دمياط', 31.4175, 31.8144, null, ['Damietta Governorate', 'Dumyat', 'محافظة دمياط', 'رأس البر', 'دمياط الجديدة']],
    ['Port Said', 'بورسعيد', 31.2653, 32.3019, null, ['Port Said Governorate', 'محافظة بورسعيد', 'بور فؤاد']],
    ['Ismailia', 'الإسماعيلية', 30.5965, 32.2715, null, ['Ismailia Governorate', 'محافظة الإسماعيلية']],
    ['Suez', 'السويس', 29.9668, 32.5498, null, ['Suez Governorate', 'محافظة السويس', 'العين السخنة', 'Ain Sokhna']],
    ['Arish', 'العريش', 31.1321, 33.8033, null, ['North Sinai', 'El-Arish', 'شمال سيناء', 'محافظة شمال سيناء', 'الشيخ زويد', 'رفح']],
    ['Sharm El-Sheikh', 'شرم الشيخ', 27.9158, 34.33, null, ['South Sinai', 'Al-Tur', 'El-Tor', 'الطور', 'جنوب سيناء', 'محافظة جنوب سيناء', 'دهب', 'Dahab', 'طابا', 'نويبع']],
    ['Fayoum', 'الفيوم', 29.3084, 30.8428, null, ['Faiyum', 'Fayoum Governorate', 'محافظة الفيوم']],
    ['Beni Suef', 'بني سويف', 29.0661, 31.0994, null, ['Beni Suef Governorate', 'محافظة بني سويف']],
    ['Minya', 'المنيا', 28.1099, 30.7503, null, ['Al-Minya', 'Minya Governorate', 'محافظة المنيا', 'ملوي', 'Mallawi']],
    ['Assiut', 'أسيوط', 27.1809, 31.1837, null, ['Asyut', 'Assiut Governorate', 'محافظة أسيوط']],
    ['Sohag', 'سوهاج', 26.5569, 31.6948, null, ['Sohag Governorate', 'محافظة سوهاج', 'جرجا', 'أخميم']],
    ['Qena', 'قنا', 26.1551, 32.716, null, ['Qena Governorate', 'محافظة قنا', 'نجع حمادي', 'Nag Hammadi']],
    ['Luxor', 'الأقصر', 25.6872, 32.6396, null, ['Luxor Governorate', 'Al-Uqsur', 'محافظة الأقصر', 'إسنا', 'Esna']],
    ['Aswan', 'أسوان', 24.0889, 32.8998, null, ['Aswan Governorate', 'محافظة أسوان', 'كوم أمبو', 'إدفو', 'أبو سمبل']],
    ['Hurghada', 'الغردقة', 27.2579, 33.8116, null, ['Red Sea', 'البحر الأحمر', 'محافظة البحر الأحمر', 'مرسى علم', 'Marsa Alam', 'سفاجا', 'القصير', 'الجونة', 'El Gouna']],
    ['Kharga', 'الخارجة', 25.439, 30.5586, null, ['New Valley', 'Al-Wadi Al-Jadid', 'El-Kharga', 'الوادي الجديد', 'محافظة الوادي الجديد', 'الداخلة', 'الفرافرة']],
    ['Marsa Matrouh', 'مرسى مطروح', 31.3543, 27.2373, null, ['Matrouh', 'Matruh', 'مطروح', 'محافظة مطروح', 'العلمين', 'El Alamein', 'سيوة', 'Siwa', 'السلوم']]
  ],
  SA: [
    ['Riyadh', 'الرياض', 24.7136, 46.6753, null, ['Riyadh Region', 'منطقة الرياض']],
    ['Al-Kharj', 'الخرج', 24.1556, 47.3346, null, ['Riyadh Region', 'منطقة الرياض']],
    ['Ad-Dawadimi', 'الدوادمي', 24.5071, 44.3924, null, ['Dawadmi', 'Riyadh Region', 'منطقة الرياض']],
    ['Al-Majmaah', 'المجمعة', 25.9035, 45.3455, null, ['Majmaah', 'Riyadh Region', 'منطقة الرياض']],
    ['Wadi Al-Dawasir', 'وادي الدواسر', 20.4932, 44.7897, null, ['Riyadh Region', 'منطقة الرياض']],
    ['Makkah', 'مكة المكرمة', 21.3891, 39.8579, null, ['Mecca', 'Makkah Region', 'منطقة مكة المكرمة']],
    ['Jeddah', 'جدة', 21.4858, 39.1925, null, ['Jiddah', 'Makkah Region', 'منطقة مكة المكرمة']],
    ['Taif', 'الطائف', 21.2703, 40.4158, null, ['Al-Taif', 'Makkah Region', 'منطقة مكة المكرمة']],
    ['Al-Qunfudhah', 'القنفذة', 19.1264, 41.0789, null, ['Qunfudhah', 'Makkah Region', 'منطقة مكة المكرمة']],
    ['Rabigh', 'رابغ', 22.7986, 39.0349, null, ['Makkah Region', 'منطقة مكة المكرمة']],
    ['Madinah', 'المدينة المنورة', 24.5247, 39.5692, null, ['Medina', 'Al-Madinah', 'Madinah Region', 'منطقة المدينة المنورة']],
    ['Yanbu', 'ينبع', 24.0895, 38.0618, null, ['Madinah Region', 'منطقة المدينة المنورة']],
    ['AlUla', 'العلا', 26.6084, 37.9232, null, ['Al-Ula', 'Madinah Region', 'منطقة المدينة المنورة']],
    ['Dammam', 'الدمام', 26.4207, 50.0888, null, ['Eastern Province', 'Ash Sharqiyah', 'المنطقة الشرقية']],
    ['Khobar', 'الخبر', 26.2172, 50.1971, null, ['Al-Khobar', 'Eastern Province', 'المنطقة الشرقية']],
    ['Dhahran', 'الظهران', 26.2361, 50.0393, null, ['Eastern Province', 'المنطقة الشرقية']],
    ['Al-Ahsa', 'الأحساء', 25.3833, 49.5833, null, ['Hofuf', 'Al-Hofuf', 'الهفوف', 'المبرز', 'Al-Mubarraz', 'Eastern Province', 'المنطقة الشرقية']],
    ['Jubail', 'الجبيل', 27.0112, 49.6583, null, ['Al-Jubail', 'Eastern Province', 'المنطقة الشرقية']],
    ['Qatif', 'القطيف', 26.5196, 50.0115, null, ['Al-Qatif', 'Eastern Province', 'المنطقة الشرقية']],
    ['Hafr Al-Batin', 'حفر الباطن', 28.4328, 45.9708, null, ['Hafar Al-Batin', 'Eastern Province', 'المنطقة الشرقية']],
    ['Khafji', 'الخفجي', 28.4391, 48.4913, null, ['Al-Khafji', 'Eastern Province', 'المنطقة الشرقية']],
    ['Buraidah', 'بريدة', 26.326, 43.975, null, ['Al-Qassim', 'Qassim Region', 'القصيم', 'منطقة القصيم']],
    ['Unaizah', 'عنيزة', 26.084, 43.9935, null, ['Al-Qassim', 'Qassim Region', 'القصيم', 'منطقة القصيم']],
    ['Al-Rass', 'الرس', 25.8694, 43.4973, null, ['Ar Rass', 'Al-Qassim', 'Qassim Region', 'القصيم', 'منطقة القصيم']],
    ['Abha', 'أبها', 18.2164, 42.5053, null, ['Asir', 'Aseer Region', 'عسير', 'منطقة عسير']],
    ['Khamis Mushait', 'خميس مشيط', 18.306, 42.7294, null, ['Asir', 'Aseer Region', 'عسير', 'منطقة عسير']],
    ['Bisha', 'بيشة', 20.0005, 42.6052, null, ['Asir', 'Aseer Region', 'عسير', 'منطقة عسير']],
    ['Al-Namas', 'النماص', 19.12, 42.13, null, ['Namas', 'Asir', 'Aseer Region', 'عسير', 'منطقة عسير']],
    ['Tabuk', 'تبوك', 28.3838, 36.555, null, ['Tabuk Region', 'منطقة تبوك']],
    ['Al-Wajh', 'الوجه', 26.2455, 36.4525, null, ['Tabuk Region', 'منطقة تبوك']],
    ['Hail', 'حائل', 27.5114, 41.7208, null, ['Hail Region', 'منطقة حائل']],
    ['Arar', 'عرعر', 30.9753, 41.0381, null, ['Northern Borders', 'Al-Hudud ash-Shamaliyah', 'الحدود الشمالية', 'منطقة الحدود الشمالية']],
    ['Rafha', 'رفحاء', 29.6368, 43.4906, null, ['Northern Borders', 'الحدود الشمالية', 'منطقة الحدود الشمالية']],
    ['Jazan', 'جازان', 16.8892, 42.5511, null, ['Jizan', 'Jazan Region', 'جيزان', 'منطقة جازان']],
    ['Sabya', 'صبيا', 17.1495, 42.6254, null, ['Jazan Region', 'جيزان', 'منطقة جازان']],
    ['Najran', 'نجران', 17.4933, 44.1277, null, ['Najran Region', 'منطقة نجران']],
    ['Sharurah', 'شرورة', 17.4669, 47.11, null, ['Najran Region', 'منطقة نجران']],
    ['Al-Baha', 'الباحة', 20.0129, 41.4677, null, ['Al-Bahah', 'Al-Baha Region', 'منطقة الباحة']],
    ['Baljurashi', 'بلجرشي', 19.8594, 41.5572, null, ['Al-Baha Region', 'منطقة الباحة']],
    ['Sakaka', 'سكاكا', 29.9697, 40.2064, null, ['Al-Jouf', 'Al-Jawf Region', 'الجوف', 'منطقة الجوف']],
    ['Al-Qurayyat', 'القريات', 31.3318, 37.3428, null, ['Al-Jouf', 'Al-Jawf Region', 'الجوف', 'منطقة الجوف']]
  ],
  AE: [
    ['Dubai', 'دبي', 25.2048, 55.2708],
    ['Abu Dhabi', 'أبوظبي', 24.4539, 54.3773],
    ['Sharjah', 'الشارقة', 25.3463, 55.4209],
    ['Ajman', 'عجمان', 25.4052, 55.5136],
    ['Ras Al Khaimah', 'رأس الخيمة', 25.7895, 55.9432],
    ['Fujairah', 'الفجيرة', 25.1288, 56.3265],
    ['Umm Al Quwain', 'أم القيوين', 25.5647, 55.5552]
  ],
  MA: [
    ['Rabat', 'الرباط', 34.0209, -6.8416, null, ['Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Salé', 'سلا', 34.0531, -6.7985, null, ['Sale', 'Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Skhirat-Témara', 'الصخيرات-تمارة', 33.9287, -6.9066, null, ['Temara', 'Skhirat', 'تمارة', 'Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Kenitra', 'القنيطرة', 34.261, -6.5802, null, ['Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Khémisset', 'الخميسات', 33.824, -6.0663, null, ['Khemisset', 'Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Sidi Kacem', 'سيدي قاسم', 34.2215, -5.7078, null, ['Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Sidi Slimane', 'سيدي سليمان', 34.2648, -5.926, null, ['Rabat-Sale-Kenitra', 'الرباط-سلا-القنيطرة']],
    ['Casablanca', 'الدار البيضاء', 33.5731, -7.5898, null, ['Casablanca-Settat', 'الدار البيضاء-سطات', 'Casa']],
    ['Mohammedia', 'المحمدية', 33.6866, -7.383, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['El Jadida', 'الجديدة', 33.2316, -8.5007, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Settat', 'سطات', 33.001, -7.6166, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Berrechid', 'برشيد', 33.2655, -7.5875, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Benslimane', 'بنسليمان', 33.6122, -7.1211, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Nouaceur', 'النواصر', 33.367, -7.5732, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Mediouna', 'مديونة', 33.4533, -7.5167, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Sidi Bennour', 'سيدي بنور', 32.6524, -8.4277, null, ['Casablanca-Settat', 'الدار البيضاء-سطات']],
    ['Tangier', 'طنجة', 35.7595, -5.834, null, ['Tanger', 'Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Tetouan', 'تطوان', 35.5889, -5.3626, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Al Hoceima', 'الحسيمة', 35.2517, -3.9372, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Larache', 'العرائش', 35.1932, -6.1557, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Chefchaouen', 'شفشاون', 35.1688, -5.2684, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ["M'diq-Fnideq", 'المضيق-الفنيدق', 35.6858, -5.3253, null, ['Mdiq', 'Fnideq', 'المضيق', 'الفنيدق', 'Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Ouazzane', 'وزان', 34.7972, -5.5822, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Fahs-Anjra', 'فحص أنجرة', 35.7167, -5.5333, null, ['Tanger-Tetouan-Al Hoceima', 'طنجة-تطوان-الحسيمة']],
    ['Fez', 'فاس', 34.0181, -5.0078, null, ['Fes', 'Fes-Meknes', 'فاس-مكناس']],
    ['Meknes', 'مكناس', 33.8935, -5.5473, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Taza', 'تازة', 34.21, -4.01, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Sefrou', 'صفرو', 33.8305, -4.8353, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Ifrane', 'إفران', 33.5228, -5.111, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['El Hajeb', 'الحاجب', 33.6879, -5.371, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Boulemane', 'بولمان', 33.3625, -4.7303, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Taounate', 'تاونات', 34.5369, -4.64, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Moulay Yacoub', 'مولاي يعقوب', 34.0878, -5.1811, null, ['Fes-Meknes', 'فاس-مكناس']],
    ['Oujda', 'وجدة', 34.6814, -1.9086, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Nador', 'الناظور', 35.1681, -2.9335, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Berkane', 'بركان', 34.92, -2.32, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Taourirt', 'تاوريرت', 34.4073, -2.8973, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Jerada', 'جرادة', 34.3117, -2.1636, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Guercif', 'جرسيف', 34.2257, -3.3536, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Driouch', 'الدريوش', 34.98, -3.39, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Figuig', 'فكيك', 32.1089, -1.2286, null, ['Oriental', 'الشرق', 'الجهة الشرقية']],
    ['Beni Mellal', 'بني ملال', 32.3373, -6.3498, null, ['Beni Mellal-Khenifra', 'بني ملال-خنيفرة']],
    ['Khouribga', 'خريبكة', 32.8811, -6.9063, null, ['Beni Mellal-Khenifra', 'بني ملال-خنيفرة']],
    ['Khénifra', 'خنيفرة', 32.9394, -5.6675, null, ['Khenifra', 'Beni Mellal-Khenifra', 'بني ملال-خنيفرة']],
    ['Fquih Ben Salah', 'الفقيه بن صالح', 32.5021, -6.6906, null, ['Beni Mellal-Khenifra', 'بني ملال-خنيفرة']],
    ['Azilal', 'أزيلال', 31.9616, -6.5711, null, ['Beni Mellal-Khenifra', 'بني ملال-خنيفرة']],
    ['Marrakesh', 'مراكش', 31.6295, -7.9811, null, ['Marrakech', 'Marrakech-Safi', 'مراكش-آسفي']],
    ['Safi', 'آسفي', 32.2994, -9.2372, null, ['Marrakech-Safi', 'مراكش-آسفي']],
    ['Essaouira', 'الصويرة', 31.5085, -9.7595, null, ['Marrakech-Safi', 'مراكش-آسفي']],
    ['El Kelaa des Sraghna', 'قلعة السراغنة', 32.0481, -7.4083, null, ['Kelaat Sraghna', 'Marrakech-Safi', 'مراكش-آسفي']],
    ['Rehamna', 'الرحامنة', 32.2414, -7.9531, null, ['Benguerir', 'Ben Guerir', 'ابن جرير', 'Marrakech-Safi', 'مراكش-آسفي']],
    ['Al Haouz', 'الحوز', 31.3452, -7.9522, null, ['Tahannaout', 'تحناوت', 'Marrakech-Safi', 'مراكش-آسفي']],
    ['Chichaoua', 'شيشاوة', 31.544, -8.7647, null, ['Marrakech-Safi', 'مراكش-آسفي']],
    ['Youssoufia', 'اليوسفية', 32.2463, -8.5294, null, ['Marrakech-Safi', 'مراكش-آسفي']],
    ['Errachidia', 'الرشيدية', 31.9314, -4.4244, null, ['Draa-Tafilalet', 'درعة-تافيلالت']],
    ['Ouarzazate', 'ورزازات', 30.9189, -6.8934, null, ['Draa-Tafilalet', 'درعة-تافيلالت']],
    ['Zagora', 'زاكورة', 30.3324, -5.8384, null, ['Draa-Tafilalet', 'درعة-تافيلالت']],
    ['Midelt', 'ميدلت', 32.6852, -4.7451, null, ['Draa-Tafilalet', 'درعة-تافيلالت']],
    ['Tinghir', 'تنغير', 31.5147, -5.5328, null, ['Draa-Tafilalet', 'درعة-تافيلالت']],
    ['Agadir', 'أكادير', 30.4278, -9.5981, null, ['Souss-Massa', 'سوس-ماسة']],
    ['Inezgane-Aït Melloul', 'إنزكان-آيت ملول', 30.3554, -9.538, null, ['Inezgane', 'Ait Melloul', 'إنزكان', 'آيت ملول', 'Souss-Massa', 'سوس-ماسة']],
    ['Taroudant', 'تارودانت', 30.4703, -8.877, null, ['Souss-Massa', 'سوس-ماسة']],
    ['Tiznit', 'تيزنيت', 29.6974, -9.7316, null, ['Souss-Massa', 'سوس-ماسة']],
    ['Chtouka-Aït Baha', 'شتوكة-آيت باها', 30.068, -9.152, null, ['Biougra', 'بيوكرى', 'Souss-Massa', 'سوس-ماسة']],
    ['Tata', 'طاطا', 29.7428, -7.9733, null, ['Souss-Massa', 'سوس-ماسة']],
    ['Guelmim', 'كلميم', 28.987, -10.0574, null, ['Guelmim-Oued Noun', 'كلميم-واد نون']],
    ['Tan-Tan', 'طانطان', 28.438, -11.1032, null, ['Guelmim-Oued Noun', 'كلميم-واد نون']],
    ['Sidi Ifni', 'سيدي إفني', 29.3797, -10.173, null, ['Guelmim-Oued Noun', 'كلميم-واد نون']],
    ['Assa-Zag', 'آسا-الزاك', 28.6095, -9.4293, null, ['Guelmim-Oued Noun', 'كلميم-واد نون']],
    ['Laayoune', 'العيون', 27.1536, -13.2033, 'Africa/El_Aaiun', ['El Aaiun', 'Laayoune-Sakia El Hamra', 'العيون-الساقية الحمراء']],
    ['Boujdour', 'بوجدور', 26.1258, -14.4847, 'Africa/El_Aaiun', ['Laayoune-Sakia El Hamra', 'العيون-الساقية الحمراء']],
    ['Smara', 'السمارة', 26.7384, -11.6719, 'Africa/El_Aaiun', ['Es-Semara', 'Laayoune-Sakia El Hamra', 'العيون-الساقية الحمراء']],
    ['Tarfaya', 'طرفاية', 27.9392, -12.9261, 'Africa/El_Aaiun', ['Laayoune-Sakia El Hamra', 'العيون-الساقية الحمراء']],
    ['Dakhla', 'الداخلة', 23.6848, -15.957, 'Africa/El_Aaiun', ['Dakhla-Oued Ed-Dahab', 'الداخلة-وادي الذهب']],
    ['Aousserd', 'أوسرد', 22.5567, -14.3264, 'Africa/El_Aaiun', ['Dakhla-Oued Ed-Dahab', 'الداخلة-وادي الذهب']]
  ],
  DZ: [
    ['Adrar', 'أدرار', 27.8742, -0.2939, null, ['01', 'Wilaya 01']],
    ['Chlef', 'الشلف', 36.1653, 1.3345, null, ['02', 'Wilaya 02']],
    ['Laghouat', 'الأغواط', 33.8, 2.8651, null, ['03', 'Wilaya 03']],
    ['Oum El Bouaghi', 'أم البواقي', 35.8754, 7.1135, null, ['04', 'Wilaya 04']],
    ['Batna', 'باتنة', 35.5559, 6.1741, null, ['05', 'Wilaya 05']],
    ['Bejaia', 'بجاية', 36.7525, 5.0556, null, ['06', 'Wilaya 06', 'Béjaïa']],
    ['Biskra', 'بسكرة', 34.8504, 5.728, null, ['07', 'Wilaya 07']],
    ['Bechar', 'بشار', 31.6167, -2.2167, null, ['08', 'Wilaya 08', 'Béchar']],
    ['Blida', 'البليدة', 36.47, 2.83, null, ['09', 'Wilaya 09']],
    ['Bouira', 'البويرة', 36.3749, 3.902, null, ['10', 'Wilaya 10']],
    ['Tamanrasset', 'تمنراست', 22.785, 5.5228, null, ['11', 'Wilaya 11', 'Tamanghasset', 'تمنغست']],
    ['Tebessa', 'تبسة', 35.4042, 8.1242, null, ['12', 'Wilaya 12', 'Tébessa']],
    ['Tlemcen', 'تلمسان', 34.8783, -1.315, null, ['13', 'Wilaya 13']],
    ['Tiaret', 'تيارت', 35.371, 1.317, null, ['14', 'Wilaya 14']],
    ['Tizi Ouzou', 'تيزي وزو', 36.7118, 4.0459, null, ['15', 'Wilaya 15']],
    ['Algiers', 'الجزائر', 36.7538, 3.0588, null, ['16', 'Wilaya 16', 'Alger', 'الجزائر العاصمة']],
    ['Djelfa', 'الجلفة', 34.6728, 3.263, null, ['17', 'Wilaya 17']],
    ['Jijel', 'جيجل', 36.8206, 5.7667, null, ['18', 'Wilaya 18']],
    ['Setif', 'سطيف', 36.1911, 5.4137, null, ['19', 'Wilaya 19', 'Sétif']],
    ['Saida', 'سعيدة', 34.8303, 0.1517, null, ['20', 'Wilaya 20', 'Saïda']],
    ['Skikda', 'سكيكدة', 36.8762, 6.9092, null, ['21', 'Wilaya 21']],
    ['Sidi Bel Abbes', 'سيدي بلعباس', 35.1899, -0.6309, null, ['22', 'Wilaya 22']],
    ['Annaba', 'عنابة', 36.9, 7.7667, null, ['23', 'Wilaya 23']],
    ['Guelma', 'قالمة', 36.4621, 7.4261, null, ['24', 'Wilaya 24']],
    ['Constantine', 'قسنطينة', 36.365, 6.6147, null, ['25', 'Wilaya 25']],
    ['Medea', 'المدية', 36.2642, 2.7539, null, ['26', 'Wilaya 26', 'Médéa']],
    ['Mostaganem', 'مستغانم', 35.9312, 0.0892, null, ['27', 'Wilaya 27']],
    ["M'Sila", 'المسيلة', 35.7058, 4.5419, null, ['28', 'Wilaya 28', 'Msila']],
    ['Mascara', 'معسكر', 35.3966, 0.1403, null, ['29', 'Wilaya 29']],
    ['Ouargla', 'ورقلة', 31.9493, 5.325, null, ['30', 'Wilaya 30']],
    ['Oran', 'وهران', 35.6971, -0.6308, null, ['31', 'Wilaya 31']],
    ['El Bayadh', 'البيض', 33.6832, 1.0193, null, ['32', 'Wilaya 32']],
    ['Illizi', 'إليزي', 26.4833, 8.4667, null, ['33', 'Wilaya 33']],
    ['Bordj Bou Arreridj', 'برج بوعريريج', 36.0732, 4.7611, null, ['34', 'Wilaya 34', 'BBA']],
    ['Boumerdes', 'بومرداس', 36.7594, 3.4772, null, ['35', 'Wilaya 35', 'Boumerdès']],
    ['El Tarf', 'الطارف', 36.7672, 8.3138, null, ['36', 'Wilaya 36']],
    ['Tindouf', 'تندوف', 27.6711, -8.1474, null, ['37', 'Wilaya 37']],
    ['Tissemsilt', 'تيسمسيلت', 35.6072, 1.8108, null, ['38', 'Wilaya 38']],
    ['El Oued', 'الوادي', 33.3683, 6.8674, null, ['39', 'Wilaya 39']],
    ['Khenchela', 'خنشلة', 35.4358, 7.1433, null, ['40', 'Wilaya 40']],
    ['Souk Ahras', 'سوق أهراس', 36.2864, 7.9511, null, ['41', 'Wilaya 41']],
    ['Tipaza', 'تيبازة', 36.5897, 2.4475, null, ['42', 'Wilaya 42', 'Tipasa']],
    ['Mila', 'ميلة', 36.4503, 6.2644, null, ['43', 'Wilaya 43']],
    ['Ain Defla', 'عين الدفلى', 36.2641, 1.9679, null, ['44', 'Wilaya 44', 'Aïn Defla']],
    ['Naama', 'النعامة', 33.2667, -0.3167, null, ['45', 'Wilaya 45', 'Naâma']],
    ['Ain Temouchent', 'عين تموشنت', 35.2975, -1.1404, null, ['46', 'Wilaya 46', 'Aïn Témouchent']],
    ['Ghardaia', 'غرداية', 32.4909, 3.6735, null, ['47', 'Wilaya 47', 'Ghardaïa']],
    ['Relizane', 'غليزان', 35.7373, 0.556, null, ['48', 'Wilaya 48']],
    ['Timimoun', 'تيميمون', 29.2639, 0.231, null, ['49', 'Wilaya 49']],
    ['Bordj Badji Mokhtar', 'برج باجي مختار', 21.3278, 0.9539, null, ['50', 'Wilaya 50']],
    ['Ouled Djellal', 'أولاد جلال', 34.4333, 5.0667, null, ['51', 'Wilaya 51']],
    ['Beni Abbes', 'بني عباس', 30.1333, -2.1667, null, ['52', 'Wilaya 52', 'Béni Abbès']],
    ['In Salah', 'عين صالح', 27.1936, 2.4607, null, ['53', 'Wilaya 53', 'Ain Salah']],
    ['In Guezzam', 'عين قزام', 19.5667, 5.7667, null, ['54', 'Wilaya 54', 'Ain Guezzam']],
    ['Touggourt', 'تقرت', 33.1053, 6.058, null, ['55', 'Wilaya 55']],
    ['Djanet', 'جانت', 24.5542, 9.4844, null, ['56', 'Wilaya 56']],
    ["El M'Ghair", 'المغير', 33.9506, 5.9242, null, ['57', 'Wilaya 57', 'El Meghaier']],
    ['El Meniaa', 'المنيعة', 30.5833, 2.8833, null, ['58', 'Wilaya 58', 'El Golea', 'القليعة']]
  ],
  IQ: [
    ['Baghdad', 'بغداد', 33.3152, 44.3661],
    ['Basra', 'البصرة', 30.5085, 47.7804],
    ['Mosul', 'الموصل', 36.335, 43.1189],
    ['Erbil', 'أربيل', 36.1911, 44.0092],
    ['Najaf', 'النجف', 32.0, 44.3333],
    ['Karbala', 'كربلاء', 32.616, 44.0249],
    ['Sulaymaniyah', 'السليمانية', 35.565, 45.4329],
    ['Kirkuk', 'كركوك', 35.4681, 44.3922]
  ],
  PS: [
    ['Jerusalem', 'القدس', 31.7683, 35.2137],
    ['Gaza', 'غزة', 31.5017, 34.4668, 'Asia/Gaza'],
    ['Ramallah', 'رام الله', 31.9038, 35.2034, 'Asia/Hebron'],
    ['Hebron', 'الخليل', 31.5326, 35.0998, 'Asia/Hebron'],
    ['Nablus', 'نابلس', 32.2211, 35.2544, 'Asia/Hebron'],
    ['Bethlehem', 'بيت لحم', 31.7054, 35.2024, 'Asia/Hebron'],
    ['Jenin', 'جنين', 32.4607, 35.2956, 'Asia/Hebron']
  ],
  JO: [
    ['Amman', 'عمّان', 31.9454, 35.9284],
    ['Zarqa', 'الزرقاء', 32.0728, 36.088],
    ['Irbid', 'إربد', 32.5568, 35.8469],
    ['Aqaba', 'العقبة', 29.5321, 35.0063],
    ['Salt', 'السلط', 32.0392, 35.7272],
    ['Madaba', 'مادبا', 31.716, 35.7939]
  ],
  TN: [
    ['Tunis', 'تونس', 36.8065, 10.1815],
    ['Sfax', 'صفاقس', 34.7406, 10.7603],
    ['Sousse', 'سوسة', 35.8256, 10.6084],
    ['Kairouan', 'القيروان', 35.6781, 10.0963],
    ['Bizerte', 'بنزرت', 37.2744, 9.8739],
    ['Gabes', 'قابس', 33.8815, 10.0982]
  ],
  SY: [
    ['Damascus', 'دمشق', 33.5138, 36.2765],
    ['Aleppo', 'حلب', 36.2021, 37.1343],
    ['Homs', 'حمص', 34.7324, 36.7137],
    ['Latakia', 'اللاذقية', 35.5317, 35.7918],
    ['Hama', 'حماة', 35.1318, 36.7578],
    ['Deir ez-Zor', 'دير الزور', 35.3359, 40.1408]
  ],
  OM: [
    ['Muscat', 'مسقط', 23.588, 58.3829],
    ['Salalah', 'صلالة', 17.0151, 54.0924],
    ['Sohar', 'صحار', 24.3461, 56.7075],
    ['Nizwa', 'نزوى', 22.9333, 57.5333],
    ['Sur', 'صور', 22.5667, 59.5289],
    ['Ibri', 'عبري', 23.2257, 56.5157]
  ],
  YE: [
    ["Sana'a", 'صنعاء', 15.3694, 44.191],
    ['Aden', 'عدن', 12.7855, 45.0187],
    ['Taiz', 'تعز', 13.5795, 44.0209],
    ['Hodeidah', 'الحديدة', 14.7978, 42.9545],
    ['Mukalla', 'المكلا', 14.5425, 49.1242],
    ['Ibb', 'إب', 13.9667, 44.1667]
  ],
  LB: [
    ['Beirut', 'بيروت', 33.8938, 35.5018],
    ['Tripoli', 'طرابلس', 34.4332, 35.8497],
    ['Sidon', 'صيدا', 33.5631, 35.3689],
    ['Tyre', 'صور', 33.2704, 35.2038],
    ['Zahle', 'زحلة', 33.8463, 35.902]
  ],
  LY: [
    ['Tripoli', 'طرابلس', 32.8872, 13.1913],
    ['Benghazi', 'بنغازي', 32.1194, 20.0868],
    ['Misrata', 'مصراتة', 32.3754, 15.0925],
    ['Zawiya', 'الزاوية', 32.7522, 12.7278],
    ['Sabha', 'سبها', 27.0377, 14.4283]
  ],
  SD: [
    ['Khartoum', 'الخرطوم', 15.5007, 32.5599],
    ['Omdurman', 'أم درمان', 15.6445, 32.4777],
    ['Port Sudan', 'بورتسودان', 19.6158, 37.2164],
    ['Kassala', 'كسلا', 15.451, 36.4],
    ['El-Obeid', 'الأبيض', 13.1842, 30.2167]
  ],
  KW: [
    ['Kuwait City', 'مدينة الكويت', 29.3759, 47.9774],
    ['Hawalli', 'حولي', 29.3328, 48.0286],
    ['Salmiya', 'السالمية', 29.3339, 48.0761],
    ['Ahmadi', 'الأحمدي', 29.0769, 48.0838]
  ],
  QA: [
    ['Doha', 'الدوحة', 25.2854, 51.531],
    ['Al Rayyan', 'الريان', 25.2919, 51.4244],
    ['Al Wakrah', 'الوكرة', 25.1659, 51.6034],
    ['Al Khor', 'الخور', 25.6804, 51.4969]
  ],
  SO: [
    ['Mogadishu', 'مقديشو', 2.0469, 45.3182],
    ['Hargeisa', 'هرجيسا', 9.56, 44.065],
    ['Kismayo', 'كيسمايو', -0.3582, 42.5454],
    ['Bosaso', 'بوصاصو', 11.2842, 49.1816]
  ],
  BH: [
    ['Manama', 'المنامة', 26.2285, 50.586],
    ['Riffa', 'الرفاع', 26.13, 50.555],
    ['Muharraq', 'المحرق', 26.2572, 50.6119]
  ],
  MR: [
    ['Nouakchott', 'نواكشوط', 18.0735, -15.9582],
    ['Nouadhibou', 'نواذيبو', 20.931, -17.0347],
    ['Kiffa', 'كيفة', 16.6207, -11.4021]
  ],
  DJ: [
    ['Djibouti', 'جيبوتي', 11.5721, 43.1456],
    ['Ali Sabieh', 'علي صبيح', 11.1558, 42.7125]
  ],
  KM: [
    ['Moroni', 'موروني', -11.7172, 43.2473],
    ['Mutsamudu', 'موتسامودو', -12.1667, 44.4]
  ],

  // --- Major world countries (22) ---
  US: [
    ['New York', 'نيويورك', 40.7128, -74.006],
    ['Los Angeles', 'لوس أنجلوس', 34.0522, -118.2437, 'America/Los_Angeles'],
    ['Chicago', 'شيكاغو', 41.8781, -87.6298, 'America/Chicago'],
    ['Houston', 'هيوستن', 29.7604, -95.3698, 'America/Chicago'],
    ['Phoenix', 'فينيكس', 33.4484, -112.074, 'America/Phoenix'],
    ['Philadelphia', 'فيلادلفيا', 39.9526, -75.1652],
    ['San Antonio', 'سان أنطونيو', 29.4241, -98.4936, 'America/Chicago'],
    ['San Diego', 'سان دييغو', 32.7157, -117.1611, 'America/Los_Angeles'],
    ['Dallas', 'دالاس', 32.7767, -96.797, 'America/Chicago'],
    ['Miami', 'ميامي', 25.7617, -80.1918],
    ['Seattle', 'سياتل', 47.6062, -122.3321, 'America/Los_Angeles'],
    ['Denver', 'دنفر', 39.7392, -104.9903, 'America/Denver'],
    ['Boston', 'بوسطن', 42.3601, -71.0589],
    ['Honolulu', 'هونولولو', 21.3069, -157.8583, 'Pacific/Honolulu']
  ],
  CA: [
    ['Ottawa', 'أوتاوا', 45.4215, -75.6972],
    ['Toronto', 'تورونتو', 43.6532, -79.3832],
    ['Montreal', 'مونتريال', 45.5017, -73.5673],
    ['Vancouver', 'فانكوفر', 49.2827, -123.1207, 'America/Vancouver'],
    ['Calgary', 'كالغاري', 51.0447, -114.0719, 'America/Edmonton'],
    ['Winnipeg', 'وينيبيغ', 49.8951, -97.1384, 'America/Winnipeg'],
    ['Halifax', 'هاليفاكس', 44.6488, -63.5752, 'America/Halifax']
  ],
  GB: [
    ['London', 'لندن', 51.5074, -0.1278],
    ['Birmingham', 'برمنغهام', 52.4862, -1.8904],
    ['Manchester', 'مانشستر', 53.4808, -2.2426],
    ['Leeds', 'ليدز', 53.8008, -1.5491],
    ['Glasgow', 'غلاسكو', 55.8642, -4.2518],
    ['Liverpool', 'ليفربول', 53.4084, -2.9916],
    ['Edinburgh', 'إدنبرة', 55.9533, -3.1883],
    ['Bristol', 'بريستول', 51.4545, -2.5879],
    ['Cardiff', 'كارديف', 51.4816, -3.1791]
  ],
  FR: [
    ['Paris', 'باريس', 48.8566, 2.3522],
    ['Marseille', 'مرسيليا', 43.2965, 5.3698],
    ['Lyon', 'ليون', 45.764, 4.8357],
    ['Toulouse', 'تولوز', 43.6047, 1.4442],
    ['Nice', 'نيس', 43.7102, 7.262],
    ['Bordeaux', 'بوردو', 44.8378, -0.5792]
  ],
  DE: [
    ['Berlin', 'برلين', 52.52, 13.405],
    ['Munich', 'ميونخ', 48.1351, 11.582],
    ['Hamburg', 'هامبورغ', 53.5511, 9.9937],
    ['Frankfurt', 'فرانكفورت', 50.1109, 8.6821],
    ['Cologne', 'كولونيا', 50.9375, 6.9603],
    ['Stuttgart', 'شتوتغارت', 48.7758, 9.1829]
  ],
  IT: [
    ['Rome', 'روما', 41.9028, 12.4964],
    ['Milan', 'ميلانو', 45.4642, 9.19],
    ['Naples', 'نابولي', 40.8518, 14.2681],
    ['Turin', 'تورينو', 45.0703, 7.6869],
    ['Florence', 'فلورنسا', 43.7696, 11.2558],
    ['Venice', 'البندقية', 45.4408, 12.3155]
  ],
  ES: [
    ['Madrid', 'مدريد', 40.4168, -3.7038],
    ['Barcelona', 'برشلونة', 41.3874, 2.1686],
    ['Valencia', 'فالنسيا', 39.4699, -0.3763],
    ['Seville', 'إشبيلية', 37.3891, -5.9845],
    ['Malaga', 'مالقة', 36.7213, -4.4214],
    ['Bilbao', 'بلباو', 43.263, -2.935]
  ],
  TR: [
    ['Ankara', 'أنقرة', 39.9334, 32.8597],
    ['Istanbul', 'إسطنبول', 41.0082, 28.9784],
    ['Izmir', 'إزمير', 38.4237, 27.1428],
    ['Bursa', 'بورصة', 40.1885, 29.061],
    ['Antalya', 'أنطاليا', 36.8969, 30.7133],
    ['Adana', 'أضنة', 37.0, 35.3213]
  ],
  BD: [
    // Dhaka Division (13)
    ['Dhaka', 'دكا', 23.8103, 90.4125, null, ['Dhaka Division', 'إقليم دكا']],
    ['Faridpur', 'فريدبور', 23.6071, 89.8429, null, ['Dhaka Division', 'إقليم دكا']],
    ['Gazipur', 'غازيبور', 23.9999, 90.4203, null, ['Dhaka Division', 'إقليم دكا']],
    ['Gopalganj', 'غوبالغنج', 23.0051, 89.8266, null, ['Dhaka Division', 'إقليم دكا']],
    ['Kishoreganj', 'كيشوريغانج', 24.4449, 90.7766, null, ['Dhaka Division', 'إقليم دكا']],
    ['Madaripur', 'ماداريبور', 23.1641, 90.1897, null, ['Dhaka Division', 'إقليم دكا']],
    ['Manikganj', 'مانيكغانج', 23.8644, 90.0047, null, ['Dhaka Division', 'إقليم دكا']],
    ['Munshiganj', 'مونشيغانج', 23.5422, 90.5305, null, ['Dhaka Division', 'إقليم دكا']],
    ['Narayanganj', 'نارايانغانج', 23.6238, 90.5, null, ['Dhaka Division', 'إقليم دكا']],
    ['Narsingdi', 'نارسينغدي', 23.9322, 90.7154, null, ['Dhaka Division', 'إقليم دكا']],
    ['Rajbari', 'راجباري', 23.7574, 89.6445, null, ['Dhaka Division', 'إقليم دكا']],
    ['Shariatpur', 'شريعتبور', 23.2423, 90.4348, null, ['Dhaka Division', 'إقليم دكا']],
    ['Tangail', 'تانغايل', 24.2513, 89.9167, null, ['Dhaka Division', 'إقليم دكا']],
    // Chattogram Division (11)
    ['Chattogram', 'تشيتاغونغ', 22.3569, 91.7832, null, ['Chittagong', 'Chattogram Division', 'إقليم تشيتاغونغ']],
    ['Bandarban', 'بندربان', 22.1953, 92.2184, null, ['Chattogram Division', 'Chittagong Division']],
    ['Brahmanbaria', 'براهمانباريا', 23.9571, 91.1119, null, ['Chattogram Division', 'Chittagong Division']],
    ['Chandpur', 'تشاندبور', 23.2333, 90.6713, null, ['Chattogram Division', 'Chittagong Division']],
    ['Cumilla', 'كوميلا', 23.4607, 91.1809, null, ['Comilla', 'Chattogram Division', 'Chittagong Division']],
    ["Cox's Bazar", 'كوكس بازار', 21.4272, 92.0058, null, ['Coxs Bazar', 'Chattogram Division', 'Chittagong Division']],
    ['Feni', 'فيني', 23.0159, 91.3976, null, ['Chattogram Division', 'Chittagong Division']],
    ['Khagrachhari', 'خاغراتشاري', 23.1193, 91.9847, null, ['Chattogram Division', 'Chittagong Division']],
    ['Lakshmipur', 'لاكشميبور', 22.9425, 90.8412, null, ['Chattogram Division', 'Chittagong Division']],
    ['Noakhali', 'نواخالي', 22.8696, 91.0994, null, ['Chattogram Division', 'Chittagong Division']],
    ['Rangamati', 'رانغاماتي', 22.6533, 92.1789, null, ['Chattogram Division', 'Chittagong Division']],
    // Rajshahi Division (8)
    ['Rajshahi', 'راجشاهي', 24.3745, 88.6042, null, ['Rajshahi Division', 'إقليم راجشاهي']],
    ['Bogura', 'بوغرا', 24.8465, 89.3776, null, ['Bogra', 'Rajshahi Division']],
    ['Chapainawabganj', 'تشاباينوابغانج', 24.5965, 88.2775, null, ['Nawabganj', 'Rajshahi Division']],
    ['Joypurhat', 'جويبورهات', 25.0968, 89.0227, null, ['Rajshahi Division']],
    ['Naogaon', 'ناوغاوان', 24.7936, 88.9318, null, ['Rajshahi Division']],
    ['Natore', 'ناتور', 24.4206, 89.0006, null, ['Rajshahi Division']],
    ['Pabna', 'بابنا', 24.0064, 89.2372, null, ['Rajshahi Division']],
    ['Sirajganj', 'سيراجغانج', 24.4534, 89.7007, null, ['Rajshahi Division']],
    // Khulna Division (10)
    ['Khulna', 'خولنا', 22.8456, 89.5403, null, ['Khulna Division', 'إقليم خولنا']],
    ['Bagerhat', 'باغيرهات', 22.6516, 89.7859, null, ['Khulna Division']],
    ['Chuadanga', 'تشوادانغا', 23.6402, 88.8418, null, ['Khulna Division']],
    ['Jashore', 'جيسور', 23.1664, 89.2081, null, ['Jessore', 'Khulna Division']],
    ['Jhenaidah', 'جهينايدا', 23.5448, 89.1539, null, ['Khulna Division']],
    ['Kushtia', 'كوشتيا', 23.9013, 89.1205, null, ['Khulna Division']],
    ['Magura', 'ماغورا', 23.4873, 89.4199, null, ['Khulna Division']],
    ['Meherpur', 'مهيربور', 23.7622, 88.6318, null, ['Khulna Division']],
    ['Narail', 'ناريل', 23.1725, 89.5127, null, ['Khulna Division']],
    ['Satkhira', 'ساتخيرا', 22.7185, 89.0705, null, ['Khulna Division']],
    // Barishal Division (6)
    ['Barishal', 'باريسال', 22.701, 90.3535, null, ['Barisal', 'Barishal Division', 'إقليم باريسال']],
    ['Barguna', 'بارغونا', 22.1592, 90.1264, null, ['Barishal Division', 'Barisal Division']],
    ['Bhola', 'بهولا', 22.6859, 90.6482, null, ['Barishal Division', 'Barisal Division']],
    ['Jhalokathi', 'جهالوكاتي', 22.6406, 90.1987, null, ['Jhalokati', 'Barishal Division', 'Barisal Division']],
    ['Patuakhali', 'باتواخالي', 22.3596, 90.3299, null, ['Barishal Division', 'Barisal Division']],
    ['Pirojpur', 'بيروجبور', 22.5841, 89.972, null, ['Barishal Division', 'Barisal Division']],
    // Sylhet Division (4)
    ['Sylhet', 'سيلهيت', 24.8949, 91.8687, null, ['Sylhet Division', 'إقليم سيلهيت']],
    ['Habiganj', 'هابيغانج', 24.3749, 91.4155, null, ['Sylhet Division']],
    ['Moulvibazar', 'مولفي بازار', 24.4829, 91.7774, null, ['Maulvibazar', 'Sylhet Division']],
    ['Sunamganj', 'سونامغانج', 25.0658, 91.395, null, ['Sylhet Division']],
    // Rangpur Division (8)
    ['Rangpur', 'رانغبور', 25.7439, 89.2752, null, ['Rangpur Division', 'إقليم رانغبور']],
    ['Dinajpur', 'ديناجبور', 25.6217, 88.6355, null, ['Rangpur Division']],
    ['Gaibandha', 'غايباندا', 25.3288, 89.5281, null, ['غاي باندا', 'Rangpur Division']],
    ['Kurigram', 'كوريغرام', 25.8054, 89.6362, null, ['Rangpur Division']],
    ['Lalmonirhat', 'لالمنيرهات', 25.9923, 89.2847, null, ['Rangpur Division']],
    ['Nilphamari', 'نيلفاماري', 25.9318, 88.856, null, ['Rangpur Division']],
    ['Panchagarh', 'بانتشاغاره', 26.3411, 88.5542, null, ['Rangpur Division']],
    ['Thakurgaon', 'تاكورغاون', 26.0337, 88.4617, null, ['Rangpur Division']],
    // Mymensingh Division (4)
    ['Mymensingh', 'ميمينسينغ', 24.7471, 90.4203, null, ['Mymensingh Division', 'إقليم ميمينسينغ']],
    ['Jamalpur', 'جمالبور', 24.9375, 89.9378, null, ['Mymensingh Division']],
    ['Netrokona', 'نيتروكونا', 24.871, 90.7277, null, ['Netrakona', 'Mymensingh Division']],
    ['Sherpur', 'شيربور', 25.0205, 90.0153, null, ['Mymensingh Division']]
  ],
  IN: [
    // 8 Union Territories (+ Jammu winter capital)
    ['New Delhi', 'نيودلهي', 28.6139, 77.209, null, ['Delhi', 'NCT of Delhi', 'دلهي']],
    ['Chandigarh', 'شانديغار', 30.7333, 76.7794, null, ['Chandigarh UT', 'تشانديغار', 'Punjab', 'Haryana']],
    ['Srinagar', 'سريناجار', 34.0837, 74.7973, null, ['Jammu and Kashmir', 'Kashmir', 'جامو وكشمير', 'كشمير']],
    ['Jammu', 'جامو', 32.7266, 74.857, null, ['Jammu and Kashmir', 'جامو وكشمير']],
    ['Leh', 'ليه', 34.1526, 77.5771, null, ['Ladakh', 'لاداخ']],
    ['Puducherry', 'بودوتشيري', 11.9416, 79.8083, null, ['Pondicherry', 'بونديتشيري']],
    ['Port Blair', 'بورت بلير', 11.6234, 92.7265, null, ['Andaman and Nicobar Islands', 'Sri Vijaya Puram', 'جزر أندمان ونيكوبار']],
    ['Daman', 'دامان', 20.3974, 72.8328, null, ['Dadra and Nagar Haveli and Daman and Diu', 'Silvassa', 'Diu', 'دادرا وناغار هافيلي ودامان وديو']],
    ['Kavaratti', 'كافاراتي', 10.5593, 72.6358, null, ['Lakshadweep', 'لاكشادويب']],
    // 28 States + top metros
    ['Amaravati', 'أمارافاتي', 16.5131, 80.5165, null, ['Andhra Pradesh', 'Vijayawada', 'أندرا براديش']],
    ['Visakhapatnam', 'فيساخاباتنام', 17.6868, 83.2185, null, ['Andhra Pradesh', 'Vizag', 'أندرا براديش']],
    ['Itanagar', 'إيتاناغار', 27.0844, 93.6053, null, ['Arunachal Pradesh', 'أروناتشال براديش']],
    ['Dispur', 'ديسبور', 26.1433, 91.7898, null, ['Assam', 'Guwahati', 'غواهاتي', 'آسام']],
    ['Patna', 'باتنا', 25.5941, 85.1376, null, ['Bihar', 'بيهار']],
    ['Raipur', 'رايبور', 21.2514, 81.6296, null, ['Chhattisgarh', 'تشاتيسغار']],
    ['Panaji', 'باناجي', 15.4909, 73.8278, null, ['Goa', 'Panjim', 'غوا']],
    ['Gandhinagar', 'غانديناغار', 23.2156, 72.6369, null, ['Gujarat', 'غوجارات']],
    ['Ahmedabad', 'أحمد أباد', 23.0225, 72.5714, null, ['Gujarat', 'غوجارات']],
    ['Surat', 'سورات', 21.1702, 72.8311, null, ['Gujarat', 'غوجارات']],
    ['Gurugram', 'غوروغرام', 28.4595, 77.0266, null, ['Haryana', 'Gurgaon', 'هاريانا']],
    ['Shimla', 'شيملا', 31.1048, 77.1734, null, ['Himachal Pradesh', 'هيماجل براديش']],
    ['Ranchi', 'رانشي', 23.3441, 85.3096, null, ['Jharkhand', 'جارخاند']],
    ['Bengaluru', 'بنغالور', 12.9716, 77.5946, null, ['Bangalore', 'Karnataka', 'كارناتاكا']],
    ['Thiruvananthapuram', 'ثيروفانانثابورام', 8.5241, 76.9366, null, ['Kerala', 'Trivandrum', 'كيرالا', 'كيرلا']],
    ['Kochi', 'كوتشي', 9.9312, 76.2673, null, ['Kerala', 'Cochin', 'كيرالا']],
    ['Bhopal', 'بوبال', 23.2599, 77.4126, null, ['Madhya Pradesh', 'ماديا براديش']],
    ['Indore', 'إندور', 22.7196, 75.8577, null, ['Madhya Pradesh', 'ماديا براديش']],
    ['Mumbai', 'مومباي', 19.076, 72.8777, null, ['Maharashtra', 'Bombay', 'ماهاراشترا']],
    ['Pune', 'بونه', 18.5204, 73.8567, null, ['Maharashtra', 'ماهاراشترا']],
    ['Nagpur', 'ناغبور', 21.1458, 79.0882, null, ['Maharashtra', 'ماهاراشترا']],
    ['Imphal', 'إيمفال', 24.817, 93.9368, null, ['Manipur', 'مانيبور']],
    ['Shillong', 'شيلونغ', 25.5788, 91.8933, null, ['Meghalaya', 'ميغالايا']],
    ['Aizawl', 'آيزاول', 23.7271, 92.7176, null, ['Mizoram', 'ميزورام']],
    ['Kohima', 'كوهيما', 25.6751, 94.1086, null, ['Nagaland', 'ناغالاند']],
    ['Bhubaneswar', 'بوبانسوار', 20.2961, 85.8245, null, ['Odisha', 'Orissa', 'أوديشا', 'أوريسا']],
    ['Amritsar', 'أمريتسار', 31.634, 74.8723, null, ['Punjab', 'بنجاب']],
    ['Ludhiana', 'لوديانا', 30.901, 75.8573, null, ['Punjab', 'بنجاب']],
    ['Jaipur', 'جايبور', 26.9124, 75.7873, null, ['Rajasthan', 'راجستان']],
    ['Gangtok', 'غانتوك', 27.3389, 88.6065, null, ['Sikkim', 'سيكيم']],
    ['Chennai', 'تشيناي', 13.0827, 80.2707, null, ['Tamil Nadu', 'Madras', 'تاميل نادو']],
    ['Hyderabad', 'حيدر أباد', 17.385, 78.4867, null, ['Telangana', 'تيلانغانا']],
    ['Agartala', 'أغارتالا', 23.8315, 91.2868, null, ['Tripura', 'تريبورا']],
    ['Lucknow', 'لكناو', 26.8467, 80.9462, null, ['Uttar Pradesh', 'أوتار براديش']],
    ['Varanasi', 'فاراناسي', 25.3176, 82.9739, null, ['Uttar Pradesh', 'Benares', 'Kashi', 'أوتار براديش']],
    ['Kanpur', 'كانبور', 26.4499, 80.3319, null, ['Uttar Pradesh', 'أوتار براديش']],
    ['Dehradun', 'دهرادون', 30.3165, 78.0322, null, ['Uttarakhand', 'Uttaranchal', 'أوتاراخاند']],
    ['Kolkata', 'كلكتا', 22.5726, 88.3639, null, ['West Bengal', 'Calcutta', 'البنغال الغربية']]
  ],
  PK: [
    ['Islamabad', 'إسلام أباد', 33.6844, 73.0479],
    ['Karachi', 'كراتشي', 24.8607, 67.0011],
    ['Lahore', 'لاهور', 31.5204, 74.3587],
    ['Faisalabad', 'فيصل أباد', 31.4504, 73.135],
    ['Rawalpindi', 'راولبندي', 33.5651, 73.0169],
    ['Multan', 'ملتان', 30.1575, 71.5249],
    ['Peshawar', 'بيشاور', 34.0151, 71.5249]
  ],
  ID: [
    ['Jakarta', 'جاكرتا', -6.2088, 106.8456],
    ['Surabaya', 'سورابايا', -7.2575, 112.7521],
    ['Bandung', 'باندونغ', -6.9175, 107.6191],
    ['Medan', 'ميدان', 3.5952, 98.6722],
    ['Makassar', 'ماكاسار', -5.1477, 119.4327, 'Asia/Makassar'],
    ['Jayapura', 'جايابورا', -2.5916, 140.669, 'Asia/Jayapura']
  ],
  MY: [
    ['Kuala Lumpur', 'كوالالمبور', 3.139, 101.6869],
    ['George Town', 'جورج تاون', 5.4141, 100.3288],
    ['Johor Bahru', 'جوهور باهرو', 1.4927, 103.7414],
    ['Kota Kinabalu', 'كوتا كينابالو', 5.9804, 116.0735, 'Asia/Kuching'],
    ['Kuching', 'كوتشينغ', 1.5533, 110.3592, 'Asia/Kuching']
  ],
  CN: [
    ['Beijing', 'بكين', 39.9042, 116.4074],
    ['Shanghai', 'شنغهاي', 31.2304, 121.4737],
    ['Guangzhou', 'غوانغتشو', 23.1291, 113.2644],
    ['Shenzhen', 'شنتشن', 22.5431, 114.0579],
    ['Chengdu', 'تشنغدو', 30.5728, 104.0668],
    ['Chongqing', 'تشونغتشينغ', 29.4316, 106.9123],
    ["Xi'an", 'شيآن', 34.3416, 108.9398]
  ],
  JP: [
    ['Tokyo', 'طوكيو', 35.6762, 139.6503],
    ['Osaka', 'أوساكا', 34.6937, 135.5023],
    ['Kyoto', 'كيوتو', 35.0116, 135.7681],
    ['Yokohama', 'يوكوهاما', 35.4437, 139.638],
    ['Nagoya', 'ناغويا', 35.1815, 136.9066],
    ['Sapporo', 'سابورو', 43.0618, 141.3545]
  ],
  KR: [
    ['Seoul', 'سول', 37.5665, 126.978],
    ['Busan', 'بوسان', 35.1796, 129.0756],
    ['Incheon', 'إنتشون', 37.4563, 126.7052],
    ['Daegu', 'دايغو', 35.8714, 128.6014],
    ['Daejeon', 'دايجون', 36.3504, 127.3845]
  ],
  AU: [
    ['Canberra', 'كانبرا', -35.2809, 149.13],
    ['Sydney', 'سيدني', -33.8688, 151.2093],
    ['Melbourne', 'ملبورن', -37.8136, 144.9631],
    ['Brisbane', 'بريسبان', -27.4698, 153.0251, 'Australia/Brisbane'],
    ['Perth', 'بيرث', -31.9505, 115.8605, 'Australia/Perth'],
    ['Adelaide', 'أديلايد', -34.9285, 138.6007, 'Australia/Adelaide']
  ],
  BR: [
    ['Brasília', 'برازيليا', -15.8267, -47.9218],
    ['São Paulo', 'ساو باولو', -23.5505, -46.6333],
    ['Rio de Janeiro', 'ريو دي جانيرو', -22.9068, -43.1729],
    ['Salvador', 'سلفادور', -12.9777, -38.5016, 'America/Bahia'],
    ['Fortaleza', 'فورتاليزا', -3.7319, -38.5267, 'America/Fortaleza'],
    ['Manaus', 'ماناوس', -3.119, -60.0217, 'America/Manaus']
  ],
  RU: [
    ['Moscow', 'موسكو', 55.7558, 37.6173],
    ['Saint Petersburg', 'سانت بطرسبرغ', 59.9311, 30.3609],
    ['Kazan', 'قازان', 55.7963, 49.1088],
    ['Yekaterinburg', 'يكاترينبورغ', 56.8389, 60.6057, 'Asia/Yekaterinburg'],
    ['Novosibirsk', 'نوفوسيبيرسك', 55.0084, 82.9357, 'Asia/Novosibirsk'],
    ['Vladivostok', 'فلاديفوستوك', 43.1155, 131.8855, 'Asia/Vladivostok']
  ],
  MX: [
    ['Mexico City', 'مكسيكو سيتي', 19.4326, -99.1332],
    ['Guadalajara', 'غوادالاخارا', 20.6597, -103.3496],
    ['Monterrey', 'مونتيري', 25.6866, -100.3161],
    ['Cancun', 'كانكون', 21.1619, -86.8515, 'America/Cancun'],
    ['Tijuana', 'تيخوانا', 32.5149, -117.0382, 'America/Tijuana']
  ],
  NG: [
    ['Abuja', 'أبوجا', 9.0765, 7.3986],
    ['Lagos', 'لاغوس', 6.5244, 3.3792],
    ['Kano', 'كانو', 12.0022, 8.592],
    ['Ibadan', 'إيبادان', 7.3775, 3.947],
    ['Port Harcourt', 'بورت هاركورت', 4.8156, 7.0498]
  ],
  ZA: [
    ['Pretoria', 'بريتوريا', -25.7479, 28.2293],
    ['Johannesburg', 'جوهانسبرغ', -26.2041, 28.0473],
    ['Cape Town', 'كيب تاون', -33.9249, 18.4241],
    ['Durban', 'ديربان', -29.8587, 31.0218],
    ['Gqeberha', 'غكيبيرها', -33.9608, 25.6022]
  ],

  // --- Europe (40) ---
  AD: [
    ['Andorra la Vella', 'أندورا لا فيلا', 42.5063, 1.5218],
    ['Escaldes-Engordany', 'إسكالديس إنغورداني', 42.5073, 1.5341]
  ],
  AL: [
    ['Tirana', 'تيرانا', 41.3275, 19.8187],
    ['Durres', 'دوريس', 41.3231, 19.4414],
    ['Vlore', 'فلورا', 40.4667, 19.4897],
    ['Shkoder', 'شكودر', 42.0693, 19.5033]
  ],
  AT: [
    ['Vienna', 'فيينا', 48.2082, 16.3738],
    ['Graz', 'غراتس', 47.0707, 15.4395],
    ['Linz', 'لينتس', 48.3069, 14.2858],
    ['Salzburg', 'سالزبورغ', 47.8095, 13.055],
    ['Innsbruck', 'إنسبروك', 47.2692, 11.4041]
  ],
  BA: [
    ['Sarajevo', 'سراييفو', 43.8563, 18.4131],
    ['Banja Luka', 'بانيا لوكا', 44.7722, 17.191],
    ['Mostar', 'موستار', 43.3438, 17.8078],
    ['Tuzla', 'توزلا', 44.5384, 18.6671]
  ],
  BE: [
    ['Brussels', 'بروكسل', 50.8503, 4.3517],
    ['Antwerp', 'أنتويرب', 51.2194, 4.4025],
    ['Ghent', 'غنت', 51.0543, 3.7174],
    ['Bruges', 'بروج', 51.2093, 3.2247],
    ['Liege', 'لييج', 50.6326, 5.5797]
  ],
  BG: [
    ['Sofia', 'صوفيا', 42.6977, 23.3219],
    ['Plovdiv', 'بلوفديف', 42.1354, 24.7453],
    ['Varna', 'فارنا', 43.2141, 27.9147],
    ['Burgas', 'بورغاس', 42.5048, 27.4626]
  ],
  BY: [
    ['Minsk', 'مينسك', 53.9006, 27.559],
    ['Gomel', 'غوميل', 52.4345, 30.9754],
    ['Brest', 'بريست', 52.0976, 23.7341],
    ['Grodno', 'غرودنو', 53.6884, 23.8258]
  ],
  CH: [
    ['Bern', 'برن', 46.948, 7.4474],
    ['Zurich', 'زيورخ', 47.3769, 8.5417],
    ['Geneva', 'جنيف', 46.2044, 6.1432],
    ['Basel', 'بازل', 47.5596, 7.5886],
    ['Lausanne', 'لوزان', 46.5197, 6.6323]
  ],
  CY: [
    ['Nicosia', 'نيقوسيا', 35.1856, 33.3823],
    ['Limassol', 'ليماسول', 34.7071, 33.0226],
    ['Larnaca', 'لارنكا', 34.9003, 33.6232],
    ['Paphos', 'بافوس', 34.7754, 32.4218]
  ],
  CZ: [
    ['Prague', 'براغ', 50.0755, 14.4378],
    ['Brno', 'برنو', 49.1951, 16.6068],
    ['Ostrava', 'أوسترافا', 49.8209, 18.2625],
    ['Plzen', 'بلزن', 49.7384, 13.3736]
  ],
  DK: [
    ['Copenhagen', 'كوبنهاغن', 55.6761, 12.5683],
    ['Aarhus', 'آرهوس', 56.1629, 10.2039],
    ['Odense', 'أودنسه', 55.4038, 10.4024],
    ['Aalborg', 'ألبورغ', 57.0488, 9.9217]
  ],
  EE: [
    ['Tallinn', 'تالين', 59.437, 24.7536],
    ['Tartu', 'تارتو', 58.378, 26.729],
    ['Narva', 'نارفا', 59.3797, 28.1791]
  ],
  FI: [
    ['Helsinki', 'هلسنكي', 60.1699, 24.9384],
    ['Espoo', 'إسبو', 60.2055, 24.6559],
    ['Tampere', 'تامبيري', 61.4978, 23.761],
    ['Turku', 'توركو', 60.4518, 22.2666]
  ],
  GR: [
    ['Athens', 'أثينا', 37.9838, 23.7275],
    ['Thessaloniki', 'سالونيك', 40.6401, 22.9444],
    ['Patras', 'باتراس', 38.2466, 21.7346],
    ['Heraklion', 'هيراكليون', 35.3387, 25.1442]
  ],
  HR: [
    ['Zagreb', 'زغرب', 45.815, 15.9819],
    ['Split', 'سبليت', 43.5081, 16.4402],
    ['Rijeka', 'رييكا', 45.3271, 14.4422],
    ['Dubrovnik', 'دوبروفنيك', 42.6507, 18.0944]
  ],
  HU: [
    ['Budapest', 'بودابست', 47.4979, 19.0402],
    ['Debrecen', 'دبرتسن', 47.5316, 21.6273],
    ['Szeged', 'سيجد', 46.253, 20.1414],
    ['Pecs', 'بيتش', 46.0727, 18.2323]
  ],
  IE: [
    ['Dublin', 'دبلن', 53.3498, -6.2603],
    ['Cork', 'كورك', 51.8985, -8.4756],
    ['Limerick', 'ليمريك', 52.6638, -8.6267],
    ['Galway', 'غالواي', 53.2707, -9.0568]
  ],
  IS: [
    ['Reykjavik', 'ريكيافيك', 64.1466, -21.9426],
    ['Akureyri', 'أكوريري', 65.6835, -18.0878]
  ],
  LI: [
    ['Vaduz', 'فادوز', 47.141, 9.5209],
    ['Schaan', 'شان', 47.1649, 9.5087]
  ],
  LT: [
    ['Vilnius', 'فيلنيوس', 54.6872, 25.2797],
    ['Kaunas', 'كاوناس', 54.8985, 23.9036],
    ['Klaipeda', 'كلايبيدا', 55.7033, 21.1443]
  ],
  LU: [
    ['Luxembourg', 'لوكسمبورغ', 49.6116, 6.1319],
    ['Esch-sur-Alzette', 'إيش سور ألزيت', 49.4958, 5.9806]
  ],
  LV: [
    ['Riga', 'ريغا', 56.9496, 24.1052],
    ['Daugavpils', 'داوغافبيلس', 55.8747, 26.5362],
    ['Liepaja', 'ليبايا', 56.5047, 21.0108]
  ],
  MC: [['Monaco', 'موناكو', 43.7384, 7.4246]],
  MD: [
    ['Chișinău', 'كيشيناو', 47.0105, 28.8638],
    ['Balti', 'بالتي', 47.7617, 27.9289],
    ['Tiraspol', 'تيراسبول', 46.8403, 29.6433]
  ],
  ME: [
    ['Podgorica', 'بودغوريتسا', 42.4304, 19.2594],
    ['Niksic', 'نيكشيتش', 42.7731, 18.9445],
    ['Budva', 'بودفا', 42.2911, 18.8403]
  ],
  MK: [
    ['Skopje', 'سكوبيه', 41.9981, 21.4254],
    ['Bitola', 'بيتولا', 41.0297, 21.3292],
    ['Ohrid', 'أوهريد', 41.1231, 20.8016]
  ],
  MT: [
    ['Valletta', 'فاليتا', 35.8989, 14.5146],
    ['Sliema', 'سليما', 35.9122, 14.5042]
  ],
  NL: [
    ['Amsterdam', 'أمستردام', 52.3676, 4.9041],
    ['Rotterdam', 'روتردام', 51.9244, 4.4777],
    ['The Hague', 'لاهاي', 52.0705, 4.3007],
    ['Utrecht', 'أوتريخت', 52.0907, 5.1214],
    ['Eindhoven', 'آيندهوفن', 51.4416, 5.4697]
  ],
  NO: [
    ['Oslo', 'أوسلو', 59.9139, 10.7522],
    ['Bergen', 'بيرغن', 60.3913, 5.3221],
    ['Trondheim', 'تروندهايم', 63.4305, 10.3951],
    ['Stavanger', 'ستافانغر', 58.97, 5.7331]
  ],
  PL: [
    ['Warsaw', 'وارسو', 52.2297, 21.0122],
    ['Krakow', 'كراكوف', 50.0647, 19.945],
    ['Gdansk', 'غدانسك', 54.352, 18.6466],
    ['Wroclaw', 'فروتسواف', 51.1079, 17.0385],
    ['Poznan', 'بوزنان', 52.4064, 16.9252]
  ],
  PT: [
    ['Lisbon', 'لشبونة', 38.7223, -9.1393],
    ['Porto', 'بورتو', 41.1579, -8.6291],
    ['Coimbra', 'كويمبرا', 40.2033, -8.4103],
    ['Faro', 'فارو', 37.0194, -7.9304],
    ['Funchal', 'فونشال', 32.6669, -16.9241, 'Atlantic/Madeira']
  ],
  RO: [
    ['Bucharest', 'بوخارست', 44.4268, 26.1025],
    ['Cluj-Napoca', 'كلوج نابوكا', 46.7712, 23.6236],
    ['Timisoara', 'تيميشوارا', 45.7489, 21.2087],
    ['Iasi', 'ياش', 47.1585, 27.6014]
  ],
  RS: [
    ['Belgrade', 'بلغراد', 44.7866, 20.4489],
    ['Novi Sad', 'نوفي ساد', 45.2671, 19.8335],
    ['Nis', 'نيش', 43.3209, 21.8958],
    ['Kragujevac', 'كراغوييفاتس', 44.0128, 20.9114]
  ],
  SE: [
    ['Stockholm', 'ستوكهولم', 59.3293, 18.0686],
    ['Gothenburg', 'غوتنبرغ', 57.7089, 11.9746],
    ['Malmo', 'مالمو', 55.605, 13.0038],
    ['Uppsala', 'أوبسالا', 59.8586, 17.6389]
  ],
  SI: [
    ['Ljubljana', 'ليوبليانا', 46.0569, 14.5058],
    ['Maribor', 'ماريبور', 46.5547, 15.6459],
    ['Koper', 'كوبر', 45.5481, 13.7302]
  ],
  SK: [
    ['Bratislava', 'براتيسلافا', 48.1486, 17.1077],
    ['Kosice', 'كوشيتسه', 48.7164, 21.2611],
    ['Zilina', 'جيلينا', 49.2231, 18.7394]
  ],
  SM: [['San Marino', 'سان مارينو', 43.9424, 12.4578]],
  UA: [
    ['Kyiv', 'كييف', 50.4501, 30.5234],
    ['Kharkiv', 'خاركيف', 49.9935, 36.2304],
    ['Odesa', 'أوديسا', 46.4825, 30.7233],
    ['Dnipro', 'دنيبرو', 48.4647, 35.0462],
    ['Lviv', 'لفيف', 49.8397, 24.0297]
  ],
  VA: [['Vatican City', 'الفاتيكان', 41.9029, 12.4534]],
  XK: [
    ['Pristina', 'بريشتينا', 42.6629, 21.1655],
    ['Prizren', 'بريزرن', 42.2139, 20.7397],
    ['Peja', 'بيجا', 42.6593, 20.2883]
  ],

  // --- Asia (28) ---
  AF: [
    ['Kabul', 'كابول', 34.5553, 69.2075],
    ['Kandahar', 'قندهار', 31.6289, 65.7372],
    ['Herat', 'هرات', 34.3529, 62.204],
    ['Mazar-i-Sharif', 'مزار شريف', 36.709, 67.1109]
  ],
  AM: [
    ['Yerevan', 'يريفان', 40.1792, 44.4991],
    ['Gyumri', 'غيومري', 40.7894, 43.8475],
    ['Vanadzor', 'فانادزور', 40.8128, 44.4883]
  ],
  AZ: [
    ['Baku', 'باكو', 40.4093, 49.8671],
    ['Ganja', 'كنجه', 40.6828, 46.3606],
    ['Sumqayit', 'سومقاييت', 40.5855, 49.6317]
  ],
  BN: [
    ['Bandar Seri Begawan', 'بندر سري بكاوان', 4.9031, 114.9398],
    ['Kuala Belait', 'كوالا بيلايت', 4.5836, 114.2312]
  ],
  BT: [
    ['Thimphu', 'تيمفو', 27.4728, 89.6393],
    ['Phuntsholing', 'فونتخولينغ', 26.8516, 89.3884]
  ],
  GE: [
    ['Tbilisi', 'تبليسي', 41.7151, 44.8271],
    ['Batumi', 'باطومي', 41.6168, 41.6367],
    ['Kutaisi', 'كوتايسي', 42.2679, 42.6946]
  ],
  HK: [
    ['Hong Kong', 'هونغ كونغ', 22.3193, 114.1694],
    ['Kowloon', 'كولون', 22.3193, 114.1794]
  ],
  IR: [
    ['Tehran', 'طهران', 35.6892, 51.389],
    ['Mashhad', 'مشهد', 36.2605, 59.6168],
    ['Isfahan', 'أصفهان', 32.6546, 51.668],
    ['Shiraz', 'شيراز', 29.5918, 52.5837],
    ['Tabriz', 'تبريز', 38.0962, 46.2738]
  ],
  KG: [
    ['Bishkek', 'بشكيك', 42.8746, 74.5698],
    ['Osh', 'أوش', 40.514, 72.8161],
    ['Jalal-Abad', 'جلال أباد', 40.9333, 73.0]
  ],
  KH: [
    ['Phnom Penh', 'بنوم بنه', 11.5564, 104.9282],
    ['Siem Reap', 'سييم ريب', 13.3633, 103.8564],
    ['Battambang', 'باتامبانغ', 13.0957, 103.2022],
    ['Sihanoukville', 'سيهانوكفيل', 10.6093, 103.5296]
  ],
  KP: [
    ['Pyongyang', 'بيونغيانغ', 39.0392, 125.7625],
    ['Hamhung', 'هامهنغ', 39.9183, 127.5364],
    ['Chongjin', 'تشونغجين', 41.7956, 129.7758]
  ],
  KZ: [
    ['Astana', 'أستانا', 51.1694, 71.4491],
    ['Almaty', 'ألماتي', 43.222, 76.8512],
    ['Shymkent', 'شيمكنت', 42.3417, 69.5901],
    ['Karaganda', 'كاراغاندا', 49.8047, 73.1094]
  ],
  LA: [
    ['Vientiane', 'فيينتيان', 17.9757, 102.6331],
    ['Luang Prabang', 'لوانغ برابانغ', 19.8833, 102.1347],
    ['Pakse', 'باكسي', 15.1202, 105.799]
  ],
  LK: [
    ['Colombo', 'كولومبو', 6.9271, 79.8612],
    ['Kandy', 'كاندي', 7.2906, 80.6337],
    ['Galle', 'غالي', 6.0535, 80.221],
    ['Jaffna', 'جافنا', 9.6615, 80.0255]
  ],
  MM: [
    ['Naypyidaw', 'نايبيداو', 19.7633, 96.0785],
    ['Yangon', 'يانغون', 16.8409, 96.1735],
    ['Mandalay', 'ماندالاي', 21.9588, 96.0891]
  ],
  MN: [
    ['Ulaanbaatar', 'أولان باتور', 47.8864, 106.9057],
    ['Erdenet', 'إردينت', 49.0275, 104.0442],
    ['Darkhan', 'دارخان', 49.4867, 105.9228]
  ],
  MO: [['Macau', 'ماكاو', 22.1987, 113.5439]],
  MV: [
    ['Malé', 'ماليه', 4.1755, 73.5093],
    ['Addu City', 'مدينة أدو', -0.6301, 73.1586]
  ],
  NP: [
    ['Kathmandu', 'كاتماندو', 27.7172, 85.324],
    ['Pokhara', 'بوخارا', 28.2096, 83.9856],
    ['Lalitpur', 'لاليتبور', 27.6644, 85.3188],
    ['Biratnagar', 'بيراتناغار', 26.4525, 87.2718]
  ],
  PH: [
    ['Manila', 'مانيلا', 14.5995, 120.9842],
    ['Quezon City', 'كيزون سيتي', 14.676, 121.0437],
    ['Cebu City', 'سيبو', 10.3157, 123.8854],
    ['Davao City', 'دافاو', 7.1907, 125.4553],
    ['Zamboanga', 'زامبوانغا', 6.9214, 122.079]
  ],
  SG: [['Singapore', 'سنغافورة', 1.3521, 103.8198]],
  TH: [
    ['Bangkok', 'بانكوك', 13.7563, 100.5018],
    ['Chiang Mai', 'شيانغ ماي', 18.7883, 98.9853],
    ['Phuket', 'بوكيت', 7.8804, 98.3923],
    ['Pattaya', 'باتايا', 12.9236, 100.8825],
    ['Hat Yai', 'هات ياي', 7.0086, 100.4747]
  ],
  TJ: [
    ['Dushanbe', 'دوشنبه', 38.5598, 68.787],
    ['Khujand', 'خجند', 40.2826, 69.6222],
    ['Bokhtar', 'بوختار', 37.8364, 68.7803]
  ],
  TL: [
    ['Dili', 'ديلي', -8.5569, 125.5603],
    ['Baucau', 'باوكاو', -8.4711, 126.4583]
  ],
  TM: [
    ['Ashgabat', 'عشق أباد', 37.9601, 58.3261],
    ['Turkmenabat', 'تركمان أباد', 39.0733, 63.5786],
    ['Mary', 'ماري', 37.6, 61.8333]
  ],
  TW: [
    ['Taipei', 'تايبيه', 25.033, 121.5654],
    ['Kaohsiung', 'كاوهسيونغ', 22.6273, 120.3014],
    ['Taichung', 'تايتشونغ', 24.1477, 120.6736],
    ['Tainan', 'تاينان', 22.9997, 120.227]
  ],
  UZ: [
    ['Tashkent', 'طشقند', 41.2995, 69.2401],
    ['Samarkand', 'سمرقند', 39.6542, 66.9597, 'Asia/Samarkand'],
    ['Bukhara', 'بخارى', 39.7747, 64.4286, 'Asia/Samarkand'],
    ['Namangan', 'نمنغان', 41.0011, 71.6683]
  ],
  VN: [
    ['Hanoi', 'هانوي', 21.0285, 105.8542],
    ['Ho Chi Minh City', 'هو تشي منه', 10.8231, 106.6297],
    ['Da Nang', 'دا نانغ', 16.0544, 108.2022],
    ['Hai Phong', 'هايفونغ', 20.8449, 106.6881],
    ['Can Tho', 'كان ثو', 10.0452, 105.7469]
  ],

  // --- Africa (42) ---
  AO: [
    ['Luanda', 'لواندا', -8.839, 13.2894],
    ['Huambo', 'هوامبو', -12.7761, 15.7392],
    ['Lobito', 'لوبيتو', -12.3644, 13.536],
    ['Benguela', 'بنغيلا', -12.5763, 13.4055]
  ],
  BF: [
    ['Ouagadougou', 'واغادوغو', 12.3714, -1.5197],
    ['Bobo-Dioulasso', 'بوبو ديولاسو', 11.1771, -4.2979],
    ['Koudougou', 'كودوغو', 12.2526, -2.3627]
  ],
  BI: [
    ['Gitega', 'غيتيغا', -3.4264, 29.9306],
    ['Bujumbura', 'بوجمبورا', -3.3614, 29.3599]
  ],
  BJ: [
    ['Porto-Novo', 'بورتو نوفو', 6.4969, 2.6289],
    ['Cotonou', 'كوتونو', 6.3703, 2.3912],
    ['Parakou', 'باراكو', 9.3372, 2.6303]
  ],
  BW: [
    ['Gaborone', 'غابورون', -24.6282, 25.9231],
    ['Francistown', 'فرانسيس تاون', -21.17, 27.5079],
    ['Maun', 'ماون', -19.9953, 23.4181]
  ],
  CD: [
    ['Kinshasa', 'كينشاسا', -4.4419, 15.2663],
    ['Lubumbashi', 'لوبومباشي', -11.6876, 27.5026, 'Africa/Lubumbashi'],
    ['Mbuji-Mayi', 'مبوجي مايي', -6.136, 23.5898, 'Africa/Lubumbashi'],
    ['Goma', 'غوما', -1.6792, 29.2228, 'Africa/Lubumbashi']
  ],
  CF: [
    ['Bangui', 'بانغي', 4.3947, 18.5582],
    ['Bimbo', 'بيمبو', 4.2567, 18.4158],
    ['Berberati', 'بربراتي', 4.2612, 15.7922]
  ],
  CG: [
    ['Brazzaville', 'برازافيل', -4.2634, 15.2429],
    ['Pointe-Noire', 'بوانت نوار', -4.7761, 11.8635],
    ['Dolisie', 'دوليسي', -4.1983, 12.6666]
  ],
  CI: [
    ['Abidjan', 'أبيدجان', 5.36, -4.0083],
    ['Yamoussoukro', 'ياموسوكرو', 6.8276, -5.2893],
    ['Bouake', 'بواكي', 7.6906, -5.0391],
    ['San-Pedro', 'سان بيدرو', 4.7485, -6.6363]
  ],
  CM: [
    ['Yaoundé', 'ياوندي', 3.848, 11.5021],
    ['Douala', 'دوالا', 4.0511, 9.7679],
    ['Garoua', 'غاروا', 9.3014, 13.3977],
    ['Bamenda', 'باميندا', 5.9597, 10.146]
  ],
  CV: [
    ['Praia', 'برايا', 14.933, -23.5133],
    ['Mindelo', 'مينديلو', 16.8901, -24.9804]
  ],
  ER: [
    ['Asmara', 'أسمرة', 15.3229, 38.9251],
    ['Keren', 'كيرين', 15.7779, 38.4511],
    ['Massawa', 'مصوع', 15.6081, 39.4745]
  ],
  ET: [
    ['Addis Ababa', 'أديس أبابا', 9.03, 38.74],
    ['Dire Dawa', 'دير داوا', 9.5931, 41.8661],
    ['Mekelle', 'ميكيلي', 13.4967, 39.4753],
    ['Gondar', 'غوندار', 12.6, 37.4667],
    ['Hawassa', 'هاواسا', 7.0504, 38.4955]
  ],
  GA: [
    ['Libreville', 'ليبرفيل', 0.4162, 9.4673],
    ['Port-Gentil', 'بورت جنتيل', -0.7193, 8.7815],
    ['Franceville', 'فرانسفيل', -1.6333, 13.5836]
  ],
  GH: [
    ['Accra', 'أكرا', 5.6037, -0.187],
    ['Kumasi', 'كوماسي', 6.6885, -1.6244],
    ['Tamale', 'تامالي', 9.4034, -0.8424],
    ['Sekondi-Takoradi', 'تاكورادي', 4.8845, -1.7554]
  ],
  GM: [
    ['Banjul', 'بانجول', 13.4549, -16.579],
    ['Serekunda', 'سيريكوندا', 13.4383, -16.6781]
  ],
  GN: [
    ['Conakry', 'كوناكري', 9.6412, -13.5784],
    ['Nzerekore', 'نزيريكوري', 7.7562, -8.8179],
    ['Kankan', 'كانكان', 10.3854, -9.3057]
  ],
  GQ: [
    ['Malabo', 'مالابو', 3.7504, 8.7371],
    ['Bata', 'باتا', 1.8639, 9.7658]
  ],
  GW: [
    ['Bissau', 'بيساو', 11.8817, -15.6178],
    ['Bafata', 'بافاتا', 12.1719, -14.6611]
  ],
  KE: [
    ['Nairobi', 'نيروبي', -1.2921, 36.8219],
    ['Mombasa', 'مومباسا', -4.0435, 39.6682],
    ['Kisumu', 'كيسومو', -0.0917, 34.768],
    ['Nakuru', 'ناكورو', -0.3031, 36.08],
    ['Eldoret', 'إلدوريت', 0.5143, 35.2698]
  ],
  LR: [
    ['Monrovia', 'مونروفيا', 6.3156, -10.8074],
    ['Gbarnga', 'غبارنغا', 6.9956, -9.4722]
  ],
  LS: [
    ['Maseru', 'ماسيرو', -29.3151, 27.4869],
    ['Teyateyaneng', 'تياتيانينغ', -29.1472, 27.7489]
  ],
  MG: [
    ['Antananarivo', 'أنتاناناريفو', -18.8792, 47.5079],
    ['Toamasina', 'تواماسينا', -18.1492, 49.4023],
    ['Antsirabe', 'أنتسيرابي', -19.8659, 47.0333],
    ['Mahajanga', 'ماهاجانغا', -15.7167, 46.3167]
  ],
  ML: [
    ['Bamako', 'باماكو', 12.6392, -8.0029],
    ['Sikasso', 'سيكاسو', 11.3176, -5.6665],
    ['Timbuktu', 'تمبكتو', 16.7666, -3.0026],
    ['Mopti', 'موبتي', 14.4843, -4.183]
  ],
  MU: [
    ['Port Louis', 'بورت لويس', -20.1609, 57.5012],
    ['Beau Bassin-Rose Hill', 'روز هيل', -20.2333, 57.4667],
    ['Curepipe', 'كوربيب', -20.3167, 57.5167]
  ],
  MW: [
    ['Lilongwe', 'ليلونغوي', -13.9626, 33.7741],
    ['Blantyre', 'بلانتاير', -15.7861, 35.0058],
    ['Mzuzu', 'مزوزو', -11.4656, 34.0207]
  ],
  MZ: [
    ['Maputo', 'مابوتو', -25.9692, 32.5732],
    ['Matola', 'ماتولا', -25.9622, 32.4589],
    ['Beira', 'بيرا', -19.8436, 34.8389],
    ['Nampula', 'نامبولا', -15.1165, 39.2666]
  ],
  NA: [
    ['Windhoek', 'ويندهوك', -22.5609, 17.0658],
    ['Walvis Bay', 'والفيس باي', -22.9575, 14.5053],
    ['Swakopmund', 'سواكوبموند', -22.6792, 14.5272]
  ],
  NE: [
    ['Niamey', 'نيامي', 13.5116, 2.1254],
    ['Zinder', 'زيندر', 13.8069, 8.9881],
    ['Maradi', 'مارادي', 13.5, 7.1017],
    ['Agadez', 'أغاديز', 16.9733, 7.9911]
  ],
  RW: [
    ['Kigali', 'كيغالي', -1.9441, 30.0619],
    ['Butare', 'بوتاري', -2.5967, 29.7394],
    ['Gisenyi', 'غيسينيي', -1.7028, 29.2564]
  ],
  SC: [
    ['Victoria', 'فيكتوريا', -4.6191, 55.4513],
    ['Anse Boileau', 'أنس بوالو', -4.7167, 55.4833]
  ],
  SL: [
    ['Freetown', 'فريتاون', 8.4657, -13.2317],
    ['Bo', 'بو', 7.9647, -11.7383],
    ['Kenema', 'كينيما', 7.8767, -11.1875]
  ],
  SN: [
    ['Dakar', 'داكار', 14.7167, -17.4677],
    ['Touba', 'توبا', 14.85, -15.8833],
    ['Thies', 'تييس', 14.791, -16.9359],
    ['Saint-Louis', 'سانت لويس', 16.0179, -16.4896]
  ],
  SS: [
    ['Juba', 'جوبا', 4.8594, 31.5713],
    ['Wau', 'واو', 7.7029, 27.9953],
    ['Malakal', 'ملكال', 9.5334, 31.6605]
  ],
  ST: [
    ['São Tomé', 'ساو تومي', 0.3365, 6.7273],
    ['Santo António', 'سانتو أنطونيو', 1.6373, 7.4195]
  ],
  SZ: [
    ['Mbabane', 'مبابان', -26.3054, 31.1367],
    ['Manzini', 'مانزيني', -26.4988, 31.38]
  ],
  TD: [
    ["N'Djamena", 'نجامينا', 12.1348, 15.0557],
    ['Moundou', 'موندو', 8.5667, 16.0833],
    ['Sarh', 'سارح', 9.1429, 18.3923]
  ],
  TG: [
    ['Lomé', 'لومي', 6.1375, 1.2123],
    ['Sokode', 'سوكودي', 8.9833, 1.1333],
    ['Kara', 'كارا', 9.5511, 1.1861]
  ],
  TZ: [
    ['Dodoma', 'دودوما', -6.163, 35.7516],
    ['Dar es Salaam', 'دار السلام', -6.7924, 39.2083],
    ['Mwanza', 'موانزا', -2.5164, 32.9175],
    ['Arusha', 'أروشا', -3.3869, 36.683],
    ['Zanzibar City', 'زنجبار', -6.1659, 39.2026]
  ],
  UG: [
    ['Kampala', 'كمبالا', 0.3476, 32.5825],
    ['Gulu', 'غولو', 2.7724, 32.2881],
    ['Entebbe', 'عنتيبي', 0.0512, 32.4637],
    ['Mbarara', 'مبارارا', -0.6072, 30.6545]
  ],
  ZM: [
    ['Lusaka', 'لوساكا', -15.3875, 28.3228],
    ['Kitwe', 'كيتوي', -12.8024, 28.2132],
    ['Ndola', 'ندولا', -12.9587, 28.6366],
    ['Livingstone', 'ليفينغستون', -17.8419, 25.8543]
  ],
  ZW: [
    ['Harare', 'هراري', -17.8252, 31.0335],
    ['Bulawayo', 'بولاوايو', -20.1325, 28.6265],
    ['Mutare', 'موتاري', -18.9707, 32.6709],
    ['Gweru', 'غويرو', -19.45, 29.8167]
  ],

  // --- Americas & Caribbean (33) ---
  AG: [["Saint John's", 'سانت جونز', 17.1274, -61.8468]],
  AR: [
    ['Buenos Aires', 'بوينس آيرس', -34.6037, -58.3816],
    ['Cordoba', 'قرطبة', -31.4201, -64.1888, 'America/Argentina/Cordoba'],
    ['Rosario', 'روساريو', -32.9442, -60.6505, 'America/Argentina/Cordoba'],
    ['Mendoza', 'مندوزا', -32.8895, -68.8458, 'America/Argentina/Mendoza'],
    ['La Plata', 'لابلاتا', -34.9205, -57.9536]
  ],
  BB: [['Bridgetown', 'بريدجتاون', 13.1132, -59.5988]],
  BO: [
    ['La Paz', 'لاباز', -16.4897, -68.1193],
    ['Santa Cruz de la Sierra', 'سانتا كروز', -17.7833, -63.1821],
    ['Cochabamba', 'كوتشابامبا', -17.3895, -66.1568],
    ['Sucre', 'سوكري', -19.0196, -65.2619]
  ],
  BS: [
    ['Nassau', 'ناساو', 25.0343, -77.3963],
    ['Freeport', 'فريبورت', 26.5333, -78.7]
  ],
  BZ: [
    ['Belmopan', 'بلموبان', 17.251, -88.759],
    ['Belize City', 'مدينة بليز', 17.5046, -88.1962]
  ],
  CL: [
    ['Santiago', 'سانتياغو', -33.4489, -70.6693],
    ['Valparaiso', 'فالبارايسو', -33.0472, -71.6127],
    ['Concepcion', 'كونسبسيون', -36.8201, -73.0444],
    ['Antofagasta', 'أنتوفاغاستا', -23.6509, -70.3975]
  ],
  CO: [
    ['Bogotá', 'بوغوتا', 4.711, -74.0721],
    ['Medellin', 'ميديلين', 6.2442, -75.5812],
    ['Cali', 'كالي', 3.4516, -76.532],
    ['Barranquilla', 'بارانكيا', 10.9685, -74.7813],
    ['Cartagena', 'قرطاجنة', 10.391, -75.4794]
  ],
  CR: [
    ['San José', 'سان خوسيه', 9.9281, -84.0907],
    ['Alajuela', 'ألاخويلا', 10.0162, -84.2116],
    ['Limon', 'ليمون', 9.9907, -83.036]
  ],
  CU: [
    ['Havana', 'هافانا', 23.1136, -82.3666],
    ['Santiago de Cuba', 'سانتياغو دي كوبا', 20.0247, -75.8219],
    ['Camaguey', 'كاماغوي', 21.3808, -77.9169],
    ['Holguin', 'هولغوين', 20.8872, -76.2631]
  ],
  DM: [['Roseau', 'روسو', 15.3092, -61.3794]],
  DO: [
    ['Santo Domingo', 'سانتو دومينغو', 18.4861, -69.9312],
    ['Santiago de los Caballeros', 'سانتياغو دي لوس كاباليروس', 19.4517, -70.697],
    ['Punta Cana', 'بونتا كانا', 18.5601, -68.3725]
  ],
  EC: [
    ['Quito', 'كيتو', -0.1807, -78.4678],
    ['Guayaquil', 'غواياكيل', -2.171, -79.9224],
    ['Cuenca', 'كوينكا', -2.9001, -79.0059]
  ],
  GD: [["St. George's", 'سانت جورجز', 12.0561, -61.7488]],
  GL: [
    ['Nuuk', 'نوك', 64.1814, -51.6941],
    ['Ilulissat', 'إيلوليسات', 69.2198, -51.0986]
  ],
  GT: [
    ['Guatemala City', 'غواتيمالا', 14.6349, -90.5069],
    ['Quetzaltenango', 'كيتزالتينانغو', 14.8333, -91.5167],
    ['Antigua Guatemala', 'أنتيغوا غواتيمالا', 14.5586, -90.7295]
  ],
  GY: [
    ['Georgetown', 'جورج تاون', 6.8013, -58.1551],
    ['Linden', 'ليندن', 6.0081, -58.3071]
  ],
  HN: [
    ['Tegucigalpa', 'تيغوسيغالبا', 14.0723, -87.1921],
    ['San Pedro Sula', 'سان بيدرو سولا', 15.5042, -88.025],
    ['La Ceiba', 'لا سيبا', 15.7597, -86.7822]
  ],
  HT: [
    ['Port-au-Prince', 'بورت أو برنس', 18.5944, -72.3074],
    ['Cap-Haitien', 'كاب هايتيان', 19.7594, -72.1981],
    ['Les Cayes', 'لي كاي', 18.1933, -73.746]
  ],
  JM: [
    ['Kingston', 'كينغستون', 17.9712, -76.7936],
    ['Montego Bay', 'مونتيغو باي', 18.4762, -77.8939],
    ['Spanish Town', 'سبانش تاون', 17.9911, -76.9574]
  ],
  KN: [['Basseterre', 'باستير', 17.3026, -62.7177]],
  LC: [['Castries', 'كاستريس', 14.0101, -60.9875]],
  NI: [
    ['Managua', 'ماناغوا', 12.1149, -86.2362],
    ['Leon', 'ليون', 12.4379, -86.878],
    ['Granada', 'غرناطة', 11.9344, -85.956]
  ],
  PA: [
    ['Panama City', 'بنما سيتي', 8.9824, -79.5199],
    ['Colon', 'كولون', 9.3545, -79.9001],
    ['David', 'دافيد', 8.4333, -82.4333]
  ],
  PE: [
    ['Lima', 'ليما', -12.0464, -77.0428],
    ['Arequipa', 'أريكيبا', -16.409, -71.5375],
    ['Trujillo', 'تروخيو', -8.1116, -79.0288],
    ['Cusco', 'كوسكو', -13.5319, -71.9675]
  ],
  PR: [
    ['San Juan', 'سان خوان', 18.4655, -66.1057],
    ['Ponce', 'بونسي', 18.0111, -66.6141],
    ['Mayaguez', 'ماياغويز', 18.2011, -67.1397]
  ],
  PY: [
    ['Asunción', 'أسونسيون', -25.2637, -57.5759],
    ['Ciudad del Este', 'سيوداد ديل إستي', -25.5097, -54.6111],
    ['Encarnacion', 'إنكارناسيون', -27.3306, -55.8667]
  ],
  SR: [
    ['Paramaribo', 'باراماريبو', 5.852, -55.2038],
    ['Lelydorp', 'ليليدورب', 5.6967, -55.2267]
  ],
  SV: [
    ['San Salvador', 'سان سلفادور', 13.6929, -89.2182],
    ['Santa Ana', 'سانتا آنا', 13.9942, -89.5597],
    ['San Miguel', 'سان ميغيل', 13.4833, -88.1833]
  ],
  TT: [
    ['Port of Spain', 'بورت أوف سبين', 10.6549, -61.5019],
    ['San Fernando', 'سان فرناندو', 10.2797, -61.4684]
  ],
  UY: [
    ['Montevideo', 'مونتيفيديو', -34.9011, -56.1645],
    ['Salto', 'سالتو', -31.3833, -57.9667],
    ['Punta del Este', 'بونتا ديل إستي', -34.9489, -54.9338]
  ],
  VC: [['Kingstown', 'كينغستاون', 13.1609, -61.2248]],
  VE: [
    ['Caracas', 'كراكاس', 10.4806, -66.9036],
    ['Maracaibo', 'ماراكايبو', 10.6666, -71.6124],
    ['Valencia', 'فالنسيا', 10.162, -68.0077],
    ['Barquisimeto', 'باركيسيميتو', 10.0647, -69.357]
  ],

  // --- Oceania (13) ---
  FJ: [
    ['Suva', 'سوفا', -18.1416, 178.4419],
    ['Nadi', 'نادي', -17.7765, 177.4356],
    ['Lautoka', 'لاوتوكا', -17.6169, 177.4505]
  ],
  FM: [
    ['Palikir', 'باليكير', 6.9248, 158.161],
    ['Weno', 'وينو', 7.4464, 151.8468, 'Pacific/Chuuk']
  ],
  KI: [['Tarawa', 'تاراوا', 1.3291, 172.979]],
  MH: [
    ['Majuro', 'ماجورو', 7.1315, 171.1845],
    ['Ebeye', 'إيبي', 8.7782, 167.7363, 'Pacific/Kwajalein']
  ],
  NR: [['Yaren', 'يارين', -0.5477, 166.9209]],
  NZ: [
    ['Wellington', 'ويلينغتون', -41.2865, 174.7762],
    ['Auckland', 'أوكلاند', -36.8485, 174.7633],
    ['Christchurch', 'كرايستشيرش', -43.5321, 172.6362],
    ['Hamilton', 'هاميلتون', -37.787, 175.2793]
  ],
  PG: [
    ['Port Moresby', 'بورت مورسبي', -9.4438, 147.1803],
    ['Lae', 'لاي', -6.722, 146.9847],
    ['Mount Hagen', 'ماونت هاغن', -5.8575, 144.2306]
  ],
  PW: [
    ['Ngerulmud', 'نغيرولمود', 7.5006, 134.6242],
    ['Koror', 'كورور', 7.3419, 134.4793]
  ],
  SB: [
    ['Honiara', 'هونيارا', -9.4456, 159.9729],
    ['Gizo', 'غيزو', -8.103, 156.8419]
  ],
  TO: [["Nuku'alofa", 'نوكوألوفا', -21.1393, -175.2049]],
  TV: [['Funafuti', 'فونافوتي', -8.5243, 179.1942]],
  VU: [
    ['Port Vila', 'بورت فيلا', -17.7333, 168.3273],
    ['Luganville', 'لوغانفيل', -15.5199, 167.1624]
  ],
  WS: [['Apia', 'أبيا', -13.8333, -171.75]]
};

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640\u0653-\u0655]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(/[-_'`’]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function toAltList(alt) {
  if (!alt) return [];
  if (Array.isArray(alt)) return alt.filter(Boolean).map((item) => String(item));
  return [String(alt)];
}

export function getMajorCities(countryCode, lang = 'ar') {
  const country = findCountry(countryCode, lang);
  if (!country) return [];
  const isAr = lang === 'ar';
  const byKey = new Map();
  const out = [];

  const pushCity = (en, ar, lat, lon, tz, alt) => {
    const key = String(en || '').trim().toLowerCase();
    if (!key) return;
    const altList = toAltList(alt);
    if (byKey.has(key)) {
      if (altList.length) {
        const existing = byKey.get(key);
        const merged = new Set([...(existing.alt || []), ...altList]);
        existing.alt = Array.from(merged);
      }
      return;
    }
    const entry = {
      name: isAr ? ar : en,
      en,
      ar,
      countryCode: country.code,
      lat,
      lon,
      tz: tz || country.tz,
      isMajor: true
    };
    if (altList.length) entry.alt = altList;
    byKey.set(key, entry);
    out.push(entry);
  };

  pushCity(country.defaultCityEn, country.defaultCityAr, country.lat, country.lon, country.tz);
  const rows = MAJOR_CITIES[country.code] || [];
  for (let i = 0; i < rows.length; i += 1) {
    const [en, ar, lat, lon, tz, alt] = rows[i];
    pushCity(en, ar, lat, lon, tz, alt);
  }
  return out;
}

export function findMajorCity(countryCode, cityName, lang = 'ar') {
  const target = normalizeText(cityName);
  if (!target) return null;
  const cities = getMajorCities(countryCode, lang);
  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    if (normalizeText(city.en) === target || normalizeText(city.ar) === target) {
      return city;
    }
  }
  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const alts = city.alt || [];
    for (let j = 0; j < alts.length; j += 1) {
      if (normalizeText(alts[j]) === target) return city;
    }
  }
  return null;
}

export function searchLocalCities(countryCode, query = '', lang = 'ar') {
  const cities = getMajorCities(countryCode, lang);
  const q = normalizeText(query);
  if (!q) return cities;
  const tokens = q.split(' ').filter(Boolean);
  const ranked = [];

  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const enN = normalizeText(city.en);
    const arN = normalizeText(city.ar);
    const altNs = (city.alt || []).map(normalizeText).filter(Boolean);

    let rank = -1;
    if (enN === q || arN === q) {
      rank = 0;
    } else if (enN.startsWith(q) || arN.startsWith(q)) {
      rank = 1;
    } else if (altNs.some((a) => a === q || a.startsWith(q))) {
      rank = 2;
    } else if (enN.includes(q) || arN.includes(q)) {
      rank = 3;
    } else if (altNs.some((a) => a.includes(q))) {
      rank = 4;
    } else if (tokens.length > 1) {
      const hay = `${enN} ${arN} ${altNs.join(' ')}`;
      if (tokens.every((tok) => hay.includes(tok))) rank = 5;
    }

    if (rank >= 0) ranked.push({ city, rank, index: i });
  }

  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.map((item) => item.city);
}

// Referenced country count from countries.js
export const COVERED_COUNTRY_COUNT = COUNTRIES.length;
