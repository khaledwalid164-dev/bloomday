# BloomDay Curated Image Attributions & Asset Ledger

> **Modifications Notice (CC BY / CC BY-SA):** Every curated image listed below under `public/images/curated/` has been resized proportionally to at most **512 px** on its longest edge (never upscaled), orientation-baked from EXIF into pixels, **stripped of all EXIF, XMP, and ICC metadata chunks**, and transcoded to **WebP (`quality=72`, `method=6`)** by `scripts/curate-images.mjs`. No endorsements by original photographers, brands, or depicted persons are implied.

## Summary

- **Curated image count:** 96 (subset of 286 archived assets — raw archive is NOT bundled)
- **Total curated size:** 2.31 MB (2,418,042 bytes) — strictly below the 5 MB budget
- **Format & metadata:** WebP, max 512 px, quality 72, zero EXIF / XMP / ICC chunks verified via RIFF chunk parser
- **Integrity verification:** Every selected source image SHA-256 verified against `assets.json`, `image-index.json`, and `SHA256SUMS.txt`
- **Recipe coverage:** 20 / 20 recipes (`R01..R20`) mapped from `food/illustrations.csv` with R11 and R15 overrides (none claimed as `exact_dish`; labelled `reference` for matching dishes and `illustration` for single-ingredient illustrations)
- **Hobbies coverage:** 10 / 10 hobbies from `06-Product.md` covered
- **Excluded sensitive assets:** `BD199` (Private Care / Menstrual cup — intentionally excluded from default public bundle per `README-AR.txt`)
- **Flagged risk items requiring owner review before public store launch:** 0 (0 identity review, 0 additional trademark/person/artwork review)

> **Reference Glossary:** Task and kit identifiers (`BD-01..40`, `X01..20`, `06-Product.md`, `README-AR.txt`) refer to BloomDay's external lab audit specifications and source archive kit documentation kept outside the app bundle.

## License Breakdown

| License | Count | Notes |
|---|---|---|
| CC BY 2.0 | 9 | Attribution required (keep credit, license link, and modifications notice). |
| CC BY 2.5 | 2 | Attribution required (keep credit, license link, and modifications notice). |
| CC BY 3.0 | 1 | Attribution required (keep credit, license link, and modifications notice). |
| CC BY 4.0 | 1 | Attribution required (keep credit, license link, and modifications notice). |
| CC BY-SA 2.0 | 3 | ShareAlike applies to adapted versions of the image itself (kept as separate asset files; review compatibility alongside `LICENSE_OPTIONS.md`). |
| CC BY-SA 2.5 | 2 | ShareAlike applies to adapted versions of the image itself (kept as separate asset files; review compatibility alongside `LICENSE_OPTIONS.md`). |
| CC BY-SA 3.0 | 28 | ShareAlike applies to adapted versions of the image itself (kept as separate asset files; review compatibility alongside `LICENSE_OPTIONS.md`). |
| CC BY-SA 4.0 | 25 | ShareAlike applies to adapted versions of the image itself (kept as separate asset files; review compatibility alongside `LICENSE_OPTIONS.md`). |
| CC0 | 8 | Public domain dedication. |
| Generated for BloomDay | 1 | Welcome watercolor supplied and approved by owner Khaled in `BloomDay-Bilingual.zip`. |
| Public domain | 16 | Public domain per Wikimedia Commons file page (verify locally). |

## Recipe Illustration Mapping (`R01..R20`)

