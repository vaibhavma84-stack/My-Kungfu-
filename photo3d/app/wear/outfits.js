/* The wardrobe. Each entry is a recipe for the figure library plus the fabric it starts in. */
const o = (id, name, group, dress, fabric, more = {}) => ({ id, name, group, dress, fabric, shoes: 'heels', ...more }), sep = (top, bottom, jacket) => ({ outfit: 'none', top, bottom, jacket: jacket || 'none' });
const both = new Set('baggy vest camp shirt cargo biker tech tunic thobe scrubs uniform football kimono'.split(' ')), m = (id, name, group, dress, fabric, more) => o(id, name, group, dress, fabric, { sex: 'm', legs: true, shoes: 'oxfords', ...more });
export const OUTFITS = [
  o('evening', 'Evening gown', 'Dresses', { outfit: 'toigo_halter_dress_with_fluted_skirt' }, 'satin', { color: '#7a1230', print: 'plain' }),
  o('slit', 'Evening gown with slit', 'Dresses', { outfit: 'toigo_halter_dress_with_fluted_skirt' }, 'silk', { color: '#14463c', print: 'plain', slit: true }),
  o('midi', 'Halter midi dress', 'Dresses', { outfit: 'toigo_halter_dress_midi' }, 'crepe'),
  o('tiered', 'Tiered floral dress', 'Dresses', { outfit: 'toigo_dress_with_tiered_skirt' }, 'cotton'),
  o('party', 'Party dress', 'Dresses', { outfit: 'toigo_bodice_dress_with_lace_ruffle_skirt' }, 'cotton'),
  o('ruffle', 'Ruffle dress', 'Dresses', { outfit: 'toigo_strapless_ruffle_top_dress' }, 'crepe'),
  o('flapper', '1920s dress', 'Dresses', { outfit: 'aethelraed_flapper_dress' }, 'silk'),
  o('wedding', 'Wedding gown', 'Dresses', { outfit: 'set_wedding_gown' }, 'satin', { color: '#f7f3ea' }),
  o('shift', 'Shift mini dress', 'Mini dresses and skirts', {}, 'crepe', { sewn: ['shift'], color: '#1f3f8a', color2: '#f0e6d0', print: 'plain' }),
  o('skaterdress', 'Skater mini dress', 'Mini dresses and skirts', {}, 'cotton', { sewn: ['skaterdress'], color: '#b8263c', color2: '#fbeee0', print: 'dots' }),
  o('partymini', 'Sequin party mini dress', 'Mini dresses and skirts', {}, 'sequin', { sewn: ['partymini'], color: '#b08a3e', print: 'plain' }),
  o('strappy', 'Strappy satin mini dress', 'Mini dresses and skirts', {}, 'satin', { sewn: ['strappy'], color: '#0f5a4a', print: 'plain' }),
  o('knitmini', 'Jumper and flared mini skirt', 'Mini dresses and skirts', {}, 'wool', { sewn: ['jumper', 'skater'], color: '#7a1230', color2: '#e8d9b0', print: 'tartan', shoes: 'tall_boots', pieces: { Jumper: { fabric: 'rib', print: 'plain', color: '#efe6d6' } } }),
  o('denimmini', 'Blouse and denim mini skirt', 'Mini dresses and skirts', { top: 'silk_blouse' }, 'denim', { sewn: ['miniskirt'], color: '#35507a', print: 'plain', shoes: 'sneakers', pieces: { 'Silk blouse': { fabric: 'silk', color: '#f4efe6' } } }),
  o('leggings', 'Long tunic and leggings', 'Casual', { top: 'long_tunic' }, 'jersey', { sewn: ['leggings'], legs: true, color: '#c65a3a', print: 'plain', shoes: 'sandals', pieces: { Leggings: { fabric: 'spandex', color: '#17171b' } } }),
  o('gym', 'Training top and leggings', 'Casual', { top: 'tank_top' }, 'spandex', { sewn: ['leggings'], legs: true, color: '#1d6f78', print: 'plain', shoes: 'sneakers', pieces: { Leggings: { fabric: 'spandex', color: '#1b1d26' } } }),
  o('jumperlegs', 'Long jumper and leggings', 'Casual', {}, 'cable', { sewn: ['jumper', 'leggings'], legs: true, color: '#d8c8ae', print: 'plain', shoes: 'tall_boots', pieces: { Leggings: { fabric: 'spandex', color: '#2a2024' } } }),
  o('pantsuit', 'Trouser suit and blouse', 'Smart', { outfit: 'set_pantsuit' }, 'wool', { legs: true }),
  o('skirtsuit', 'Skirt suit', 'Smart', { outfit: 'toigo_female_suit' }, 'wool'),
  o('double', 'Double-breasted suit', 'Smart', { outfit: 'toigo_female_double-breasted_suit' }, 'wool', { legs: true }),
  o('office', 'Striped shirt and skirt', 'Smart', { outfit: 'female_elegantsuit01' }, 'cotton'),
  o('blouse', 'Blouse and pencil skirt', 'Smart', sep('silk_blouse', 'pencil_skirt_midi'), 'satin'),
  o('blouseslit', 'Blouse and long slit skirt', 'Smart', sep('silk_blouse', 'pencil_skirt_maxi'), 'satin', { slit: true }),
  o('jeans', 'T-shirt and jeans', 'Casual', { outfit: 'female_casualsuit01' }, 'jersey', { legs: true, shoes: 'sneakers' }),
  o('shorts', 'T-shirt and shorts', 'Casual', { outfit: 'female_casualsuit02' }, 'jersey', { legs: true, shoes: 'sneakers' }),
  o('baggy', 'Big T-shirt and wide jeans', 'Casual', sep('oversized_tee', 'baggy_jeans'), 'jersey', { legs: true, shoes: 'sneakers' }),
  o('vest', 'Vest top and jeans', 'Casual', sep('tank_top', 'baggy_jeans'), 'rib', { legs: true, shoes: 'sneakers' }),
  o('camp', 'Summer shirt and shorts', 'Casual', sep('camp_shirt', 'cargo_shorts'), 'linen', { legs: true, shoes: 'sandals' }),
  o('shirt', 'Shirt and trousers', 'Casual', sep('uniform_shirt_long', 'trousers'), 'linen', { legs: true }),
  o('cargo', 'Vest top and cargo trousers', 'Casual', sep('tank_top', 'cargo_pants'), 'jersey', { legs: true, shoes: 'sneakers' }),
  o('biker', 'Racing jacket and trousers', 'Coats', sep('tank_top', 'trousers', 'racing_jacket_long'), 'leather', { legs: true, print: 'plain', color: '#1c1a1c', shoes: 'oxfords', fit: 0.2 }),
  o('tech', 'Shell jacket and trousers', 'Coats', sep('techwear_jacket', 'techwear_pants'), 'raincoat', { legs: true, shoes: 'sneakers', print: 'plain', color: '#4d5a45', fit: 0.7 }),
  o('kimono', 'Kimono robe', 'Around the world', { outfit: 'mindfront_kimono' }, 'silk'),
  o('tunic', 'Long tunic and trousers', 'Around the world', sep('long_tunic', 'trousers'), 'cotton', { legs: true, print: 'plain', color: '#a83256', fit: 0.4, shoes: 'sandals' }),
  o('ankara', 'Ankara gown', 'Around the world', { outfit: 'set_ankara_gown' }, 'cotton'),
  o('peplum', 'Peplum top and skirt', 'Around the world', { outfit: 'set_ankara_peplum' }, 'cotton'),
  o('thobe', 'Thobe', 'Around the world', { outfit: 'set_thobe' }, 'cotton', { shoes: 'sandals' }),
  o('greek', 'Ancient tunic', 'Around the world', { outfit: 'wdg_mycenaean_tunic' }, 'linen', { shoes: 'sandals' }),
  o('scrubs', 'Medical scrubs', 'Work', sep('scrub_top', 'trousers'), 'cotton', { legs: true, print: 'plain', color: '#2f7f86', fit: 0.6, shoes: 'sneakers' }),
  o('uniform', 'Uniform shirt and trousers', 'Work', sep('uniform_shirt', 'uniform_trousers'), 'cotton', { legs: true, shoes: 'oxfords', fit: 0.5 }),
  o('football', 'Football shirt and shorts', 'Work', sep('football_shirt', 'cargo_shorts'), 'spandex', { legs: true, shoes: 'sneakers' }),
  o('sari', 'Sari', 'South Asian', {}, 'silk', { sewn: ['blouse', 'sariskirt'], drape: 'pallu', color: '#8a1538', color2: '#d9b25a', shoes: 'sandals' }),
  o('lehenga', 'Lehenga and dupatta', 'South Asian', {}, 'satin', { sewn: ['blouse', 'lehenga'], drape: 'dupatta', color: '#14463c', color2: '#d9b25a' }),
  o('anarkali', 'Anarkali and dupatta', 'South Asian', { bottom: 'trousers' }, 'crepe', { sewn: ['anarkali'], drape: 'dupatta', legs: true, color: '#3b2a6b', color2: '#e0c068', pieces: { Trousers: { print: 'plain', color: '#c9a24c' } } }),
  o('salwar', 'Salwar suit', 'South Asian', { bottom: 'trousers' }, 'cotton', { sewn: ['kameez'], drape: 'dupatta', legs: true, color: '#d2691e', color2: '#f7e6b0', shoes: 'sandals', pieces: { Trousers: { print: 'plain', color: '#f3e3b8' } } }),
  o('kurti', 'Kurta and jeans', 'South Asian', { bottom: 'baggy_jeans' }, 'cotton', { sewn: ['kurta'], legs: true, color: '#2f6f8f', color2: '#f0e6d0', shoes: 'sandals' }),
  o('abaya', 'Abaya', 'Around the world', {}, 'crepe', { sewn: ['abaya'], color: '#141418', color2: '#b9975b', shoes: 'sandals' }),
  o('fullskirt', 'Blouse and full skirt', 'Smart', { top: 'silk_blouse' }, 'cotton', { sewn: ['fullskirt'], color: '#b03a5b', print: 'plain' }),
  o('wrapcoat', 'Long winter coat', 'Coats', sep('tank_top', 'suit_trousers', 'overcoat'), 'wool', { legs: true, print: 'plain', color: '#8a6a4c', drape: 'scarf', shoes: 'tall_boots', pieces: { 'Suit trousers': { color: '#26262c' }, 'Suit trousers creases': { color: '#26262c' }, 'Tank top': { color: '#efe8da' }, 'Winter scarf': { print: 'made', fabric: 'knit', color: '#7a1230', color2: '#f0e6d0' } } }),
  m('mkurta', 'Kurta and trousers', 'South Asian', { bottom: 'trousers' }, 'linen', { sewn: ['kurta'], color: '#f2ead8', color2: '#b9975b', shoes: 'sandals', pieces: { Trousers: { print: 'plain', color: '#e6dcc4' } } }),
  m('msherwani', 'Sherwani and trousers', 'South Asian', { bottom: 'suit_trousers' }, 'satin', { sewn: ['sherwani'], drape: 'stole', color: '#d8c49a', color2: '#7a1230', pieces: { 'Suit trousers': { print: 'plain', color: '#7a1230' }, 'Suit trousers creases': { print: 'plain', color: '#7a1230' }, 'Stole over the shoulders': { color: '#7a1230', color2: '#d8c49a' } } }),
  m('movercoat', 'Overcoat, shirt and tie', 'Coats', sep('suit_shirt_tie', 'suit_trousers', 'overcoat'), 'wool', { print: 'plain', color: '#3a3d45', drape: 'scarf', pieces: { 'Shirt and tie': { print: 'made' }, 'Winter scarf': { print: 'made', fabric: 'knit', color: '#7a1230', color2: '#f0e6d0' } } }),
  m('mdinner', 'Dinner jacket', 'Smart', { outfit: 'toigo_suit_with_dinner_jacket' }, 'wool'),
  m('mbow', 'Suit with bow tie', 'Smart', { outfit: 'toigo_suit_with_jacket_and_bowtie' }, 'wool'),
  m('mdouble', 'Double-breasted suit', 'Smart', { outfit: 'toigo_male_double-breasted_suit' }, 'wool'),
  m('msuit', 'Business suit', 'Smart', { outfit: 'male_elegantsuit01' }, 'wool'),
  m('mcas1', 'Shirt and dark jeans', 'Casual', { outfit: 'male_casualsuit01' }, 'cotton', { shoes: 'sneakers' }),
  m('mcas2', 'Blue T-shirt and jeans', 'Casual', { outfit: 'male_casualsuit02' }, 'cotton', { shoes: 'sneakers' }),
  m('mcas3', 'Striped shirt and jeans', 'Casual', { outfit: 'male_casualsuit03' }, 'cotton', { shoes: 'sneakers' }),
  m('mcas4', 'Long-sleeved top and jeans', 'Casual', { outfit: 'male_casualsuit04' }, 'cotton', { shoes: 'sneakers' }),
  m('mcas5', 'Field jacket and jeans', 'Casual', { outfit: 'male_casualsuit05' }, 'cotton', { shoes: 'sneakers' }),
  m('mcas6', 'White T-shirt and jeans', 'Casual', { outfit: 'male_casualsuit06' }, 'cotton', { shoes: 'sneakers' }),
  m('mwork', 'Dungarees', 'Work', { outfit: 'male_worksuit01' }, 'denim')
];
export const wears = (x, sex) => (x.sex || 'f') === sex || both.has(x.id);
export const SHOES = { heels: 'Heels', sneakers: 'Trainers', sandals: 'Sandals', loafers: 'Loafers', slides: 'Slides', flipflops: 'Flip-flops', tall_boots: 'Tall boots', combat_boots: 'Boots', oxfords: 'Lace-ups', none: 'Barefoot' };
export const TIGHTS = { none: 'None', sheer: 'Sheer tights', semi: 'Semi-sheer tights', solid: 'Solid tights', rib: 'Ribbed tights', socks: 'Knee socks' };
export const LINING = { none: 'None', short: 'Short lining', knee: 'Knee-length lining', full: 'Full-length lining' };
/* pieces that can be put together freely */
export const TOPS = { silk_blouse: 'Silk blouse', tank_top: 'Vest top', oversized_tee: 'Big T-shirt', camp_shirt: 'Summer shirt', tropical_short_shirt: 'Short-sleeved shirt', uniform_shirt_long: 'Long-sleeved shirt', suit_shirt_tie: 'Shirt and tie', peplum_top: 'Peplum top', lace_top: 'Lace top', long_tunic: 'Long tunic', scrub_top: 'V-neck top', football_shirt: 'Football shirt', blouse: 'Fitted blouse', longblouse: 'Long-sleeved blouse', jumper: 'Jumper', shift: 'Shift mini dress', skaterdress: 'Skater mini dress', partymini: 'Long-sleeved mini dress', strappy: 'Strappy mini dress', kameez: 'Kameez', kurta: 'Kurta', anarkali: 'Anarkali' };
export const BOTTOMS = { suit_trousers: 'Suit trousers', trousers: 'Loose trousers', baggy_jeans: 'Wide jeans', cargo_pants: 'Cargo trousers', cargo_shorts: 'Cargo shorts', resort_shorts: 'Loose shorts', pencil_skirt_midi: 'Pencil skirt', pencil_skirt_maxi: 'Long pencil skirt', wrapper_long: 'Long wrap skirt', wrapper_knee: 'Knee-length wrap skirt', leggings: 'Leggings', miniskirt: 'Mini skirt', skater: 'Flared mini skirt', aline: 'A-line skirt', fullskirt: 'Full skirt', longskirt: 'Long flowing skirt', lehenga: 'Lehenga skirt', sariskirt: 'Sari skirt' };
export const JACKETS = { none: 'None', suit_jacket: 'Suit jacket', overcoat: 'Long overcoat', racing_jacket_long: 'Racing jacket', biker_vest: 'Leather waistcoat' };
/* worn with anything */
export const NECK = { none: 'None', pearl_necklace: 'Pearls', gold_necklace: 'Gold necklace', gold_necklace_long: 'Long gold necklace', fine_pendant: 'Fine pendant', silver_cross: 'Silver cross', cuban_chain: 'Chain', bead_necklace: 'Beads', coral_beads: 'Coral beads' }, EARS = { none: 'None', studs: 'Studs', small_hoops: 'Small hoops', big_hoops: 'Big hoops', pearl_drops: 'Pearl drops' }, WRIST = { none: 'None', watch_gold: 'Gold watch', watch_silver: 'Silver watch', bangles: 'Bangles', wrist_beads: 'Wrist beads' }, EYEWEAR = { none: 'None', sunglasses: 'Sunglasses', sunglasses_sleek: 'Cat-eye sunglasses', aviators: 'Aviators' }, HATS = { none: 'None', fedora01: 'Fedora', fedora_cocked: 'Tilted fedora', baseball_cap: 'Baseball cap', beret: 'Beret', gele: 'Gele head tie', bridal_veil: 'Bridal veil', keffiyeh: 'Keffiyeh' }, BAGS = { none: 'None', handbag: 'Handbag', straw_tote: 'Straw bag', briefcase: 'Briefcase', backpack: 'Backpack' }, WAISTS = { none: 'None', belt: 'Leather belt', waist_sash: 'Sash' };
export const POSES = { idle: 'Model pose', hip: 'Hand on hip', clasp: 'Hands together', side: 'Three-quarter turn', walk: 'Runway walk', wave: 'Waving', talk: 'Talking', clap: 'Clapping', dance_groove: 'Dancing', cheer: 'Cheering', still: 'Still' };
