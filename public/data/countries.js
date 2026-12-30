// 200 countries & territories (194 UN member/observer states + Kosovo, Taiwan, Hong Kong, Macau, Puerto Rico, Greenland) with accurate coordinates & IANA timezones.
// Note: IL is omitted in the base dataset; GL (Greenland) is included.
// Tuple: [iso2, enName, arName, defaultCityEn, defaultCityAr, lat, lon, tz]

export function flagOf(iso2) {
  const code = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🏳️';
  return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1));
}

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function flagUrl(iso2, size = 40) {
  const code = String(iso2 || '').trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return '';
  const rawW = Number.isFinite(Number(size)) && Number(size) > 0 ? Math.floor(Number(size)) : 40;
  const w = rawW <= 20 ? 20 : rawW <= 40 ? 40 : 80;
  return `https://flagcdn.com/w${w}/${code}.png`;
}

export function flagImgHTML(iso2, alt = '', size = 40) {
  const code = String(iso2 || '').trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return '';
  const rawW = Number.isFinite(Number(size)) && Number(size) > 0 ? Math.floor(Number(size)) : 40;
  const w = rawW <= 20 ? 20 : rawW <= 40 ? 40 : 80;
  const safeAlt = escapeAttr(alt);
  return `<img class="flag-img" src="https://flagcdn.com/w${w}/${code}.png" srcset="https://flagcdn.com/w${w * 2}/${code}.png 2x" width="22" height="15" alt="${safeAlt}" loading="lazy" decoding="async" onerror="this.style.display='none'">`;
}