| Recipe ID | Recipe (AR) | Image ID | File | Match Type | License |
|---|---|---|---|---|---|
| R01 | فول بالليمون والطماطم | `BD103` | `images/curated/BD103.webp` | `illustration` | CC BY-SA 3.0 |
| R02 | حمص بالطحينة | `BD005` | `images/curated/BD005.webp` | `reference` | CC BY 3.0 |
| R03 | سلطة عدس وجزر مبشور | `BD118` | `images/curated/BD118.webp` | `illustration` | CC BY-SA 2.0 |
| R04 | مجدرة سريعة | `BD011` | `images/curated/BD011.webp` | `reference` | CC BY-SA 3.0 |
| R05 | طبق أرز وعدس ومكرونة بصلصة طماطم | `BD001` | `images/curated/BD001.webp` | `reference` | CC BY-SA 4.0 |
| R06 | تبولة بالبرغل | `BD006` | `images/curated/BD006.webp` | `reference` | CC0 |
| R07 | خيار بالزبادي والنعناع | `BD285` | `images/curated/BD285.webp` | `reference` | CC BY-SA 3.0 |
| R08 | كينوا بالفاصوليا والأفوكادو | `BD101` | `images/curated/BD101.webp` | `illustration` | CC BY-SA 3.0 |
| R09 | توست البيض والأفوكادو | `BD057` | `images/curated/BD057.webp` | `reference` | CC BY 2.0 |
| R10 | بطاطا محشوة بالحمص | `BD112` | `images/curated/BD112.webp` | `illustration` | CC BY-SA 3.0 |
| R11 | وعاء زبادي بالتوت والشوفان | `BD120` | `images/curated/BD120.webp` | `illustration` | CC BY-SA 4.0 |
| R12 | شوفان بالتفاح والقرفة | `BD133` | `images/curated/BD133.webp` | `illustration` | CC BY-SA 3.0 |
| R13 | سموذي فراولة بالموز | `BD084` | `images/curated/BD084.webp` | `illustration` | CC BY-SA 4.0 |
| R14 | مانجو بالزبادي | `BD085` | `images/curated/BD085.webp` | `illustration` | CC BY-SA 4.0 |
| R15 | تفاح بزبدة الفول السوداني | `BD122` | `images/curated/BD122.webp` | `illustration` | CC BY-SA 4.0 |
| R16 | سلطة برتقال وجزر | `BD105` | `images/curated/BD105.webp` | `illustration` | Public domain |
| R17 | مكرونة بجبن فيتا وسبانخ | `BD138` | `images/curated/BD138.webp` | `illustration` | CC BY-SA 2.5 |
| R18 | سلطة كرنب بالزبادي | `BD104` | `images/curated/BD104.webp` | `illustration` | Public domain |
| R19 | سلطة بيض وحمص | `BD098` | `images/curated/BD098.webp` | `illustration` | CC BY-SA 4.0 |
| R20 | كوب موز وقرفة | `BD137` | `images/curated/BD137.webp` | `illustration` | CC BY 2.0 |

## Full Curated Asset Table

