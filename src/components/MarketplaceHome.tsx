import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Heart,
  MapPin,
  QrCode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { ActivityCategory, ActivityRecord, Emirate } from '../types';
import { GENERATED_IMAGES } from '../lib/seedData';
import { formatAedWhole, policyShortLabel } from '../lib/format';
import { SafeImage } from './SafeImage';
import { Button, EmptyState, Tabs } from './ui';

interface MarketplaceHomeProps {
  activities: ActivityRecord[];
  isCatalogPreview: boolean;
  loading: boolean;
  selectedDestination: Emirate | 'All';
  onDestinationChange: (dest: Emirate | 'All') => void;
  onSelectActivity: (activity: ActivityRecord) => void;
  onOpenSupplierPortal: () => void;
}

const SAVED_STORAGE_KEY = 'rtg_saved_activities_v1';

const CATEGORIES: (ActivityCategory | 'All')[] = [
  'All',
  'Desert',
  'Water',
  'Architecture',
  'Culture',
  'Mountains',
  'Private',
];

const DESTINATIONS: { name: Emirate; image: string; tagline: string }[] = [
  { name: 'Dubai', image: GENERATED_IMAGES.dubaiSkyline, tagline: 'Skyline & coast' },
  { name: 'Abu Dhabi', image: GENERATED_IMAGES.abuDhabiMosque, tagline: 'Heritage & art' },
  { name: 'Ras Al Khaimah', image: GENERATED_IMAGES.rakMountains, tagline: 'Hajar peaks' },
  { name: 'Sharjah', image: GENERATED_IMAGES.dhowCruise, tagline: 'Culture & craft' },
  { name: 'Fujairah', image: GENERATED_IMAGES.desertHero, tagline: 'Dunes & reefs' },
];

const HIGHLIGHT_COLLECTIONS: {
  id: string;
  title: string;
  category: ActivityCategory;
  image: string;
}[] = [
  {
    id: 'desert',
    title: 'Desert Safaris & Balloons',
    category: 'Desert',
    image: GENERATED_IMAGES.desertBalloon,
  },
  {
    id: 'water',
    title: 'Marine & Dhow Cruises',
    category: 'Water',
    image: GENERATED_IMAGES.dhowCruise,
  },
  {
    id: 'architecture',
    title: 'City & Architecture',
    category: 'Architecture',
    image: GENERATED_IMAGES.dubaiSkyline,
  },
  {
    id: 'culture',
    title: 'Culture & Heritage',
    category: 'Culture',
    image: GENERATED_IMAGES.abuDhabiMosque,
  },
];

type DirectoryTab = 'destinations' | 'categories' | 'experiences';

interface ExperienceCardProps {
  item: ActivityRecord;
  isSaved: boolean;
  onToggleSave: (activityId: string) => void;
  onSelect: (activity: ActivityRecord) => void;
}

