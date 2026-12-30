/**
 * Мебель, техника и садовые предметы в смете: ориентировочные цены за штуку, сом.
 * Считаются отдельным разделом и в стоимость стройки не входят.
 * Цены за обычный размер; правятся в окне «Смета» и запоминаются в браузере.
 */
import { PRICES_HOME } from './catalogHome.js';
import { PRICES_YARD } from './catalogYard.js';
import { PRICES_TOWER } from './catalogTower.js';
import { PRICES_TRADE } from './catalogTrade.js';
import { PRICES_ARCH } from './catalogArch.js';
import { PRICES_MONUMENTS } from './catalogMonuments.js';

export const ITEM_PRICES = {
  // гостиная
  sofa: 42000, sofa_corner: 65000, armchair: 18000, coffee_table: 9000, tv_stand: 55000, bookshelf: 14000, rug: 9000, fireplace: 85000, plant: 2500,
  tv_wall: 38000, console_table: 12000, pouf: 4500, floor_lamp: 5500, picture: 3000, wall_shelf: 2500, wall_clock: 1800, aquarium: 28000,
  // спальня
  bed_double: 38000, bed_single: 22000, nightstand: 6000, wardrobe: 36000, dresser: 16000, crib: 14000, bunk_bed: 34000, dressing_table: 15000, blanket_box: 9000,
  // кухня
  kitchen_counter: 60000, kitchen_sink: 16000, stove: 32000, fridge: 52000, kitchen_island: 48000, dining_table: 22000, round_table: 17000, chair: 4500,
  dishwasher: 38000, oven_column: 62000, range_hood: 14000, microwave: 9500, bar_stool: 5500,
  // санузел
  toilet: 13000, bathtub: 24000, shower: 32000, washbasin: 14000, washing_machine: 36000, boiler: 65000, bidet: 11000, bath_cabinet: 12000, laundry_basket: 1800,
  jacuzzi: 190000, sauna_bench: 28000, sauna_stove: 46000,
  // прихожая
  coat_rack: 7000, shoe_cabinet: 9500, hall_bench: 7500, mirror: 6500,
  // кабинет
  desk: 15000, office_chair: 12000, executive_desk: 38000, meeting_table: 45000, file_cabinet: 13000, printer_stand: 27000, safe: 18000, whiteboard: 6000,
  // спорт и досуг
  piano: 120000, treadmill: 58000, billiard: 160000, ping_pong: 32000, exercise_bike: 35000, weight_bench: 26000, dumbbell_rack: 24000, punching_bag: 9000, wall_bars: 14000,
  // участок
  bench: 9000, bbq: 14000, gazebo: 95000, greenhouse: 42000, playground: 48000, pool: 420000, well: 85000,
  ...PRICES_HOME,
  ...PRICES_YARD,
  ...PRICES_TOWER,
  ...PRICES_TRADE,
  ...PRICES_ARCH,
  ...PRICES_MONUMENTS,
};

/** Предметы, которые считаются в разделе «Мебель и техника». */
export const pricedItem = (type) => ITEM_PRICES[type] !== undefined;
