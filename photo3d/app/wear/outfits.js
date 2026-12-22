/* The wardrobe. Each entry is a recipe for the figure library plus the fabric it starts in. */
const o = (id, name, group, dress, fabric, more = {}) => ({ id, name, group, dress, fabric, shoes: 'heels', ...more }), sep = (top, bottom, jacket) => ({ outfit: 'none', top, bottom, jacket: jacket || 'none' });
export const OUTFITS = [
  o('evening', 'Evening gown', 'Dresses', { outfit: 'toigo_halter_dress_with_fluted_skirt' }, 'satin', { color: '#7a1230', print: 'plain' }),
  o('slit', 'Evening gown with slit', 'Dresses', { outfit: 'toigo_halter_dress_with_fluted_skirt' }, 'silk', { color: '#14463c', print: 'plain', slit: true }),
  o('midi', 'Halter midi dress', 'Dresses', { outfit: 'toigo_halter_dress_midi' }, 'crepe'),
  o('tiered', 'Tiered floral dress', 'Dresses', { outfit: 'toigo_dress_with_tiered_skirt' }, 'cotton'),
  o('party', 'Party dress', 'Dresses', { outfit: 'toigo_bodice_dress_with_lace_ruffle_skirt' }, 'cotton'),
  o('ruffle', 'Ruffle dress', 'Dresses', { outfit: 'toigo_strapless_ruffle_top_dress' }, 'crepe'),
  o('flapper', '1920s dress', 'Dresses', { outfit: 'aethelraed_flapper_dress' }, 'silk'),
  o('wedding', 'Wedding gown', 'Dresses', { outfit: 'set_wedding_gown' }, 'satin', { color: '#f7f3ea' }),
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
  o('football', 'Football shirt and shorts', 'Work', sep('football_shirt', 'cargo_shorts'), 'spandex', { legs: true, shoes: 'sneakers' })
];
export const SHOES = { heels: 'Heels', sneakers: 'Trainers', sandals: 'Sandals', combat_boots: 'Boots', oxfords: 'Lace-ups', none: 'Barefoot' };
export const TIGHTS = { none: 'None', sheer: 'Sheer tights', semi: 'Semi-sheer tights', solid: 'Solid tights', rib: 'Ribbed tights', socks: 'Knee socks' };
export const LINING = { none: 'None', short: 'Short lining', knee: 'Knee-length lining', full: 'Full-length lining' };
export const POSES = { idle: 'Standing', walk: 'Walking', wave: 'Waving', talk: 'Talking', clap: 'Clapping', dance_groove: 'Dancing', cheer: 'Cheering', still: 'Still' };
