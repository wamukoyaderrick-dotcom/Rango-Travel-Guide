import type { ActivityRecord, AvailabilitySlot, SupplierRecord } from '../types';
import { addDaysIsoDate } from './format';

export const HERO_IMAGE = '/src/assets/images/hero_dubai_desert_1798228211739.jpg';

export const GENERATED_IMAGES = {
  desertHero: '/src/assets/images/hero_dubai_desert_1798228211739.jpg',
  dubaiSkyline: '/src/assets/images/activity_dubai_skyline_1798228200033.jpg',
  abuDhabiMosque: '/src/assets/images/activity_abu_dhabi_mosque_1798228216850.jpg',
  dhowCruise: '/src/assets/images/activity_dhow_cruise_1798228215512.jpg',
  desertBalloon: '/src/assets/images/activity_desert_balloon_1798228217031.jpg',
  rakMountains: '/src/assets/images/activity_rak_mountains_1798228216883.jpg',
};

export const DEMO_ACTIVITIES: Omit<ActivityRecord, 'createdAt' | 'updatedAt'>[] = [
  {
    activityId: 'act_dubai_skyline_evening',
    supplierId: 'sup_marina_curators',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Al Noor Experiences',
    title: 'Downtown Dubai Architectural Dusk Walk',
    subtitle: 'Private guided skyline, lagoon, and contemporary design route',
    description:
      'Step away from the crowds on a curated two-hour evening walk linking Downtown Dubai’s limestone promenades, reflecting lagoons, and iconic towers. Led by a local architectural historian with reserved golden-hour viewing spots.',
    destination: 'Dubai',
    category: 'Architecture',
    durationLabel: '2.5 hours',
    meetingPoint: 'Souk Al Bahar Courtyard Fountain, Downtown Dubai',
    cancellationPolicy: 'flexible_24h',
    basePriceMinor: 29000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.dubaiSkyline,
    inclusions: [
      'Architect-led small group guide (max 10)',
      'Chilled rose-water towels and bottled water',
      'Reserved lagoon viewing terrace access',
      'Digital architectural field map',
    ],
    packages: [
      { name: 'Shared Small Group', description: 'Up to 10 guests', priceMultiplierPct: 100 },
      { name: 'Private Evening Walk', description: 'Dedicated historian & car transfer', priceMultiplierPct: 180 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
  {
    activityId: 'act_abu_dhabi_mosque',
    supplierId: 'sup_capital_heritage',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Capital Heritage Guides',
    title: 'Sheikh Zayed Grand Mosque Golden Hour',
    subtitle: 'Quiet late-afternoon architectural & cultural visit in Abu Dhabi',
    description:
      'Experience the alabaster marble colonnades and mirror pools of Sheikh Zayed Grand Mosque as the sunlight shifts to champagne gold. Includes cultural etiquette briefing, fast-track arrival coordination, and historic courtyard storytelling.',
    destination: 'Abu Dhabi',
    category: 'Culture',
    durationLabel: '3 hours',
    meetingPoint: 'Visitor Centre South Pavilion, Abu Dhabi',
    cancellationPolicy: 'flexible_24h',
    basePriceMinor: 34000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.abuDhabiMosque,
    inclusions: [
      'Licensed Abu Dhabi cultural specialist',
      'Complimentary traditional attire if needed',
      'Timed entry slot coordination',
      'Guided courtyard & reflecting pool route',
    ],
    packages: [
      { name: 'Guided Visit', description: 'Small group experience', priceMultiplierPct: 100 },
      { name: 'Abu Dhabi Day Extension', description: 'Includes Qasr Al Watan transfer', priceMultiplierPct: 190 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
  {
    activityId: 'act_marina_teak_dhow',
    supplierId: 'sup_marina_curators',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Al Noor Experiences',
    title: 'Traditional Teak Dhow Sunset Sail',
    subtitle: 'Lantern-lit coastal voyage through Dubai Marina & open waters',
    description:
      'Board a restored wooden Arabian dhow for a tranquil sunset sail along Dubai’s waterfront. Settle onto woven linen cushions with freshly brewed saffron gahwa, dates, and seasonal mezze as the marina lights reflect across the calm water.',
    destination: 'Dubai',
    category: 'Water',
    durationLabel: '2 hours',
    meetingPoint: 'Pier 7 Promenade Berth 4, Dubai Marina',
    cancellationPolicy: 'moderate_48h',
    basePriceMinor: 42000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.dhowCruise,
    inclusions: [
      '2-hour coastal voyage on restored teak dhow',
      'Emirati saffron coffee, dates, and artisan mezze',
      'Soft drinks and chilled sparkling water',
      'Onboard crew and safety equipment',
    ],
    packages: [
      { name: 'Upper Deck Seating', description: 'Open-air sunset deck', priceMultiplierPct: 100 },
      { name: 'Private Bow Lounge', description: 'Reserved deck sofa & pairing board', priceMultiplierPct: 150 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
  {
    activityId: 'act_desert_balloon_dawn',
    supplierId: 'sup_desert_reserve',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Red Dune Expeditions',
    title: 'Conservation Reserve Sunrise Balloon',
    subtitle: 'Silent dawn flight over Dubai’s sculpted desert ridges',
    description:
      'Lift off just before sunrise above the protected dunes of the Dubai Desert Conservation Reserve. Watch Arabian oryx silhouettes below as early morning mist clears across the sand, followed by a linen-table desert breakfast.',
    destination: 'Dubai',
    category: 'Desert',
    durationLabel: '4.5 hours',
    meetingPoint: 'Al Marmoom Desert Gate (private transfers included)',
    cancellationPolicy: 'moderate_48h',
    basePriceMinor: 118000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.desertBalloon,
    inclusions: [
      'Return SUV pickup from central Dubai',
      '60-minute sunrise balloon flight',
      'Artisan desert camp breakfast',
      'Commemorative flight certificate',
    ],
    packages: [
      { name: 'Classic Basket', description: 'Shared panoramic basket', priceMultiplierPct: 100 },
      { name: 'Private Charter Basket', description: 'Exclusive basket for two', priceMultiplierPct: 240 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
  {
    activityId: 'act_rak_jebel_jais',
    supplierId: 'sup_hajar_trails',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Hajar Ridge Collective',
    title: 'Jebel Jais Limestone Ridge Traverse',
    subtitle: 'Scenic mountain drive and sunset overlook in Ras Al Khaimah',
    description:
      'Ascend the UAE’s highest mountain range along dramatic cliffside switchbacks overlooking the Hajar valleys. Enjoy a slow-paced guided lookout hike, mountain coffee tasting, and uninterrupted golden-hour photography stops.',
    destination: 'Ras Al Khaimah',
    category: 'Mountains',
    durationLabel: '5 hours',
    meetingPoint: 'Ras Al Khaimah Corniche Pickup or Base Ridge Station',
    cancellationPolicy: 'flexible_24h',
    basePriceMinor: 49000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.rakMountains,
    inclusions: [
      '4x4 mountain transfer with certified driver-guide',
      'Viewing deck terrace access',
      'Local Emirati tea and picnic refreshments',
      'Guided ridge photography stops',
    ],
    packages: [
      { name: 'Standard Excursion', description: 'Round-trip RAK transfer', priceMultiplierPct: 100 },
      { name: 'Private SUV from Dubai', description: 'Door-to-door Dubai pickup', priceMultiplierPct: 165 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
  {
    activityId: 'act_private_desert_pavilion',
    supplierId: 'sup_desert_reserve',
    supplierOwnerUid: 'demo_owner_placeholder',
    supplierName: 'Red Dune Expeditions',
    title: 'Private Linen Pavilion Desert Supper',
    subtitle: 'Candlelit three-course dining under the Arabian night sky',
    description:
      'An intimate private desert setup tucked deep inside undisturbed dunes. Arrive by vintage defender for sunset mezze, a chef-prepared open-fire dinner served under a hand-woven linen pavilion, and quiet stargazing.',
    destination: 'Dubai',
    category: 'Private',
    durationLabel: '4 hours',
    meetingPoint: 'Private hotel pickup within Dubai',
    cancellationPolicy: 'non_refundable',
    basePriceMinor: 89000,
    currency: 'AED',
    imageUrl: GENERATED_IMAGES.desertHero,
    inclusions: [
      'Exclusive private Bedouin pavilion',
      'Three-course seasonal fire-grilled dinner',
      'Guided night-sky constellation session',
      'Private return transfer in luxury 4x4',
    ],
    packages: [
      { name: 'Evening Pavilion', description: 'Standard three-course menu', priceMultiplierPct: 100 },
      { name: 'Royal Tasting Menu', description: 'Five-course chef pairing & musicians', priceMultiplierPct: 155 },
    ],
    timezone: 'Asia/Dubai',
    status: 'approved',
  },
];

export function buildDemoSuppliers(ownerUid: string): Omit<SupplierRecord, 'createdAt' | 'updatedAt'>[] {
  return [
    {
      supplierId: 'sup_marina_curators',
      ownerUid,
      businessName: 'Al Noor Experiences',
      contactName: 'Tariq Al Mansoori',
      contactEmail: 'operations@alnoorexperiences.example',
      contactPhone: '+971 4 000 1001',
      emirate: 'Dubai',
      tradeLicenseRef: 'DED-DXB-84721',
      description: 'Boutique architectural walks and traditional wooden dhow voyages across Dubai.',
      status: 'approved',
      commissionBps: 2500,
    },
    {
      supplierId: 'sup_capital_heritage',
      ownerUid,
      businessName: 'Capital Heritage Guides',
      contactName: 'Mariam Al Nuaimi',
      contactEmail: 'concierge@capitalheritage.example',
      contactPhone: '+971 2 000 2002',
      emirate: 'Abu Dhabi',
      tradeLicenseRef: 'AD-CULT-51904',
      description: 'Licensed Abu Dhabi cultural historians curating small-group monument visits.',
      status: 'approved',
      commissionBps: 2500,
    },
    {
      supplierId: 'sup_desert_reserve',
      ownerUid,
      businessName: 'Red Dune Expeditions',
      contactName: 'Omar Bin Rashid',
      contactEmail: 'bookings@reddune.example',
      contactPhone: '+971 4 000 3003',
      emirate: 'Dubai',
      tradeLicenseRef: 'DTCM-EXP-33418',
      description: 'Low-impact conservation desert flights and private linen pavilion dining.',
      status: 'approved',
      commissionBps: 2500,
    },
    {
      supplierId: 'sup_hajar_trails',
      ownerUid,
      businessName: 'Hajar Ridge Collective',
      contactName: 'Rashid Al Qasimi',
      contactEmail: 'hello@hajarridge.example',
      contactPhone: '+971 7 000 4004',
      emirate: 'Ras Al Khaimah',
      tradeLicenseRef: 'RAKTDA-90211',
      description: 'Certified highland guides specializing in Jebel Jais ridge excursions.',
      status: 'approved',
      commissionBps: 2500,
    },
  ];
}

export function buildDemoSlots(ownerUid: string): Omit<AvailabilitySlot, 'updatedAt'>[] {
  const slots: Omit<AvailabilitySlot, 'updatedAt'>[] = [];
  const days = [1, 2, 3, 5, 7];
  const timesByActivity: Record<string, string[]> = {
    act_dubai_skyline_evening: ['17:00', '18:30'],
    act_abu_dhabi_mosque: ['16:00', '17:30'],
    act_marina_teak_dhow: ['16:45', '19:30'],
    act_desert_balloon_dawn: ['05:15'],
    act_rak_jebel_jais: ['07:30', '14:00'],
    act_private_desert_pavilion: ['17:30'],
  };

  for (const act of DEMO_ACTIVITIES) {
    const times = timesByActivity[act.activityId] || ['10:00'];
    for (const d of days) {
      const dateLabel = addDaysIsoDate(d);
      for (const timeLabel of times) {
        const slotId = `slot_${act.activityId.replace('act_', '')}_${dateLabel.replace(/-/g, '')}_${timeLabel.replace(':', '')}`;
        slots.push({
          slotId,
          activityId: act.activityId,
          supplierId: act.supplierId,
          supplierOwnerUid: ownerUid,
          dateLabel,
          timeLabel,
          startUtc: `${dateLabel}T${timeLabel}:00+04:00`,
          timezone: 'Asia/Dubai',
          capacityTotal: act.category === 'Private' ? 4 : 12,
          capacityHeld: 0,
          capacityBooked: 0,
          priceMinor: act.basePriceMinor,
          currency: 'AED',
          status: 'active',
          version: 0,
        });
      }
    }
  }
  return slots;
}