function ExperienceCard({ item, isSaved, onToggleSave, onSelect }: ExperienceCardProps) {
  return (
    <article
      className="group flex flex-col rounded-xl bg-rtg-surface border border-rtg-border/80 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.08)]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-rtg-surface-subtle">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="block w-full h-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rtg-focus focus-visible:ring-inset"
          aria-label={`View details for ${item.title}`}
        >
          <SafeImage
            src={item.imageUrl}
            alt={item.title}
            fallbackLabel={item.title}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(item.activityId);
          }}
          aria-label={isSaved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
          aria-pressed={isSaved}
          className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center shadow-sm transition-colors ${
            isSaved
              ? 'bg-rtg-primary text-white hover:bg-rtg-primary-hover'
              : 'bg-white/95 text-rtg-text hover:bg-white'
          }`}
        >
          <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
        </button>
      </div>

      <button
        type="button"
        onClick={() => onSelect(item)}
        className="flex flex-col flex-1 text-left p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rtg-focus focus-visible:ring-inset"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-rtg-text-muted tracking-wide mb-1.5">
          <span>{item.destination}</span>
          <span aria-hidden="true">·</span>
          <span>{item.durationLabel}</span>
        </div>

        <h3 className="text-[15px] font-semibold text-rtg-text leading-snug line-clamp-2 group-hover:text-rtg-accent transition-colors mb-1.5">
          {item.title}
        </h3>

        <p className="text-xs text-rtg-text-secondary line-clamp-1 mb-3">
          {policyShortLabel(item.cancellationPolicy)} · {item.category}
        </p>

        <div className="mt-auto pt-3 border-t border-rtg-border/70 flex items-baseline justify-between gap-2">
          <span className="text-xs text-rtg-text-muted truncate">{item.supplierName}</span>
          <div className="text-right shrink-0">
            <span className="text-xs text-rtg-text-muted whitespace-nowrap">
              From{' '}
              <strong className="font-semibold text-[15px] text-rtg-text tabular-nums">
                {formatAedWhole(item.basePriceMinor)}
              </strong>
            </span>
            <p className="text-[10px] text-rtg-text-muted">All taxes &amp; fees included</p>
          </div>
        </div>
      </button>
    </article>
  );
}

export function MarketplaceHome({
  activities,
  isCatalogPreview,
  loading,
  selectedDestination,
  onDestinationChange,
  onSelectActivity,
  onOpenSupplierPortal,
}: MarketplaceHomeProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState<ActivityCategory | 'All'>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('destinations');
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }
  }, [savedIds]);

  const toggleSave = (activityId: string) => {
    setSavedIds((prev) =>
      prev.includes(activityId) ? prev.filter((id) => id !== activityId) : [...prev, activityId],
    );
  };

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const destinationCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of activities) {
      counts.set(a.destination, (counts.get(a.destination) || 0) + 1);
    }
    return counts;
  }, [activities]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of activities) {
      counts.set(a.category, (counts.get(a.category) || 0) + 1);
    }
    return counts;
  }, [activities]);

  const hasActiveFilters =
    searchTerm.trim().length > 0 || selectedDestination !== 'All' || category !== 'All';

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = activities.filter((a) => {
      if (selectedDestination !== 'All' && a.destination !== selectedDestination) return false;
      if (category !== 'All' && a.category !== category) return false;
      if (q) {
        const haystack = [
          a.title,
          a.subtitle,
          a.description,
          a.destination,
          a.category,
          a.supplierName,
          a.meetingPoint,
          a.location?.area,
          a.location?.address,
          a.location?.landmark,
          ...(a.highlights || []),
          ...(a.categoryConfig?.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.basePriceMinor - b.basePriceMinor);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.basePriceMinor - a.basePriceMinor);
    return list;
  }, [activities, selectedDestination, category, searchTerm, sortBy]);

  const secondaryRowItems = useMemo(() => {
    if (hasActiveFilters) return [];
    const saved = activities.filter((a) => savedSet.has(a.activityId));
    if (saved.length > 0) return saved.slice(0, 4);
    if (activities.length <= 4) return [];
    return [...activities].reverse().slice(0, 4);
  }, [activities, hasActiveFilters, savedSet]);

  const savedActiveCount = useMemo(
    () => activities.filter((a) => savedSet.has(a.activityId)).length,
    [activities, savedSet],
  );

  const scrollToCatalog = () => {
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const resetAllFilters = () => {
    setSearchTerm('');
    setCategory('All');
    onDestinationChange('All');
    setSortBy('featured');
  };

  return (
    <div className="bg-rtg-canvas">
      {/* Light Editorial Hero with Pill Search Bar */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#eaf0f6] via-[#f5f3ee] to-rtg-canvas border-b border-rtg-border/60">
        <div className="max-w-6xl mx-auto px-6 py-16 sm:py-20 lg:py-24 text-center">
          <p className="text-xs font-medium text-rtg-accent tracking-wide mb-3">
            Dubai · Abu Dhabi · Ras Al Khaimah · Sharjah · Fujairah
          </p>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-semibold text-rtg-text leading-[1.06] max-w-2xl mx-auto mb-4">
            Experiences worth traveling for
          </h1>
          <p className="text-sm sm:text-base text-rtg-text-secondary max-w-xl mx-auto leading-relaxed mb-8">
            Book vetted UAE desert expeditions, coastal cruises, and guided cultural walks directly
            with local operators.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              scrollToCatalog();
            }}
            className="max-w-4xl mx-auto bg-rtg-surface border border-rtg-border rounded-2xl sm:rounded-full p-2 shadow-[0_8px_28px_rgba(15,23,42,0.08)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-0"
          >
            <label className="flex items-center gap-2.5 px-4 py-2.5 flex-1 min-w-0">
              <Search className="w-4 h-4 text-rtg-accent shrink-0" aria-hidden="true" />
              <span className="sr-only">Search places or activities</span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search places or activities"
                className="w-full text-sm text-rtg-text placeholder:text-rtg-text-muted bg-transparent focus:outline-none"
              />
            </label>

            <div className="hidden sm:block w-px h-7 bg-rtg-border shrink-0" aria-hidden="true" />

            <label className="flex items-center gap-2 px-4 py-2.5 sm:w-44 shrink-0">
              <MapPin className="w-4 h-4 text-rtg-text-muted shrink-0" aria-hidden="true" />
              <span className="sr-only">Select destination</span>
              <select
                value={selectedDestination}
                onChange={(e) => onDestinationChange(e.target.value as Emirate | 'All')}
                className="w-full text-sm text-rtg-text bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="All">All Emirates</option>
                <option value="Dubai">Dubai</option>
                <option value="Abu Dhabi">Abu Dhabi</option>
                <option value="Ras Al Khaimah">Ras Al Khaimah</option>
                <option value="Sharjah">Sharjah</option>
                <option value="Fujairah">Fujairah</option>
              </select>
            </label>

            <div className="hidden sm:block w-px h-7 bg-rtg-border shrink-0" aria-hidden="true" />

            <label className="flex items-center gap-2 px-4 py-2.5 sm:w-44 shrink-0">
              <SlidersHorizontal
                className="w-4 h-4 text-rtg-text-muted shrink-0"
                aria-hidden="true"
              />
              <span className="sr-only">Select category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ActivityCategory | 'All')}
                className="w-full text-sm text-rtg-text bg-transparent focus:outline-none cursor-pointer"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All categories' : cat}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              className="px-7 py-3 rounded-xl sm:rounded-full bg-rtg-primary hover:bg-rtg-primary-hover active:bg-rtg-primary-active text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>
        </div>
      </section>

      {/* Section 1: Destinations Strip */}
      <section className="max-w-6xl mx-auto px-6 pt-12 pb-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight">
            Things to do wherever you&apos;re going
          </h2>
          {selectedDestination !== 'All' && (
            <button
              type="button"
              onClick={() => onDestinationChange('All')}
              className="text-xs font-medium text-rtg-accent hover:text-rtg-accent-hover whitespace-nowrap shrink-0"
            >
              Show all emirates
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {DESTINATIONS.map((dest) => {
            const count = destinationCounts.get(dest.name) || 0;
            const active = selectedDestination === dest.name;
            return (
              <button
                key={dest.name}
                type="button"
                onClick={() => {
                  onDestinationChange(active ? 'All' : dest.name);
                  scrollToCatalog();
                }}
                aria-pressed={active}
                className="group text-left focus-visible:outline-none"
              >
                <div
                  className={`aspect-[4/3] w-full rounded-xl overflow-hidden bg-rtg-surface-subtle mb-2.5 transition-all duration-200 ${
                    active
                      ? 'ring-2 ring-rtg-primary ring-offset-2 ring-offset-rtg-canvas'
                      : 'border border-rtg-border/70 group-hover:shadow-[0_8px_20px_rgba(15,23,42,0.08)]'
                  }`}
                >
                  <SafeImage
                    src={dest.image}
                    alt={`${dest.name} experiences`}
                    fallbackLabel={dest.name}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                  />
                </div>
                <p className="text-sm font-semibold text-rtg-text group-hover:text-rtg-accent transition-colors leading-snug">
                  {dest.name}
                </p>
                <p className="text-xs text-rtg-text-muted tabular-nums">
                  {count > 0
                    ? `${count} ${count === 1 ? 'experience' : 'experiences'}`
                    : dest.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Featured Category Collections */}
      <section className="max-w-6xl mx-auto px-6 py-8">
        <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight mb-5">
          Attractions &amp; collections you can&apos;t miss
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {HIGHLIGHT_COLLECTIONS.map((col) => {
            const count = categoryCounts.get(col.category) || 0;
            const active = category === col.category;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  setCategory(active ? 'All' : col.category);
                  scrollToCatalog();
                }}
                aria-pressed={active}
                className="group text-left focus-visible:outline-none"
              >
                <div
                  className={`aspect-[16/10] w-full rounded-xl overflow-hidden bg-rtg-surface-subtle mb-2.5 transition-all duration-200 ${
                    active
                      ? 'ring-2 ring-rtg-primary ring-offset-2 ring-offset-rtg-canvas'
                      : 'border border-rtg-border/70 group-hover:shadow-[0_8px_22px_rgba(15,23,42,0.08)]'
                  }`}
                >
                  <SafeImage
                    src={col.image}
                    alt={col.title}
                    fallbackLabel={col.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                  />
                </div>
                <p className="text-sm font-semibold text-rtg-text group-hover:text-rtg-accent transition-colors">
                  {col.title}
                </p>
                <p className="text-xs text-rtg-text-muted tabular-nums">
                  {count} {count === 1 ? 'activity' : 'activities'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Main Experience Cards Grid */}
      <section id="catalog-section" className="max-w-6xl mx-auto px-6 py-10 scroll-mt-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight">
              {hasActiveFilters
                ? selectedDestination !== 'All'
                  ? `${selectedDestination} experiences`
                  : category !== 'All'
                    ? `${category} experiences`
                    : 'Search results'
                : 'Go beyond the guidebook'}
            </h2>
            <p className="text-xs text-rtg-text-muted mt-1 tabular-nums">
              {loading
                ? 'Loading experiences…'
                : `${filtered.length} ${filtered.length === 1 ? 'experience' : 'experiences'} available`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 overflow-x-auto rtg-scroll-x pb-1 md:pb-0 max-w-full">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap shrink-0 transition-colors ${
                    category === cat
                      ? 'bg-rtg-primary text-white'
                      : 'text-rtg-text-secondary hover:bg-rtg-surface-subtle hover:text-rtg-text'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort experiences"
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rtg-surface border border-rtg-border text-rtg-text focus:outline-none cursor-pointer"
            >
              <option value="featured">Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {isCatalogPreview && (
          <div className="mb-6 rounded-xl border border-rtg-accent/35 bg-rtg-surface px-4 py-3 text-xs text-rtg-text-secondary flex flex-wrap items-center justify-between gap-2">
            <span>
              Viewing curated catalog preview. Sign in as the owner admin and click{' '}
              <strong className="text-rtg-text">Seed UAE Sample Catalog</strong> to activate live
              Firestore slots and sandbox checkout.
            </span>
          </div>
        )}

        {hasActiveFilters && (
          <div className="mb-5 flex flex-wrap items-center gap-3 text-xs text-rtg-text-secondary">
            <span>
              Showing filtered results
              {selectedDestination !== 'All' ? ` in ${selectedDestination}` : ''}
              {category !== 'All' ? ` · ${category}` : ''}
              {searchTerm.trim() ? ` · “${searchTerm.trim()}”` : ''}
            </span>
            <button
              type="button"
              onClick={resetAllFilters}
              className="font-medium text-rtg-accent hover:text-rtg-accent-hover underline underline-offset-2"
            >
              Reset all filters
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-rtg-border bg-rtg-surface overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-rtg-surface-subtle" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-1/2 rounded bg-rtg-surface-subtle" />
                  <div className="h-4 w-5/6 rounded bg-rtg-surface-subtle" />
                  <div className="h-3 w-2/3 rounded bg-rtg-surface-subtle" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-rtg-border bg-rtg-surface p-8">
            <EmptyState
              icon={<Search className="w-5 h-5" />}
              title="No matching experiences"
              description="Try clearing your search term or selecting all emirates and categories to explore our full UAE lineup."
              action={
                <Button variant="secondary" onClick={resetAllFilters}>
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filtered.map((item) => (
              <ExperienceCard
                key={item.activityId}
                item={item}
                isSaved={savedSet.has(item.activityId)}
                onToggleSave={toggleSave}
                onSelect={onSelectActivity}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 4: Secondary Curated Row (Saved picks or curated rotation) */}
      {secondaryRowItems.length > 0 && (
        <section className="max-w-6xl mx-auto px-6 py-8">
          <div className="flex items-baseline justify-between gap-4 mb-5">
            <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight">
              {savedActiveCount > 0
                ? 'Your saved experiences'
                : 'Adventures to plan your trip around'}
            </h2>
            {savedActiveCount > 0 && (
              <button
                type="button"
                onClick={() => setSavedIds([])}
                className="text-xs font-medium text-rtg-text-muted hover:text-rtg-text whitespace-nowrap shrink-0"
              >
                Clear saved ({savedActiveCount})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {secondaryRowItems.map((item) => (
              <ExperienceCard
                key={`secondary-${item.activityId}`}
                item={item}
                isSaved={savedSet.has(item.activityId)}
                onToggleSave={toggleSave}
                onSelect={onSelectActivity}
              />
            ))}
          </div>
        </section>
      )}

      {/* Section 5: Why Book With Rango Travel Guide */}
      <section className="max-w-6xl mx-auto px-6 py-12">
        <h2 className="text-xl sm:text-2xl font-semibold text-rtg-text tracking-tight mb-6">
          Why book with Rango Travel Guide?
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-xl bg-rtg-surface border border-rtg-border p-7 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mb-4">
              <Compass className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-rtg-text mb-2">
              Curated local operators
            </h3>
            <p className="text-xs text-rtg-text-secondary leading-relaxed max-w-xs">
              Every listing is reviewed before going live, connecting you directly with independent
              UAE guides, desert camps, and marine crews.
            </p>
          </div>

          <div className="rounded-xl bg-rtg-surface border border-rtg-border p-7 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mb-4">
              <QrCode className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-rtg-text mb-2">
              Instant QR tickets &amp; real slots
            </h3>
            <p className="text-xs text-rtg-text-secondary leading-relaxed max-w-xs">
              Shared capacity is held atomically during checkout to prevent double bookings, with a
              private QR ticket ready for fast check-in.
            </p>
          </div>

          <div className="rounded-xl bg-rtg-surface border border-rtg-border p-7 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-xl bg-rtg-accent-soft text-rtg-accent flex items-center justify-center mb-4">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-rtg-text mb-2">
              Clear pricing &amp; flexible plans
            </h3>
            <p className="text-xs text-rtg-text-secondary leading-relaxed max-w-xs">
              Transparent AED pricing and explicit cancellation windows on every activity so you
              know exactly what applies before you confirm.
            </p>
          </div>
        </div>
      </section>

      {/* Section 6: Explore Directory Tabs */}
      <section className="max-w-6xl mx-auto px-6 pt-4 pb-14">
        <Tabs<DirectoryTab>
          ariaLabel="Explore marketplace directory"
          value={directoryTab}
          onChange={setDirectoryTab}
          items={[
            { id: 'destinations', label: 'Top destinations' },
            { id: 'categories', label: 'Top categories' },
            { id: 'experiences', label: 'Featured experiences' },
          ]}
        />

        <div className="pt-6">
          {directoryTab === 'destinations' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-5">
              {DESTINATIONS.map((dest) => {
                const count = destinationCounts.get(dest.name) || 0;
                return (
                  <button
                    key={dest.name}
                    type="button"
                    onClick={() => {
                      onDestinationChange(dest.name);
                      setCategory('All');
                      scrollToCatalog();
                    }}
                    className="text-left group focus-visible:outline-none"
                  >
                    <p className="text-sm font-semibold text-rtg-text group-hover:text-rtg-accent transition-colors">
                      {dest.name}
                    </p>
                    <p className="text-xs text-rtg-text-muted tabular-nums">
                      {count} {count === 1 ? 'experience' : 'experiences'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {directoryTab === 'categories' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-5">
              {CATEGORIES.filter((c): c is ActivityCategory => c !== 'All').map((cat) => {
                const count = categoryCounts.get(cat) || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      onDestinationChange('All');
                      scrollToCatalog();
                    }}
                    className="text-left group focus-visible:outline-none"
                  >
                    <p className="text-sm font-semibold text-rtg-text group-hover:text-rtg-accent transition-colors">
                      {cat}
                    </p>
                    <p className="text-xs text-rtg-text-muted tabular-nums">
                      {count} {count === 1 ? 'activity' : 'activities'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {directoryTab === 'experiences' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5">
              {activities.slice(0, 9).map((act) => (
                <button
                  key={`dir-${act.activityId}`}
                  type="button"
                  onClick={() => onSelectActivity(act)}
                  className="text-left group focus-visible:outline-none"
                >
                  <p className="text-sm font-semibold text-rtg-text group-hover:text-rtg-accent transition-colors truncate">
                    {act.title}
                  </p>
                  <p className="text-xs text-rtg-text-muted tabular-nums">
                    {act.destination} · {formatAedWhole(act.basePriceMinor)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Compact Operator Callout Strip */}
      <section className="border-t border-rtg-border bg-rtg-surface">
        <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-rtg-accent mb-1">For UAE Tour Operators</p>
            <h2 className="text-lg sm:text-xl font-semibold text-rtg-text">
              Share your desert, marine, or cultural experiences on Rango Travel Guide
            </h2>
          </div>
          <Button
            variant="primary"
            onClick={onOpenSupplierPortal}
            rightIcon={<ArrowRight className="w-4 h-4" />}
            className="shrink-0 self-start sm:self-center"
          >
            Apply as a Supplier
          </Button>
        </div>
      </section>
    </div>
  );
}