export const COUNTRIES = [
  ['AF', 'Afghanistan', 'أفغانستان', 'Kabul', 'كابول', 34.5553, 69.2075, 'Asia/Kabul'],
  ['AL', 'Albania', 'ألبانيا', 'Tirana', 'تيرانا', 41.3275, 19.8187, 'Europe/Tirane'],
  ['DZ', 'Algeria', 'الجزائر', 'Algiers', 'الجزائر', 36.7538, 3.0588, 'Africa/Algiers'],
  ['AD', 'Andorra', 'أندورا', 'Andorra la Vella', 'أندورا لا فيلا', 42.5063, 1.5218, 'Europe/Andorra'],
  ['AO', 'Angola', 'أنغولا', 'Luanda', 'لواندا', -8.839, 13.2894, 'Africa/Luanda'],
  ['AG', 'Antigua and Barbuda', 'أنتيغوا وبربودا', "Saint John's", 'سانت جونز', 17.1274, -61.8468, 'America/Antigua'],
  ['AR', 'Argentina', 'الأرجنتين', 'Buenos Aires', 'بوينس آيرس', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
  ['AM', 'Armenia', 'أرمينيا', 'Yerevan', 'يريفان', 40.1792, 44.4991, 'Asia/Yerevan'],
  ['AU', 'Australia', 'أستراليا', 'Canberra', 'كانبرا', -35.2809, 149.13, 'Australia/Sydney'],
  ['AT', 'Austria', 'النمسا', 'Vienna', 'فيينا', 48.2082, 16.3738, 'Europe/Vienna'],
  ['AZ', 'Azerbaijan', 'أذربيجان', 'Baku', 'باكو', 40.4093, 49.8671, 'Asia/Baku'],
  ['BS', 'Bahamas', 'البهاما', 'Nassau', 'ناساو', 25.0343, -77.3963, 'America/Nassau'],
  ['BH', 'Bahrain', 'البحرين', 'Manama', 'المنامة', 26.2285, 50.586, 'Asia/Bahrain'],
  ['BD', 'Bangladesh', 'بنغلاديش', 'Dhaka', 'دكا', 23.8103, 90.4125, 'Asia/Dhaka'],
  ['BB', 'Barbados', 'باربادوس', 'Bridgetown', 'بريدجتاون', 13.1132, -59.5988, 'America/Barbados'],
  ['BY', 'Belarus', 'بيلاروسيا', 'Minsk', 'مينسك', 53.9006, 27.559, 'Europe/Minsk'],
  ['BE', 'Belgium', 'بلجيكا', 'Brussels', 'بروكسل', 50.8503, 4.3517, 'Europe/Brussels'],
  ['BZ', 'Belize', 'بليز', 'Belmopan', 'بلموبان', 17.251, -88.759, 'America/Belize'],
  ['BJ', 'Benin', 'بنين', 'Porto-Novo', 'بورتو نوفو', 6.4969, 2.6289, 'Africa/Porto-Novo'],
  ['BT', 'Bhutan', 'بوتان', 'Thimphu', 'تيمفو', 27.4728, 89.6393, 'Asia/Thimphu'],
  ['BO', 'Bolivia', 'بوليفيا', 'La Paz', 'لاباز', -16.4897, -68.1193, 'America/La_Paz'],
  ['BA', 'Bosnia and Herzegovina', 'البوسنة والهرسك', 'Sarajevo', 'سراييفو', 43.8563, 18.4131, 'Europe/Sarajevo'],
  ['BW', 'Botswana', 'بوتسوانا', 'Gaborone', 'غابورون', -24.6282, 25.9231, 'Africa/Gaborone'],
  ['BR', 'Brazil', 'البرازيل', 'Brasília', 'برازيليا', -15.8267, -47.9218, 'America/Sao_Paulo'],
  ['BN', 'Brunei', 'بروناي', 'Bandar Seri Begawan', 'بندر سري بكاوان', 4.9031, 114.9398, 'Asia/Brunei'],
  ['BG', 'Bulgaria', 'بلغاريا', 'Sofia', 'صوفيا', 42.6977, 23.3219, 'Europe/Sofia'],
  ['BF', 'Burkina Faso', 'بوركينا فاسو', 'Ouagadougou', 'واغادوغو', 12.3714, -1.5197, 'Africa/Ouagadougou'],
  ['BI', 'Burundi', 'بوروندي', 'Gitega', 'غيتيغا', -3.4264, 29.9306, 'Africa/Bujumbura'],
  ['CV', 'Cabo Verde', 'الرأس الأخضر', 'Praia', 'برايا', 14.933, -23.5133, 'Atlantic/Cape_Verde'],
  ['KH', 'Cambodia', 'كمبوديا', 'Phnom Penh', 'بنوم بنه', 11.5564, 104.9282, 'Asia/Phnom_Penh'],
  ['CM', 'Cameroon', 'الكاميرون', 'Yaoundé', 'ياوندي', 3.848, 11.5021, 'Africa/Douala'],
  ['CA', 'Canada', 'كندا', 'Ottawa', 'أوتاوا', 45.4215, -75.6972, 'America/Toronto'],
  ['CF', 'Central African Republic', 'جمهورية أفريقيا الوسطى', 'Bangui', 'بانغي', 4.3947, 18.5582, 'Africa/Bangui'],
  ['TD', 'Chad', 'تشاد', "N'Djamena", 'نجامينا', 12.1348, 15.0557, 'Africa/Ndjamena'],
  ['CL', 'Chile', 'تشيلي', 'Santiago', 'سانتياغو', -33.4489, -70.6693, 'America/Santiago'],
  ['CN', 'China', 'الصين', 'Beijing', 'بكين', 39.9042, 116.4074, 'Asia/Shanghai'],
  ['CO', 'Colombia', 'كولومبيا', 'Bogotá', 'بوغوتا', 4.711, -74.0721, 'America/Bogota'],
  ['KM', 'Comoros', 'جزر القمر', 'Moroni', 'موروني', -11.7172, 43.2473, 'Indian/Comoro'],
  ['CG', 'Congo', 'الكونغو', 'Brazzaville', 'برازافيل', -4.2634, 15.2429, 'Africa/Brazzaville'],
  ['CD', 'Congo (DRC)', 'الكونغو الديمقراطية', 'Kinshasa', 'كينشاسا', -4.4419, 15.2663, 'Africa/Kinshasa'],
  ['CR', 'Costa Rica', 'كوستاريكا', 'San José', 'سان خوسيه', 9.9281, -84.0907, 'America/Costa_Rica'],
  ['CI', "Côte d'Ivoire", 'ساحل العاج', 'Abidjan', 'أبيدجان', 5.36, -4.0083, 'Africa/Abidjan'],
  ['HR', 'Croatia', 'كرواتيا', 'Zagreb', 'زغرب', 45.815, 15.9819, 'Europe/Zagreb'],
  ['CU', 'Cuba', 'كوبا', 'Havana', 'هافانا', 23.1136, -82.3666, 'America/Havana'],
  ['CY', 'Cyprus', 'قبرص', 'Nicosia', 'نيقوسيا', 35.1856, 33.3823, 'Asia/Nicosia'],
  ['CZ', 'Czechia', 'التشيك', 'Prague', 'براغ', 50.0755, 14.4378, 'Europe/Prague'],
  ['DK', 'Denmark', 'الدنمارك', 'Copenhagen', 'كوبنهاغن', 55.6761, 12.5683, 'Europe/Copenhagen'],
  ['DJ', 'Djibouti', 'جيبوتي', 'Djibouti', 'جيبوتي', 11.5721, 43.1456, 'Africa/Djibouti'],
  ['DM', 'Dominica', 'دومينيكا', 'Roseau', 'روسو', 15.3092, -61.3794, 'America/Dominica'],
  ['DO', 'Dominican Republic', 'جمهورية الدومينيكان', 'Santo Domingo', 'سانتو دومينغو', 18.4861, -69.9312, 'America/Santo_Domingo'],
  ['EC', 'Ecuador', 'الإكوادور', 'Quito', 'كيتو', -0.1807, -78.4678, 'America/Guayaquil'],
  ['EG', 'Egypt', 'مصر', 'Cairo', 'القاهرة', 30.0444, 31.2357, 'Africa/Cairo'],
  ['SV', 'El Salvador', 'السلفادور', 'San Salvador', 'سان سلفادور', 13.6929, -89.2182, 'America/El_Salvador'],
  ['GQ', 'Equatorial Guinea', 'غينيا الاستوائية', 'Malabo', 'مالابو', 3.7504, 8.7371, 'Africa/Malabo'],
  ['ER', 'Eritrea', 'إريتريا', 'Asmara', 'أسمرة', 15.3229, 38.9251, 'Africa/Asmara'],
  ['EE', 'Estonia', 'إستونيا', 'Tallinn', 'تالين', 59.437, 24.7536, 'Europe/Tallinn'],
  ['SZ', 'Eswatini', 'إسواتيني', 'Mbabane', 'مبابان', -26.3054, 31.1367, 'Africa/Mbabane'],
  ['ET', 'Ethiopia', 'إثيوبيا', 'Addis Ababa', 'أديس أبابا', 9.03, 38.74, 'Africa/Addis_Ababa'],
  ['FJ', 'Fiji', 'فيجي', 'Suva', 'سوفا', -18.1416, 178.4419, 'Pacific/Fiji'],
  ['FI', 'Finland', 'فنلندا', 'Helsinki', 'هلسنكي', 60.1699, 24.9384, 'Europe/Helsinki'],
  ['FR', 'France', 'فرنسا', 'Paris', 'باريس', 48.8566, 2.3522, 'Europe/Paris'],
  ['GA', 'Gabon', 'الغابون', 'Libreville', 'ليبرفيل', 0.4162, 9.4673, 'Africa/Libreville'],
  ['GM', 'Gambia', 'غامبيا', 'Banjul', 'بانجول', 13.4549, -16.579, 'Africa/Banjul'],
  ['GE', 'Georgia', 'جورجيا', 'Tbilisi', 'تبليسي', 41.7151, 44.8271, 'Asia/Tbilisi'],
  ['DE', 'Germany', 'ألمانيا', 'Berlin', 'برلين', 52.52, 13.405, 'Europe/Berlin'],
  ['GH', 'Ghana', 'غانا', 'Accra', 'أكرا', 5.6037, -0.187, 'Africa/Accra'],
  ['GR', 'Greece', 'اليونان', 'Athens', 'أثينا', 37.9838, 23.7275, 'Europe/Athens'],
  ['GD', 'Grenada', 'غرينادا', "St. George's", 'سانت جورجز', 12.0561, -61.7488, 'America/Grenada'],
  ['GT', 'Guatemala', 'غواتيمالا', 'Guatemala City', 'غواتيمالا', 14.6349, -90.5069, 'America/Guatemala'],
  ['GN', 'Guinea', 'غينيا', 'Conakry', 'كوناكري', 9.6412, -13.5784, 'Africa/Conakry'],
  ['GW', 'Guinea-Bissau', 'غينيا بيساو', 'Bissau', 'بيساو', 11.8817, -15.6178, 'Africa/Bissau'],
  ['GY', 'Guyana', 'غيانا', 'Georgetown', 'جورج تاون', 6.8013, -58.1551, 'America/Guyana'],
  ['HT', 'Haiti', 'هايتي', 'Port-au-Prince', 'بورت أو برنس', 18.5944, -72.3074, 'America/Port-au-Prince'],
  ['HN', 'Honduras', 'هندوراس', 'Tegucigalpa', 'تيغوسيغالبا', 14.0723, -87.1921, 'America/Tegucigalpa'],
  ['HU', 'Hungary', 'المجر', 'Budapest', 'بودابست', 47.4979, 19.0402, 'Europe/Budapest'],
  ['IS', 'Iceland', 'آيسلندا', 'Reykjavik', 'ريكيافيك', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
  ['IN', 'India', 'الهند', 'New Delhi', 'نيودلهي', 28.6139, 77.209, 'Asia/Kolkata'],
  ['ID', 'Indonesia', 'إندونيسيا', 'Jakarta', 'جاكرتا', -6.2088, 106.8456, 'Asia/Jakarta'],
  ['IR', 'Iran', 'إيران', 'Tehran', 'طهران', 35.6892, 51.389, 'Asia/Tehran'],
  ['IQ', 'Iraq', 'العراق', 'Baghdad', 'بغداد', 33.3152, 44.3661, 'Asia/Baghdad'],
  ['IE', 'Ireland', 'أيرلندا', 'Dublin', 'دبلن', 53.3498, -6.2603, 'Europe/Dublin'],
  ['IT', 'Italy', 'إيطاليا', 'Rome', 'روما', 41.9028, 12.4964, 'Europe/Rome'],
  ['JM', 'Jamaica', 'جامايكا', 'Kingston', 'كينغستون', 17.9712, -76.7936, 'America/Jamaica'],
  ['JP', 'Japan', 'اليابان', 'Tokyo', 'طوكيو', 35.6762, 139.6503, 'Asia/Tokyo'],
  ['JO', 'Jordan', 'الأردن', 'Amman', 'عمّان', 31.9454, 35.9284, 'Asia/Amman'],
  ['KZ', 'Kazakhstan', 'كازاخستان', 'Astana', 'أستانا', 51.1694, 71.4491, 'Asia/Almaty'],
  ['KE', 'Kenya', 'كينيا', 'Nairobi', 'نيروبي', -1.2921, 36.8219, 'Africa/Nairobi'],
  ['KI', 'Kiribati', 'كيريباتي', 'Tarawa', 'تاراوا', 1.3291, 172.979, 'Pacific/Tarawa'],
  ['XK', 'Kosovo', 'كوسوفو', 'Pristina', 'بريشتينا', 42.6629, 21.1655, 'Europe/Belgrade'],
  ['KW', 'Kuwait', 'الكويت', 'Kuwait City', 'مدينة الكويت', 29.3759, 47.9774, 'Asia/Kuwait'],
  ['KG', 'Kyrgyzstan', 'قيرغيزستان', 'Bishkek', 'بشكيك', 42.8746, 74.5698, 'Asia/Bishkek'],
  ['LA', 'Laos', 'لاوس', 'Vientiane', 'فيينتيان', 17.9757, 102.6331, 'Asia/Vientiane'],
  ['LV', 'Latvia', 'لاتفيا', 'Riga', 'ريغا', 56.9496, 24.1052, 'Europe/Riga'],
  ['LB', 'Lebanon', 'لبنان', 'Beirut', 'بيروت', 33.8938, 35.5018, 'Asia/Beirut'],
  ['LS', 'Lesotho', 'ليسوتو', 'Maseru', 'ماسيرو', -29.3151, 27.4869, 'Africa/Maseru'],
  ['LR', 'Liberia', 'ليبيريا', 'Monrovia', 'مونروفيا', 6.3156, -10.8074, 'Africa/Monrovia'],
  ['LY', 'Libya', 'ليبيا', 'Tripoli', 'طرابلس', 32.8872, 13.1913, 'Africa/Tripoli'],
  ['LI', 'Liechtenstein', 'ليختنشتاين', 'Vaduz', 'فادوز', 47.141, 9.5209, 'Europe/Vaduz'],
  ['LT', 'Lithuania', 'ليتوانيا', 'Vilnius', 'فيلنيوس', 54.6872, 25.2797, 'Europe/Vilnius'],
  ['LU', 'Luxembourg', 'لوكسمبورغ', 'Luxembourg', 'لوكسمبورغ', 49.6116, 6.1319, 'Europe/Luxembourg'],
  ['MG', 'Madagascar', 'مدغشقر', 'Antananarivo', 'أنتاناناريفو', -18.8792, 47.5079, 'Indian/Antananarivo'],
  ['MW', 'Malawi', 'مالاوي', 'Lilongwe', 'ليلونغوي', -13.9626, 33.7741, 'Africa/Blantyre'],
  ['MY', 'Malaysia', 'ماليزيا', 'Kuala Lumpur', 'كوالالمبور', 3.139, 101.6869, 'Asia/Kuala_Lumpur'],
  ['MV', 'Maldives', 'المالديف', 'Malé', 'ماليه', 4.1755, 73.5093, 'Indian/Maldives'],
  ['ML', 'Mali', 'مالي', 'Bamako', 'باماكو', 12.6392, -8.0029, 'Africa/Bamako'],
  ['MT', 'Malta', 'مالطا', 'Valletta', 'فاليتا', 35.8989, 14.5146, 'Europe/Malta'],
  ['MH', 'Marshall Islands', 'جزر مارشال', 'Majuro', 'ماجورو', 7.1315, 171.1845, 'Pacific/Majuro'],
  ['MR', 'Mauritania', 'موريتانيا', 'Nouakchott', 'نواكشوط', 18.0735, -15.9582, 'Africa/Nouakchott'],
  ['MU', 'Mauritius', 'موريشيوس', 'Port Louis', 'بورت لويس', -20.1609, 57.5012, 'Indian/Mauritius'],
  ['MX', 'Mexico', 'المكسيك', 'Mexico City', 'مكسيكو سيتي', 19.4326, -99.1332, 'America/Mexico_City'],
  ['FM', 'Micronesia', 'ميكرونيزيا', 'Palikir', 'باليكير', 6.9248, 158.161, 'Pacific/Pohnpei'],
  ['MD', 'Moldova', 'مولدوفا', 'Chișinău', 'كيشيناو', 47.0105, 28.8638, 'Europe/Chisinau'],
  ['MC', 'Monaco', 'موناكو', 'Monaco', 'موناكو', 43.7384, 7.4246, 'Europe/Monaco'],
  ['MN', 'Mongolia', 'منغوليا', 'Ulaanbaatar', 'أولان باتور', 47.8864, 106.9057, 'Asia/Ulaanbaatar'],
  ['ME', 'Montenegro', 'الجبل الأسود', 'Podgorica', 'بودغوريتسا', 42.4304, 19.2594, 'Europe/Podgorica'],
  ['MA', 'Morocco', 'المغرب', 'Rabat', 'الرباط', 34.0209, -6.8416, 'Africa/Casablanca'],
  ['MZ', 'Mozambique', 'موزمبيق', 'Maputo', 'مابوتو', -25.9692, 32.5732, 'Africa/Maputo'],
  ['MM', 'Myanmar', 'ميانمار', 'Naypyidaw', 'نايبيداو', 19.7633, 96.0785, 'Asia/Yangon'],
  ['NA', 'Namibia', 'ناميبيا', 'Windhoek', 'ويندهوك', -22.5609, 17.0658, 'Africa/Windhoek'],
  ['NR', 'Nauru', 'ناورو', 'Yaren', 'يارين', -0.5477, 166.9209, 'Pacific/Nauru'],
  ['NP', 'Nepal', 'نيبال', 'Kathmandu', 'كاتماندو', 27.7172, 85.324, 'Asia/Kathmandu'],
  ['NL', 'Netherlands', 'هولندا', 'Amsterdam', 'أمستردام', 52.3676, 4.9041, 'Europe/Amsterdam'],
  ['NZ', 'New Zealand', 'نيوزيلندا', 'Wellington', 'ويلينغتون', -41.2865, 174.7762, 'Pacific/Auckland'],
  ['NI', 'Nicaragua', 'نيكاراغوا', 'Managua', 'ماناغوا', 12.1149, -86.2362, 'America/Managua'],
  ['NE', 'Niger', 'النيجر', 'Niamey', 'نيامي', 13.5116, 2.1254, 'Africa/Niamey'],
  ['NG', 'Nigeria', 'نيجيريا', 'Abuja', 'أبوجا', 9.0765, 7.3986, 'Africa/Lagos'],
  ['KP', 'North Korea', 'كوريا الشمالية', 'Pyongyang', 'بيونغيانغ', 39.0392, 125.7625, 'Asia/Pyongyang'],
  ['MK', 'North Macedonia', 'مقدونيا الشمالية', 'Skopje', 'سكوبيه', 41.9981, 21.4254, 'Europe/Skopje'],
  ['NO', 'Norway', 'النرويج', 'Oslo', 'أوسلو', 59.9139, 10.7522, 'Europe/Oslo'],
  ['OM', 'Oman', 'عُمان', 'Muscat', 'مسقط', 23.588, 58.3829, 'Asia/Muscat'],
  ['PK', 'Pakistan', 'باكستان', 'Islamabad', 'إسلام أباد', 33.6844, 73.0479, 'Asia/Karachi'],
  ['PW', 'Palau', 'بالاو', 'Ngerulmud', 'نغيرولمود', 7.5006, 134.6242, 'Pacific/Palau'],
  ['PS', 'Palestine', 'فلسطين', 'Jerusalem', 'القدس', 31.7683, 35.2137, 'Asia/Jerusalem'],
  ['PA', 'Panama', 'بنما', 'Panama City', 'بنما سيتي', 8.9824, -79.5199, 'America/Panama'],
  ['PG', 'Papua New Guinea', 'بابوا غينيا الجديدة', 'Port Moresby', 'بورت مورسبي', -9.4438, 147.1803, 'Pacific/Port_Moresby'],
  ['PY', 'Paraguay', 'باراغواي', 'Asunción', 'أسونسيون', -25.2637, -57.5759, 'America/Asuncion'],
  ['PE', 'Peru', 'بيرو', 'Lima', 'ليما', -12.0464, -77.0428, 'America/Lima'],
  ['PH', 'Philippines', 'الفلبين', 'Manila', 'مانيلا', 14.5995, 120.9842, 'Asia/Manila'],
  ['PL', 'Poland', 'بولندا', 'Warsaw', 'وارسو', 52.2297, 21.0122, 'Europe/Warsaw'],
  ['PT', 'Portugal', 'البرتغال', 'Lisbon', 'لشبونة', 38.7223, -9.1393, 'Europe/Lisbon'],
  ['QA', 'Qatar', 'قطر', 'Doha', 'الدوحة', 25.2854, 51.531, 'Asia/Qatar'],
  ['RO', 'Romania', 'رومانيا', 'Bucharest', 'بوخارست', 44.4268, 26.1025, 'Europe/Bucharest'],
  ['RU', 'Russia', 'روسيا', 'Moscow', 'موسكو', 55.7558, 37.6173, 'Europe/Moscow'],
  ['RW', 'Rwanda', 'رواندا', 'Kigali', 'كيغالي', -1.9441, 30.0619, 'Africa/Kigali'],
  ['KN', 'Saint Kitts and Nevis', 'سانت كيتس ونيفيس', 'Basseterre', 'باستير', 17.3026, -62.7177, 'America/St_Kitts'],
  ['LC', 'Saint Lucia', 'سانت لوسيا', 'Castries', 'كاستريس', 14.0101, -60.9875, 'America/St_Lucia'],
  ['VC', 'Saint Vincent and the Grenadines', 'سانت فنسنت وجزر غرينادين', 'Kingstown', 'كينغستاون', 13.1609, -61.2248, 'America/St_Vincent'],
  ['WS', 'Samoa', 'ساموا', 'Apia', 'أبيا', -13.8333, -171.75, 'Pacific/Apia'],
  ['SM', 'San Marino', 'سان مارينو', 'San Marino', 'سان مارينو', 43.9424, 12.4578, 'Europe/San_Marino'],
  ['ST', 'São Tomé and Príncipe', 'ساو تومي وبرينسيبي', 'São Tomé', 'ساو تومي', 0.3365, 6.7273, 'Africa/Sao_Tome'],
  ['SA', 'Saudi Arabia', 'السعودية', 'Riyadh', 'الرياض', 24.7136, 46.6753, 'Asia/Riyadh'],
  ['SN', 'Senegal', 'السنغال', 'Dakar', 'داكار', 14.7167, -17.4677, 'Africa/Dakar'],
  ['RS', 'Serbia', 'صربيا', 'Belgrade', 'بلغراد', 44.7866, 20.4489, 'Europe/Belgrade'],
  ['SC', 'Seychelles', 'سيشل', 'Victoria', 'فيكتوريا', -4.6191, 55.4513, 'Indian/Mahe'],
  ['SL', 'Sierra Leone', 'سيراليون', 'Freetown', 'فريتاون', 8.4657, -13.2317, 'Africa/Freetown'],
  ['SG', 'Singapore', 'سنغافورة', 'Singapore', 'سنغافورة', 1.3521, 103.8198, 'Asia/Singapore'],
  ['SK', 'Slovakia', 'سلوفاكيا', 'Bratislava', 'براتيسلافا', 48.1486, 17.1077, 'Europe/Bratislava'],
  ['SI', 'Slovenia', 'سلوفينيا', 'Ljubljana', 'ليوبليانا', 46.0569, 14.5058, 'Europe/Ljubljana'],
  ['SB', 'Solomon Islands', 'جزر سليمان', 'Honiara', 'هونيارا', -9.4456, 159.9729, 'Pacific/Guadalcanal'],
  ['SO', 'Somalia', 'الصومال', 'Mogadishu', 'مقديشو', 2.0469, 45.3182, 'Africa/Mogadishu'],
  ['ZA', 'South Africa', 'جنوب أفريقيا', 'Pretoria', 'بريتوريا', -25.7479, 28.2293, 'Africa/Johannesburg'],
  ['KR', 'South Korea', 'كوريا الجنوبية', 'Seoul', 'سول', 37.5665, 126.978, 'Asia/Seoul'],
  ['SS', 'South Sudan', 'جنوب السودان', 'Juba', 'جوبا', 4.8594, 31.5713, 'Africa/Juba'],
  ['ES', 'Spain', 'إسبانيا', 'Madrid', 'مدريد', 40.4168, -3.7038, 'Europe/Madrid'],
  ['LK', 'Sri Lanka', 'سريلانكا', 'Colombo', 'كولومبو', 6.9271, 79.8612, 'Asia/Colombo'],
  ['SD', 'Sudan', 'السودان', 'Khartoum', 'الخرطوم', 15.5007, 32.5599, 'Africa/Khartoum'],
  ['SR', 'Suriname', 'سورينام', 'Paramaribo', 'باراماريبو', 5.852, -55.2038, 'America/Paramaribo'],
  ['SE', 'Sweden', 'السويد', 'Stockholm', 'ستوكهولم', 59.3293, 18.0686, 'Europe/Stockholm'],
  ['CH', 'Switzerland', 'سويسرا', 'Bern', 'برن', 46.948, 7.4474, 'Europe/Zurich'],
  ['SY', 'Syria', 'سوريا', 'Damascus', 'دمشق', 33.5138, 36.2765, 'Asia/Damascus'],
  ['TW', 'Taiwan', 'تايوان', 'Taipei', 'تايبيه', 25.033, 121.5654, 'Asia/Taipei'],
  ['TJ', 'Tajikistan', 'طاجيكستان', 'Dushanbe', 'دوشنبه', 38.5598, 68.787, 'Asia/Dushanbe'],
  ['TZ', 'Tanzania', 'تنزانيا', 'Dodoma', 'دودوما', -6.163, 35.7516, 'Africa/Dar_es_Salaam'],
  ['TH', 'Thailand', 'تايلاند', 'Bangkok', 'بانكوك', 13.7563, 100.5018, 'Asia/Bangkok'],
  ['TL', 'Timor-Leste', 'تيمور الشرقية', 'Dili', 'ديلي', -8.5569, 125.5603, 'Asia/Dili'],
  ['TG', 'Togo', 'توغو', 'Lomé', 'لومي', 6.1375, 1.2123, 'Africa/Lome'],
  ['TO', 'Tonga', 'تونغا', "Nuku'alofa", 'نوكوألوفا', -21.1393, -175.2049, 'Pacific/Tongatapu'],
  ['TT', 'Trinidad and Tobago', 'ترينيداد وتوباغو', 'Port of Spain', 'بورت أوف سبين', 10.6549, -61.5019, 'America/Port_of_Spain'],
  ['TN', 'Tunisia', 'تونس', 'Tunis', 'تونس', 36.8065, 10.1815, 'Africa/Tunis'],
  ['TR', 'Turkey', 'تركيا', 'Ankara', 'أنقرة', 39.9334, 32.8597, 'Europe/Istanbul'],
  ['TM', 'Turkmenistan', 'تركمانستان', 'Ashgabat', 'عشق أباد', 37.9601, 58.3261, 'Asia/Ashgabat'],
  ['TV', 'Tuvalu', 'توفالو', 'Funafuti', 'فونافوتي', -8.5243, 179.1942, 'Pacific/Funafuti'],
  ['UG', 'Uganda', 'أوغندا', 'Kampala', 'كمبالا', 0.3476, 32.5825, 'Africa/Kampala'],
  ['UA', 'Ukraine', 'أوكرانيا', 'Kyiv', 'كييف', 50.4501, 30.5234, 'Europe/Kyiv'],
  ['AE', 'United Arab Emirates', 'الإمارات', 'Dubai', 'دبي', 25.2048, 55.2708, 'Asia/Dubai'],
  ['GB', 'United Kingdom', 'المملكة المتحدة', 'London', 'لندن', 51.5074, -0.1278, 'Europe/London'],
  ['US', 'United States', 'الولايات المتحدة', 'New York', 'نيويورك', 40.7128, -74.006, 'America/New_York'],
  ['UY', 'Uruguay', 'أوروغواي', 'Montevideo', 'مونتيفيديو', -34.9011, -56.1645, 'America/Montevideo'],
  ['UZ', 'Uzbekistan', 'أوزبكستان', 'Tashkent', 'طشقند', 41.2995, 69.2401, 'Asia/Tashkent'],
  ['VU', 'Vanuatu', 'فانواتو', 'Port Vila', 'بورت فيلا', -17.7333, 168.3273, 'Pacific/Efate'],
  ['VA', 'Vatican City', 'الفاتيكان', 'Vatican City', 'الفاتيكان', 41.9029, 12.4534, 'Europe/Vatican'],
  ['VE', 'Venezuela', 'فنزويلا', 'Caracas', 'كراكاس', 10.4806, -66.9036, 'America/Caracas'],
  ['VN', 'Vietnam', 'فيتنام', 'Hanoi', 'هانوي', 21.0285, 105.8542, 'Asia/Ho_Chi_Minh'],
  ['YE', 'Yemen', 'اليمن', "Sana'a", 'صنعاء', 15.3694, 44.191, 'Asia/Aden'],
  ['ZM', 'Zambia', 'زامبيا', 'Lusaka', 'لوساكا', -15.3875, 28.3228, 'Africa/Lusaka'],
  ['ZW', 'Zimbabwe', 'زيمبابوي', 'Harare', 'هراري', -17.8252, 31.0335, 'Africa/Harare'],
  ['PR', 'Puerto Rico', 'بورتوريكو', 'San Juan', 'سان خوان', 18.4655, -66.1057, 'America/Puerto_Rico'],
  ['HK', 'Hong Kong', 'هونغ كونغ', 'Hong Kong', 'هونغ كونغ', 22.3193, 114.1694, 'Asia/Hong_Kong'],
  ['MO', 'Macau', 'ماكاو', 'Macau', 'ماكاو', 22.1987, 113.5439, 'Asia/Macau'],
  ['GL', 'Greenland', 'غرينلاند', 'Nuuk', 'نوك', 64.1814, -51.6941, 'America/Nuuk']
];

function formatCountry(row, lang = 'ar') {
  const [code, en, ar, defaultCityEn, defaultCityAr, lat, lon, tz] = row;
  const isAr = lang === 'ar';
  return {
    code,
    flag: flagOf(code),
    name: isAr ? ar : en,
    en,
    ar,
    defaultCity: isAr ? defaultCityAr : defaultCityEn,
    defaultCityEn,
    defaultCityAr,
    lat,
    lon,
    tz
  };
}

export function getSortedCountries(lang = 'ar') {
  const locale = lang === 'ar' ? 'ar' : 'en';
  return COUNTRIES
    .map((row) => formatCountry(row, lang))
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }));
}

export function findCountry(code, lang = 'ar') {
  const target = String(code || '').trim().toUpperCase();
  if (!target) return null;
  const row = COUNTRIES.find((r) => r[0] === target);
  return row ? formatCountry(row, lang) : null;
}
