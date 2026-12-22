// Reference scenario ported from docs/reference/INVCv1.0.html (INITIAL_SHELVES).
// People, card UIDs, tag UIDs and supplier contacts are fictional.

/** Dev-only key for the seeded central rack reader (also in .env.example as READER_API_KEY). */
export const DEV_READER_KEY = 'rdr_dev_central_rack_only_for_local_use';

export const ORG = { slug: 'sttps', name: 'STTPS Group' } as const;

/**
 * Dev-only login password for the seeded users. Override with SEED_USER_PASSWORD.
 * Seeded accounts exist for local development and tests; never seed a production database.
 */
export const DEV_USER_PASSWORD = 'dev-password-change-me';

/** Seeded login accounts, one per role that has its own screens. `person` links to staff. */
export const USERS = [
  { email: 'owner@sttps.example', role: 'OWNER', person: null },
  { email: 'store@sttps.example', role: 'MANAGER', person: 'store' },
  { email: 'van1@sttps.example', role: 'LEAD', person: 'van1' },
  { email: 'detail@sttps.example', role: 'STAFF', person: 'detail' },
] as const satisfies readonly {
  email: string;
  role: 'OWNER' | 'MANAGER' | 'LEAD' | 'STAFF' | 'MAINTAINER';
  person: PersonKey | null;
}[];

export const BUSINESSES = [
  { code: 'STOPWASH', name: 'STOPWASH', colour: '#10B981' },
  { code: 'TANK_SUDDA', name: 'TANK SUDDA', colour: '#3B82F6' },
  { code: 'POLISH_STATION', name: 'POLISH STATION', colour: '#8B5CF6' },
] as const;
export type BusinessCode = (typeof BUSINESSES)[number]['code'];

export const SITES = [
  {
    code: 'CENTRAL',
    name: 'Central Storage',
    type: 'HUB',
    address: 'Saranankara Road',
    operator: null,
  },
  {
    code: 'KATUBEDDA',
    name: 'Katubedda Outlet',
    type: 'OUTLET',
    address: 'Katubedda',
    operator: 'STOPWASH',
  },
  {
    code: 'VAN1',
    name: 'Mobile Van #1 (Colombo South)',
    type: 'VEHICLE',
    address: null,
    operator: 'TANK_SUDDA',
  },
  {
    code: 'VAN2',
    name: 'Mobile Van #2 (Kandy Route)',
    type: 'VEHICLE',
    address: null,
    operator: 'TANK_SUDDA',
  },
  {
    code: 'PS_BAY',
    name: 'Polish Station Detailing Bay',
    type: 'OUTLET',
    address: null,
    operator: 'POLISH_STATION',
  },
] as const satisfies readonly {
  code: string;
  name: string;
  type: 'HUB' | 'OUTLET' | 'VEHICLE' | 'CLIENT_SITE';
  address: string | null;
  operator: BusinessCode | null;
}[];
export type SiteCode = (typeof SITES)[number]['code'];

export const PEOPLE = [
  { key: 'store', name: 'Ishara Mendis', title: 'Storekeeper', home: null },
  { key: 'outlet', name: 'Amal Wijesinghe', title: 'Outlet Specialist', home: 'STOPWASH' },
  { key: 'van1', name: 'Nimal Ranasinghe', title: 'Van 1 Lead', home: 'TANK_SUDDA' },
  { key: 'detail', name: 'Tharindu Gamage', title: 'Detailing Technician', home: 'STOPWASH' },
  { key: 'van2', name: 'Sanjeewa Rathnayake', title: 'Van 2 Technician', home: 'TANK_SUDDA' },
  {
    key: 'polish',
    name: 'Lahiru Dissanayake',
    title: 'Polish Station Specialist',
    home: 'POLISH_STATION',
  },
] as const satisfies readonly {
  key: string;
  name: string;
  title: string;
  home: BusinessCode | null;
}[];
export type PersonKey = (typeof PEOPLE)[number]['key'];

