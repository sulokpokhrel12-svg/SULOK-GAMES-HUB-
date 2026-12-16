import { AlertTriangle, ArrowRight, Gift, Lock } from 'lucide-react';
import { formatNpr } from '../lib/api.ts';
import type {
  DiscountSettings,
  GameCategory,
  PageRoute,
  Product,
  UserProfile,
  WebsiteSettings,
} from '../shared/types.ts';

interface ShopPageProps {
  categories: GameCategory[];
  products: Product[];
  selectedCategorySlug: string;
  user: UserProfile | null;
  settings: WebsiteSettings;
  discountSettings: DiscountSettings;
  onSelectCategory: (slug: string) => void;
  onOrderProduct: (categorySlug: string, productId: number) => void;
  onNavigate: (page: PageRoute) => void;
}

export function ShopPage({
  categories,
  products,
  selectedCategorySlug,
  user,
  settings,
  discountSettings,
  onSelectCategory,
  onOrderProduct,
  onNavigate,
}: ShopPageProps) {
  const activeCategory =
    categories.find((c) => c.slug === selectedCategorySlug) || categories[0];

  const categoryProducts = products.filter(
    (p) => p.categorySlug === activeCategory?.slug
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Login Requirement Notice */}
      {!user && (
        <div className="rounded-2xl border border-blue-500/35 bg-blue-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                Account Sign-In Required for Top-Ups
              </p>
              <p className="text-xs text-slate-300">
                Browse live packages below. You must sign in to your account before placing an order.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 whitespace-nowrap shrink-0"
          >
            Sign In / Create Account
          </button>
        </div>
      )}

      {/* Maintenance Notice */}
      {settings.maintenanceMode && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-center gap-3 text-amber-200 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          <span>{settings.maintenanceMessage || 'Storefront is under scheduled maintenance. Orders are paused.'}</span>
        </div>
      )}

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#0d1326] border border-slate-800 w-fit max-w-full overflow-x-auto">
        {categories.map((cat) => {
          const active = cat.slug === activeCategory?.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-md shadow-blue-900/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Category Banner */}
      {activeCategory && (
        <div className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[#0d1326] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 aspect-[4/3] lg:aspect-auto relative bg-[#060913]">
            <img
              src={activeCategory.bannerUrl}
              alt={`${activeCategory.name} banner`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-3">
            <p className="text-xs font-semibold text-sky-400">
              {activeCategory.currencyName} Top-Up Store
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
              {activeCategory.name}
            </h1>
            <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
              {activeCategory.tagline}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-400">
              <span>{categoryProducts.length} Active Packages</span>
              <span aria-hidden="true">·</span>
              <span>{settings.esewaEnabled ? 'eSewa QR Verified' : 'eSewa Paused'}</span>
              <span aria-hidden="true">·</span>
              <span>{activeCategory.uidLabel}</span>
            </div>
          </div>
        </div>
      )}

      {/* Package Grid */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-bold text-white">
          Select Package
        </h2>

        {categoryProducts.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#0d1326] p-10 text-center text-sm text-slate-400">
            No active packages available in this category yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {categoryProducts.map((prod) => {
              const outOfStock = prod.availability === 'out_of_stock';
              const limited = prod.availability === 'limited';
              const blocked = outOfStock || settings.maintenanceMode;

              return (
                <div
                  key={prod.id}
                  className={`rounded-2xl border bg-[#0d1326] p-5 flex flex-col justify-between gap-5 transition-all duration-200 ${
                    outOfStock
                      ? 'border-slate-800/60 opacity-65'
                      : 'border-slate-800 hover:border-blue-500/60 hover:-translate-y-0.5'
                  }`}
                >
                  <div className="space-y-3">
                    {prod.imageUrl && (
                      <div className="aspect-[16/9] rounded-xl overflow-hidden bg-[#060913] border border-slate-800">
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400">{activeCategory?.name}</span>
                      <div className="flex items-center gap-2">
                        {outOfStock && (
                          <span className="text-rose-400 font-semibold">Out of Stock</span>
                        )}
                        {limited && (
                          <span className="text-amber-300 font-semibold">Limited Stock</span>
                        )}
                        {prod.badge && (
                          <span className="text-sky-400 font-semibold">{prod.badge}</span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-bold text-white">
                        {prod.name}
                      </h3>
                      {prod.description && (
                        <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                          {prod.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <span className="font-mono-tabular text-2xl font-bold text-sky-300">
                        {formatNpr(prod.priceNpr)}
                      </span>
                      {discountSettings.enabled && prod.discountEligible && !outOfStock && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                          <Gift className="w-3.5 h-3.5 text-amber-400" />
                          <span>Surprise Gift</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => onOrderProduct(activeCategory.slug, prod.id)}
                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all ${
                      blocked
                        ? 'bg-slate-800/70 text-slate-500 cursor-not-allowed'
                        : 'text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500'
                    }`}
                  >
                    {outOfStock ? (
                      <span>Out of Stock</span>
                    ) : settings.maintenanceMode ? (
                      <span>Maintenance Mode</span>
                    ) : !user ? (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Sign In to Order</span>
                      </>
                    ) : (
                      <>
                        <span>Order Now</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