| ID | File | Category | Topic | Match | Credit | License | Source URL | Risk | Size (KB) |
|---|---|---|---|---|---|---|---|---|---|
| `BD000` | `images/curated/BD000.webp` | Welcome | Welcome | `illustration` | ChatGPT Image Generation | Generated for BloomDay | Generated (local) | مراجعة الهوية (owner approved) | 20.0 |
| `BD103` | `images/curated/BD103.webp` | Vegetables & Grains | Tomato | `illustration` | Softeis | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [Commons](https://commons.wikimedia.org/wiki/File:Tomato_je.jpg) | مراجعة النسبة | 8.0 |
| `BD005` | `images/curated/BD005.webp` | Egyptian & Levantine Food | Hummus | `reference` | Beyrouthhh at English Wikipedia | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Lebanese_style_hummus.jpg) | مراجعة النسبة | 13.3 |
| `BD118` | `images/curated/BD118.webp` | Vegetables & Grains | Lentil | `illustration` | User:Justinc | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:3_types_of_lentil.jpg) | مراجعة النسبة | 23.7 |
| `BD011` | `images/curated/BD011.webp` | Egyptian & Levantine Food | Mujaddara | `reference` | Bazel | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [Commons](https://commons.wikimedia.org/wiki/File:Mujaddara.jpg) | مراجعة النسبة | 29.6 |
| `BD001` | `images/curated/BD001.webp` | Egyptian & Levantine Food | Koshary | `reference` | Dina Said | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Egyptian_food_Koshary.jpg) | مراجعة النسبة | 33.8 |
| `BD006` | `images/curated/BD006.webp` | Egyptian & Levantine Food | Tabbouleh | `reference` | Miansari66 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Tabouleh_1.JPG) | مراجعة النسبة | 31.8 |
| `BD285` | `images/curated/BD285.webp` | Egyptian & Levantine Food | Tzatziki | `reference` | Rainer Zenz | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [Commons](https://commons.wikimedia.org/wiki/File:Cacik-1.jpg) | مراجعة النسبة | 8.5 |
| `BD101` | `images/curated/BD101.webp` | Fruit | Avocado | `illustration` | B.navez | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Persea_americana_fruit_2.JPG) | مراجعة النسبة | 32.9 |
| `BD057` | `images/curated/BD057.webp` | International Meals | Avocado toast | `reference` | Bex Walton from London, England | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Avocado_toast_at_Voyager_Espresso_(33134505776).jpg) | مراجعة النسبة | 33.5 |
| `BD112` | `images/curated/BD112.webp` | Vegetables & Grains | Sweet potato | `illustration` | Llez | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Ipomoea_batatas_006.JPG) | مراجعة النسبة | 21.5 |
| `BD120` | `images/curated/BD120.webp` | Vegetables & Grains | Oat field | `illustration` | Christian Fischer | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:AvenaSativa3.jpg) | مراجعة النسبة | 50.0 |
| `BD133` | `images/curated/BD133.webp` | Vegetables & Grains | Cinnamon | `illustration` | Simon A. Eugster | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Cinnamomum_verum_spices.jpg) | مراجعة النسبة | 12.5 |
| `BD084` | `images/curated/BD084.webp` | Fruit | Strawberry | `illustration` | Ivar Leidus | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Garden_strawberry_(Fragaria_%C3%97_ananassa)_single2.jpg) | مراجعة النسبة | 11.9 |
| `BD085` | `images/curated/BD085.webp` | Fruit | Mango | `illustration` | Ivar Leidus | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Mangos_-_single_and_halved.jpg) | مراجعة النسبة | 6.3 |
| `BD122` | `images/curated/BD122.webp` | Vegetables & Grains | Almond | `illustration` | Ivar Leidus | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Almonds_-_in_shell,_shell_cracked_open,_shelled,_blanched.jpg) | مراجعة النسبة | 12.8 |
| `BD105` | `images/curated/BD105.webp` | Vegetables & Grains | Carrot | `illustration` | Evan-Amos | [Public domain](https://commons.wikimedia.org/wiki/File:Vegetable-Carrot-Bundle-wStalks.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Vegetable-Carrot-Bundle-wStalks.jpg) | مراجعة النسبة | 18.7 |
| `BD138` | `images/curated/BD138.webp` | Protein & Drinks | Feta | `illustration` | JJ Harrison ( https://www.jjharrison.com.au/ ) | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5) | [Commons](https://commons.wikimedia.org/wiki/File:Feta_Cheese.jpg) | مراجعة النسبة | 13.1 |
| `BD104` | `images/curated/BD104.webp` | Vegetables & Grains | Cucumber | `illustration` | Stephen Ausmus, USDA ARS | [Public domain](https://commons.wikimedia.org/wiki/File:ARS_cucumber.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:ARS_cucumber.jpg) | مراجعة النسبة | 35.6 |
| `BD098` | `images/curated/BD098.webp` | Fruit | Lemon | `illustration` | Elena Chochkova | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:P1030323.JPG) | مراجعة النسبة | 25.7 |
| `BD137` | `images/curated/BD137.webp` | Protein & Drinks | Milk | `illustration` | NIAID | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Glass_of_Milk_(33657535532).jpg) | مراجعة النسبة | 7.0 |
| `BD168` | `images/curated/BD168.webp` | Art & Hobbies | Antique reading scene | `illustration` | Klügmann Painter | [Public domain](https://commons.wikimedia.org/wiki/File:Muse_reading_Louvre_CA2220_(cropped).jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Muse_reading_Louvre_CA2220_(cropped).jpg) | مراجعة النسبة | 25.1 |
| `BD167` | `images/curated/BD167.webp` | Art & Hobbies | Rosetta Stone | `illustration` | Hans Hillewaert | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Rosetta_Stone.JPG) | مراجعة النسبة | 33.6 |
| `BD172` | `images/curated/BD172.webp` | Art & Hobbies | Historic calendar | `illustration` | Asprey | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Calendar_(part_of_a_set)_MET_DP-13486-011.jpg) | مراجعة النسبة | 17.4 |
| `BD212` | `images/curated/BD212.webp` | Art & Hobbies | Calligraphy | `illustration` | Unknown author Unknown author | [Public domain](https://commons.wikimedia.org/wiki/File:Letter_by_Ouyang_Xiu.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Letter_by_Ouyang_Xiu.jpg) | مراجعة النسبة | 36.5 |
| `BD165` | `images/curated/BD165.webp` | Study & Organization | Fountain pen | `illustration` | Petar Milošević | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Fountain_pen_writing_(literacy).jpg) | مراجعة النسبة | 11.8 |
| `BD205` | `images/curated/BD205.webp` | Art & Hobbies | Picnic | `illustration` | Thomas Cole | [Public domain](https://commons.wikimedia.org/wiki/File:Thomas_Cole%27s_%22The_Picnic%22,_Brooklyn_Museum_IMG_3787.JPG) | [Commons](https://commons.wikimedia.org/wiki/File:Thomas_Cole%27s_%22The_Picnic%22,_Brooklyn_Museum_IMG_3787.JPG) | مراجعة النسبة | 21.2 |
| `BD211` | `images/curated/BD211.webp` | Art & Hobbies | Colored pencil | `illustration` | Dietmar Rabich | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Buntstifte_--_2021_--_9156.jpg) | مراجعة النسبة | 18.9 |
| `BD231` | `images/curated/BD231.webp` | Calm & Weather | Lotus flower | `illustration` | T.Voekler | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Sacred_lotus_Nelumbo_nucifera.jpg) | مراجعة النسبة | 18.2 |
| `BD214` | `images/curated/BD214.webp` | Art & Hobbies | Pottery | `illustration` | Chukwukajustice | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Traditional_pottery_in_Nigeria_(Ikpu_ite)_19.jpg) | مراجعة النسبة | 12.8 |
| `BD215` | `images/curated/BD215.webp` | Art & Hobbies | Origami | `illustration` | Laitche | [Public domain](https://commons.wikimedia.org/wiki/File:Cranes_made_by_Origami_paper.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Cranes_made_by_Origami_paper.jpg) | مراجعة النسبة | 4.4 |
| `BD222` | `images/curated/BD222.webp` | Art & Hobbies | Jigsaw puzzle | `illustration` | Scouten | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Jigsaw_puzzle_01_by_Scouten.jpg) | مراجعة النسبة | 15.0 |
| `BD217` | `images/curated/BD217.webp` | Art & Hobbies | Crochet | `illustration` | Alvesgaspar | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Table-cloth_2008-1.jpg) | مراجعة النسبة | 82.8 |
| `BD218` | `images/curated/BD218.webp` | Art & Hobbies | Embroidery | `illustration` | غير مذكور في البيانات الوصفية | [Public domain](https://commons.wikimedia.org/wiki/File:Kantha_(Quilt)_LACMA_AC1994.131.1.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Kantha_(Quilt)_LACMA_AC1994.131.1.jpg) | مراجعة النسبة | 51.7 |
| `BD219` | `images/curated/BD219.webp` | Art & Hobbies | Sewing | `illustration` | Anna Ancher | [Public domain](https://commons.wikimedia.org/wiki/File:Syende_fiskerpige.jpeg) | [Commons](https://commons.wikimedia.org/wiki/File:Syende_fiskerpige.jpeg) | مراجعة النسبة | 20.2 |
| `BD239` | `images/curated/BD239.webp` | Calm & Weather | Waterfall | `illustration` | Diego Delso | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Cascada_Dynjandi,_Vestfir%C3%B0ir,_Islandia,_2014-08-14,_DD_136-138_HDR.JPG) | مراجعة النسبة | 33.2 |
| `BD242` | `images/curated/BD242.webp` | Calm & Weather | Nile | `illustration` | Fiktube | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Beautiful_nature_along_Nile_River_01.jpg) | مراجعة النسبة | 40.4 |
| `BD243` | `images/curated/BD243.webp` | Calm & Weather | Garden | `illustration` | King of Hearts | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Brooklyn_Botanic_Garden_New_York_May_2015_010.jpg) | مراجعة النسبة | 36.7 |
| `BD210` | `images/curated/BD210.webp` | Art & Hobbies | Painting | `illustration` | Leonardo da Vinci | [Public domain](https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg) | مراجعة النسبة | 14.1 |
| `BD224` | `images/curated/BD224.webp` | Art & Hobbies | Oud | `illustration` | Creator:Manol (Emmanuel Venios) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:%C5%AAd_MET_DP340079.jpg) | مراجعة النسبة | 9.9 |
| `BD191` | `images/curated/BD191.webp` | Art & Hobbies | Ballet | `illustration` | Edgar Degas | [Public domain](https://commons.wikimedia.org/wiki/File:Edgar_Degas_-_La_Classe_de_danse.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Edgar_Degas_-_La_Classe_de_danse.jpg) | مراجعة النسبة | 27.1 |
| `BD206` | `images/curated/BD206.webp` | Home Habits | Gardening | `illustration` | Diego Delso | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Cementerio,_Tulc%C3%A1n,_Ecuador,_2015-07-21,_DD_60.JPG) | مراجعة النسبة | 38.7 |
| `BD207` | `images/curated/BD207.webp` | Home Habits | Houseplant | `illustration` | Øyvind Holmstad | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Orkide_i_finstua_mot_vest.jpg) | مراجعة النسبة | 16.6 |
| `BD208` | `images/curated/BD208.webp` | Home Habits | Watering can | `illustration` | Bas Leenders at https://www.flickr.com/photos/basl/ | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:MetalwateringcansDec08.jpg) | مراجعة النسبة | 29.9 |
| `BD163` | `images/curated/BD163.webp` | Study & Organization | Bookshelf | `illustration` | Moonik | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Interior_of_Biblioth%C3%A8que_Mazarine_003.JPG) | مراجعة النسبة | 31.7 |
| `BD164` | `images/curated/BD164.webp` | Study & Organization | Notebook | `illustration` | L.Marie | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Notebooks.jpg) | مراجعة النسبة | 8.0 |
| `BD169` | `images/curated/BD169.webp` | Study & Organization | Gutenberg Bible | `illustration` | NYC Wanderer (Kevin Eng) | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Gutenberg_Bible,_Lenox_Copy,_New_York_Public_Library,_2009._Pic_01.jpg) | مراجعة النسبة | 15.2 |
| `BD200` | `images/curated/BD200.webp` | Sleep & Relaxation | Bed | `illustration` | R-E-AL ( talk \| contribs \| Gallery ) (German Wikipedia) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:2008-04-12_Freilichtmuseum_Detmold_(11).jpg) | مراجعة النسبة | 14.9 |
| `BD252` | `images/curated/BD252.webp` | Calm & Weather | Full moon | `illustration` | Achituv | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:FullMoon2020.jpg) | مراجعة النسبة | 35.6 |
| `BD273` | `images/curated/BD273.webp` | Sleep & Relaxation | Hammock | `illustration` | Wikipediuh | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Hammock11.jpg) | مراجعة النسبة | 34.8 |
| `BD185` | `images/curated/BD185.webp` | Movement & Self-Care | Hiking | `illustration` | Paxson Woelber | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Hiking_to_the_Ice_Lakes._San_Juan_National_Forest,_Colorado.jpg) | مراجعة النسبة | 44.0 |
| `BD264` | `images/curated/BD264.webp` | Movement & Self-Care | Kettlebell | `illustration` | Knuckles | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Competition_kettlebell_16_kilo.jpg) | مراجعة النسبة | 30.2 |
| `BD183` | `images/curated/BD183.webp` | Savings | Coin | `illustration` | Michael Sander | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Kiloware.JPG) | مراجعة النسبة | 45.5 |
| `BD178` | `images/curated/BD178.webp` | Study & Organization | Globe | `illustration` | David Keddie | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:The_Great_Globe,_Guyot_Hall,_Princeton_University.jpg) | مراجعة النسبة | 13.8 |
| `BD173` | `images/curated/BD173.webp` | Study & Organization | Paper clip | `illustration` | Hawyih | [Public domain](https://commons.wikimedia.org/wiki/File:Wanzijia.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Wanzijia.jpg) | مراجعة النسبة | 15.0 |
| `BD166` | `images/curated/BD166.webp` | Study & Organization | Desk | `illustration` | John Townsend | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Bureau_table_MET_DP108643.jpg) | مراجعة النسبة | 15.5 |
| `BD171` | `images/curated/BD171.webp` | Study & Organization | Flashcard | `illustration` | bfishadow | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Flash_cards_for_language_learning.jpg) | مراجعة النسبة | 35.4 |
| `BD175` | `images/curated/BD175.webp` | Study & Organization | Alarm clock | `illustration` | Sun Ladder | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:2010-07-20_Black_windup_alarm_clock_face.jpg) | مراجعة النسبة | 17.4 |
| `BD261` | `images/curated/BD261.webp` | Study & Organization | Personal organizer | `illustration` | M.Minderhoud | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [Commons](https://commons.wikimedia.org/wiki/File:Agenda.jpg) | مراجعة النسبة | 18.2 |
| `BD263` | `images/curated/BD263.webp` | Study & Organization | Table lamp | `illustration` | Ragesoss | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Wide_array_of_lamps.jpg) | مراجعة النسبة | 33.7 |
| `BD265` | `images/curated/BD265.webp` | Movement & Self-Care | Exercise equipment | `illustration` | Andman8 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:P90xgym.jpg) | مراجعة النسبة | 11.7 |
| `BD266` | `images/curated/BD266.webp` | Movement & Self-Care | Swimming pool | `illustration` | Vic Brincat from Keswick, Ontario, Canada | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Backyardpool.jpg) | مراجعة النسبة | 43.5 |
| `BD193` | `images/curated/BD193.webp` | Movement & Self-Care | Bicycle | `illustration` | 齐健 from Peking, People's Republic of China | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Left_side_of_Flying_Pigeon.jpg) | مراجعة النسبة | 18.9 |
| `BD267` | `images/curated/BD267.webp` | Movement & Self-Care | Bike path | `illustration` | Green Lane Project credit Adam Coppola Photography. | [Public domain](https://commons.wikimedia.org/wiki/File:Rail-and-trail_paved_path_seattle_longtail_cargo_bike_family.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Rail-and-trail_paved_path_seattle_longtail_cargo_bike_family.jpg) | مراجعة النسبة | 28.6 |
| `BD194` | `images/curated/BD194.webp` | Movement & Self-Care | Soap | `illustration` | Malene Thyssen , simplified by HLHJ | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5) | [Commons](https://commons.wikimedia.org/wiki/File:Handmade_soap_cropped_and_simplified.jpg) | مراجعة النسبة | 23.0 |
| `BD195` | `images/curated/BD195.webp` | Movement & Self-Care | Towel | `illustration` | User:Mattes | [Public domain](https://commons.wikimedia.org/wiki/File:Zusammengelegte_Handt%C3%BCcher.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Zusammengelegte_Handt%C3%BCcher.jpg) | مراجعة النسبة | 34.4 |
| `BD197` | `images/curated/BD197.webp` | Movement & Self-Care | Moisturizer | `illustration` | Kiyok | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [Commons](https://commons.wikimedia.org/wiki/File:White_Petrolatum1.jpg) | مراجعة النسبة | 3.6 |
| `BD198` | `images/curated/BD198.webp` | Movement & Self-Care | Toothbrush | `illustration` | Jonas Bergsten | [Public domain](https://commons.wikimedia.org/wiki/File:Toothbrush_20050716_004.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Toothbrush_20050716_004.jpg) | مراجعة النسبة | 7.7 |
| `BD269` | `images/curated/BD269.webp` | Home Habits | Hand washing | `illustration` | Lars Klintwall Malmqvist ( Larsklintwallmalmqvist ) | [Public domain](https://commons.wikimedia.org/wiki/File:OCD_handwash.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:OCD_handwash.jpg) | مراجعة النسبة | 13.9 |
| `BD201` | `images/curated/BD201.webp` | Sleep & Relaxation | Pillow | `illustration` | Amin | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Pillows_on_a_hotel_bed.jpg) | مراجعة النسبة | 9.4 |
| `BD202` | `images/curated/BD202.webp` | Sleep & Relaxation | Candle | `illustration` | LA2 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:LA2_Skultuna_kontorsljusstake.jpg) | مراجعة النسبة | 8.1 |
| `BD270` | `images/curated/BD270.webp` | Sleep & Relaxation | Bedding | `illustration` | Monster4711 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Bettwaesche.jpg) | مراجعة النسبة | 22.1 |
| `BD271` | `images/curated/BD271.webp` | Sleep & Relaxation | Blanket | `illustration` | RyanKola | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Cutecathaha.jpg) | مراجعة النسبة | 16.5 |
| `BD182` | `images/curated/BD182.webp` | Savings | Piggy bank | `illustration` | GeorgHH | [Public domain](https://commons.wikimedia.org/wiki/File:Sparschwein_Haspa02.jpg) | [Commons](https://commons.wikimedia.org/wiki/File:Sparschwein_Haspa02.jpg) | مراجعة النسبة | 10.4 |
| `BD232` | `images/curated/BD232.webp` | Calm & Weather | Tulip | `illustration` | Dina L | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:%D7%A6%D7%91%D7%A2%D7%95%D7%A0%D7%99%D7%9D.JPG) | مراجعة النسبة | 60.3 |
| `BD233` | `images/curated/BD233.webp` | Calm & Weather | Jasmine | `illustration` | Jim Evans | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Common_Jasmine.jpg) | مراجعة النسبة | 74.3 |
| `BD234` | `images/curated/BD234.webp` | Calm & Weather | Cherry blossom | `illustration` | TANAKA Juuyoh (田中十洋) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Sakura_and_Moss_Pink_-_%E6%A1%9C(%E3%81%95%E3%81%8F%E3%82%89)%E3%81%A8%E8%8A%9D%E6%A1%9C(%E3%81%97%E3%81%B0%E3%81%96%E3%81%8F%E3%82%89).jpg) | مراجعة النسبة | 54.0 |
| `BD235` | `images/curated/BD235.webp` | Calm & Weather | Kitten | `illustration` | Leijurv | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Juvenile_Ragdoll.jpg) | مراجعة النسبة | 16.8 |
| `BD237` | `images/curated/BD237.webp` | Calm & Weather | Beach | `illustration` | Art01852 | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:Race_point_(308191326).jpg) | مراجعة النسبة | 37.0 |
| `BD244` | `images/curated/BD244.webp` | Calm & Weather | Sunrise | `illustration` | Nick Harris | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5) | [Commons](https://commons.wikimedia.org/wiki/File:Spring_Lake,_New_Jersey_Beach_at_Sunrise.jpg) | مراجعة النسبة | 9.2 |
| `BD245` | `images/curated/BD245.webp` | Calm & Weather | Sunset | `illustration` | Jessie Eastland | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Full_cycle_of_a_Sunset_on_the_high_plains_of_the_Mojave_Desert.jpg) | مراجعة النسبة | 4.7 |
| `BD246` | `images/curated/BD246.webp` | Calm & Weather | Rainbow | `illustration` | Eric Rolph at English Wikipedia | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5) | [Commons](https://commons.wikimedia.org/wiki/File:Double-alaskan-rainbow.jpg) | مراجعة النسبة | 20.2 |
| `BD247` | `images/curated/BD247.webp` | Calm & Weather | Rain | `illustration` | W.carter | [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Commons](https://commons.wikimedia.org/wiki/File:Hard_rain_on_a_roof.jpg) | مراجعة النسبة | 39.4 |
| `BD250` | `images/curated/BD250.webp` | Calm & Weather | Snow | `illustration` | Kabelleger / David Gubler ( http://www.bahnbilder.ch ). | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:CargoNet_Di_12_Euro_4000_L%C3%B8nsdal_-_Bolna.jpg) | مراجعة النسبة | 9.5 |
| `BD251` | `images/curated/BD251.webp` | Calm & Weather | Thunderstorm | `illustration` | Mathias Krumbholz | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Lightning_Pritzerbe_01_(MK).jpg) | مراجعة النسبة | 2.4 |
| `BD257` | `images/curated/BD257.webp` | Calm & Weather | Cairo | `illustration` | Wael El Sisi | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Cairo_From_Tower_(cropped).jpg) | مراجعة النسبة | 26.0 |
| `BD258` | `images/curated/BD258.webp` | Calm & Weather | Alexandria | `illustration` | TheEgyptian | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:San_Stefano_Grand_Plaza.JPG) | مراجعة النسبة | 15.1 |
| `BD260` | `images/curated/BD260.webp` | Audio & Devices | Audio mixer | `illustration` | Rebecca Wilson | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Commons](https://commons.wikimedia.org/wiki/File:SSL_SL9000J_(72ch)_@_The_Cutting_Room_Recording_Studios,_NYC.jpg) | مراجعة النسبة | 35.3 |
| `BD181` | `images/curated/BD181.webp` | Study & Organization | Typewriter | `illustration` | GodeNehler | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:MEK_II-371.jpg) | مراجعة النسبة | 25.4 |
| `BD002` | `images/curated/BD002.webp` | Egyptian & Levantine Food | Falafel | `illustration` | Popo le Chien | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Falafels_2.jpg) | مراجعة النسبة | 25.3 |
| `BD003` | `images/curated/BD003.webp` | Egyptian & Levantine Food | Molokhiya | `illustration` | Habib M'henni | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Molokheya_Egypt,_2012.JPG) | مراجعة النسبة | 29.4 |
| `BD004` | `images/curated/BD004.webp` | Egyptian & Levantine Food | Shakshouka | `illustration` | Calliopejen1 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Shakshuka_by_Calliopejen1.jpg) | مراجعة النسبة | 22.5 |
| `BD083` | `images/curated/BD083.webp` | Fruit | Orange (fruit) | `illustration` | Ivar Leidus | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Oranges_-_whole-halved-segment.jpg) | مراجعة النسبة | 10.6 |
| `BD086` | `images/curated/BD086.webp` | Fruit | Date palm | `illustration` | Nepenthes | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Dates005.jpg) | مراجعة النسبة | 62.9 |
| `BD087` | `images/curated/BD087.webp` | Fruit | Grape | `illustration` | Vyacheslav Argenberg | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | [Commons](https://commons.wikimedia.org/wiki/File:Grapes,_Rostov-on-Don,_Russia.jpg) | مراجعة النسبة | 19.5 |
| `BD088` | `images/curated/BD088.webp` | Fruit | Watermelon | `illustration` | Fred Hsu ( Wikipedia:User:Fred Hsu on en.wikipedia ) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Commons](https://commons.wikimedia.org/wiki/File:Taiwan_2009_Tainan_City_Organic_Farm_Watermelon_FRD_7962.jpg) | مراجعة النسبة | 34.7 |

## Pre-Existing Legacy App Assets (Outside Curated Archive — Pending Owner Audit `BD-32`)

- `public/images/bloomie-avatar.webp`, `calm-sanctuary.webp`, `companion-male.webp`, `print-hero.webp`, `study-hero.webp`, `trophy-bloom.webp`
- `public/images/weather/*.webp` (bundled offline weather icons)
- Local fonts (when bundled offline for `X19`) — verify OFL/license file accompanies every shipped font.

Owner must record provenance and rights for these pre-existing files before publishing a public open-source license (`LICENSE_OPTIONS.md`).

## Blueprint gallery

See [gallery credits, licenses and modifications](GALLERY_ATTRIBUTIONS.md).

---

## BloomDay v9.0.0 Media & Content Attributions (Centralized)

To keep the app visual surface calm with **zero credit links under images**, all v9.0 attributions are recorded centrally here (and linked from `privacy.html` and the collapsed Privacy advanced options):

- **Space Hub Replacement Covers (6):** `personal`, `money`, `printable`, `travel`, `outfit`, `kitchen` — sourced from Wikimedia Commons & Wikipedia REST (CC0 / Public Domain / CC BY / CC BY-SA). Bespoke `assistant`, `study`, `play`, and `faith` covers are BloomDay Original illustrations. Exact per-file author, license, license URL, source URL, and SHA-256 live in `public/data/space-covers.json`.
- **Style Lookbook (50 Real Outfits, `LOOK01..LOOK50`):** `public/images/outfits/LOOK01.webp..LOOK50.webp` — sourced from Wikimedia Commons free-license categories (CC0 / Public Domain / CC BY / CC BY-SA). Exact per-file author, license, source URL, and SHA-256 live in `public/data/outfits-v90.json`.
- **Kitchen Expansion (`R61..R90`, 30 New Hearty Dishes):** `public/images/dishes/R61.webp..R90.webp` — sourced from Wikimedia Commons & Wikipedia REST (CC0 / Public Domain / CC BY / CC BY-SA). Recipe metadata and per-dish source URLs live in `public/data/recipes-bilingual.json`.
- **Travel Expansion (82 Cities across EG/DZ/IN/BD):** `public/images/travel/*.webp` — sourced via Wikipedia REST API page summaries. Exact landmarks, coordinates, and `mapsQuery` values live in `public/data/travel-{EG,DZ,IN,BD}.json` and `public/data/travel-pack.json`.
- **Entertainment Library (68 Titles: 26 Modern Cartoons, 18 English Movies, 16 Global Anime, 8 Books):** `public/images/posters/*.webp` — informational thumbnail references retrieved from Wikipedia REST API (`wikiUrl` recorded per item in `public/data/entertainment-v90.json`). All titles/artwork remain property of their respective copyright holders.
- **Verbatim Faith Starter Snapshot (33 Ayahs + 15 Sahih Hadiths):** Read-only verbatim export from `faith.sqlite` + `english.sqlite` (King Fahd Complex Al-Muyassar V1.0.1, Al-Mukhtasar V1.0.0, Al-Siraj V1.0.1, Noor International `english_saheeh`, Al-Hilali & Khan, HadeethEnc EN v1.25.0). Zero AI generation; `R03` stays strictly on `approval_required_hold`.

---

## BloomDay v10.0.0 Media & Content Attributions (Centralized)

- **Complete 604-page Madani Uthmani Mushaf (`public/data/mushaf/`):** 12 lazy JSON chunks (`p01..p12.json` + `index.json`, 6,236 ayahs) sourced verbatim from AlQuran Cloud (`quran-uthmani`). Zero AI generation (`aiModified: false`).
- **100 Verbatim Hope, Relief, Trust, Patience & Dua Hadiths (`public/data/faith-100-hope.json`):** Read-only verbatim export from local `faith.sqlite` + `english.sqlite` (HadeethEnc AR/EN v1.25.0, strictly `ar_match=1`, `صحيح`/`متفق`/`حسن`). Zero AI generation (`aiModified: false`).
- **Companion Quran App Icons (`public/images/apps/tarteel.webp`, `makkah.webp`):** Cropped 160×160 owner-supplied references linking to official Google Play and App Store pages for Tarteel AI and Mushaf Makkah (trademarks remain property of their respective owners).
- **Kitchen Expansion (`R91..R170`, +50 Hearty Mains & +30 Desserts = 170 Total) + Arabic USDA Lookup (`public/data/usda-ar-catalog.json`):** Dish photos sourced from Wikimedia Commons / Wikipedia REST (CC0 / Public Domain / CC BY / CC BY-SA); nutritional data referenced from USDA SR Legacy (`fdcId` per ingredient); verified direct YouTube AR/EN cooking tutorials (`oembed_verified`). Exact per-dish details live in `public/data/recipes-bilingual.json`.
- **Hijabi Modest Fashion Lookbook (`H001..H100`, 100 Full Head-to-Toe Front-Facing Outfits):** `public/images/outfits/H001.webp..H100.webp` — All 100 outfits are visually verified strict full-length head-to-toe front-facing studio portraits (`H001..H056, H060..H100` generated via Nano Banana seamless 2×2 studio lookbook grids; `H057..H059` generated via `Tongyi-MAI/Z-Image-Turbo` on Hugging Face Spaces; `$0` cost, zero third-party identity/copyright claims). Legacy v9.0 `LOOK*.webp` files removed. Sharp-extracted 4-band HEX palettes, stylist notes, and SHA-256 live in `public/data/outfits-v100.json`.
- **Regional Travel Expansion (`travel-{EG,DZ,IN,BD}.json`):** Coherent regional clusters (66 hubs, 188 landmarks, 145 trips) with unique per-landmark SHA-256 photos (181 Wikimedia Commons / Wikipedia REST photographs + 7 studio-rendered landmarks for replaced maps/crowded shots), realistic local-currency `budgetEstimate`, and verified coordinates.
- **Entertainment Library Expansion (100 Titles):** `public/data/entertainment-v100.json` and 32 new informational thumbnail references (`public/images/posters/`) retrieved from Wikipedia REST API with verified direct official YouTube trailers. All titles/artwork remain property of their respective copyright holders.

## BloomDay v11.0 Real Media Additions

- **Dishes (`R171..R470`):** 300 verified recipe photos (TheMealDB / Wikimedia Commons; resized to crisp WebP, unique SHA-256).
- **Entertainment Posters (`E101..E300`):** 184 catalog reference posters (Wikipedia REST / iTunes Search Artwork; unique SHA-256).
- **Modest Outfits (`H101..H349`):** 249 new Wikimedia Commons CC/PD portrait looks (349 total, 349 unique SHA-256), foreground swatches pixel-extracted via CIELAB k-means.
- **Hobbies:** 24 Wikimedia/Wikipedia hobby thumbnails (+2 mapped aliases) in `public/images/hobbies/`.
- **Arabic Mushaf Font:** Amiri Quran Regular (`public/fonts/AmiriQuran-Regular.woff2`, SIL OFL 1.1).