export const ASSET_TYPES = [
  { code: 'HRE', name: 'Hose reel', serviceDays: 90 },
  { code: 'WPM', name: 'Pressure washer', serviceDays: 30 },
  { code: 'SEP', name: 'Sludge extraction pump', serviceDays: 60 },
  { code: 'INL', name: 'Inspection lamp', serviceDays: 180 },
  { code: 'BUF', name: 'Buffer polisher', serviceDays: 90 },
  { code: 'RPM', name: 'Rotary polisher', serviceDays: 90 },
  { code: 'NPO', name: 'Nano polisher', serviceDays: 120 },
] as const;
export type AssetTypeCode = (typeof ASSET_TYPES)[number]['code'];

/** Central rack R1. Shelf 06 is the top tier, as in the prototype. */
export const SHELVES = [
  {
    code: 'S06',
    title: 'Heavy Equipment',
    bayPrefix: 'A',
    description:
      'Pressure washers, extraction pumps, hose reels and inspection kits for the mobile vans.',
  },
  {
    code: 'S05',
    title: 'Polish Machines',
    bayPrefix: 'B',
    description:
      'Dual-action, rotary and nano polishers used across the detailing bays and outlets.',
  },
  {
    code: 'S04',
    title: 'Washing Hardware',
    bayPrefix: 'C',
    description: 'Foam cannons, wash mitts and tank-cleaning nozzles.',
  },
  {
    code: 'S03',
    title: 'Detailing Solvents',
    bayPrefix: 'D',
    description: 'Tyre gels, spray waxes, interior dressings and ceramic coatings.',
  },
  {
    code: 'S02',
    title: 'Cleaning Liquids',
    bayPrefix: 'E',
    description: 'Shampoos, tank disinfectants and degreasers in bulk.',
  },
  {
    code: 'S01',
    title: 'Staff Gear',
    bayPrefix: 'F',
    description: 'Gloves, boots and respirators for field technicians.',
  },
] as const;

/** Where an asset currently is, relative to "now", applied after initial registration. */
export type AssetScenario =
  | { kind: 'in_store' }
  | { kind: 'checked_out'; to: PersonKey; site: SiteCode; outHoursAgo: number; dueInHours: number }
  | {
      kind: 'lent';
      to: PersonKey;
      site: SiteCode;
      forBusiness: BusinessCode;
      outHoursAgo: number;
      dueInHours: number;
    };

export const ASSETS: readonly {
  type: AssetTypeCode;
  seq: number;
  name: string;
  description: string;
  owner: BusinessCode;
  shelf: string;
  bay: number;
  colour: string;
  lastServicedDaysAgo: number;
  scenario: AssetScenario;
}[] = [
  {
    type: 'HRE',
    seq: 1,
    name: 'High-Pressure Hose Reel (20m Heavy Duty)',
    description: 'Reinforced 300 bar hose for the mobile cleaning vans',
    owner: 'TANK_SUDDA',
    shelf: 'S06',
    bay: 1,
    colour: '#EF4444',
    lastServicedDaysAgo: 40,
    scenario: { kind: 'checked_out', to: 'van1', site: 'VAN1', outHoursAgo: 5, dueInHours: 19 },
  },
  {
    type: 'WPM',
    seq: 1,
    name: 'Petrol Pressure Washer Generator',
    description: '7HP engine fitted with brass pump head',
    owner: 'TANK_SUDDA',
    shelf: 'S06',
    bay: 2,
    colour: '#F97316',
    lastServicedDaysAgo: 26,
    scenario: { kind: 'in_store' },
  },
  {
    type: 'SEP',
    seq: 1,
    name: 'Submersible Sludge Extraction Pump',
    description: 'Stainless steel pump for underground tank cleaning',
    owner: 'TANK_SUDDA',
    shelf: 'S06',
    bay: 3,
    colour: '#FACC15',
    lastServicedDaysAgo: 70,
    scenario: { kind: 'in_store' },
  },
  {
    type: 'INL',
    seq: 1,
    name: 'Mobile Van Inspection Lamp Kit',
    description: 'Waterproof explosion-proof LED beam set',
    owner: 'TANK_SUDDA',
    shelf: 'S06',
    bay: 4,
    colour: '#84CC16',
    lastServicedDaysAgo: 30,
    // Overdue: due back 6 hours ago.
    scenario: { kind: 'checked_out', to: 'van2', site: 'VAN2', outHoursAgo: 30, dueInHours: -6 },
  },
  {
    type: 'BUF',
    seq: 1,
    name: 'Dual-Action Buffer Polisher 15mm',
    description: 'Variable speed orbital polisher for clear coat correction',
    owner: 'POLISH_STATION',
    shelf: 'S05',
    bay: 1,
    colour: '#22C55E',
    lastServicedDaysAgo: 20,
    scenario: { kind: 'in_store' },
  },
  {
    type: 'RPM',
    seq: 1,
    name: 'Rotary Heavy Polish Machine 1200W',
    description: 'Heavy paint defect correction unit',
    owner: 'POLISH_STATION',
    shelf: 'S05',
    bay: 2,
    colour: '#14B8A6',
    lastServicedDaysAgo: 45,
    scenario: { kind: 'in_store' },
  },
  {
    type: 'NPO',
    seq: 1,
    name: 'Micro Cordless Nano Polisher',
    description: 'Precision polisher for door jambs and badges',
    owner: 'POLISH_STATION',
    shelf: 'S05',
    bay: 3,
    colour: '#06B6D4',
    lastServicedDaysAgo: 15,
    // Cross-venture loan: owned by POLISH STATION, working for STOPWASH at Katubedda.
    scenario: {
      kind: 'lent',
      to: 'outlet',
      site: 'KATUBEDDA',
      forBusiness: 'STOPWASH',
      outHoursAgo: 52,
      dueInHours: 116,
    },
  },
];

export const STOCK_ITEMS: readonly {
  sku: string;
  name: string;
  description: string;
  owner: BusinessCode | null;
  unit: string;
  qty: number;
  maxQty: number;
  reorderLevel: number;
  shelf: string;
  bay: number;
  colour: string;
}[] = [
  {
    sku: 'SW-401',
    name: 'Brass Foam Cannon Attachment (1L)',
    description: 'Snow foam lance for high pressure sprayers',
    owner: 'STOPWASH',
    unit: 'Pcs',
    qty: 8,
    maxQty: 15,
    reorderLevel: 3,
    shelf: 'S04',
    bay: 1,
    colour: '#3B82F6',
  },
  {
    sku: 'SW-402',
    name: 'Ultra-Soft Microfiber Wash Mitts',
    description: 'Scratch-free chenille wash gloves',
    owner: 'STOPWASH',
    unit: 'Pcs',
    qty: 24,
    maxQty: 50,
    reorderLevel: 10,
    shelf: 'S04',
    bay: 2,
    colour: '#6366F1',
  },
  {
    sku: 'TS-403',
    name: 'Rotary 360 Tank Cleaning Nozzle',
    description: 'Self-rotating stainless nozzle for internal tank wash',
    owner: 'TANK_SUDDA',
    unit: 'Pcs',
    qty: 2,
    maxQty: 10,
    reorderLevel: 3,
    shelf: 'S04',
    bay: 3,
    colour: '#8B5CF6',
  },
  {
    sku: 'LIQ-301',
    name: 'High-Gloss Tyre Polish Gel (5L)',
    description: 'Silicone tyre shine formula for outlet detailing',
    owner: 'STOPWASH',
    unit: 'Litres',
    qty: 12,
    maxQty: 40,
    reorderLevel: 10,
    shelf: 'S03',
    bay: 1,
    colour: '#D946EF',
  },
  {
    sku: 'LIQ-302',
    name: 'Hydrophobic Spray Wax Liquid',
    description: 'Quick wax protectant for clear coat finish',
    owner: 'POLISH_STATION',
    unit: 'Litres',
    qty: 8,
    maxQty: 30,
    reorderLevel: 10,
    shelf: 'S03',
    bay: 2,
    colour: '#EC4899',
  },
  {
    sku: 'LIQ-303',
    name: 'Interior Protectant Dressing',
    description: 'UV defence dressing for car interiors',
    owner: 'STOPWASH',
    unit: 'Litres',
    qty: 16,
    maxQty: 25,
    reorderLevel: 5,
    shelf: 'S03',
    bay: 3,
    colour: '#0EA5E9',
  },
  {
    sku: 'LIQ-304',
    name: 'Ceramic Coating Compound',
    description: 'Paint protection sealant for detailing bays',
    owner: 'POLISH_STATION',
    unit: 'Bottles',
    qty: 6,
    maxQty: 15,
    reorderLevel: 3,
    shelf: 'S03',
    bay: 4,
    colour: '#A3E635',
  },
  {
    sku: 'LIQ-201',
    name: 'High-Foam pH Neutral Shampoo (20L Drum)',
    description: 'Concentrated car wash soap',
    owner: 'STOPWASH',
    unit: 'Litres',
    qty: 18,
    maxQty: 50,
    reorderLevel: 15,
    shelf: 'S02',
    bay: 1,
    colour: '#FB7185',
  },
  {
    sku: 'LIQ-202',
    name: 'Tank Disinfectant & Anti-Bacterial Liquid',
    description: 'Food-grade sanitiser for overhead tanks',
    owner: 'TANK_SUDDA',
    unit: 'Litres',
    qty: 5,
    maxQty: 35,
    reorderLevel: 10,
    shelf: 'S02',
    bay: 2,
    colour: '#B45309',
  },
  {
    sku: 'LIQ-203',
    name: 'Heavy-Duty Engine Degreaser',
    description: 'Solvent cleaner for grease and road grime',
    owner: null,
    unit: 'Litres',
    qty: 22,
    maxQty: 40,
    reorderLevel: 10,
    shelf: 'S02',
    bay: 3,
    colour: '#EF4444',
  },
  {
    sku: 'PPE-101',
    name: 'Nitrile Heavy Chemical Gloves',
    description: 'Chemical-proof gloves for tank technicians',
    owner: null,
    unit: 'Pairs',
    qty: 45,
    maxQty: 100,
    reorderLevel: 20,
    shelf: 'S01',
    bay: 1,
    colour: '#F97316',
  },
  {
    sku: 'PPE-102',
    name: 'Waterproof Rubber Safety Boots',
    description: 'Steel-toe rubber boots for mobile staff',
    owner: 'TANK_SUDDA',
    unit: 'Pairs',
    qty: 14,
    maxQty: 30,
    reorderLevel: 5,
    shelf: 'S01',
    bay: 2,
    colour: '#FACC15',
  },
  {
    sku: 'PPE-103',
    name: 'Full-Face Respirator Mask Kit',
    description: 'Vapour protection for enclosed tank cleaning',
    owner: null,
    unit: 'Pcs',
    qty: 4,
    maxQty: 12,
    reorderLevel: 5,
    shelf: 'S01',
    bay: 3,
    colour: '#84CC16',
  },
];

export const KITS = [
  { name: 'Katubedda Outlet crate', lead: 'outlet', forBusiness: 'STOPWASH', colour: '#34B585' },
  { name: 'Tank Sudda Van 1 crate', lead: 'van1', forBusiness: 'TANK_SUDDA', colour: '#F59E0B' },
] as const satisfies readonly {
  name: string;
  lead: PersonKey;
  forBusiness: BusinessCode;
  colour: string;
}[];

export const SUPPLIERS = [
  {
    name: 'Example Car Care Supplies',
    contactPerson: 'Sales desk',
    phone: '+94 11 000 0001',
    email: 'sales@carcare.example.com',
    category: 'Detailing solvents & waxes',
    notes: 'Waxes and hydrophobic sprays.',
  },
  {
    name: 'Example Hydro Equipment',
    contactPerson: 'Service desk',
    phone: '+94 11 000 0002',
    email: 'service@hydro.example.com',
    category: 'Pressure washers & spares',
    notes: 'Spare parts and rotary nozzles.',
  },
  {
    name: 'Example Chemical Products',
    contactPerson: 'Orders desk',
    phone: '+94 11 000 0003',
    email: 'orders@chem.example.com',
    category: 'Shampoos & disinfectants',
    notes: 'Bulk shampoo drums and disinfectants.',
  },
] as const;

/** Deterministic fake 7-byte NFC UIDs (14 uppercase hex chars). */
export const cardUid = (n: number) => `04C0${n.toString(16).toUpperCase().padStart(10, '0')}`;
export const tagUid = (n: number) => `04A0${n.toString(16).toUpperCase().padStart(10, '0')}`;

export const equipmentCode = (type: string, seq: number) =>
  `STTPS${type}${String(seq).padStart(3, '0')}`;
